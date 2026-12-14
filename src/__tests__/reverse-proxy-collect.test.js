'use strict';

// Reverse Proxy P1 — T4: routing model collection. No Docker: deps injected.

const fs = require('fs');
const path = require('path');
const {
  collectRoutingModel, parseTraefikLabels, extractHostsFromRule,
} = require('../services/reverse-proxy/collect');

const entry = (name, content) => ({
  name, mode: 0o644, size: content ? content.length : 0,
  type: content === undefined ? 'directory' : 'file',
  content: content === undefined ? null : Buffer.from(content),
});

const DOCKER_DASH_YML = `
http:
  routers:
    docker-dash:
      rule: "Host(\`docker-lan.etichete.ro\`)"
      entryPoints: [websecure]
      service: docker-dash
      tls:
        certResolver: le
  services:
    docker-dash:
      loadBalancer:
        servers:
          - url: "http://172.19.0.5:8101"
`;
const MIDDLEWARES_YML = `
http:
  middlewares:
    secHeaders:
      headers:
        frameDeny: true
    office-auth:
      basicAuth:
        users:
          - "admin:$apr1$SECRETHASH$abcdef"
`;
const TLS_YML = `
tls:
  options:
    default:
      minVersion: VersionTLS12
  certificates:
    - certFile: /dynamic/certs/origin.crt
      keyFile: /dynamic/certs/origin.key
`;

const lanFiles = [
  entry('dynamic/'),
  entry('dynamic/docker-dash.yml', DOCKER_DASH_YML),
  entry('dynamic/middlewares.yml', MIDDLEWARES_YML),
  entry('dynamic/coffeetime-reload.signal', ''),
  entry('dynamic/docker-dash.yml.before-origin-cert', 'old'),
  entry('dynamic/tls-options.yml', TLS_YML),
  entry('dynamic/certs/'),
  entry('dynamic/certs/origin.crt', '-----BEGIN CERTIFICATE-----'),
];

const lanInstance = {
  containerId: 'traefik1', containerName: 'ppwr-traefik',
  providers: { docker: null, file: { directory: '/etc/traefik/dynamic', filename: null, watch: true }, swarm: null },
  apiEnabled: false, apiPort: null, networks: ['proxy'], flavor: 'v3',
};

describe('file provider', () => {
  let model;
  beforeAll(async () => {
    model = await collectRoutingModel({ hostId: 0, instance: lanInstance }, {
      listContainers: async () => { throw new Error('must not be called'); },
      readArchiveEntries: async () => lanFiles,
    });
  });

  test('router, service and hosts come from the YAML', () => {
    const r = model.routers.find(x => x.name === 'docker-dash');
    expect(r).toMatchObject({
      hosts: ['docker-lan.etichete.ro'], source: 'file', entryPoints: ['websecure'],
      tls: { certResolver: 'le' }, service: 'docker-dash', containerId: null,
    });
    expect(model.services.find(s => s.name === 'docker-dash').servers).toEqual([{ url: 'http://172.19.0.5:8101' }]);
  });

  test('middlewares carry name and type only', () => {
    expect(model.middlewares).toEqual(expect.arrayContaining([
      { name: 'secHeaders', type: 'headers', source: 'file' },
      { name: 'office-auth', type: 'basicAuth', source: 'file' },
    ]));
    expect(JSON.stringify(model)).not.toContain('SECRETHASH');
    expect(JSON.stringify(model)).not.toContain('admin:');
  });

  test('non-yaml, backup and nested entries are skipped', () => {
    expect(model.skipped).toEqual(expect.arrayContaining([
      'coffeetime-reload.signal', 'docker-dash.yml.before-origin-cert', 'certs/origin.crt',
    ]));
    expect(model.skipped).not.toContain('docker-dash.yml');
  });

  test('only certFile paths are returned, never keyFile', () => {
    expect(model.tlsCertFiles).toEqual(['/dynamic/certs/origin.crt']);
    expect(JSON.stringify(model)).not.toContain('origin.key');
  });

  test('unparsable YAML and read failures are partial, not exceptions', async () => {
    const bad = await collectRoutingModel({ hostId: 0, instance: lanInstance }, {
      readArchiveEntries: async () => [entry('dynamic/'), entry('dynamic/broken.yml', 'a: [unclosed')],
    });
    expect(bad.skipped).toContain('broken.yml');
    expect(bad.partial).toContainEqual({ source: 'file', reason: 'broken.yml unparsable' });

    const failing = await collectRoutingModel({ hostId: 0, instance: lanInstance }, {
      readArchiveEntries: async () => { throw new Error('boom'); },
    });
    expect(failing.partial).toContainEqual({ source: 'file', reason: 'unreadable' });
  });
});

describe('docker labels', () => {
  const whoami = {
    id: 'c1', name: 'whoami', networks: ['proxy'],
    labels: {
      'traefik.enable': 'true',
      'traefik.http.routers.whoami.rule': 'Host(`whoami.etichete.ro`)',
      'traefik.http.routers.whoami.entrypoints': 'websecure,web',
      'traefik.http.routers.whoami.tls.certresolver': 'le',
      'traefik.http.services.whoami.loadbalancer.server.port': '80',
      'traefik.http.middlewares.auth-basic.basicauth.users': 'bob:$apr1$LABELSECRET',
    },
  };
  const bare = { id: 'c2', name: 'bare', networks: ['proxy'], labels: {} };
  const disabled = { id: 'c3', name: 'off', networks: [], labels: { 'traefik.enable': 'false' } };

  test('explicit router: defaults, tls, service port, middleware without value', () => {
    const out = parseTraefikLabels([whoami], { exposedByDefault: false });
    expect(out.routers).toHaveLength(1);
    expect(out.routers[0]).toMatchObject({
      name: 'whoami', hosts: ['whoami.etichete.ro'], service: 'whoami', source: 'labels',
      entryPoints: ['websecure', 'web'], tls: { certResolver: 'le' }, containerId: 'c1', containerName: 'whoami',
    });
    expect(out.services[0]).toMatchObject({ name: 'whoami', port: '80', source: 'labels', containerId: 'c1' });
    expect(out.middlewares).toEqual([{ name: 'auth-basic', type: 'basicauth', source: 'labels' }]);
    expect(JSON.stringify(out)).not.toContain('LABELSECRET');
  });

  test('exposedByDefault=false hides unlabeled containers', () => {
    const out = parseTraefikLabels([bare, disabled], { exposedByDefault: false });
    expect(out.routers).toEqual([]);
  });

  test('exposedByDefault=true exposes unlabeled but not traefik.enable=false', () => {
    const out = parseTraefikLabels([bare, disabled], { exposedByDefault: true });
    expect(out.routers).toHaveLength(1);
    expect(out.routers[0]).toMatchObject({ containerName: 'bare', enabledByDefault: true, rule: null, hosts: null });
  });

  test('stopped containers: skipped when unlabeled, kept when explicitly labeled', () => {
    const stoppedBare = { id: 'c6', name: 'backup-job', networks: [], labels: {}, state: 'exited' };
    const stoppedLabeled = {
      id: 'c7', name: 'web-down', networks: [], state: 'exited',
      labels: { 'traefik.enable': 'true', 'traefik.http.routers.webdown.rule': 'Host(`down.io`)' },
    };
    const out = parseTraefikLabels([stoppedBare, stoppedLabeled, bare], { exposedByDefault: true });
    // Traefik never routes stopped containers: no implicit router for c6.
    expect(out.routers.map(r => r.containerName)).toEqual(['web-down', 'bare']);
  });

  test('router without service label gets an implicit service', () => {
    const out = parseTraefikLabels([{
      id: 'c4', name: 'x', labels: { 'traefik.enable': 'true', 'traefik.http.routers.r.rule': 'Host(`r.io`)', 'traefik.http.routers.r.tls': 'true' },
    }]);
    expect(out.routers[0]).toMatchObject({ service: 'r@docker-implicit', tls: { certResolver: null } });
    expect(out.services[0]).toMatchObject({ name: 'r@docker-implicit', servers: [], port: null });
  });

  test('oversized labels are ignored', () => {
    const out = parseTraefikLabels([{
      id: 'c5', name: 'y', labels: { 'traefik.enable': 'true', 'traefik.http.routers.r.rule': 'Host(`' + 'a'.repeat(1100) + '`)' },
    }]);
    expect(out.routers[0].rule).toBeNull();
  });

  test('collect skips labels when the docker provider is absent and uses it when present', async () => {
    const listContainers = jest.fn(async () => [whoami, { id: 'traefik1', name: 'self', labels: {} }]);
    const none = await collectRoutingModel({ hostId: 1, instance: lanInstance }, { listContainers, readArchiveEntries: async () => [] });
    expect(listContainers).not.toHaveBeenCalled();
    expect(none.routers).toEqual([]);

    const inst = { ...lanInstance, providers: { docker: { exposedByDefault: false }, file: null, swarm: null } };
    const model = await collectRoutingModel({ hostId: 1, instance: inst }, { listContainers });
    expect(model.routers.map(r => r.name)).toEqual(['whoami']);
  });
});

describe('extractHostsFromRule', () => {
  test.each([
    ['Host(`a.com`)', ['a.com']],
    ['Host(`a.com`, `b.com`)', ['a.com', 'b.com']],
    ['Host(`a.com`) || Host(`b.com`)', ['a.com', 'b.com']],
    ['Host(`a.com`) && PathPrefix(`/api`)', ['a.com']],
    ['PathPrefix(`/x`)', []],
    ['Host("quoted.com")', ['quoted.com']],
    ['HostRegexp(`{sub:.+}.x.com`)', []],
    ['Host(`a.com`', null],
    ['hostsni(`db.x.com`)', ['db.x.com']],
    ['Host(`*.wild.com`)', ['*.wild.com']],
    ['Host(`a.com`) || Host(`a.com`)', ['a.com']],
    ['PathPrefix(`/Host(`)', []],
  ])('%s', (rule, expected) => {
    expect(extractHostsFromRule(rule)).toEqual(expected);
  });

  test('too long and non-string rules are null', () => {
    expect(extractHostsFromRule('Host(`a.com`)' + ' '.repeat(3000))).toBeNull();
    expect(extractHostsFromRule(undefined)).toBeNull();
    expect(extractHostsFromRule(42)).toBeNull();
  });
});

describe('API enrichment', () => {
  const apiInstance = {
    ...lanInstance, apiEnabled: true,
    providers: { docker: { exposedByDefault: false }, file: null, swarm: null },
  };
  const containers = [{
    id: 'c1', name: 'whoami',
    labels: { 'traefik.enable': 'true', 'traefik.http.routers.whoami.rule': 'Host(`whoami.etichete.ro`)' },
  }];

  test('enriches matching routers and adds api-only ones, redacting first', async () => {
    const apiFetcher = jest.fn(async () => ({
      routers: {
        'whoami@docker': { rule: 'Host(`whoami.etichete.ro`)', status: 'enabled', error: ['middleware "x" does not exist'] },
        'api@internal': { rule: 'PathPrefix(`/api`)', service: 'api@internal', status: 'enabled', entryPoints: ['traefik'] },
      },
      middlewares: { 'office@file': { type: 'basicauth', basicAuth: { users: ['bob:$apr1$APISECRET'] } } },
    }));
    const model = await collectRoutingModel({ hostId: 0, instance: apiInstance }, { listContainers: async () => containers, apiFetcher });
    expect(apiFetcher).toHaveBeenCalledWith({ path: 'rawdata' });
    const whoami = model.routers.find(r => r.name === 'whoami');
    expect(whoami).toMatchObject({ source: 'labels', status: 'enabled', errors: ['middleware "x" does not exist'] });
    expect(model.routers.find(r => r.name === 'api@internal')).toMatchObject({ source: 'api', hosts: [] });
    expect(model.routers.filter(r => r.name.startsWith('whoami'))).toHaveLength(1);
    expect(model.middlewares).toContainEqual({ name: 'office@file', type: 'basicauth', source: 'api' });
    expect(JSON.stringify(model)).not.toContain('APISECRET');
  });

  test('secret-looking NAMES survive: only entry values are redacted', async () => {
    const apiFetcher = async () => ({
      routers: { 'authelia@docker': { rule: 'Host(`auth.example.com`)', service: 'authelia@docker', status: 'enabled' } },
      services: { 'authelia@docker': { loadBalancer: { servers: [{ url: 'http://172.19.0.9:9091' }] } } },
      middlewares: { 'keycloak-auth@file': { type: 'forwardauth', forwardAuth: { address: 'http://keycloak:8080' } } },
    });
    const model = await collectRoutingModel({ hostId: 0, instance: apiInstance }, { listContainers: async () => [], apiFetcher });
    expect(model.routers.find(r => r.name === 'authelia@docker')).toMatchObject({ source: 'api', status: 'enabled' });
    expect(model.services.find(s => s.name === 'authelia@docker')?.servers).toEqual([{ url: 'http://172.19.0.9:9091' }]);
    expect(model.middlewares).toContainEqual({ name: 'keycloak-auth@file', type: 'forwardauth', source: 'api' });
  });

  test('a throwing fetcher marks api partial and keeps the rest', async () => {
    const model = await collectRoutingModel({ hostId: 0, instance: apiInstance }, {
      listContainers: async () => containers,
      apiFetcher: async () => { throw new Error('ECONNREFUSED'); },
    });
    expect(model.partial).toContainEqual({ source: 'api', reason: 'unavailable' });
    expect(model.routers.map(r => r.name)).toEqual(['whoami']);
  });

  test('api disabled or no fetcher: no api call, no partial', async () => {
    const model = await collectRoutingModel({ hostId: 0, instance: apiInstance }, { listContainers: async () => containers });
    expect(model.partial).toEqual([]);
  });
});

describe('purity guard', () => {
  test('collect.js does not pull in docker, fs, child_process or traefik-client', () => {
    const src = fs.readFileSync(path.join(__dirname, '../services/reverse-proxy/collect.js'), 'utf8');
    for (const mod of ['dockerode', 'fs', 'child_process', './traefik-client']) {
      expect(src).not.toMatch(new RegExp(`require\\(['"]${mod.replace(/[./]/g, '\\$&')}['"]\\)`));
    }
  });
});
