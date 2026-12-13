'use strict';

const { Router } = require('express');
const crypto = require('crypto');
const { signedWebhookJson, hasSignedBody } = require('../middleware/signed-webhook');
const gitService = require('../services/git');
const previews = require('../services/preview-environments');
const { hmacSign } = require('../utils/crypto');
const log = require('../utils/logger')('git-webhook');

const router = Router();

// Security (2026-12 audit H8c): replay suppression. A captured signed delivery
// could be replayed to force redeploys (it redeploys HEAD, so the blast radius
// is a deploy/DoS lever, not an old commit). Dedupe on the provider's delivery
// id for 15 minutes. In-memory per instance — HA replicas each keep their own
// window, which still collapses the repeated-replay case.
const _seenDeliveries = new Map(); // `${stackId}:${deliveryId}` → timestamp
const DELIVERY_TTL_MS = 15 * 60 * 1000;
function _isDuplicateDelivery(stackId, deliveryId) {
  const now = Date.now();
  if (_seenDeliveries.size > 2000) {
    for (const [k, t] of _seenDeliveries) { if (now - t > DELIVERY_TTL_MS) _seenDeliveries.delete(k); }
  }
  const key = `${stackId}:${deliveryId}`;
  const prev = _seenDeliveries.get(key);
  if (prev && now - prev <= DELIVERY_TTL_MS) return true;
  _seenDeliveries.set(key, now);
  return false;
}

router.post('/:token', signedWebhookJson('2mb'), async (req, res) => {
  if (!hasSignedBody(req)) return res.status(415).json({ error: 'An application/json webhook body is required' });
  const { token } = req.params;

  try {
    // 1. Look up stack by webhook token
    const stack = gitService.getStackByWebhookToken(token);
    if (!stack) return res.status(404).json({ error: 'Not found' });

    // 2. Validate signature
    const rawBody = req.rawBody;
    const provider = stack.webhook_provider || 'github';
    const secret = stack.webhook_secret;
    const eventType = String(req.headers['x-github-event'] || '').toLowerCase();

    // v8.7.37 SECURITY — fail closed when no secret is configured AND the
    // stack will deploy on push. Pre-fix: `if (secret)` skipped signature
    // validation entirely when admin left the webhook secret empty. URL
    // tokens leak (PR descriptions, screen recordings, browser history,
    // log files) and any caller knowing a leaked token could force a
    // production deploy. Now: if deploy_on_push is true, secret is
    // mandatory; otherwise (notification-only mode) we keep the old
    // behavior since the worst case is an unwanted "update available"
    // broadcast — informational, not destructive.
    if (!secret && (stack.deploy_on_push || eventType === 'pull_request')) {
      log.warn('Webhook rejected: mutating webhook event has no configured secret', { stackId: stack.id, eventType });
      return res.status(401).json({ error: 'Webhook secret required for deploy or preview events' });
    }

    if (secret) {
      const valid = validateSignature(provider, rawBody, secret, req.headers);
      if (!valid) {
        log.warn('Webhook signature invalid', { stackId: stack.id, provider });
        return res.status(401).json({ error: 'Invalid signature' });
      }
    }

    // Replay suppression (2026-12 audit H8c) — after signature validation so
    // an attacker can't poison the dedup cache with unsigned requests.
    const deliveryId = String(
      req.headers['x-github-delivery'] || req.headers['x-gitlab-event-uuid']
      || req.headers['x-gitea-delivery'] || req.headers['x-request-uuid'] || ''
    ).slice(0, 100);
    if (deliveryId && _isDuplicateDelivery(stack.id, deliveryId)) {
      log.warn('Webhook ignored: duplicate delivery id', { stackId: stack.id, deliveryId });
      return res.status(200).json({ status: 'ignored', reason: 'duplicate_delivery' });
    }

    // 3. Pull-request preview lifecycle. This path is GitHub-only for the
    // first safe slice and still uses the same fail-closed HMAC validation.
    if (provider === 'github' && eventType === 'pull_request') {
      const action = req.body?.action;
      if (['opened', 'reopened', 'synchronize'].includes(action)) {
        try {
          const queued = previews.queuePullRequest(stack, req.body);
          queued.completion.catch(() => {});
          return res.status(202).json({
            status: 'preview_deploying', previewId: queued.environment.id,
            pullRequest: queued.environment.pr_number,
          });
        } catch (err) {
          return res.status(err.status || 400).json({ error: err.message, code: err.code });
        }
      }
      if (action === 'closed') {
        previews.closePullRequest(stack.id, req.body?.number).catch(err => {
          log.error('Preview cleanup failed', { stackId: stack.id, prNumber: req.body?.number, error: err.message });
        });
        return res.status(202).json({ status: 'preview_deleting', pullRequest: req.body?.number });
      }
      return res.status(200).json({ status: 'ignored', reason: 'unsupported_pull_request_action' });
    }

    // 4. Parse push payload
    const payload = parsePayload(provider, req.body);

    // 5. Branch filtering
    if (payload.branch !== stack.branch) {
      log.debug('Webhook ignored: branch mismatch', { stackId: stack.id, expected: stack.branch, received: payload.branch });
      return res.status(200).json({ status: 'ignored', reason: 'branch_mismatch' });
    }

    // 6. Deploy or notify
    if (stack.deploy_on_push) {
      try {
        const deploymentId = await gitService.triggerDeploy(stack.id, 'webhook');
        log.info('Webhook triggered deploy', { stackId: stack.id, commit: payload.commitHash?.substring(0, 7) });
        return res.status(202).json({ status: 'deploying', deploymentId, commitHash: payload.commitHash });
      } catch (err) {
        if (err.status === 409) return res.status(200).json({ status: 'already_deploying' });
        throw err;
      }
    } else {
      gitService._broadcast('git:update:available', {
        stack_id: stack.id, stack_name: stack.stack_name,
        commit_hash: payload.commitHash?.substring(0, 7),
      });
      return res.status(200).json({ status: 'update_available', commitHash: payload.commitHash });
    }

  } catch (err) {
    log.error('Webhook processing error', { code: err.code || 'WEBHOOK_PROCESSING_ERROR' });
    res.status(500).json({ error: 'Internal error' });
  }
});

// ─── Signature Validation ──────────────────────────────

function validateSignature(provider, rawBody, secret, headers) {
  try {
    switch (provider) {
      case 'github':
      case 'generic': {
        const sig = headers['x-hub-signature-256'] || headers['x-signature-256'];
        if (!sig) return false;
        const expected = 'sha256=' + hmacSign(rawBody, secret);
        return timingSafeCompare(sig, expected);
      }
      case 'gitlab': {
        const headerToken = headers['x-gitlab-token'];
        if (!headerToken) return false;
        return timingSafeCompare(headerToken, secret);
      }
      case 'gitea': {
        const sig = headers['x-gitea-signature'];
        if (!sig) return false;
        const expected = hmacSign(rawBody, secret);
        return timingSafeCompare(sig, expected);
      }
      case 'bitbucket': {
        const sig = headers['x-hub-signature'];
        if (!sig) return false;
        const expected = 'sha256=' + hmacSign(rawBody, secret);
        return timingSafeCompare(sig, expected);
      }
      default:
        // v8.7.37 SECURITY — fail closed. Pre-fix this returned true,
        // accepting any payload for an unrecognized provider. An admin
        // who set webhook_provider to an unsupported value (typo,
        // forward-compat assumption) silently disabled all signature
        // checks. Better to reject unknown providers explicitly; the
        // admin can fix the provider field rather than have insecure
        // webhook delivery succeed unnoticed.
        return false;
    }
  } catch {
    return false;
  }
}

function timingSafeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

// ─── Payload Parsing ───────────────────────────────────

function parsePayload(provider, body) {
  switch (provider) {
    case 'gitlab': return parseGitLab(body);
    case 'gitea': return parseGitea(body);
    case 'bitbucket': return parseBitbucket(body);
    default: return parseGitHub(body);
  }
}

function parseGitHub(body) {
  const ref = body.ref || '';
  const headCommit = body.head_commit || {};
  return {
    branch: ref.replace('refs/heads/', ''),
    commitHash: headCommit.id || body.after || '',
    commitMessage: (headCommit.message || '').split('\n')[0],
    commitAuthor: headCommit.author?.name || headCommit.author?.username || '',
    sender: body.sender?.login || '',
  };
}

function parseGitLab(body) {
  const ref = body.ref || '';
  const commits = body.commits || [];
  const headCommit = commits[commits.length - 1] || {};
  return {
    branch: ref.replace('refs/heads/', ''),
    commitHash: body.checkout_sha || body.after || headCommit.id || '',
    commitMessage: (headCommit.message || '').split('\n')[0],
    commitAuthor: headCommit.author?.name || body.user_name || '',
    sender: body.user_username || '',
  };
}

function parseGitea(body) {
  const ref = body.ref || '';
  const commits = body.commits || [];
  const headCommit = commits[commits.length - 1] || {};
  return {
    branch: ref.replace('refs/heads/', ''),
    commitHash: body.after || headCommit.id || '',
    commitMessage: (headCommit.message || '').split('\n')[0],
    commitAuthor: headCommit.author?.name || '',
    sender: body.sender?.login || '',
  };
}

function parseBitbucket(body) {
  const change = body.push?.changes?.[0] || {};
  const newTarget = change.new?.target || {};
  return {
    branch: change.new?.name || '',
    commitHash: newTarget.hash || '',
    commitMessage: (newTarget.message || '').split('\n')[0],
    commitAuthor: newTarget.author?.raw || '',
    sender: body.actor?.display_name || '',
  };
}

module.exports = router;
