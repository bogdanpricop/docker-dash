'use strict';

// Fleet-wide image update detection: compares, per host, the digest of each
// in-use image reference against the registry's current digest. Read-only
// towards Docker (list/inspect/distribution); results land in
// image_update_status. Scheduling and the enabled switch live in the cron job.

const { getDb } = require('../db');
const settings = require('./settings');
const log = require('../utils/logger')('image-update-check');
const { imageReference } = require('../utils/container-config');
const { tag: validTag } = require('../utils/registry-reference');

const IGNORE_LABEL = 'com.docker-dash.update.ignore';
const SHA_REF = /^sha256:[a-f0-9]{64}$/;
const DIGEST = /^sha256:[a-f0-9]{64}$/;
const STATUSES = ['up_to_date', 'update_available', 'unknown', 'error'];
const CONCURRENCY = 3;
const RETRY_DELAY_MS = 2000;
// Mutable on purpose: tests shrink these instead of waiting real seconds.
const TIMEOUTS = { inspectMs: 10000, distributionMs: 20000 };
const AUTHORITY = /^[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?(?::\d{1,5})?$/;
const COMPONENT = /^[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*$/;

let _running = false;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Split "registry/repo:tag[@sha256:...]" into a strictly validated repo + tag.
 * References come from container labels (attacker-influenceable) and end up in
 * an unencoded daemon URL path, so anything outside the Docker grammar is null.
 * @returns {{repo:string, tag:string, canonical:string}|null}
 */
function parseReference(ref) {
  if (typeof ref !== 'string' || !ref || ref.length > 300 || /\s/.test(ref)) return null;
  if (/\.\.|[%?#`]/.test(ref)) return null;
  const parts = ref.split('@');
  if (parts.length > 2) return null;
  if (parts.length === 2 && !DIGEST.test(parts[1])) return null;
  const noDigest = parts[0];
  const slash = noDigest.lastIndexOf('/');
  const colon = noDigest.lastIndexOf(':');
  const hasTag = colon > slash;
  const repo = hasTag ? noDigest.slice(0, colon) : noDigest;
  const tag = hasTag ? noDigest.slice(colon + 1) : 'latest';
  if (!repo || repo.length > 255 || !validTag(tag)) return null;
  const segments = repo.split('/');
  let paths = segments;
  if (segments.length > 1 && (/[.:]/.test(segments[0]) || segments[0] === 'localhost')) {
    if (!AUTHORITY.test(segments[0])) return null;
    paths = segments.slice(1);
  }
  if (!paths.length || !paths.every(p => COMPONENT.test(p))) return null;
  return { repo, tag, canonical: repo + ':' + tag };
}

function registryAuthority(repo) {
  const first = repo.split('/')[0];
  return repo.includes('/') && (/[.:]/.test(first) || first === 'localhost') ? first : 'docker.io';
}

// Docker stores RepoDigests for Hub images without the docker.io/library prefix.
function shortRepo(repo) {
  return repo.replace(/^(docker\.io|index\.docker\.io|registry-1\.docker\.io)\//, '').replace(/^library\//, '');
}

function readIgnoreList() {
  try {
    const parsed = JSON.parse(settings.get('image_update_ignore_list', '[]'));
    return new Set(Array.isArray(parsed) ? parsed.filter(v => typeof v === 'string') : []);
  } catch { return new Set(); }
}

function shortError(err) {
  return String((err && err.message) || err || 'unknown error').split('\n')[0].slice(0, 300);
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(label + ' timed out')), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function mapPool(items, limit, fn) {
  let next = 0;
  const worker = async () => { while (next < items.length) await fn(items[next++]); };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

async function fetchRemote(docker, ref, auth) {
  const opts = auth ? { authconfig: auth } : {};
  const call = () => withTimeout(docker.getImage(ref).distribution(opts), TIMEOUTS.distributionMs, 'registry lookup');
  try {
    return await call();
  } catch (err) {
    if (err && err.statusCode === 429) {
      await sleep(RETRY_DELAY_MS);
      return call(); // one retry only
    }
    throw err;
  }
}

/**
 * Resolve one reference to { status, local, remote, error }. Never throws.
 * Compares the digests of the images the containers actually RUN (by image id)
 * against the registry, not whatever the tag currently points at locally.
 * @param {object} docker
 * @param {{repo:string, tag:string, canonical:string}} parsed
 * @param {Set<string>} imageIds image ids of the containers using this reference
 * @param {(id:string)=>Promise<object>} inspectImage per-run cached inspect
 */
async function evaluate(docker, parsed, imageIds, inspectImage) {
  try {
    const wanted = shortRepo(parsed.repo);
    const locals = [];
    for (const id of imageIds) {
      const img = await inspectImage(id);
      for (const d of (img && img.RepoDigests) || []) {
        const [repoPart, digest] = d.split('@');
        if (shortRepo(repoPart) === wanted && DIGEST.test(digest || '') && !locals.includes(digest)) locals.push(digest);
      }
    }
    if (!locals.length) return { status: 'unknown', local: null, remote: null, error: null }; // local build
    let auth = null;
    try { auth = require('./registry').getAuthForImage(parsed.canonical); } catch (err) { log.debug('registry auth lookup failed', err.message); }
    let remote;
    try {
      const dist = await fetchRemote(docker, parsed.canonical, auth);
      remote = dist && dist.Descriptor && dist.Descriptor.digest;
    } catch (err) {
      const noCreds = !auth && [401, 403].includes(err && err.statusCode);
      return { status: 'error', local: locals[0], remote: null,
        error: noCreds ? `no credentials for registry ${registryAuthority(parsed.repo)}` : shortError(err) };
    }
    if (!DIGEST.test(remote || '')) return { status: 'error', local: locals[0], remote: null, error: 'Registry did not provide a digest' };
    const differing = locals.find(d => d !== remote);
    return { status: differing ? 'update_available' : 'up_to_date', local: differing || locals[0], remote, error: null };
  } catch (err) {
    return { status: 'error', local: null, remote: null, error: shortError(err) };
  }
}

function upsert(db, hostId, ref, r, checkedAt) {
  // COALESCE: a failed check must not erase the last known digests.
  db.prepare(`
    INSERT INTO image_update_status (host_id, image_ref, local_digest, remote_digest, status, error, checked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(host_id, image_ref) DO UPDATE SET
      local_digest = COALESCE(excluded.local_digest, local_digest),
      remote_digest = COALESCE(excluded.remote_digest, remote_digest),
      status = excluded.status, error = excluded.error, checked_at = excluded.checked_at
  `).run(hostId, ref, r.local, r.remote, r.status, r.error, checkedAt);
}

class ImageUpdateCheck {
  isRunning() { return _running; }

  /**
   * Check every in-use image on one host or the whole fleet.
   * @param {{hostId?: number|null, notify?: boolean}} [opts]
   * @returns {Promise<{checked:number, updates:number, errors:number, skipped:number, durationMs:number}>}
   * @throws {Error} code 'ALREADY_RUNNING' when a check is in progress
   */
  async checkAll({ hostId = null, notify = true } = {}) {
    if (_running) { const e = new Error('Image update check already running'); e.code = 'ALREADY_RUNNING'; throw e; }
    _running = true;
    const started = Date.now();
    const summary = { checked: 0, updates: 0, errors: 0, skipped: 0, durationMs: 0 };
    try {
      const dockerService = require('./docker');
      const hosts = hostId == null ? dockerService.getActiveHosts() : [{ id: hostId }];
      const ignore = readIgnoreList();
      const toNotify = [];
      for (const host of hosts) {
        try {
          await this._checkHost(dockerService, host, ignore, summary, toNotify);
        } catch (err) {
          summary.errors++;
          log.warn('image update check failed for host', { hostId: host.id, error: err.message });
        }
      }
      if (hostId == null && hosts.length) {
        // Rows of hosts that no longer exist; hosts that merely errored this run are kept.
        const ids = hosts.map(h => h.id);
        getDb().prepare(`DELETE FROM image_update_status WHERE host_id NOT IN (${ids.map(() => '?').join(',')})`).run(...ids);
      }
      if (notify && toNotify.length) await this._notify(toNotify);
    } finally {
      _running = false;
      summary.durationMs = Date.now() - started;
    }
    return summary;
  }

  async _checkHost(dockerService, host, ignore, summary, toNotify) {
    const hostId = host.id;
    const db = getDb();
    const docker = dockerService.getDocker(hostId);
    const containers = await docker.listContainers({ all: true });
    const refs = new Map(); // reference -> Set of image ids the containers run
    const pinned = new Set();
    for (const c of containers) {
      if (c.Labels && c.Labels[IGNORE_LABEL] === 'true') { summary.skipped++; continue; }
      const ref = imageReference({ Config: { Image: c.Image, Labels: c.Labels } });
      if (!ref) continue;
      if (ignore.has(ref)) { summary.skipped++; continue; }
      if (SHA_REF.test(ref)) { pinned.add(ref); continue; }
      if (!refs.has(ref)) refs.set(ref, new Set());
      if (c.ImageID) refs.get(ref).add(c.ImageID);
    }
    const inspects = new Map();
    const inspectImage = id => {
      if (!inspects.has(id)) inspects.set(id, withTimeout(docker.getImage(id).inspect(), TIMEOUTS.inspectMs, 'image inspect'));
      return inspects.get(id);
    };
    // The listing succeeded, so rows for references no longer in use on this
    // host (removed containers, or images newly ignored) are stale: without
    // this, their badges and dashboard counts would stick forever.
    const seen = [...refs.keys(), ...pinned];
    if (seen.length) {
      db.prepare(`DELETE FROM image_update_status WHERE host_id = ? AND image_ref NOT IN (${seen.map(() => '?').join(',')})`)
        .run(hostId, ...seen);
    } else {
      db.prepare('DELETE FROM image_update_status WHERE host_id = ?').run(hostId);
    }
    for (const ref of pinned) {
      upsert(db, hostId, ref, { status: 'unknown', local: null, remote: null, error: null }, new Date().toISOString());
      summary.skipped++;
    }
    await mapPool([...refs.keys()], CONCURRENCY, async ref => {
      const parsed = parseReference(ref);
      const prev = db.prepare('SELECT * FROM image_update_status WHERE host_id = ? AND image_ref = ?').get(hostId, ref);
      const r = parsed ? await evaluate(docker, parsed, refs.get(ref), inspectImage)
        : { status: 'unknown', local: null, remote: null, error: null };
      upsert(db, hostId, ref, r, new Date().toISOString());
      if (r.status === 'error') summary.errors++; else if (r.status === 'unknown') { summary.skipped++; return; }
      summary.checked++;
      if (r.status === 'update_available') summary.updates++;
      if (!r.remote) return;
      // First sight of an image (no row, or a row that never had a remote digest)
      // only records a baseline so enabling the feature doesn't flood channels.
      const baseline = !prev || (prev.notified_digest == null && prev.remote_digest == null);
      if (baseline) {
        db.prepare('UPDATE image_update_status SET notified_digest = ? WHERE host_id = ? AND image_ref = ?').run(r.remote, hostId, ref);
      } else if (r.status === 'update_available' && prev.notified_digest !== r.remote) {
        toNotify.push({ hostId, hostName: host.name || `host ${hostId}`, ref, remote: r.remote });
      }
    });
  }

  async _notify(items) {
    const list = items.slice(0, 10).map(i => `• ${i.ref} (${i.hostName})`);
    if (items.length > 10) list.push(`• …and ${items.length - 10} more`);
    await require('./notificationChannels').sendToAll({
      title: '⬆️ Image updates available',
      text: `${items.length} image ${items.length === 1 ? 'update' : 'updates'} available:\n${list.join('\n')}`,
      severity: 'info',
      event: 'image_update_available',
    });
    // sendToAll never rejects: per-channel failures are logged by the channel service.
    const stmt = getDb().prepare('UPDATE image_update_status SET notified_digest = ? WHERE host_id = ? AND image_ref = ?');
    for (const i of items) stmt.run(i.remote, i.hostId, i.ref);
  }

  /**
   * Aggregate for the dashboard. A non-array (or empty) host list yields zeros.
   * @param {number[]} visibleHostIds
   */
  summary(visibleHostIds) {
    const out = { updates: 0, total: 0, errors: 0, lastCheckedAt: null, byHost: {} };
    if (!Array.isArray(visibleHostIds) || !visibleHostIds.length) return out;
    const marks = visibleHostIds.map(() => '?').join(',');
    const rows = getDb().prepare(`
      SELECT host_id,
             COUNT(*) AS total,
             SUM(status = 'update_available') AS updates,
             SUM(status = 'error') AS errors,
             MAX(checked_at) AS last
      FROM image_update_status WHERE host_id IN (${marks}) GROUP BY host_id
    `).all(...visibleHostIds);
    for (const r of rows) {
      out.byHost[r.host_id] = { total: r.total, updates: r.updates || 0, errors: r.errors || 0 };
      out.total += r.total; out.updates += r.updates || 0; out.errors += r.errors || 0;
      if (r.last && (!out.lastCheckedAt || r.last > out.lastCheckedAt)) out.lastCheckedAt = r.last;
    }
    return out;
  }

  /**
   * Rows for the visible hosts, optionally filtered by status.
   * @param {number[]} visibleHostIds
   * @param {{status?: string}} [opts]
   */
  list(visibleHostIds, { status } = {}) {
    if (!Array.isArray(visibleHostIds) || !visibleHostIds.length) return [];
    const params = [...visibleHostIds];
    let where = `host_id IN (${visibleHostIds.map(() => '?').join(',')})`;
    if (status) {
      if (!STATUSES.includes(status)) return [];
      where += ' AND status = ?';
      params.push(status);
    }
    return getDb().prepare(`SELECT * FROM image_update_status WHERE ${where} ORDER BY host_id, image_ref`).all(...params);
  }
}

const service = new ImageUpdateCheck();
module.exports = service;
module.exports.parseReference = parseReference;
module.exports.STATUSES = STATUSES;
module.exports.TIMEOUTS = TIMEOUTS;
