'use strict';

// Reverse Proxy Visibility P1 — API (read-only feature; the mutations below
// only trigger collection or flip instance settings, they never write to
// Docker or Traefik). Every route filters by host visibility; mutations are
// role-gated + writeable + audited. Nothing from a request body ever reaches
// an exec: scan/detect take only integer ids, settings is a whitelist.

const { Router } = require('express');
const { getDb } = require('../db');
const { requireAuth, requireRole, writeable } = require('../middleware/auth');
const hostPermissions = require('../services/host-permissions');
const auditService = require('../services/audit');
const reverseProxy = require('../services/reverse-proxy');
const { daysUntil } = require('../services/certificates');
const { getClientIp } = require('../utils/helpers');
const asyncHandler = require('../utils/asyncHandler');

const router = Router();

function isAdmin(req) {
  return req.user.role === 'admin' || (Array.isArray(req.user.roles) && req.user.roles.includes('admin'));
}

function visibleHostIds(req, hostIds) {
  return new Set(hostPermissions.filterVisibleHosts(req.user.id, isAdmin(req), hostIds));
}

function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function parseJson(value, fallback) {
  try { return value ? JSON.parse(value) : fallback; } catch { return fallback; }
}

/** Load an instance row only if its host is visible to the caller — else null. */
function visibleInstance(req, instanceId) {
  const id = parseId(instanceId);
  if (!id) return null;
  const row = getDb().prepare('SELECT * FROM rp_instances WHERE id = ?').get(id);
  if (!row) return null;
  return visibleHostIds(req, [row.host_id]).has(row.host_id) ? row : null;
}

function publicInstance(row, { includeStaticConfig = false } = {}) {
  const db = getDb();
  const findings = db.prepare(`SELECT severity, COUNT(*) n FROM rp_findings
    WHERE instance_id = ? AND resolved_at IS NULL GROUP BY severity`).all(row.id);
  const counts = { critical: 0, warning: 0, info: 0 };
  for (const f of findings) counts[f.severity] = f.n;
  return {
    id: row.id,
    hostId: row.host_id,
    containerName: row.container_name,
    kind: row.kind,
    flavor: row.flavor,
    version: row.version,
    providers: parseJson(row.providers_json, null),
    // Even redacted, the raw static config is an attack map (ports, mounts,
    // resolver details) — admins only.
    staticConfig: includeStaticConfig ? parseJson(row.static_config_json, null) : null,
    networks: parseJson(row.networks_json, []),
    apiAccessMethod: row.api_access_method,
    apiPort: row.api_port,
    acmeReadEnabled: row.acme_read_enabled === 1,
    ignored: row.ignored === 1,
    lastScanAt: row.last_scan_at,
    lastError: row.last_error,
    findings: counts,
    certificates: db.prepare('SELECT COUNT(*) n FROM rp_certificates WHERE instance_id = ?').get(row.id).n,
  };
}

// ── Read ─────────────────────────────────────────────────────────────────────

router.get('/instances', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  let rows = db.prepare('SELECT * FROM rp_instances ORDER BY host_id, container_name').all();
  if (req.query.host_id !== undefined) {
    const hostId = parseId(req.query.host_id) ?? (req.query.host_id === '0' ? 0 : null);
    if (hostId === null) return res.status(400).json({ error: 'host_id must be an integer' });
    // The API's hostId=0 alias maps to the persisted default-host row.
    const normalized = hostPermissions.normalizeHostId(hostId);
    rows = rows.filter(r => r.host_id === normalized);
  }
  const visible = visibleHostIds(req, [...new Set(rows.map(r => r.host_id))]);
  const opts = { includeStaticConfig: isAdmin(req) };
  res.json({ instances: rows.filter(r => visible.has(r.host_id)).map(r => publicInstance(r, opts)) });
}));

router.get('/instances/:id', requireAuth, asyncHandler(async (req, res) => {
  const row = visibleInstance(req, req.params.id);
  if (!row) return res.status(404).json({ error: 'Instance not found' });
  res.json(publicInstance(row, { includeStaticConfig: isAdmin(req) }));
}));

router.get('/instances/:id/routers', requireAuth, asyncHandler(async (req, res) => {
  const row = visibleInstance(req, req.params.id);
  if (!row) return res.status(404).json({ error: 'Instance not found' });
  const snapshot = getDb().prepare('SELECT * FROM rp_routes_snapshot WHERE instance_id = ?').get(row.id);
  res.json({
    capturedAt: snapshot?.captured_at || null,
    ...(parseJson(snapshot?.payload_json, { routers: [], services: [], middlewares: [], chains: [], skipped: [], partial: [] })),
  });
}));

router.get('/instances/:id/certificates', requireAuth, asyncHandler(async (req, res) => {
  const row = visibleInstance(req, req.params.id);
  if (!row) return res.status(404).json({ error: 'Instance not found' });
  const rows = getDb().prepare('SELECT * FROM rp_certificates WHERE instance_id = ? ORDER BY not_after ASC').all(row.id);
  res.json({
    certificates: rows.map(c => ({
      id: c.id, resolver: c.resolver, mainDomain: c.main_domain, sans: parseJson(c.sans_json, []),
      issuer: c.issuer, caEnv: c.ca_env, notBefore: c.not_before, notAfter: c.not_after,
      source: c.source, served: c.served === 1, firstSeen: c.first_seen, lastSeen: c.last_seen,
      daysRemaining: daysUntil(c.not_after),
    })),
  });
}));

router.get('/instances/:id/findings', requireAuth, asyncHandler(async (req, res) => {
  const row = visibleInstance(req, req.params.id);
  if (!row) return res.status(404).json({ error: 'Instance not found' });
  const includeResolved = req.query.include_resolved === '1';
  const rows = getDb().prepare(`SELECT f.*, u.username AS acknowledged_by_name FROM rp_findings f
    LEFT JOIN users u ON u.id = f.acknowledged_by
    WHERE f.instance_id = ? ${includeResolved ? '' : 'AND f.resolved_at IS NULL'}
    ORDER BY CASE f.severity WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END, f.last_seen DESC`).all(row.id);
  res.json({
    findings: rows.map(f => ({
      id: f.id, kind: f.kind, severity: f.severity, targetRef: f.target_ref,
      details: parseJson(f.details_json, {}), firstSeen: f.first_seen, lastSeen: f.last_seen,
      resolvedAt: f.resolved_at, acknowledgedBy: f.acknowledged_by_name || null, acknowledgedAt: f.acknowledged_at,
    })),
  });
}));

/**
 * Per-host authorization for the exec-triggering routes: view-only grants may
 * read results, but detect/scan run commands inside the host's containers, so
 * they need an 'operate' (or 'admin') grant on that host, like the rest of the
 * app's state-changing per-host actions.
 */
function canOperateHost(req, hostId) {
  if (isAdmin(req)) return true;
  const level = hostPermissions.resolveEffectivePermission(req.user.id, hostId, false);
  return level === 'operate' || level === 'admin';
}

const HOST_OPERATE_DENIED = { error: 'Insufficient permissions for this host', code: 'HOST_ACCESS_DENIED' };

// ── Mutations (collection triggers + settings; never writes to Docker/Traefik) ─

router.post('/hosts/:hostId/detect', requireAuth, requireRole('admin', 'operator'), writeable, asyncHandler(async (req, res) => {
  const raw = req.params.hostId === '0' ? 0 : parseId(req.params.hostId);
  if (raw === null) return res.status(400).json({ error: 'hostId must be an integer' });
  // Normalize the 0 alias so detection always stores the real default-host id
  // (startup detection iterates docker_hosts rows, which never carry 0).
  const hostId = hostPermissions.normalizeHostId(raw);
  if (!visibleHostIds(req, [hostId]).has(hostId)) return res.status(404).json({ error: 'Host not found' });
  if (!canOperateHost(req, hostId)) return res.status(403).json(HOST_OPERATE_DENIED);
  const detected = await reverseProxy.detectInstances(hostId);
  auditService.log({
    userId: req.user.id, username: req.user.username,
    action: 'reverse_proxy_detect', targetType: 'host', targetId: String(hostId),
    details: { detected: detected.length }, ip: getClientIp(req),
  });
  res.json({ ok: true, detected });
}));

router.post('/instances/:id/scan', requireAuth, requireRole('admin', 'operator'), writeable, asyncHandler(async (req, res) => {
  const row = visibleInstance(req, req.params.id);
  if (!row) return res.status(404).json({ error: 'Instance not found' });
  if (!canOperateHost(req, row.host_id)) return res.status(403).json(HOST_OPERATE_DENIED);
  const result = await reverseProxy.scanInstance(row.host_id, row.id);
  if (result && result.error === 'scan_in_progress') return res.status(409).json(result);
  auditService.log({
    userId: req.user.id, username: req.user.username,
    action: 'reverse_proxy_scan', targetType: 'rp_instance', targetId: String(row.id),
    details: { hostId: row.host_id, container: row.container_name, ok: result.ok !== false }, ip: getClientIp(req),
  });
  res.json(result);
}));

router.put('/instances/:id/settings', requireAuth, requireRole('admin'), writeable, asyncHandler(async (req, res) => {
  const row = visibleInstance(req, req.params.id);
  if (!row) return res.status(404).json({ error: 'Instance not found' });
  const body = req.body || {};
  const allowed = ['acme_read_enabled', 'ignored', 'api_port'];
  const unknown = Object.keys(body).filter(k => !allowed.includes(k));
  if (unknown.length) return res.status(400).json({ error: `Unknown settings: ${unknown.join(', ')}` });

  const updates = {};
  if ('acme_read_enabled' in body) {
    if (typeof body.acme_read_enabled !== 'boolean') return res.status(400).json({ error: 'acme_read_enabled must be a boolean' });
    updates.acme_read_enabled = body.acme_read_enabled ? 1 : 0;
  }
  if ('ignored' in body) {
    if (typeof body.ignored !== 'boolean') return res.status(400).json({ error: 'ignored must be a boolean' });
    updates.ignored = body.ignored ? 1 : 0;
  }
  if ('api_port' in body) {
    if (body.api_port !== null && (!Number.isInteger(body.api_port) || body.api_port < 1 || body.api_port > 65535)) {
      return res.status(400).json({ error: 'api_port must be an integer between 1 and 65535, or null' });
    }
    updates.api_port = body.api_port;
  }
  if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'No settings provided' });

  const db = getDb();
  const sets = Object.keys(updates).map(k => `${k} = @${k}`).join(', ');
  db.prepare(`UPDATE rp_instances SET ${sets} WHERE id = @id`).run({ ...updates, id: row.id });
  auditService.log({
    userId: req.user.id, username: req.user.username,
    action: 'reverse_proxy_settings_update', targetType: 'rp_instance', targetId: String(row.id),
    details: updates, ip: getClientIp(req),
  });
  res.json(publicInstance(db.prepare('SELECT * FROM rp_instances WHERE id = ?').get(row.id), { includeStaticConfig: true }));
}));

router.delete('/instances/:id', requireAuth, requireRole('admin'), writeable, asyncHandler(async (req, res) => {
  const row = visibleInstance(req, req.params.id);
  if (!row) return res.status(404).json({ error: 'Instance not found' });
  const db = getDb();
  // No FK cascades on the rp_* tables: remove the children explicitly.
  db.transaction(() => {
    db.prepare('DELETE FROM rp_findings WHERE instance_id = ?').run(row.id);
    db.prepare('DELETE FROM rp_certificates WHERE instance_id = ?').run(row.id);
    db.prepare('DELETE FROM rp_routes_snapshot WHERE instance_id = ?').run(row.id);
    db.prepare('DELETE FROM rp_instances WHERE id = ?').run(row.id);
  })();
  auditService.log({
    userId: req.user.id, username: req.user.username,
    action: 'reverse_proxy_instance_delete', targetType: 'rp_instance', targetId: String(row.id),
    details: { hostId: row.host_id, container: row.container_name }, ip: getClientIp(req),
  });
  res.json({ ok: true });
}));

router.post('/findings/:id/acknowledge', requireAuth, requireRole('admin', 'operator'), writeable, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid finding id' });
  const db = getDb();
  const finding = db.prepare('SELECT * FROM rp_findings WHERE id = ?').get(id);
  if (!finding) return res.status(404).json({ error: 'Finding not found' });
  const instance = db.prepare('SELECT host_id FROM rp_instances WHERE id = ?').get(finding.instance_id);
  if (!instance || !visibleHostIds(req, [instance.host_id]).has(instance.host_id)) {
    return res.status(404).json({ error: 'Finding not found' });
  }
  if (!canOperateHost(req, instance.host_id)) return res.status(403).json(HOST_OPERATE_DENIED);
  db.prepare("UPDATE rp_findings SET acknowledged_by = ?, acknowledged_at = datetime('now') WHERE id = ?")
    .run(req.user.id, id);
  auditService.log({
    userId: req.user.id, username: req.user.username,
    action: 'reverse_proxy_finding_ack', targetType: 'rp_finding', targetId: String(id),
    details: { kind: finding.kind, targetRef: finding.target_ref }, ip: getClientIp(req),
  });
  res.json({ ok: true });
}));

module.exports = router;
