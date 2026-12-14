'use strict';

// Reverse Proxy P1 — T7: routes (RBAC + visibility + validation + audit) against
// a real in-memory SQLite, plus the orchestrator's persistence (findings diff
// new/resolved, snapshot, certificates) with injected Docker fakes. The docker
// daemon itself is never touched.

process.env.APP_SECRET = 'test-secret-for-reverse-proxy-routes';
process.env.APP_ENV = 'test';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'test-encryption-key-for-jest-32chars';
process.env.DB_PATH = ':memory:';
process.env.ADMIN_PASSWORD = 'RpRouteTest123!';

const request = require('supertest');
const express = require('express');
const cookieParser = require('cookie-parser');

const app = express();
app.use(express.json());
app.use(cookieParser());

const { getDb } = require('../db');
const db = getDb();

const authService = require('../services/auth');
authService.seedAdmin();

const reverseProxy = require('../services/reverse-proxy');
const hostPermissions = require('../services/host-permissions');

app.use('/api/auth', require('../routes/auth'));
app.use('/api/reverse-proxy', require('../routes/reverse-proxy'));

let adminToken, viewerToken, operatorToken;
const as = token => ({ Authorization: `Bearer ${token}` });

async function login(username, password) {
  const res = await request(app).post('/api/auth/login').send({ username, password });
  if (!res.body.token) throw new Error(`login failed for ${username}`);
  return res.body.token;
}

function seedInstance(over = {}) {
  const result = db.prepare(`INSERT INTO rp_instances
    (host_id, container_id, container_name, kind, flavor, providers_json, networks_json, api_access_method)
    VALUES (@hostId, @containerId, @containerName, 'traefik', @flavor, @providers, @networks, 'none')`)
    .run({
      hostId: 1, containerId: 'traefik-cid', containerName: 'traefik', flavor: 'v2',
      providers: JSON.stringify({ docker: { network: 'proxy_default', exposedByDefault: false }, file: null, swarm: null }),
      networks: JSON.stringify(['proxy_default']),
      ...over,
    });
  return Number(result.lastInsertRowid);
}

beforeAll(async () => {
  require('./helpers/seedTestAdmin').clearMustChange('admin');
  // Migration 077 seeds the legacy "everyone sees every host" default; turn it
  // off so the visibility assertions exercise the per-host grant path.
  hostPermissions.setLegacyDefault(false);
  adminToken = await login('admin', 'RpRouteTest123!');
  await authService.createUser({ username: 'rp-viewer', email: null, password: 'RpViewer123!!', role: 'viewer' });
  await authService.createUser({ username: 'rp-operator', email: null, password: 'RpOperator123!!', role: 'operator' });
  viewerToken = await login('rp-viewer', 'RpViewer123!!');
  operatorToken = await login('rp-operator', 'RpOperator123!!');
});

afterEach(() => jest.restoreAllMocks());

describe('routes — RBAC and host visibility', () => {
  let instanceId;
  beforeAll(() => { instanceId = seedInstance(); });

  it('requires auth everywhere', async () => {
    expect((await request(app).get('/api/reverse-proxy/instances')).status).toBe(401);
    expect((await request(app).post(`/api/reverse-proxy/instances/${instanceId}/scan`)).status).toBe(401);
  });

  it('admin sees the instance with finding/cert counters', async () => {
    const res = await request(app).get('/api/reverse-proxy/instances').set(as(adminToken));
    expect(res.status).toBe(200);
    const instance = res.body.instances.find(i => i.id === instanceId);
    expect(instance).toMatchObject({ containerName: 'traefik', flavor: 'v2', acmeReadEnabled: false });
    expect(instance.findings).toEqual({ critical: 0, warning: 0, info: 0 });
  });

  it('a user without a grant on the host sees nothing (list empty, detail 404)', async () => {
    const list = await request(app).get('/api/reverse-proxy/instances').set(as(viewerToken));
    expect(list.status).toBe(200);
    expect(list.body.instances).toEqual([]);
    expect((await request(app).get(`/api/reverse-proxy/instances/${instanceId}`).set(as(viewerToken))).status).toBe(404);
    expect((await request(app).get(`/api/reverse-proxy/instances/${instanceId}/findings`).set(as(viewerToken))).status).toBe(404);
  });

  it('viewer is read-only even with a view grant: every mutation is 403', async () => {
    const viewer = db.prepare("SELECT id FROM users WHERE username = 'rp-viewer'").get();
    hostPermissions.grant({ hostId: 1, userId: viewer.id, permission: 'view' }, null);
    expect((await request(app).get(`/api/reverse-proxy/instances/${instanceId}`).set(as(viewerToken))).status).toBe(200);
    expect((await request(app).post(`/api/reverse-proxy/instances/${instanceId}/scan`).set(as(viewerToken))).status).toBe(403);
    expect((await request(app).post('/api/reverse-proxy/hosts/1/detect').set(as(viewerToken))).status).toBe(403);
    expect((await request(app).put(`/api/reverse-proxy/instances/${instanceId}/settings`).set(as(viewerToken)).send({ ignored: true })).status).toBe(403);
    expect((await request(app).post('/api/reverse-proxy/findings/1/acknowledge').set(as(viewerToken))).status).toBe(403);
  });

  it('operator can scan (audited) but cannot change settings', async () => {
    const operator = db.prepare("SELECT id FROM users WHERE username = 'rp-operator'").get();
    hostPermissions.grant({ hostId: 1, userId: operator.id, permission: 'operate' }, null);
    jest.spyOn(reverseProxy, 'scanInstance').mockResolvedValue({ ok: true, findings: { added: 0, resolved: 0, active: 0 } });
    const scan = await request(app).post(`/api/reverse-proxy/instances/${instanceId}/scan`).set(as(operatorToken));
    expect(scan.status).toBe(200);
    expect(reverseProxy.scanInstance).toHaveBeenCalledWith(1, instanceId);
    const audit = db.prepare("SELECT * FROM audit_log WHERE action = 'reverse_proxy_scan' ORDER BY id DESC").get();
    expect(audit).toBeTruthy();
    expect(audit.username).toBe('rp-operator');
    expect(audit.target_id).toBe(String(instanceId));
    expect((await request(app).put(`/api/reverse-proxy/instances/${instanceId}/settings`).set(as(operatorToken)).send({ ignored: true })).status).toBe(403);
  });

  it('settings: whitelist only, typed, audited; acme opt-in is admin-only by this route', async () => {
    const bad = await request(app).put(`/api/reverse-proxy/instances/${instanceId}/settings`).set(as(adminToken)).send({ nuke: true });
    expect(bad.status).toBe(400);
    const badType = await request(app).put(`/api/reverse-proxy/instances/${instanceId}/settings`).set(as(adminToken)).send({ acme_read_enabled: 'yes' });
    expect(badType.status).toBe(400);
    const badPort = await request(app).put(`/api/reverse-proxy/instances/${instanceId}/settings`).set(as(adminToken)).send({ api_port: 99999 });
    expect(badPort.status).toBe(400);
    const ok = await request(app).put(`/api/reverse-proxy/instances/${instanceId}/settings`).set(as(adminToken)).send({ acme_read_enabled: true, api_port: 8080 });
    expect(ok.status).toBe(200);
    expect(ok.body.acmeReadEnabled).toBe(true);
    expect(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'reverse_proxy_settings_update'").get().n).toBeGreaterThan(0);
  });

  it('acknowledge records the user and is audited', async () => {
    db.prepare(`INSERT INTO rp_findings (instance_id, kind, severity, target_ref, details_json, first_seen, last_seen)
      VALUES (?, 'upstream_ambiguous_alias', 'warning', 'alias:app@proxy_default', '{}', datetime('now'), datetime('now'))`)
      .run(instanceId);
    const finding = db.prepare('SELECT id FROM rp_findings ORDER BY id DESC').get();
    const res = await request(app).post(`/api/reverse-proxy/findings/${finding.id}/acknowledge`).set(as(operatorToken));
    expect(res.status).toBe(200);
    const row = db.prepare('SELECT * FROM rp_findings WHERE id = ?').get(finding.id);
    expect(row.acknowledged_by).toBeTruthy();
    expect(row.acknowledged_at).toBeTruthy();
    expect(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'reverse_proxy_finding_ack'").get().n).toBe(1);
  });

  it('an operator with only a VIEW grant cannot trigger exec paths (scan/detect/ack)', async () => {
    await authService.createUser({ username: 'rp-op-view', email: null, password: 'RpOpView123!!', role: 'operator' });
    const token = await login('rp-op-view', 'RpOpView123!!');
    const user = db.prepare("SELECT id FROM users WHERE username = 'rp-op-view'").get();
    hostPermissions.grant({ hostId: 1, userId: user.id, permission: 'view' }, null);
    // Reads are fine…
    expect((await request(app).get(`/api/reverse-proxy/instances/${instanceId}`).set(as(token))).status).toBe(200);
    // …but anything that runs commands on the host needs an operate grant.
    const scan = await request(app).post(`/api/reverse-proxy/instances/${instanceId}/scan`).set(as(token));
    expect(scan.status).toBe(403);
    expect(scan.body.code).toBe('HOST_ACCESS_DENIED');
    expect((await request(app).post('/api/reverse-proxy/hosts/1/detect').set(as(token))).status).toBe(403);
    const finding = db.prepare('SELECT id FROM rp_findings ORDER BY id DESC').get();
    expect((await request(app).post(`/api/reverse-proxy/findings/${finding.id}/acknowledge`).set(as(token))).status).toBe(403);
  });

  it('staticConfig is returned to admins only', async () => {
    db.prepare('UPDATE rp_instances SET static_config_json = ? WHERE id = ?')
      .run(JSON.stringify({ api: { insecure: true }, entrypoints: { web: { address: ':80' } } }), instanceId);
    const admin = await request(app).get(`/api/reverse-proxy/instances/${instanceId}`).set(as(adminToken));
    expect(admin.body.staticConfig).toMatchObject({ api: { insecure: true } });
    const viewer = await request(app).get(`/api/reverse-proxy/instances/${instanceId}`).set(as(viewerToken));
    expect(viewer.status).toBe(200);
    expect(viewer.body.staticConfig).toBeNull();
    const list = await request(app).get('/api/reverse-proxy/instances').set(as(viewerToken));
    expect(list.body.instances.find(i => i.id === instanceId).staticConfig).toBeNull();
  });

  it('a scan already in progress answers 409', async () => {
    jest.spyOn(reverseProxy, 'scanInstance').mockResolvedValue({ ok: false, error: 'scan_in_progress' });
    const res = await request(app).post(`/api/reverse-proxy/instances/${instanceId}/scan`).set(as(operatorToken));
    expect(res.status).toBe(409);
  });

  it('validates ids and host_id as integers', async () => {
    expect((await request(app).get('/api/reverse-proxy/instances?host_id=abc').set(as(adminToken))).status).toBe(400);
    expect((await request(app).get('/api/reverse-proxy/instances/drop-tables').set(as(adminToken))).status).toBe(404);
    expect((await request(app).post('/api/reverse-proxy/hosts/abc/detect').set(as(adminToken))).status).toBe(400);
  });

  it('DELETE removes the instance with its children, admin-only, audited', async () => {
    const id = seedInstance({ containerName: 'traefik-gone' });
    db.prepare(`INSERT INTO rp_findings (instance_id, kind, severity, target_ref, details_json, first_seen, last_seen)
      VALUES (?, 'router_dangling', 'warning', 'router:x', '{}', datetime('now'), datetime('now'))`).run(id);
    db.prepare(`INSERT INTO rp_routes_snapshot (instance_id, captured_at, payload_json) VALUES (?, datetime('now'), '{}')`).run(id);
    // Operator cannot delete (settings-level action), admin can.
    expect((await request(app).delete(`/api/reverse-proxy/instances/${id}`).set(as(operatorToken))).status).toBe(403);
    const res = await request(app).delete(`/api/reverse-proxy/instances/${id}`).set(as(adminToken));
    expect(res.status).toBe(200);
    expect(db.prepare('SELECT COUNT(*) n FROM rp_instances WHERE id = ?').get(id).n).toBe(0);
    expect(db.prepare('SELECT COUNT(*) n FROM rp_findings WHERE instance_id = ?').get(id).n).toBe(0);
    expect(db.prepare('SELECT COUNT(*) n FROM rp_routes_snapshot WHERE instance_id = ?').get(id).n).toBe(0);
    expect(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'reverse_proxy_instance_delete'").get().n).toBe(1);
  });
});

describe('orchestrator — scan persists findings and resolves them (injected Docker fakes)', () => {
  // Real detect + correlate; fake Docker and collectors. Models the incident:
  // scan 1 sees the upstream off the proxy network, scan 2 sees it back.
  const traefikInspect = {
    Id: 'tf-1', Name: '/traefik',
    Config: {
      Image: 'local/sec-traefik-v2-11:20261118',
      Cmd: [
        '--providers.docker=true', '--providers.docker.exposedbydefault=false',
        '--providers.docker.network=proxy_default', '--entrypoints.websecure.address=:443',
      ],
      Env: [], Labels: {},
    },
    Mounts: [], State: { Status: 'running' },
    NetworkSettings: { Networks: { proxy_default: { IPAddress: '172.20.0.2', Aliases: ['traefik'] } } },
    HostConfig: { PortBindings: {} },
  };
  const appContainer = onProxy => ({
    Id: 'dd-1', Name: '/docker-dash',
    Config: { Image: 'docker-dash:latest', Cmd: ['node'], Env: [], Labels: {} },
    Mounts: [], State: { Status: 'running' },
    NetworkSettings: {
      Networks: onProxy
        ? { proxy_default: { IPAddress: '172.20.0.5', Aliases: ['app', 'docker-dash'] } }
        : { dd_default: { IPAddress: '172.19.0.5', Aliases: ['app', 'docker-dash'] } },
    },
    HostConfig: { PortBindings: {} },
  });

  const model = url => ({
    routers: [{ name: 'docker-dash', rule: 'Host(`docker.amond.ro`)', hosts: ['docker.amond.ro'], service: 'docker-dash', source: 'file' }],
    services: [{ name: 'docker-dash', source: 'file', servers: [{ url }], containerId: null }],
    middlewares: [], skipped: [], partial: [], tlsCertFiles: [],
  });

  const makeDeps = (onProxy, url, notifications) => ({
    dockerService: {
      getDocker: () => ({
        listContainers: async () => [{ Id: 'tf-1' }, { Id: 'dd-1' }],
        getContainer: id => ({
          inspect: async () => (id === 'tf-1' || id === 'traefik' ? traefikInspect : appContainer(onProxy)),
        }),
      }),
    },
    detect: require('../services/reverse-proxy/detect'),
    collect: { collectRoutingModel: async () => model(url) },
    tlsProbe: { probeInstance: async () => [] },
    acmeStore: { readAcmeStore: async () => ({ ok: false, error: 'not_enabled', certificates: [], findings: [], account: null }) },
    traefikClient: { fetchApi: async () => { throw new Error('unused'); } },
    containerFiles: { readContainerFile: async () => { throw new Error('unused'); } },
    correlate: require('../services/reverse-proxy/correlate').correlate,
    notifications,
    certificates: require('../services/certificates'),
  });

  it('scan 1 persists the critical finding + notifies; scan 2 resolves it', async () => {
    const instanceId = seedInstance({ containerId: 'tf-1', containerName: 'traefik-scan-test' });
    const notifications = { create: jest.fn() };

    // Scan 1 — container off the proxy network, upstream IP on its own network.
    const first = await reverseProxy.scanInstance(1, instanceId, makeDeps(false, 'http://172.19.0.5:8101', notifications));
    expect(first.ok).toBe(true);
    expect(first.findings.added).toBeGreaterThanOrEqual(1);
    const open = db.prepare("SELECT * FROM rp_findings WHERE instance_id = ? AND resolved_at IS NULL").all(instanceId);
    const incident = open.find(f => f.kind === 'upstream_unreachable_network');
    expect(incident).toBeTruthy();
    expect(incident.severity).toBe('critical');
    expect(JSON.parse(incident.details_json).container).toBe('docker-dash');
    expect(notifications.create).toHaveBeenCalledTimes(1);
    expect(notifications.create.mock.calls[0][0].title).toContain('critical');

    // Snapshot persisted and parseable.
    const snapshot = db.prepare('SELECT * FROM rp_routes_snapshot WHERE instance_id = ?').get(instanceId);
    expect(snapshot).toBeTruthy();
    expect(JSON.parse(snapshot.payload_json).chains[0].state).toBe('critical');

    // Scan 2 — reconnected: same finding key disappears → resolved_at set, no new notification.
    const second = await reverseProxy.scanInstance(1, instanceId, makeDeps(true, 'http://172.20.0.5:8101', notifications));
    expect(second.ok).toBe(true);
    const resolved = db.prepare("SELECT * FROM rp_findings WHERE instance_id = ? AND kind = 'upstream_unreachable_network'").get(instanceId);
    expect(resolved.resolved_at).toBeTruthy();
    expect(notifications.create).toHaveBeenCalledTimes(1);
    const instanceRow = db.prepare('SELECT * FROM rp_instances WHERE id = ?').get(instanceId);
    expect(instanceRow.last_scan_at).toBeTruthy();
    expect(instanceRow.last_error).toBeNull();
  });

  it('a vanished container sets last_error instead of throwing', async () => {
    const instanceId = seedInstance({ containerId: 'gone-1', containerName: 'traefik-gone' });
    const deps = makeDeps(true, 'http://x:1', { create: jest.fn() });
    deps.dockerService = {
      getDocker: () => ({
        listContainers: async () => [],
        getContainer: () => ({ inspect: async () => { throw new Error('no such container'); } }),
      }),
    };
    const result = await reverseProxy.scanInstance(1, instanceId, deps);
    expect(result).toEqual({ ok: false, error: 'container_not_found' });
    expect(db.prepare('SELECT last_error FROM rp_instances WHERE id = ?').get(instanceId).last_error).toBeTruthy();
  });

  it('detectInstances upserts and preserves admin opt-ins across re-detection', async () => {
    const deps = makeDeps(true, 'http://x:1', { create: jest.fn() });
    const detected = await reverseProxy.detectInstances(7, deps);
    expect(detected).toHaveLength(1);
    expect(detected[0].containerName).toBe('traefik');
    db.prepare('UPDATE rp_instances SET acme_read_enabled = 1 WHERE host_id = 7').run();
    await reverseProxy.detectInstances(7, deps);
    const rows = db.prepare('SELECT * FROM rp_instances WHERE host_id = 7').all();
    expect(rows).toHaveLength(1);
    expect(rows[0].acme_read_enabled).toBe(1);
    expect(rows[0].flavor).toBe('v2');
  });
});
