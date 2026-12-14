'use strict';

// Fleet-wide image update detection — API. Aggregates across hosts and filters
// by host visibility itself (no extractHostId). Mutations are admin-only,
// writeable-gated and audited; settings is a strict whitelist.

const { Router } = require('express');
const { requireAuth, requireRole, writeable } = require('../middleware/auth');
const hostPermissions = require('../services/host-permissions');
const auditService = require('../services/audit');
const dockerService = require('../services/docker');
const settingsService = require('../services/settings');
const svc = require('../services/image-update-check');
const { getClientIp } = require('../utils/helpers');
const asyncHandler = require('../utils/asyncHandler');

const router = Router();

const MAX_IGNORE_ENTRIES = 200;
const MAX_IGNORE_LENGTH = 300;

function isAdmin(req) {
  return req.user.role === 'admin' || (Array.isArray(req.user.roles) && req.user.roles.includes('admin'));
}

function visibleHostIds(req) {
  const ids = new Set([0]); // local host is always a candidate
  for (const h of dockerService.getActiveHosts()) ids.add(h.id);
  return hostPermissions.filterVisibleHosts(req.user.id, isAdmin(req), [...ids]);
}

function readSettings() {
  let ignoreList = [];
  try {
    const parsed = JSON.parse(settingsService.get('image_update_ignore_list', '[]') || '[]');
    if (Array.isArray(parsed)) ignoreList = parsed.filter(s => typeof s === 'string');
  } catch { /* corrupt value -> empty list */ }
  const hours = parseInt(settingsService.get('image_update_check_interval_hours', '6'), 10);
  return {
    enabled: settingsService.get('image_update_check_enabled', 'true') !== 'false',
    intervalHours: Number.isInteger(hours) && hours >= 1 ? hours : 6,
    ignoreList,
  };
}

router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const items = svc.list(visibleHostIds(req), { status: req.query.status });
  res.json({ running: svc.isRunning(), items, defaultHostId: hostPermissions.normalizeHostId(0) });
}));

router.get('/summary', requireAuth, asyncHandler(async (req, res) => {
  const { enabled, intervalHours } = readSettings();
  res.json({ ...svc.summary(visibleHostIds(req)), running: svc.isRunning(), enabled, intervalHours, defaultHostId: hostPermissions.normalizeHostId(0) });
}));

router.post('/check', requireAuth, requireRole('admin'), writeable, asyncHandler(async (req, res) => {
  let hostId = null;
  const raw = req.body && req.body.hostId;
  if (raw !== undefined && raw !== null) {
    if (!Number.isInteger(raw) || raw < 0) return res.status(400).json({ error: 'hostId must be an integer >= 0' });
    hostId = hostPermissions.normalizeHostId(raw); // 0 = default host; rows are stored under its real id
  }
  if (svc.isRunning()) return res.status(409).json({ error: 'An image update check is already running' });
  let summary;
  try {
    summary = await svc.checkAll({ hostId });
  } catch (err) {
    if (err && err.code === 'ALREADY_RUNNING') return res.status(409).json({ error: 'An image update check is already running' });
    throw err;
  }
  auditService.log({
    userId: req.user.id, username: req.user.username,
    action: 'image_update_check', targetType: 'system', targetId: hostId != null ? String(hostId) : 'fleet',
    details: { checked: summary.checked, updates: summary.updates, errors: summary.errors }, ip: getClientIp(req),
  });
  res.json(summary);
}));

router.get('/settings', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  res.json(readSettings());
}));

router.put('/settings', requireAuth, requireRole('admin'), writeable, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const changes = {};

  if (body.enabled !== undefined) {
    if (typeof body.enabled !== 'boolean') return res.status(400).json({ error: 'enabled must be a boolean' });
    changes.enabled = body.enabled;
  }
  if (body.intervalHours !== undefined) {
    const h = body.intervalHours;
    if (!Number.isInteger(h) || h < 1 || h > 168) return res.status(400).json({ error: 'intervalHours must be an integer between 1 and 168' });
    changes.intervalHours = h;
  }
  if (body.ignoreList !== undefined) {
    const list = body.ignoreList;
    if (!Array.isArray(list) || list.length > MAX_IGNORE_ENTRIES) {
      return res.status(400).json({ error: `ignoreList must be an array of at most ${MAX_IGNORE_ENTRIES} strings` });
    }
    const cleaned = [];
    for (const entry of list) {
      if (typeof entry !== 'string') return res.status(400).json({ error: 'ignoreList entries must be strings' });
      const t = entry.trim();
      if (!t || t.length > MAX_IGNORE_LENGTH) return res.status(400).json({ error: `ignoreList entries must be 1-${MAX_IGNORE_LENGTH} characters` });
      cleaned.push(t);
    }
    changes.ignoreList = cleaned;
  }

  if (changes.enabled !== undefined) settingsService.set('image_update_check_enabled', changes.enabled ? 'true' : 'false', req.user.id);
  if (changes.intervalHours !== undefined) settingsService.set('image_update_check_interval_hours', String(changes.intervalHours), req.user.id);
  if (changes.ignoreList !== undefined) settingsService.set('image_update_ignore_list', JSON.stringify(changes.ignoreList), req.user.id);

  auditService.log({
    userId: req.user.id, username: req.user.username,
    action: 'image_update_settings_update', targetType: 'system', targetId: 'image_update_check',
    details: {
      ...changes,
      ...(changes.ignoreList !== undefined ? { ignoreList: undefined, ignoreListCount: changes.ignoreList.length } : {}),
    },
    ip: getClientIp(req),
  });
  res.json(readSettings());
}));

module.exports = router;
