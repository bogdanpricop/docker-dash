'use strict';

const { Router } = require('express');
const authService = require('../services/auth');
const auditService = require('../services/audit');
const emailService = require('../services/email');
const { requireAuth, requireRole, writeable } = require('../middleware/auth');
const { rateLimit } = require('../middleware/rateLimit');
const config = require('../config');
const { getClientIp } = require('../utils/helpers');
const { getDb } = require('../db');
const { sha256 } = require('../utils/crypto');
const resetTokens = require('../services/password-reset');
const bcrypt = require('bcrypt');
const log = require('../utils/logger')('auth');

const router = Router();

// Login
router.post('/login',
  rateLimit(config.rateLimit.loginMaxAttempts, config.rateLimit.loginWindowMs, 'auth-login'),
  async (req, res) => {
    try {
      const { username, password } = req.body;
      if (!username || !password) return res.status(400).json({ error: 'Username and password required' });

      const ip = getClientIp(req);
      const ua = req.headers['user-agent'];
      const result = await authService.login(username, password, ip, ua);

      if (result.error) {
        return res.status(result.locked ? 429 : 401).json({ error: result.error });
      }

      // MFA check: if user has TOTP enabled, return mfaRequired instead of session
      // IMPORTANT: do NOT set session cookie here — MFA is not yet verified
      if (result.mfaRequired) {
        auditService.log({ userId: result.user.id, username, action: 'login_mfa_pending', ip, userAgent: ua });
        return res.json({
          mfaRequired: true,
          mfaToken: result.mfaToken,
        });
      }

      // MFA not required — set session cookie and respond
      const isHttps = config.security.isStrict || config.session.secureCookie || req.secure || req.headers['x-forwarded-proto'] === 'https';
      res.cookie(config.session.cookieName, result.token, {
        httpOnly: true,
        secure: isHttps,
        sameSite: config.security.isStrict ? 'strict' : (isHttps ? 'strict' : 'lax'),
        maxAge: config.session.ttl,
        path: '/',
      });

      auditService.log({ userId: result.user.id, username, action: 'login', ip, userAgent: ua });

      const response = {
        user: result.user,
        setupRequired: result.setupRequired,
        mustChangePassword: result.user.mustChangePassword,
        defaultAdminActive: authService.hasDefaultAdminActive(),
      };

      // In strict security mode, do NOT include token in body (cookie-only)
      if (!config.security.disableTokenInBody) {
        response.token = result.token;
      }

      res.json(response);
    } catch (err) {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// ─── MFA Endpoints ──────────────────────────────────────────

// Verify TOTP code during login
router.post('/mfa/verify',
  rateLimit(config.rateLimit.loginMaxAttempts, config.rateLimit.loginWindowMs, 'auth-mfa-verify'),
  (req, res) => {
    try {
      const { mfaToken, code } = req.body;
      if (!mfaToken || !code) return res.status(400).json({ error: 'MFA token and code required' });

      const ip = getClientIp(req);
      const ua = req.headers['user-agent'];
      const result = authService.verifyMfa(mfaToken, code, ip, ua);

      if (result.error) return res.status(401).json({ error: result.error });

      // Set cookie
      const isHttps = config.security.isStrict || config.session.secureCookie || req.secure || req.headers['x-forwarded-proto'] === 'https';
      res.cookie(config.session.cookieName, result.token, {
        httpOnly: true,
        secure: isHttps,
        sameSite: config.security.isStrict ? 'strict' : (isHttps ? 'strict' : 'lax'),
        maxAge: config.session.ttl,
        path: '/',
      });

      auditService.log({ userId: result.user.id, username: result.user.username, action: 'mfa_verify', ip, userAgent: ua });

      const response = {
        user: result.user,
        setupRequired: result.setupRequired,
        mustChangePassword: result.user.mustChangePassword,
        defaultAdminActive: authService.hasDefaultAdminActive(),
      };

      if (!config.security.disableTokenInBody) {
        response.token = result.token;
      }

      res.json(response);
    } catch (err) {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Verify recovery code during login
router.post('/mfa/recovery',
  rateLimit(config.rateLimit.loginMaxAttempts, config.rateLimit.loginWindowMs, 'auth-mfa-recovery'),
  (req, res) => {
    try {
      const { mfaToken, recoveryCode } = req.body;
      if (!mfaToken || !recoveryCode) return res.status(400).json({ error: 'MFA token and recovery code required' });

      const ip = getClientIp(req);
      const ua = req.headers['user-agent'];
      const result = authService.verifyMfaRecovery(mfaToken, recoveryCode, ip, ua);

      if (result.error) return res.status(401).json({ error: result.error });

      const isHttps = config.security.isStrict || config.session.secureCookie || req.secure || req.headers['x-forwarded-proto'] === 'https';
      res.cookie(config.session.cookieName, result.token, {
        httpOnly: true,
        secure: isHttps,
        sameSite: config.security.isStrict ? 'strict' : (isHttps ? 'strict' : 'lax'),
        maxAge: config.session.ttl,
        path: '/',
      });

      auditService.log({ userId: result.user.id, username: result.user.username, action: 'mfa_recovery', ip, userAgent: ua,
        details: { method: 'recovery_code' } });

      const response = {
        user: result.user,
        setupRequired: result.setupRequired,
        mustChangePassword: result.user.mustChangePassword,
        defaultAdminActive: authService.hasDefaultAdminActive(),
      };

      if (!config.security.disableTokenInBody) {
        response.token = result.token;
      }

      res.json(response);
    } catch (err) {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Security (2026-12 audit L3): MFA enrollment must come from a signed-in
// session — a stolen write API key must not be able to (re)enroll MFA and
// lock the real user into an attacker-controlled factor. Matches passkeys.
function mfaSessionOnly(req, res, next) {
  if (req.user?.apiKey || req.user?.serviceToken) {
    return res.status(403).json({ error: 'A signed-in session is required to manage MFA (API keys cannot)' });
  }
  next();
}

// Setup MFA (generate secret, return otpauth URI)
router.post('/mfa/setup', requireAuth, mfaSessionOnly, writeable, (req, res) => {
  try {
    const result = authService.mfaSetup(req.user.id);
    if (result.error) return res.status(400).json({ error: result.error });
    auditService.log({ userId: req.user.id, username: req.user.username, action: 'mfa_setup', ip: getClientIp(req) });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Enable MFA (verify first code)
router.post('/mfa/enable', requireAuth, mfaSessionOnly, writeable, (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ error: 'TOTP code required' });

    const result = authService.mfaEnable(req.user.id, code);
    if (result.error) return res.status(400).json({ error: result.error });

    auditService.log({ userId: req.user.id, username: req.user.username, action: 'mfa_enable', ip: getClientIp(req) });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Disable MFA (requires password confirmation)
router.post('/mfa/disable', requireAuth, mfaSessionOnly, writeable, async (req, res) => {
  try {
    const { password } = req.body;
    if (!password) return res.status(400).json({ error: 'Password required to disable MFA' });

    const result = await authService.mfaDisable(req.user.id, password);
    if (result.error) return res.status(400).json({ error: result.error });

    auditService.log({ userId: req.user.id, username: req.user.username, action: 'mfa_disable', ip: getClientIp(req) });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Admin: force-disable MFA for any user
router.delete('/users/:id/mfa', requireAuth, requireRole('admin'), writeable, (req, res) => {
  try {
    const db = getDb();
    const user = db.prepare('SELECT id, username FROM users WHERE id = ?').get(parseInt(req.params.id));
    if (!user) return res.status(404).json({ error: 'User not found' });

    db.prepare('UPDATE users SET totp_enabled = 0, totp_secret = NULL, recovery_codes = NULL, mfa_enrolled_at = NULL WHERE id = ?')
      .run(user.id);

    auditService.log({ userId: req.user.id, username: req.user.username,
      action: 'mfa_disable_admin', targetType: 'user', targetId: String(user.id),
      details: { targetUsername: user.username }, ip: getClientIp(req) });

    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: 'Internal server error' }); }
});

// Logout
router.post('/logout', requireAuth, (req, res) => {
  authService.logout(req.authToken);
  res.clearCookie(config.session.cookieName);
  auditService.log({ userId: req.user.id, username: req.user.username, action: 'logout', ip: getClientIp(req) });
  res.json({ ok: true });
});

// Current user
router.get('/me', requireAuth, (req, res) => {
  res.json({
    user: req.user,
    setupRequired: !authService.isSetupComplete(),
    mustChangePassword: req.user.mustChangePassword,
    defaultAdminActive: authService.hasDefaultAdminActive(),
    mfaEnabled: !!req.user.totpEnabled,
  });
});

// Change password
router.post('/change-password', requireAuth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) return res.status(400).json({ error: 'Both passwords required' });
    const pwErr = authService.validatePassword(newPassword);
    if (pwErr) return res.status(400).json({ error: pwErr });

    const result = await authService.changePassword(req.user.id, currentPassword, newPassword);
    if (result.error) return res.status(400).json({ error: result.error });

    auditService.log({ userId: req.user.id, username: req.user.username, action: 'change_password', ip: getClientIp(req) });
    res.json({ ok: true, message: 'Password changed. Please log in again.' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Complete initial setup
router.post('/complete-setup', requireAuth, requireRole('admin'), writeable, (req, res) => {
  authService.completeSetup();
  auditService.log({ userId: req.user.id, username: req.user.username, action: 'complete_setup', ip: getClientIp(req) });
  res.json({ ok: true });
});

// Security status
router.get('/security-status', requireAuth, (req, res) => {
  res.json({
    setupComplete: authService.isSetupComplete(),
    defaultAdminActive: authService.hasDefaultAdminActive(),
    mustChangePassword: req.user.mustChangePassword,
  });
});

// ─── User Management (Admin only) ──────────────────────────

router.get('/users', requireAuth, requireRole('admin'), (req, res) => {
  res.json(authService.listUsers());
});

router.get('/users/:id', requireAuth, requireRole('admin'), (req, res) => {
  const user = authService.getUser(parseInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json(user);
});

router.post('/users', requireAuth, requireRole('admin'), writeable, async (req, res) => {
  try {
    const result = await authService.createUser(req.body);
    if (result.error) return res.status(400).json({ error: result.error });
    auditService.log({ userId: req.user.id, username: req.user.username, action: 'create_user',
      targetType: 'user', targetId: String(result.id), details: { username: req.body.username }, ip: getClientIp(req) });
    res.status(201).json(result);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/users/:id', requireAuth, requireRole('admin'), writeable, (req, res) => {
  try {
    const id = parseInt(req.params.id);
    authService.updateUser(id, req.body);
    auditService.log({ userId: req.user.id, username: req.user.username, action: 'update_user',
      targetType: 'user', targetId: String(id), ip: getClientIp(req) });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/users/:id/reset-password', requireAuth, requireRole('admin'), writeable, async (req, res) => {
  try {
    const { password } = req.body;
    const pwErr = authService.validatePassword(password);
    if (pwErr) return res.status(400).json({ error: pwErr });
    const result = await authService.resetPassword(parseInt(req.params.id), password);
    if (result.error) return res.status(400).json({ error: result.error });
    auditService.log({ userId: req.user.id, username: req.user.username, action: 'reset_password',
      targetType: 'user', targetId: req.params.id, ip: getClientIp(req) });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/users/:id', requireAuth, requireRole('admin'), writeable, (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (id === req.user.id) return res.status(400).json({ error: 'Cannot delete yourself' });
    authService.deleteUser(id);
    auditService.log({ userId: req.user.id, username: req.user.username, action: 'delete_user',
      targetType: 'user', targetId: String(id), ip: getClientIp(req) });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── Email: Send Password Reset ──────────────────────────
router.post('/users/:id/send-reset', requireAuth, requireRole('admin'), writeable, async (req, res) => {
  try {
    const db = getDb();
    const user = authService.getUser(parseInt(req.params.id));
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (user.auth_source !== 'local') return res.status(400).json({ error: 'Use the identity provider for account recovery' });
    if (!user.email) return res.status(400).json({ error: 'User has no email address' });

    const issued = resetTokens.issue(db, user.id, 'reset', 15 * 60 * 1000, user.email);
    const lang = req.body.lang || 'en';
    const resetUrl = issued.url;

    await emailService.sendPasswordReset({
      to: user.email,
      username: user.username,
      resetUrl,
      lang,
    }).catch(error => { resetTokens.revoke(db, issued.tokenHash); throw error; });

    auditService.log({ userId: req.user.id, username: req.user.username, action: 'send_password_reset',
      targetType: 'user', targetId: String(user.id), ip: getClientIp(req) });

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── Email: Send Invitation ──────────────────────────
router.post('/users/:id/send-invite', requireAuth, requireRole('admin'), writeable, async (req, res) => {
  try {
    const db = getDb();
    const user = authService.getUser(parseInt(req.params.id));
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (user.auth_source !== 'local') return res.status(400).json({ error: 'Use the identity provider for account invitations' });
    if (!user.email) return res.status(400).json({ error: 'User has no email address' });

    const issued = resetTokens.issue(db, user.id, 'invite', 1440 * 60 * 1000, user.email);
    const lang = req.body.lang || 'en';
    const inviteUrl = issued.url;

    await emailService.sendInvitation({
      to: user.email,
      username: user.username,
      inviteUrl,
      invitedBy: req.user.username,
      lang,
    }).catch(error => { resetTokens.revoke(db, issued.tokenHash); throw error; });

    auditService.log({ userId: req.user.id, username: req.user.username, action: 'send_invitation',
      targetType: 'user', targetId: String(user.id), ip: getClientIp(req) });

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── Public: Request Password Reset (self-service) ──────────
// Account lookup and SMTP begin only after the identical response is flushed.
router.post('/request-password-reset',
  rateLimit(5, 15 * 60 * 1000, 'auth-request-reset'),
  (req, res) => {
    const { email, lang } = req.body || {};
    const ip = getClientIp(req);
    res.once('finish', () => {
      require('../services/password-reset-delivery').enqueue({ email, lang, ip });
    });
    res.json({ ok: true, message: 'If an account exists with that email, a reset link has been sent.' });
  }
);

// ─── Public: Validate Reset Token ──────────────────────────
router.post('/validate-reset-token',
  rateLimit(config.rateLimit.loginMaxAttempts, config.rateLimit.loginWindowMs, 'auth-validate-reset'),
  async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'Token required' });

    const db = getDb();
    const row = resetTokens.find(db, token);

    if (!row) return res.status(400).json({ error: 'Invalid or expired token', valid: false });

    res.json({ valid: true, username: row.username, type: row.type });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── Public: Reset Password with Token ──────────────────────
router.post('/reset-password-token',
  rateLimit(config.rateLimit.loginMaxAttempts, config.rateLimit.loginWindowMs, 'auth-reset-password'),
  async (req, res) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) return res.status(400).json({ error: 'Token and password required' });
    const pwErr = authService.validatePassword(newPassword);
    if (pwErr) return res.status(400).json({ error: pwErr });

    const db = getDb();
    if (!resetTokens.find(db, token)) return res.status(400).json({ error: 'Invalid or expired token' });
    const hash = await bcrypt.hash(newPassword, config.security.bcryptRounds);
    const row = resetTokens.consume(db, token, hash, current => auditService.log({
      userId: current.uid, username: current.username, action: 'password_reset_via_token', ip: getClientIp(req),
    }));
    if (!row) return res.status(400).json({ error: 'Invalid or expired token' });

    res.json({ ok: true, username: row.username });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── OIDC / OAuth Flow ────────────────────────────────────

const crypto = require('crypto');
const { fetchJson: _oidcFetch, endpoint: _oidcEndpoint } = require('../utils/oidc-http');

// ─── OIDC JWT Signature Verification (FIX #11) ──────────────────────────────

/** JWKS cache: { jwks, fetchedAt } per issuer */
const _jwksCache = new Map();
const JWKS_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

/** Fetch JWKS from issuer and cache for 1 hour */
// v8.7.9 — Discovery cache (was missing; live-fetched on every login).
const _discoCache = new Map();
const DISCO_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

// v8.7.9 — Force-refresh throttle for JWKS rotation handling. Prevents an
// attacker from DoS-ing the IdP by sending tokens with random kids.
const _jwksLastForcedRefresh = new Map();
const JWKS_FORCE_REFRESH_COOLDOWN_MS = 60 * 1000; // 1 minute per issuer

// v8.7.9 — Injectable fetcher so the cache layer is unit-testable without
// touching the network. Production uses _oidcFetch; tests assign a stub.
let _oidcFetchOverride = null;
function __fetch(url, opts) {
  return (_oidcFetchOverride || _oidcFetch)(url, opts);
}

const _discoveryPending = new Map(), _jwksPending = new Map();
function _singleFlight(pending, issuer, load) {
  if (pending.has(issuer)) return pending.get(issuer);
  const promise = Promise.resolve().then(load).finally(() => {
    if (pending.get(issuer) === promise) pending.delete(issuer);
  });
  pending.set(issuer, promise); return promise;
}
function _getDiscovery(issuer, options) {
  return _singleFlight(_discoveryPending, issuer, () => _loadDiscovery(issuer, options));
}
function _getJwks(issuer, options) {
  return _singleFlight(_jwksPending, issuer, () => _loadJwks(issuer, options));
}

async function _loadDiscovery(issuer, { force = false } = {}) {
  if (!force) {
    const cached = _discoCache.get(issuer);
    if (cached && (Date.now() - cached.fetchedAt) < DISCO_CACHE_TTL_MS) return cached.body;
  }
  const res = await __fetch(`${issuer}/.well-known/openid-configuration`);
  const body = res.body;
  if (res.status !== 200 || !body || typeof body !== 'object' || Array.isArray(body) || body.issuer !== issuer) throw new Error('Invalid OIDC discovery response');
  if (_oidcEndpoint(issuer).search) throw new Error('Invalid OIDC issuer');
  for (const key of ['authorization_endpoint','token_endpoint','jwks_uri']) _oidcEndpoint(body[key]);
  if (body.userinfo_endpoint !== undefined) _oidcEndpoint(body.userinfo_endpoint);
  _discoCache.set(issuer, { body: res.body, fetchedAt: Date.now() });
  return res.body;
}

async function _loadJwks(issuer, { force = false } = {}) {
  if (!force) {
    const cached = _jwksCache.get(issuer);
    if (cached && (Date.now() - cached.fetchedAt) < JWKS_CACHE_TTL_MS) return cached.jwks;
  } else {
    // Throttle force-refreshes (DoS protection: attacker-controlled tokens
    // with random kids must NOT be able to hammer the IdP). During cooldown
    // we return the stale cache; the caller's kid-find then fails and the
    // verify throws, without touching the network.
    const lastForced = _jwksLastForcedRefresh.get(issuer) || 0;
    if (Date.now() - lastForced < JWKS_FORCE_REFRESH_COOLDOWN_MS) {
      const cached = _jwksCache.get(issuer);
      if (cached) return cached.jwks;
    }
    _jwksLastForcedRefresh.set(issuer, Date.now());
  }
  const disco = await _getDiscovery(issuer);
  if (!disco.jwks_uri) throw new Error('OIDC discovery missing jwks_uri');
  const jwksRes = await __fetch(disco.jwks_uri);
  if (jwksRes.status !== 200 || !Array.isArray(jwksRes.body?.keys) || !jwksRes.body.keys.length || jwksRes.body.keys.length > 100
    || !jwksRes.body.keys.every(key => key && typeof key === 'object' && !Array.isArray(key))) throw new Error('Invalid JWKS response');
  _jwksCache.set(issuer, { jwks: jwksRes.body.keys, fetchedAt: Date.now() });
  return jwksRes.body.keys;
}

/**
 * Verify an OIDC ID token (RS256 only) against the issuer's JWKS.
 * Checks: signature, exp, nbf, iss, aud.
 * Returns the verified payload or throws with a descriptive message.
 */
async function _verifyIdToken(idToken, issuer, clientId, expectedNonce) {
  if (typeof idToken !== 'string' || idToken.length > 65536) throw new Error('Invalid ID token');
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('Malformed JWT: expected 3 parts');

  let header, payload;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    throw new Error('Malformed JWT: failed to parse header/payload');
  }

  if (header.alg !== 'RS256') {
    throw new Error(`Unsupported JWT algorithm: ${header.alg} (only RS256 is supported)`);
  }

  // Find the matching JWK by kid. v8.7.9: on miss, force-refresh ONCE
  // (event-based cache invalidation for IdP key rotation). The cooldown in
  // _getJwks prevents attacker-driven DoS via tokens with random kids.
  //
  // The single-key fallback applies ONLY when the token itself has no kid
  // (rare, but valid OIDC) — NOT as a generic "if there's only one cached
  // key, use it regardless of kid mismatch", which would mask key-rotation
  // by silently picking the stale single cached key.
  let jwks = await _getJwks(issuer);
  let jwk = jwks.find(k => k.kid === header.kid);
  if (!jwk && !header.kid && jwks.length === 1) jwk = jwks[0];
  if (!jwk) {
    jwks = await _getJwks(issuer, { force: true });
    jwk = jwks.find(k => k.kid === header.kid);
    if (!jwk && !header.kid && jwks.length === 1) jwk = jwks[0];
    if (!jwk) throw new Error(`JWT verification failed: no matching JWK for kid=${header.kid} (refresh attempted)`);
    log.info('OIDC JWKS force-refresh succeeded (likely IdP key rotation)', { issuer, kid: header.kid });
  }
  if (jwk.kty !== 'RSA') throw new Error(`Unsupported JWK key type: ${jwk.kty}`);

  // Build public key from JWK
  let publicKey;
  try {
    publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  } catch (err) {
    throw new Error(`Failed to import JWK public key: ${err.message}`);
  }

  // Verify signature: RS256 = RSASSA-PKCS1-v1_5 + SHA256
  const signedPart = `${parts[0]}.${parts[1]}`;
  const signature = Buffer.from(parts[2], 'base64url');
  const valid = crypto.verify('SHA256', Buffer.from(signedPart), publicKey, signature);
  if (!valid) throw new Error('JWT signature verification failed');

  // Verify claims
  const now = Math.floor(Date.now() / 1000);

  if (!Number.isFinite(payload.exp) || now >= payload.exp) {
    throw new Error(`JWT expired at ${payload.exp}, now=${now}`);
  }

  if (payload.nbf !== undefined && (!Number.isFinite(payload.nbf) || now < payload.nbf)) {
    throw new Error(`JWT not yet valid (nbf=${payload.nbf}, now=${now})`);
  }

  if (payload.iss !== issuer) {
    throw new Error(`JWT issuer mismatch: expected "${issuer}", got "${payload.iss}"`);
  }

  const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audList.includes(clientId)) {
    throw new Error(`JWT audience mismatch: "${clientId}" not in [${audList.join(', ')}]`);
  }

  if ((audList.length > 1 && payload.azp !== clientId) || (payload.azp !== undefined && payload.azp !== clientId)) {
    throw new Error('JWT authorized party mismatch');
  }
  if (!Number.isFinite(payload.iat) || payload.iat > now + 60 || typeof payload.sub !== 'string' || !payload.sub) {
    throw new Error('JWT missing or invalid identity claims');
  }
  if (typeof expectedNonce !== 'string' || payload.nonce !== expectedNonce) throw new Error('JWT nonce mismatch');

  return payload;
}

/**
 * v8.7.6 — Resolve a docker-dash role from OIDC ID-token claims using the
 * group-mapping config. Returns 'admin' / 'operator' / 'viewer' (highest
 * privilege wins when a user is in groups for multiple roles), or `null` if
 * no group lists are configured OR the user is in none of them. Pure
 * function — fully unit-testable.
 */
function _resolveRoleFromGroups(claims, oidcCfg) {
  if (!oidcCfg) return null;
  const hasAnyList = (oidcCfg.adminGroups?.length || 0)
    + (oidcCfg.operatorGroups?.length || 0)
    + (oidcCfg.viewerGroups?.length || 0) > 0;
  if (!hasAnyList) return null; // group mapping disabled — caller falls back
  if (!_hasUsableGroupsClaim(claims, oidcCfg)) return null;

  const claimName = oidcCfg.groupClaim || 'groups';
  let raw = claims && claims[claimName];
  if (!Array.isArray(raw)) raw = [raw];
  const userGroups = new Set(raw.map(g => g.toLowerCase()));

  const has = (list) => (list || []).some(g => userGroups.has(String(g).toLowerCase()));
  if (has(oidcCfg.adminGroups)) return 'admin';
  if (has(oidcCfg.operatorGroups)) return 'operator';
  if (has(oidcCfg.viewerGroups)) return 'viewer';
  return null; // configured but no match → caller can fall back to defaultRole
}

/**
 * A complete groups assertion is a bounded array of non-empty strings (the
 * empty array explicitly means no groups), or one non-empty string. Missing,
 * malformed and distributed/overage claims cannot authorize a mapped login.
 */
function _hasUsableGroupsClaim(claims, oidcCfg) {
  if (!claims || !oidcCfg) return false;
  const claimName = oidcCfg.groupClaim || 'groups';

  const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  if (!owns(claims, claimName)) return false;
  if ((claims._claim_names && owns(claims._claim_names, claimName)) || (claimName === 'groups' && claims.hasgroups === true)) return false;

  const raw = claims[claimName];
  const valid = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 512 && !/[\x00-\x1f\x7f]/.test(value);
  if (Array.isArray(raw)) return raw.length <= 10000 && raw.every(valid);
  if (typeof raw === 'string') return valid(raw);
  return false;
}

// OIDC: Check if enabled
router.get('/oidc/enabled', (req, res) => {
  res.json({ enabled: config.oidc?.enabled || false });
});

// The browser holds the random PKCE verifier in an HttpOnly cookie. Separate
// domain-separated HMACs bind state and nonce to this browser and configuration;
// neither value exposes the verifier. Only state is stored server-side, where
// its expiring row gives callbacks atomic single-use semantics.
function _oidcFlow(req, verifier) {
  const secure = !!(config.security.isStrict || config.session.secureCookie || req.secure);
  const redirectUri = config.oidc.redirectUri || `${config.app.publicUrl || config.app.baseUrl}/api/auth/oidc/callback`;
  const issuer = config.oidc.issuerUrl.replace(/\/$/, '');
  const context = JSON.stringify([issuer, config.oidc.clientId, redirectUri]);
  const derive = label => crypto.createHmac('sha256', verifier).update(label + ':' + context).digest('hex');
  return {
    issuer, redirectUri, state: derive('state'), nonce: derive('nonce'),
    cookieName: secure ? '__Host-dd_oidc_flow' : 'dd_oidc_flow',
    cookieOptions: { httpOnly: true, secure, sameSite: 'lax', path: '/' },
  };
}

// OIDC: Initiate login — redirect to provider
router.get('/oidc/login', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    if (!config.oidc?.enabled) return res.status(400).json({ error: 'OIDC is not enabled' });

    const issuer = config.oidc.issuerUrl.replace(/\/$/, '');
    const disco = await _getDiscovery(issuer); // v8.7.9 — cached
    if (!disco.authorization_endpoint) {
      return res.status(500).json({ error: 'Failed to discover OIDC endpoints' });
    }

    const verifier = crypto.randomBytes(32).toString('base64url');
    const flow = _oidcFlow(req, verifier);
    const state = flow.state;

    // Store state in a short-lived DB entry (5 min TTL)
    const db = getDb();
    try {
      db.exec(`CREATE TABLE IF NOT EXISTS oidc_states (
        state TEXT PRIMARY KEY,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        expires_at TEXT NOT NULL
      )`);
    } catch { /* table may already exist */ }
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    db.prepare("DELETE FROM oidc_states WHERE COALESCE(julianday(expires_at), 0) <= julianday('now')").run();
    db.prepare('INSERT INTO oidc_states (state, expires_at) VALUES (?, ?)').run(state, expiresAt);

    const redirectUri = config.oidc.redirectUri || `${config.app.publicUrl || config.app.baseUrl}/api/auth/oidc/callback`;
    // If group-mapping is configured, ask the IdP to emit the groups claim
    // (Entra ID honors this when "groupMembershipClaims" is set on the app
    // registration; other IdPs respect the openid-scope contract).
    const groupMappingOn = (config.oidc.adminGroups?.length || 0)
      + (config.oidc.operatorGroups?.length || 0)
      + (config.oidc.viewerGroups?.length || 0) > 0;
    const scope = groupMappingOn ? 'openid profile email groups' : 'openid profile email';
    const params = new URLSearchParams({
      client_id: config.oidc.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope,
      state,
      nonce: flow.nonce,
      code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    });

    const authUrl = new URL(disco.authorization_endpoint);
    if (authUrl.protocol !== 'https:' || authUrl.username || authUrl.password) throw new Error('Invalid authorization endpoint');
    for (const [key, value] of params) authUrl.searchParams.set(key, value);
    res.cookie(flow.cookieName, verifier, { ...flow.cookieOptions, maxAge: 5 * 60 * 1000 });
    res.json({ url: authUrl.toString() });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// OIDC: Callback — exchange code for tokens
router.get('/oidc/callback', async (req, res) => {
  try {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    if (!config.oidc?.enabled) return res.status(400).send('OIDC is not enabled');

    const { code, state, error: authError } = req.query;
    const secure = !!(config.security.isStrict || config.session.secureCookie || req.secure);
    const verifier = req.cookies?.[secure ? '__Host-dd_oidc_flow' : 'dd_oidc_flow'];
    if (typeof state !== 'string' || !/^[a-f0-9]{64}$/.test(state) || typeof verifier !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(verifier)) {
      return res.status(400).send('Invalid or expired state parameter');
    }
    const flow = _oidcFlow(req, verifier);
    if (!crypto.timingSafeEqual(Buffer.from(state), Buffer.from(flow.state))) return res.status(400).send('Invalid or expired state parameter');
    if (authError === undefined && (typeof code !== 'string' || !code || code.length > 8192)) return res.status(400).send('Missing or invalid code parameter');

    // Validate state
    const db = getDb();
    const stateRow = db.prepare("DELETE FROM oidc_states WHERE state = ? AND julianday(expires_at) > julianday('now') RETURNING state").get(state);
    if (!stateRow) return res.status(400).send('Invalid or expired state parameter');
    res.clearCookie(flow.cookieName, flow.cookieOptions);
    if (authError !== undefined) return res.status(400).send('OIDC authorization failed');

    // Discover endpoints
    const issuer = config.oidc.issuerUrl.replace(/\/$/, '');
    const disco = await _getDiscovery(issuer); // v8.7.9 — cached
    if (!disco.token_endpoint) return res.status(500).send('OIDC discovery failed');

    const redirectUri = config.oidc.redirectUri || `${config.app.publicUrl || config.app.baseUrl}/api/auth/oidc/callback`;

    // Exchange code for tokens
    const tokenBody = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: config.oidc.clientId,
      client_secret: config.oidc.clientSecret,
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }).toString();

    const tokenRes = await __fetch(disco.token_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody,
    });

    if (tokenRes.status !== 200 || !tokenRes.body?.access_token) {
      return res.status(401).send('OIDC token exchange failed');
    }

    // Never bypass ID-token/nonce verification through a userinfo fallback.
    let userInfo;
    try {
      userInfo = await _verifyIdToken(tokenRes.body.id_token, issuer, config.oidc.clientId, flow.nonce);
    } catch {
      log.warn('OIDC id_token verification failed');
      return res.status(401).send('OIDC identity verification failed');
    }

    if (!userInfo.email && disco.userinfo_endpoint) {
      const uiRes = await __fetch(disco.userinfo_endpoint, {
        headers: { 'Authorization': `Bearer ${tokenRes.body.access_token}` },
      });
      if (uiRes.status === 200 && uiRes.body) {
        if (uiRes.body.sub !== userInfo.sub) return res.status(401).send('OIDC identity verification failed');
        // Only enrich missing profile fields. Roles and identity claims come
        // from the verified ID token, never from a second user's response.
        for (const key of ['email', 'name', 'given_name', 'preferred_username']) {
          if (!userInfo[key] && typeof uiRes.body[key] === 'string') userInfo[key] = uiRes.body[key];
        }
      }
    }

    if (!userInfo || (!userInfo.email && !userInfo.preferred_username && !userInfo.sub)) {
      return res.status(401).send('Could not determine user identity from OIDC provider');
    }

    // Determine username and email
    const email = typeof userInfo.email === 'string' ? userInfo.email : '';
    const username = typeof userInfo.preferred_username === 'string' && userInfo.preferred_username
      ? userInfo.preferred_username : email.split('@')[0] || userInfo.sub;
    const displayName = [userInfo.name, userInfo.given_name, username].find(value => typeof value === 'string' && value);

    // A mapped login requires a complete group assertion. An empty list is
    // authoritative; absence or overage must not preserve usable privileges.
    const mappedRole = _resolveRoleFromGroups(userInfo, config.oidc);
    const groupMappingOn = (config.oidc.adminGroups?.length || 0)
      + (config.oidc.operatorGroups?.length || 0)
      + (config.oidc.viewerGroups?.length || 0) > 0;
    const groupsClaimUsable = _hasUsableGroupsClaim(userInfo, config.oidc);
    const assignedRole = mappedRole || (config.oidc.defaultRole || 'viewer');

    const ip = getClientIp(req);
    const ua = req.headers['user-agent'];
    const updateRole = groupMappingOn && groupsClaimUsable;
    if (groupMappingOn && !groupsClaimUsable) {
      authService.revokeOidcCredentials(userInfo.iss,userInfo.sub,'oidc_authorization_denied',ip,ua);
      log.warn('OIDC authorization refused: groups claim missing, invalid or incomplete');
      return res.status(403).send('OIDC group authorization is unavailable');
    }
    // Resolve the current role under the same write lock as revocation. A
    // savepoint contains new grants: failure rolls them back while the outer
    // transaction still commits revocation, without a gap for another writer.
    let authorizationError;
    const session = db.transaction(() => {
      const existing = updateRole ? db.prepare("SELECT id,username,role FROM users WHERE auth_source='oidc' AND external_source='oidc' AND external_issuer=? AND external_subject=?")
        .get(userInfo.iss,userInfo.sub) : null;
      const changed = existing && existing.role !== assignedRole;
      if (changed) authService._revokeUserCredentials(db,existing.id);
      try {
        if (changed) auditService.log({ userId:existing.id, username:existing.username, action:'oidc_authorization_changed',
          targetType:'user', targetId:String(existing.id), ip, userAgent:ua });
        return db.transaction(() => {
          const user = authService.findOrCreateSsoUser(username, assignedRole, email, {
            updateRole, emailVerified:userInfo.email_verified === true,
            identity:{ source:'oidc', issuer:userInfo.iss, subject:userInfo.sub },
          });
          if (!user) return null;
          if (displayName && displayName !== user.username) {
            db.prepare('UPDATE users SET display_name=? WHERE id=? AND (display_name IS NULL OR display_name=username)')
              .run(displayName,user.id);
          }
          const created = authService._createSession(user,ip,ua);
          auditService.log({ userId:user.id, username:user.username, action:'oidc_login', ip, userAgent:ua });
          return created;
        }).immediate();
      } catch (error) {
        authorizationError = error;
        return null;
      }
    }).immediate();
    if (authorizationError) throw authorizationError;
    if (!session) return res.status(403).send('External account is unavailable');

    // Set session cookie and redirect to app
    const isHttps = secure;
    res.cookie(config.session.cookieName, session.token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: config.security.isStrict ? 'strict' : (isHttps ? 'strict' : 'lax'),
      maxAge: config.session.ttl,
      path: '/',
    });

    // Redirect to app root
    res.redirect('/');
  } catch (err) {
    res.status(500).send('OIDC callback failed');
  }
});

// ─── Session Management (Admin only) ─────────────────────────────────────────

router.get('/sessions', requireAuth, requireRole('admin'), (req, res) => {
  try {
    const db = getDb();
    const sessions = db.prepare(`
      SELECT s.id, s.user_id, u.username, s.token_hash, s.created_at, s.ip, s.user_agent
      FROM sessions s
      LEFT JOIN users u ON s.user_id = u.id
      WHERE s.is_valid = 1 AND julianday(s.expires_at) > julianday('now')
      ORDER BY s.created_at DESC
    `).all();

    const currentTokenHash = sha256(req.authToken);
    res.json(sessions.map(s => ({
      id: s.id,
      userId: s.user_id,
      username: s.username || 'unknown',
      createdAt: s.created_at,
      lastActive: s.created_at,
      ip: s.ip,
      userAgent: s.user_agent,
      isCurrent: s.token_hash === currentTokenHash,
    })));
  } catch (err) {
    // Sessions table may not exist or have different schema
    res.json([]);
  }
});

router.delete('/sessions/:id', requireAuth, requireRole('admin'), writeable, (req, res) => {
  try {
    const db = getDb();
    db.prepare('UPDATE sessions SET is_valid = 0 WHERE id = ?').run(parseInt(req.params.id));
    auditService.log({
      userId: req.user.id, username: req.user.username,
      action: 'session_terminate', targetType: 'session', targetId: String(req.params.id),
      ip: getClientIp(req),
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── LDAP Configuration ──────────────────────────────────────────────────────

const ldapService = require('../services/ldap');

// GET /api/auth/ldap — get current LDAP config (password redacted)
router.get('/ldap', requireAuth, requireRole('admin'), (req, res) => {
  const cfg = ldapService.getConfig();
  if (!cfg) return res.json({ configured: false });
  const safe = { ...cfg, bindPassword: cfg.bindPassword ? '••••••••' : '', caCert: undefined, caCertPresent: !!cfg.caCert };
  res.json({ configured: true, ...safe });
});

// PUT /api/auth/ldap — save LDAP config
router.put('/ldap', requireAuth, requireRole('admin'), writeable, (req, res) => {
  try {
    const { host, port, tls, tlsSkipVerify, caCert, bindDn, bindPassword, baseDn,
            userFilter, uidAttr, requiredGroup, defaultRole, enabled } = req.body;
    if (!host || !bindDn || !baseDn) {
      return res.status(400).json({ error: 'host, bindDn and baseDn are required' });
    }
    const existing = ldapService.getConfig();
    // Keep old password if not changed
    const finalPassword = (bindPassword && bindPassword !== '••••••••')
      ? bindPassword
      : (existing?.bindPassword || '');
    if (!finalPassword) return res.status(400).json({ error: 'LDAP service bind password is required' });
    ldapService.saveConfig({
      host, port: port === undefined || port === '' ? (tls ? 636 : 389) : port,
      tls: tls === undefined ? false : tls, tlsSkipVerify: tlsSkipVerify === undefined ? false : tlsSkipVerify,
      caCert: caCert === null ? null : (caCert || existing?.caCert || null),
      bindDn, bindPassword: finalPassword,
      baseDn, userFilter: userFilter || '',
      uidAttr: uidAttr || 'uid',
      requiredGroup: requiredGroup || '',
      defaultRole: defaultRole || 'viewer',
      enabled: enabled !== false,
    });
    auditService.log({
      userId: req.user.id, username: req.user.username,
      action: 'ldap_config_saved', targetType: 'settings', targetId: host,
      ip: getClientIp(req),
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.status === 400 ? err.message : 'Internal server error' });
  }
});

// DELETE /api/auth/ldap — remove LDAP config
router.delete('/ldap', requireAuth, requireRole('admin'), writeable, (req, res) => {
  ldapService.deleteConfig();
  auditService.log({
    userId: req.user.id, username: req.user.username,
    action: 'ldap_config_deleted', targetType: 'settings', targetId: 'ldap',
    ip: getClientIp(req),
  });
  res.json({ ok: true });
});

// POST /api/auth/ldap/test — test LDAP connection with provided config
router.post('/ldap/test', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { host, port, tls, tlsSkipVerify, caCert, bindDn, bindPassword, baseDn, userFilter, uidAttr } = req.body;
    const existing = ldapService.getConfig();
    const usingStoredPassword = !bindPassword || bindPassword === '••••••••';
    // Security (2026-12 audit M6): the stored bind password may only be sent
    // to the LDAP endpoint it was saved for. Testing a DIFFERENT host/port/DN
    // with the stored secret would exfiltrate it to an arbitrary server —
    // require the caller to type the password in that case.
    if (usingStoredPassword && existing) {
      const samePort = String(port ?? '') === '' || String(port) === String(existing.port ?? '');
      const sameTarget = host === existing.host && samePort && bindDn === existing.bindDn;
      if (!sameTarget) {
        return res.status(400).json({ error: 'The stored bind password can only be tested against the saved LDAP host/port/bindDn. Enter the password explicitly to test a different target.' });
      }
    }
    const finalPassword = usingStoredPassword ? existing?.bindPassword : bindPassword;
    if (!host || !bindDn || !finalPassword || !baseDn) {
      return res.status(400).json({ error: 'host, bindDn, bindPassword and baseDn are required' });
    }
    const result = await ldapService.testConnection({
      host, port: port === undefined || port === '' ? (tls ? 636 : 389) : port,
      tls: tls === undefined ? false : tls, tlsSkipVerify: tlsSkipVerify === undefined ? false : tlsSkipVerify,
      caCert: caCert === null ? null : (caCert || existing?.caCert || null),
      bindDn, bindPassword: finalPassword, baseDn, userFilter, uidAttr,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/auth/ldap/users — list users from LDAP directory (preview)
router.get('/ldap/users', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const cfg = ldapService.getConfig();
    if (!cfg) return res.status(404).json({ error: 'LDAP not configured' });
    const users = await ldapService.listUsers(cfg, 100);
    res.json({ users, total: users.length });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
// v8.7.6 — exposed for unit tests of the pure group→role resolver.
module.exports._resolveRoleFromGroups = _resolveRoleFromGroups;
// v8.7.8 (security fix) — pure helper that distinguishes "IdP returned no
// groups" from "user is in no relevant group" — the demotion guard.
module.exports._hasUsableGroupsClaim = _hasUsableGroupsClaim;
// v8.7.9 — cache layer + injectable fetcher for OIDC discovery/JWKS tests.
module.exports._oidcCacheInternals = {
  getDiscovery: _getDiscovery,
  getJwks: _getJwks,
  verifyIdToken: _verifyIdToken,
  setFetcher(fn) { _oidcFetchOverride = fn; },
  resetFetcher() { _oidcFetchOverride = null; },
  clear() { _discoCache.clear(); _jwksCache.clear(); _jwksLastForcedRefresh.clear(); _discoveryPending.clear(); _jwksPending.clear(); },
  cooldownMs: JWKS_FORCE_REFRESH_COOLDOWN_MS,
};
