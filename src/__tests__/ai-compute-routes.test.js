'use strict';

process.env.DB_PATH = ':memory:';
process.env.APP_ENV = 'test';
jest.mock('../middleware/auth', () => ({
  ...jest.requireActual('../middleware/auth'),
  requireAuth: (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Authentication required' }),
  writeable: (_req, _res, next) => next(),
}));
jest.mock('../services/ai-compute', () => ({ hosts: jest.fn(), inventory: jest.fn(), catalogForHost: jest.fn(), getJob: jest.fn(), monitoring: jest.fn(), prepare: jest.fn(), execute: jest.fn() }));
jest.mock('../services/ai-compute-metrics', () => ({ sample: jest.fn() }));
jest.mock('../services/ai-compute-connection', () => ({ get: jest.fn() }));
jest.mock('../services/provider-operations/policy', () => ({ assertAllowed: jest.fn() }));
jest.mock('../services/audit', () => ({ log: jest.fn() }));
const express = require('express');
const request = require('supertest');
const { getDb, closeDb } = require('../db');
const service = require('../services/ai-compute');
const policy = require('../services/provider-operations/policy');
let app, host, vm;
beforeAll(() => {
  const db = getDb();
  host = db.prepare("INSERT INTO docker_hosts(name,connection_type,daemon_type) VALUES ('Compute','socket','docker')").run().lastInsertRowid;
  vm = db.prepare("INSERT INTO docker_hosts(name,connection_type,daemon_type) VALUES ('VM host','tcp','vsphere')").run().lastInsertRowid;
  app = express(); app.use(express.json());
  app.use((req, _res, next) => { if (req.headers['x-test-role']) req.user = { id: 42, role: req.headers['x-test-role'] }; next(); });
  app.use('/api/ai-compute', require('../routes/ai-compute'));
  app.use((_err, _req, res, _next) => res.status(500).json({ error: 'Internal server error' }));
});
afterAll(() => closeDb());
beforeEach(() => { jest.clearAllMocks(); service.hosts.mockReturnValue([{ id: host, name: 'Compute', recommended: true }]); service.inventory.mockResolvedValue({ containers: [], hostId: host }); policy.assertAllowed.mockReset(); });
test('AI host discovery is admin-only and independent of the sidebar provider', async () => {
  expect((await request(app).get('/api/ai-compute/hosts')).status).toBe(401);
  expect((await request(app).get('/api/ai-compute/hosts').set('x-test-role','viewer')).status).toBe(403);
  const response = await request(app).get(`/api/ai-compute/hosts?hostId=${vm}`).set('x-test-role','admin');
  expect(response.status).toBe(200); expect(response.body[0].id).toBe(host);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(service.inventory).not.toHaveBeenCalled();
});
test('anonymous and non-admin users cannot inspect AI workloads', async () => {
  expect((await request(app).get(`/api/ai-compute/inventory?hostId=${host}`)).status).toBe(401);
  expect((await request(app).get(`/api/ai-compute/inventory?hostId=${host}`).set('x-test-role', 'operator')).status).toBe(403);
  expect(service.inventory).not.toHaveBeenCalled();
});
test('admin reads are scoped to validated Docker host and prohibit response caching', async () => {
  const response = await request(app).get(`/api/ai-compute/inventory?hostId=${host}`).set('x-test-role', 'admin');
  expect(response.status).toBe(200); expect(response.headers['cache-control']).toBe('no-store');
  expect(service.inventory).toHaveBeenCalledWith(host);
  expect(response.body.hostName).toBe('Compute');
});

test('connection information is admin-only, host-scoped and available without contacting Docker', async () => {
  const connection = require('../services/ai-compute-connection');
  connection.get.mockReturnValue({ name: 'Compute', recordStatus: 'unrecorded' });
  expect((await request(app).get(`/api/ai-compute/connection?hostId=${host}`)).status).toBe(401);
  expect((await request(app).get(`/api/ai-compute/connection?hostId=${host}`).set('x-test-role','viewer')).status).toBe(403);
  const response = await request(app).get(`/api/ai-compute/connection?hostId=${host}`).set('x-test-role','admin');
  expect(response.status).toBe(200); expect(response.headers['cache-control']).toBe('no-store');
  expect(connection.get).toHaveBeenCalledWith(host);
  expect(service.inventory).not.toHaveBeenCalled();
  expect(require('../services/ai-compute-metrics').sample).not.toHaveBeenCalled();
  connection.get.mockClear();
  expect((await request(app).get('/api/ai-compute/connection?hostId=999999').set('x-test-role','admin')).status).toBeGreaterThanOrEqual(400);
  expect(connection.get).not.toHaveBeenCalled();
});

test('catalog cache status is private, administrator-only and uses the validated host', async () => {
  service.catalogForHost.mockResolvedValue([{ id: 'model', cacheState: 'downloaded' }]);
  expect((await request(app).get(`/api/ai-compute/catalog?hostId=${host}`).set('x-test-role', 'viewer')).status).toBe(403);
  const response = await request(app).get(`/api/ai-compute/catalog?hostId=${host}`).set('x-test-role', 'admin');
  expect(response.status).toBe(200); expect(response.headers['cache-control']).toBe('no-store');
  expect(response.body[0].cacheState).toBe('downloaded'); expect(service.catalogForHost).toHaveBeenCalledWith(host);
});
test('malformed, conflicting and non-Docker host selections are rejected before service access', async () => {
  for (const suffix of ['hostId=NaN', `hostId=${vm}`, 'hostId=999999']) {
    expect((await request(app).get('/api/ai-compute/inventory?' + suffix).set('x-test-role', 'admin')).status).toBeGreaterThanOrEqual(400);
  }
  expect((await request(app).get(`/api/ai-compute/inventory?hostId=${host}`).set('x-test-role', 'admin').set('x-docker-host', String(vm))).status).toBe(400);
  expect(service.inventory).not.toHaveBeenCalled();
});
test('metadata changes respect host emergency policy', async () => {
  policy.assertAllowed.mockImplementation(() => { throw Object.assign(new Error('Emergency stop'), { status: 423 }); });
  const response = await request(app).post(`/api/ai-compute/monitoring?hostId=${host}`).set('x-test-role', 'admin').send({ enabled: true });
  expect(response.status).toBe(423); expect(service.monitoring).not.toHaveBeenCalled();
});
test('plans always use the server-validated host, not a host in the request body', async () => {
  service.prepare.mockResolvedValue({ id: 'preview' });
  const response = await request(app).post(`/api/ai-compute/plans?hostId=${host}`).set('x-test-role', 'admin').send({ action: 'stop', hostId: vm });
  expect(response.status).toBe(200);
  expect(service.prepare.mock.calls[0][0]).toBe(host);
});

test('single operation status is admin-only, host-scoped and independent of metrics and inventory', async () => {
  service.getJob.mockReturnValue({ id: 'operation', status: 'running' });
  expect((await request(app).get(`/api/ai-compute/jobs/operation?hostId=${host}`)).status).toBe(401);
  expect((await request(app).get(`/api/ai-compute/jobs/operation?hostId=${host}`).set('x-test-role', 'operator')).status).toBe(403);
  const response = await request(app).get(`/api/ai-compute/jobs/operation?hostId=${host}`).set('x-test-role', 'admin');
  expect(response.status).toBe(200); expect(response.body.status).toBe('running');
  expect(response.headers['cache-control']).toBe('no-store');
  expect(service.getJob).toHaveBeenCalledWith(host, 'operation');
  expect(service.inventory).not.toHaveBeenCalled();
  expect(require('../services/ai-compute-metrics').sample).not.toHaveBeenCalled();
});

test('a missing operation on the selected host returns 404 without exposing another host', async () => {
  service.getJob.mockImplementation(() => { throw Object.assign(new Error('Operation not found'), { status: 404 }); });
  const response = await request(app).get(`/api/ai-compute/jobs/other-host-operation?hostId=${host}`).set('x-test-role', 'admin');
  expect(response.status).toBe(404);
  expect(service.getJob).toHaveBeenCalledWith(host, 'other-host-operation');
});


test.each(['ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET'])(
  'known transport failure %s is a safe, retryable 503', async code => {
    service.inventory.mockRejectedValueOnce(Object.assign(new Error('private credential must never be returned'), { code }));
    const response = await request(app).get('/api/ai-compute/inventory?hostId=' + host).set('x-test-role', 'admin');
    expect(response.status).toBe(503); expect(response.headers['retry-after']).toBe('15');
    expect(response.body).toMatchObject({ code: 'AI_HOST_UNAVAILABLE', connection: { state: 'unavailable', retryable: true } });
    expect(response.body.error).toContain('AI host unavailable');
    expect(JSON.stringify(response.body)).not.toMatch(/private credential|Internal server error/);
  });

test('an initial SSH attempt is connecting; a recorded unreachable host is unavailable with dated saved data', async () => {
  const db = getDb(); db.prepare('UPDATE docker_hosts SET conn_last_error=NULL,conn_last_error_at=NULL WHERE id=?').run(host);
  const reject = () => service.inventory.mockRejectedValueOnce(Object.assign(new Error('SSH details remain private'), { status: 503, code: 'HOST_CONNECTING' }));
  reject();
  let response = await request(app).get('/api/ai-compute/inventory?hostId=' + host).set('x-test-role','admin');
  expect(response.body.connection.state).toBe('connecting');
  db.prepare('UPDATE docker_hosts SET conn_last_error=?,conn_last_error_at=? WHERE id=?').run('connect EHOSTUNREACH secret=hidden', '2026-12-11T13:14:00Z', host);
  db.prepare('INSERT OR REPLACE INTO ai_compute_samples(host_id,bucket,sampled_at,sample_json) VALUES (?,?,?,?)').run(host, 1, '2026-12-11T13:13:00Z', '{}');
  reject();
  response = await request(app).get('/api/ai-compute/inventory?hostId=' + host).set('x-test-role','admin');
  expect(response.body.connection).toMatchObject({ state: 'unavailable', reason: 'unreachable', lastSampleAt: '2026-12-11T13:13:00Z' });
  expect(JSON.stringify(response.body)).not.toMatch(/hidden|SSH details/);
});

test.each([['All configured authentication methods failed token=hidden','auth'],['Host key mismatch token=hidden','hostkey']])(
  'identity/authentication failure requires attention without revealing raw details: %s', async (message, reason) => {
    getDb().prepare('UPDATE docker_hosts SET conn_last_error=? WHERE id=?').run(message,host);
    service.inventory.mockRejectedValueOnce(Object.assign(new Error('private exception'), { code: 'HOST_CONNECTION_PAUSED', status: 503 }));
    const response = await request(app).get('/api/ai-compute/inventory?hostId=' + host).set('x-test-role','admin');
    expect(response.status).toBe(503); expect(response.headers['retry-after']).toBeUndefined();
    expect(response.body.connection).toMatchObject({ state: 'blocked', reason, retryable: false });
    expect(JSON.stringify(response.body)).not.toMatch(/hidden|private exception/);
  });

test('unexpected programming errors remain 500; recovered inventory is returned normally', async () => {
  service.inventory.mockRejectedValueOnce(new TypeError('secret internal stack'));
  const failed = await request(app).get('/api/ai-compute/inventory?hostId=' + host).set('x-test-role','admin');
  expect(failed.status).toBe(500); expect(failed.body.code).toBeUndefined();
  expect(JSON.stringify(failed.body)).not.toContain('secret');
  const recovered = await request(app).get('/api/ai-compute/inventory?hostId=' + host).set('x-test-role','admin');
  expect(recovered.status).toBe(200); expect(recovered.body.containers).toEqual([]);
});


test('metrics outages use the same safe status without changing workloads', async () => {
  require('../services/ai-compute-metrics').sample.mockRejectedValueOnce(Object.assign(new Error('connect failed'), { code: 'ECONNREFUSED' }));
  const response = await request(app).get('/api/ai-compute/metrics?hostId=' + host).set('x-test-role','admin');
  expect(response.status).toBe(503); expect(response.body.connection.reason).toBe('refused');
  expect(service.execute).not.toHaveBeenCalled();
});
