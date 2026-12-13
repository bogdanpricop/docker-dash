'use strict';

const { Router } = require('express');
const alertService = require('../services/alerts');
const auditService = require('../services/audit');
const { requireAuth, requireRole, writeable } = require('../middleware/auth');
const { getClientIp } = require('../utils/helpers');
const asyncHandler = require('../utils/asyncHandler');

const router = Router();

router.get('/rules', requireAuth, (req, res) => { res.json(alertService.listRules()); });
router.get('/rules/:id', requireAuth, (req, res) => {
  const rule = alertService.getRule(parseInt(req.params.id));
  if (!rule) return res.status(404).json({ error: 'Rule not found' });
  res.json(rule);
});

router.post('/rules', requireAuth, requireRole('admin', 'operator'), writeable, asyncHandler((req, res) => {
  const result = alertService.createRule({ ...req.body, created_by: req.user.id });
  auditService.log({ userId: req.user.id, username: req.user.username,
    action: 'alert_rule_create', targetType: 'alert_rule', targetId: String(result.id), ip: getClientIp(req) });
  res.status(201).json(result);
}));

router.put('/rules/:id', requireAuth, requireRole('admin', 'operator'), writeable, asyncHandler((req, res) => {
  alertService.updateRule(parseInt(req.params.id), req.body);
  auditService.log({ userId: req.user.id, username: req.user.username,
    action: 'alert_rule_update', targetType: 'alert_rule', targetId: req.params.id, ip: getClientIp(req) });
  res.json({ ok: true });
}));

router.delete('/rules/:id', requireAuth, requireRole('admin'), writeable, asyncHandler((req, res) => {
  alertService.deleteRule(parseInt(req.params.id));
  auditService.log({ userId: req.user.id, username: req.user.username,
    action: 'alert_rule_delete', targetType: 'alert_rule', targetId: req.params.id, ip: getClientIp(req) });
  res.json({ ok: true });
}));

router.get('/active', requireAuth, (req, res) => { res.json(alertService.getActiveAlerts()); });
router.get('/history', requireAuth, (req, res) => {
  // v8.7.33 — cap user-supplied limit at 500 (matches the audit.js pattern).
  const { page, limit } = req.query;
  const safeLimit = Math.min(Math.max(parseInt(limit) || 50, 1), 500);
  res.json(alertService.getAlertHistory({ page: parseInt(page) || 1, limit: safeLimit }));
});

// Security (2026-12 audit M5): acknowledging changes operational state —
// align with the rule-mutation roles instead of any authenticated session.
router.post('/events/:id/acknowledge', requireAuth, requireRole('admin', 'operator'), writeable, asyncHandler((req, res) => {
  alertService.acknowledge(parseInt(req.params.id), req.user.id);
  auditService.log({ userId: req.user.id, username: req.user.username,
    action: 'alert_acknowledge', targetType: 'alert_event', targetId: req.params.id, ip: getClientIp(req) });
  res.json({ ok: true });
}));

module.exports = router;
