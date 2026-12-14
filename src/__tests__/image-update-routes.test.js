'use strict';

// Route tests for /api/images/updates — RBAC is enforced for real by the auth
// mock; the service has its own suite, so it is mocked here.

let mockUser = { id: 2, username: 'viewer', role: 'viewer' };

jest.mock('../middleware/auth', () => ({
  requireAuth: (req, _res, next) => { req.user = mockUser; next(); },
  requireRole: (...roles) => (req, res, next) => (roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'forbidden' })),
  writeable: (_req, _res, next) => next(),
}));
jest.mock('../services/audit', () => ({ log: jest.fn() }));
jest.mock('../services/docker', () => ({ getActiveHosts: jest.fn() }));
jest.mock('../services/host-permissions', () => ({ filterVisibleHosts: jest.fn(), normalizeHostId: jest.fn() }));
jest.mock('../services/settings', () => ({ get: jest.fn(), set: jest.fn() }));
jest.mock('../services/image-update-check', () => ({
  list: jest.fn(), summary: jest.fn(), isRunning: jest.fn(), checkAll: jest.fn(),
}));

const express = require('express');
const request = require('supertest');
const audit = require('../services/audit');
const docker = require('../services/docker');
const hostPermissions = require('../services/host-permissions');
const settings = require('../services/settings');
const svc = require('../services/image-update-check');

const app = express();
app.use(express.json());
app.use('/api/images/updates', require('../routes/image-updates'));

const base = '/api/images/updates';
const asAdmin = () => { mockUser = { id: 1, username: 'admin', role: 'admin' }; };
const asViewer = () => { mockUser = { id: 2, username: 'viewer', role: 'viewer' }; };

beforeEach(() => {
  jest.resetAllMocks();
  asViewer();
  docker.getActiveHosts.mockReturnValue([{ id: 0 }, { id: 3 }, { id: 5 }]);
  hostPermissions.filterVisibleHosts.mockReturnValue([3]);
  hostPermissions.normalizeHostId.mockImplementation(id => (id === 0 ? 3 : id));
  svc.isRunning.mockReturnValue(false);
  settings.get.mockImplementation((_k, fb) => fb);
});

describe('read endpoints', () => {
  it('GET / passes the filtered host ids to svc.list', async () => {
    svc.list.mockReturnValue([{ id: 1 }]);
    const res = await request(app).get(`${base}?status=update_available`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ running: false, items: [{ id: 1 }], defaultHostId: 3 });
    expect(hostPermissions.filterVisibleHosts).toHaveBeenCalledWith(2, false, expect.arrayContaining([0, 3, 5]));
    expect(svc.list).toHaveBeenCalledWith([3], { status: 'update_available' });
  });

  it('GET /summary returns summary plus running and settings', async () => {
    svc.summary.mockReturnValue({ updates: 2, total: 9, errors: 0, lastCheckedAt: null, byHost: [] });
    const res = await request(app).get(`${base}/summary`);
    expect(res.status).toBe(200);
    expect(svc.summary).toHaveBeenCalledWith([3]);
    expect(res.body).toMatchObject({ updates: 2, total: 9, running: false, enabled: true, intervalHours: 6, defaultHostId: 3 });
  });
});

describe('POST /check', () => {
  it('rejects viewers', async () => {
    const res = await request(app).post(`${base}/check`).send({});
    expect(res.status).toBe(403);
    expect(svc.checkAll).not.toHaveBeenCalled();
  });

  it('runs for admin and audits', async () => {
    asAdmin();
    svc.checkAll.mockResolvedValue({ checked: 4, updates: 1, errors: 0, skipped: 0, durationMs: 5 });
    const res = await request(app).post(`${base}/check`).send({});
    expect(res.status).toBe(200);
    expect(res.body.checked).toBe(4);
    expect(svc.checkAll).toHaveBeenCalledWith({ hostId: null });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'image_update_check', targetId: 'fleet', userId: 1 }));
  });

  it('normalizes hostId 0 to the default host real id', async () => {
    asAdmin();
    svc.checkAll.mockResolvedValue({ checked: 0, updates: 0, errors: 0, skipped: 0, durationMs: 1 });
    const res = await request(app).post(`${base}/check`).send({ hostId: 0 });
    expect(res.status).toBe(200);
    expect(svc.checkAll).toHaveBeenCalledWith({ hostId: 3 });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ targetId: '3' }));
  });

  it('409 when already running (isRunning)', async () => {
    asAdmin();
    svc.isRunning.mockReturnValue(true);
    const res = await request(app).post(`${base}/check`).send({});
    expect(res.status).toBe(409);
    expect(svc.checkAll).not.toHaveBeenCalled();
  });

  it('409 when checkAll throws ALREADY_RUNNING', async () => {
    asAdmin();
    svc.checkAll.mockRejectedValue(Object.assign(new Error('busy'), { code: 'ALREADY_RUNNING' }));
    const res = await request(app).post(`${base}/check`).send({});
    expect(res.status).toBe(409);
  });

  it.each([['"1"', '1'], [-1, -1], [1.5, 1.5], ['abc', 'abc']])('400 on invalid hostId %s', async (_l, hostId) => {
    asAdmin();
    const res = await request(app).post(`${base}/check`).send({ hostId });
    expect(res.status).toBe(400);
    expect(svc.checkAll).not.toHaveBeenCalled();
  });
});

describe('settings', () => {
  it('GET /settings is admin-only', async () => {
    expect((await request(app).get(`${base}/settings`)).status).toBe(403);
    asAdmin();
    settings.get.mockImplementation((k, fb) => (k === 'image_update_ignore_list' ? '["a/b"]' : fb));
    const res = await request(app).get(`${base}/settings`);
    expect(res.body).toEqual({ enabled: true, intervalHours: 6, ignoreList: ['a/b'] });
  });

  it('PUT rejects viewers', async () => {
    const res = await request(app).put(`${base}/settings`).send({ enabled: false });
    expect(res.status).toBe(403);
    expect(settings.set).not.toHaveBeenCalled();
  });

  it.each([[0], [999], ['x'], [1.5]])('PUT 400 on intervalHours %s', async (v) => {
    asAdmin();
    const res = await request(app).put(`${base}/settings`).send({ intervalHours: v });
    expect(res.status).toBe(400);
    expect(settings.set).not.toHaveBeenCalled();
  });

  it.each([['nope'], [[1, 2]], [['ok', '   ']], [[`${'x'.repeat(301)}`]]])('PUT 400 on bad ignoreList %j', async (v) => {
    asAdmin();
    const res = await request(app).put(`${base}/settings`).send({ ignoreList: v });
    expect(res.status).toBe(400);
    expect(settings.set).not.toHaveBeenCalled();
  });

  it('PUT 400 on non-boolean enabled', async () => {
    asAdmin();
    const res = await request(app).put(`${base}/settings`).send({ enabled: 'false' });
    expect(res.status).toBe(400);
  });

  it('PUT persists valid values, audits, ignores unknown keys', async () => {
    asAdmin();
    const res = await request(app).put(`${base}/settings`)
      .send({ enabled: false, intervalHours: 12, ignoreList: [' nginx:* ', 'redis'], evil: 'x' });
    expect(res.status).toBe(200);
    expect(settings.set).toHaveBeenCalledWith('image_update_check_enabled', 'false', 1);
    expect(settings.set).toHaveBeenCalledWith('image_update_check_interval_hours', '12', 1);
    expect(settings.set).toHaveBeenCalledWith('image_update_ignore_list', JSON.stringify(['nginx:*', 'redis']), 1);
    expect(settings.set).toHaveBeenCalledTimes(3);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'image_update_settings_update' }));
  });
});
