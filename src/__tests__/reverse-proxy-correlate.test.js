'use strict';

// Reverse Proxy P1 — T5: the correlation core. Pure data in, findings out.
// The mandatory scenarios reproduce the two real incidents:
//  1. 2026-12-13 — a container recreation dropped docker-dash off the proxy
//     network; health stayed green, Traefik served 502.
//  2. 2026-08 (VPS) — the generic compose alias `app` shared by 12 containers
//     on proxy_default made `http://app:3000` resolve into another stack.

const { correlate, FINDING_KINDS, _internals } = require('../services/reverse-proxy/correlate');

const TRAEFIK = {
  containerId: 'traefik-1',
  containerName: 'traefik',
  networks: ['proxy_default'],
  providers: { docker: { network: 'proxy_default', exposedByDefault: false }, file: { directory: '/dynamic' } },
  apiInsecure: false,
  apiPublished: false,
};

function container(id, name, networks, state = 'running') {
  return { id, name, state, networks };
}

const kinds = result => result.findings.map(f => f.kind);
const byKind = (result, kind) => result.findings.filter(f => f.kind === kind);

describe('correlate — the motivating incident', () => {
  const model = {
    routers: [{ name: 'docker-dash', rule: 'Host(`docker.amond.ro`)', hosts: ['docker.amond.ro'], service: 'docker-dash', source: 'file' }],
    services: [{ name: 'docker-dash', source: 'file', servers: [{ url: 'http://172.19.0.5:8101' }], containerId: null }],
    middlewares: [],
  };

  it('flags upstream_unreachable_network (critical) when the container left the proxy network', () => {
    // The recreated container kept its IP on its own compose network only.
    const containers = [
      container('dd-1', 'docker-dash', { dockerdash_default: { ipAddress: '172.19.0.5', aliases: ['app', 'docker-dash'] } }),
    ];
    const result = correlate({ instance: TRAEFIK, model, containers });
    const findings = byKind(result, 'upstream_unreachable_network');
    expect(findings).toHaveLength(1);
    expect(findings[0].severity).toBe('critical');
    // The finding names the container and the networks on both sides.
    expect(findings[0].details.container).toBe('docker-dash');
    expect(findings[0].details.containerNetworks).toEqual(['dockerdash_default']);
    expect(findings[0].details.traefikNetworks).toEqual(['proxy_default']);
    expect(result.chains[0].state).toBe('critical');
  });

  it('is clean again once the container is back on the proxy network (resolution path)', () => {
    const containers = [
      container('dd-1', 'docker-dash', {
        dockerdash_default: { ipAddress: '172.19.0.5', aliases: ['app'] },
        proxy_default: { ipAddress: '172.20.0.7', aliases: ['app', 'docker-dash'] },
      }),
    ];
    // Upstream now points at the proxy-network IP.
    const healthyModel = JSON.parse(JSON.stringify(model));
    healthyModel.services[0].servers[0].url = 'http://172.20.0.7:8101';
    const result = correlate({ instance: TRAEFIK, model: healthyModel, containers });
    expect(byKind(result, 'upstream_unreachable_network')).toHaveLength(0);
    expect(result.chains[0].state).toBe('ok');
    expect(result.chains[0].upstreams[0].container.name).toBe('docker-dash');
    expect(result.chains[0].upstreams[0].network).toBe('proxy_default');
  });

  it('flags upstream_missing when no container owns the upstream IP at all', () => {
    const result = correlate({ instance: TRAEFIK, model, containers: [] });
    expect(byKind(result, 'upstream_missing')).toHaveLength(1);
    expect(byKind(result, 'upstream_missing')[0].severity).toBe('critical');
  });
});

describe('correlate — ambiguous aliases (the VPS case, live data: alias "app" ×12)', () => {
  const twelve = Array.from({ length: 12 }, (_, i) =>
    container(`c-${i}`, `stack${i}-app-1`, { proxy_default: { ipAddress: `172.20.0.${10 + i}`, aliases: ['app'] } }));

  it('is critical when an upstream actually references the shared alias', () => {
    const model = {
      routers: [{ name: 'portal', rule: 'Host(`portal.amond.ro`)', hosts: ['portal.amond.ro'], service: 'portal', source: 'file' }],
      services: [{ name: 'portal', source: 'file', servers: [{ url: 'http://app:3000' }], containerId: null }],
      middlewares: [],
    };
    const result = correlate({ instance: TRAEFIK, model, containers: twelve });
    const findings = byKind(result, 'upstream_ambiguous_alias');
    expect(findings).toHaveLength(1);
    expect(findings[0].severity).toBe('critical');
    expect(findings[0].targetRef).toBe('alias:app@proxy_default');
    expect(findings[0].details.referenced).toBe(true);
    expect(findings[0].details.containerCount).toBe(12);
    expect(findings[0].details.containers).toHaveLength(12);
    expect(result.chains[0].state).toBe('critical');
  });

  it('is a warning when the alias is shared but nothing routes through it', () => {
    const model = { routers: [], services: [], middlewares: [] };
    const result = correlate({ instance: TRAEFIK, model, containers: twelve });
    const findings = byKind(result, 'upstream_ambiguous_alias');
    expect(findings).toHaveLength(1);
    expect(findings[0].severity).toBe('warning');
    expect(findings[0].details.referenced).toBe(false);
  });

  it('does not flag the same alias on a network Traefik is not attached to', () => {
    const elsewhere = twelve.map(c => ({ ...c, networks: { other_net: c.networks.proxy_default } }));
    const result = correlate({ instance: TRAEFIK, model: { routers: [], services: [], middlewares: [] }, containers: elsewhere });
    expect(byKind(result, 'upstream_ambiguous_alias')).toHaveLength(0);
  });
});

describe('correlate — name upstreams and the unknown (grey) states', () => {
  it('resolves a unique alias on a shared network to OK', () => {
    const model = {
      routers: [{ name: 'kc', rule: 'Host(`kc.amond.ro`)', hosts: ['kc.amond.ro'], service: 'kc', source: 'file' }],
      services: [{ name: 'kc', source: 'file', servers: [{ url: 'http://keycloak:8080' }], containerId: null }],
      middlewares: [],
    };
    const containers = [container('kc-1', 'keycloak', { proxy_default: { ipAddress: '172.20.0.9', aliases: ['keycloak'] } })];
    const result = correlate({ instance: TRAEFIK, model, containers });
    expect(result.findings).toHaveLength(0);
    expect(result.chains[0].upstreams[0].container.name).toBe('keycloak');
  });

  it('flags upstream_unresolvable (critical) for a dotless name no container answers to', () => {
    const model = {
      routers: [{ name: 'ghost', rule: 'Host(`g.amond.ro`)', hosts: ['g.amond.ro'], service: 'ghost', source: 'file' }],
      services: [{ name: 'ghost', source: 'file', servers: [{ url: 'http://ghost-app:2368' }], containerId: null }],
      middlewares: [],
    };
    const result = correlate({ instance: TRAEFIK, model, containers: [] });
    expect(byKind(result, 'upstream_unresolvable')).toHaveLength(1);
    expect(byKind(result, 'upstream_unresolvable')[0].severity).toBe('critical');
  });

  it('treats a dotted external hostname as unknown, not a finding', () => {
    const model = {
      routers: [{ name: 'ext', rule: 'Host(`ext.amond.ro`)', hosts: ['ext.amond.ro'], service: 'ext', source: 'file' }],
      services: [{ name: 'ext', source: 'file', servers: [{ url: 'https://api.external.example.com' }], containerId: null }],
      middlewares: [],
    };
    const result = correlate({ instance: TRAEFIK, model, containers: [] });
    expect(result.findings).toHaveLength(0);
    expect(result.chains[0].state).toBe('unknown');
  });

  it('marks a router with an incomprehensible rule unknown without inventing findings', () => {
    const model = {
      routers: [{ name: 'weird', rule: 'HostRegexp(`{s:.+}.x`)', hosts: null, service: 'weird', source: 'file' }],
      services: [{ name: 'weird', source: 'file', servers: [{ url: 'http://10.0.0.9:80' }], containerId: null }],
      middlewares: [],
    };
    const containers = [container('w-1', 'weird', { proxy_default: { ipAddress: '10.0.0.9', aliases: [] } })];
    const result = correlate({ instance: TRAEFIK, model, containers });
    expect(result.findings).toHaveLength(0);
    expect(result.chains[0].state).toBe('unknown');
  });
});

describe('correlate — docker-provider (label) services', () => {
  const labelModel = (containerId, name = 'whoami') => ({
    routers: [{ name, rule: 'Host(`w.amond.ro`)', hosts: ['w.amond.ro'], service: name, source: 'labels', containerId }],
    services: [{ name, source: 'labels', servers: [], port: '80', containerId, containerName: name }],
    middlewares: [],
  });

  it('OK when the labeled container sits on the provider network', () => {
    const containers = [container('wh-1', 'whoami', { proxy_default: { ipAddress: '172.20.0.3', aliases: ['whoami'] } })];
    const result = correlate({ instance: TRAEFIK, model: labelModel('wh-1'), containers });
    expect(result.findings).toHaveLength(0);
    expect(result.chains[0].state).toBe('ok');
    expect(result.chains[0].upstreams[0].network).toBe('proxy_default');
  });

  it('upstream_unreachable_network when the labeled container shares no network with Traefik', () => {
    const containers = [container('wh-1', 'whoami', { app_default: { ipAddress: '172.30.0.3', aliases: ['whoami'] } })];
    const result = correlate({ instance: TRAEFIK, model: labelModel('wh-1'), containers });
    expect(byKind(result, 'upstream_unreachable_network')).toHaveLength(1);
  });

  it('upstream_wrong_network (warning) when it misses providers.docker.network but still shares one', () => {
    const instance = { ...TRAEFIK, networks: ['proxy_default', 'edge_net'] };
    const containers = [container('wh-1', 'whoami', { edge_net: { ipAddress: '172.31.0.3', aliases: ['whoami'] } })];
    const result = correlate({ instance, model: labelModel('wh-1'), containers });
    const findings = byKind(result, 'upstream_wrong_network');
    expect(findings).toHaveLength(1);
    expect(findings[0].severity).toBe('warning');
    expect(findings[0].details.expectedNetwork).toBe('proxy_default');
  });

  it('upstream_missing when the labeled container is gone or stopped', () => {
    expect(kinds(correlate({ instance: TRAEFIK, model: labelModel('gone'), containers: [] })))
      .toContain('upstream_missing');
    const stopped = [container('wh-1', 'whoami', { proxy_default: { ipAddress: '172.20.0.3', aliases: [] } }, 'exited')];
    const result = correlate({ instance: TRAEFIK, model: labelModel('wh-1'), containers: stopped });
    expect(byKind(result, 'upstream_missing')[0].details.reason).toBe('container_not_running');
  });
});

describe('correlate — dangling routers and services', () => {
  it('router_dangling when the router references a missing service', () => {
    const model = { routers: [{ name: 'r1', rule: 'Host(`a.b`)', hosts: ['a.b'], service: 'nope', source: 'file' }], services: [], middlewares: [] };
    const result = correlate({ instance: TRAEFIK, model, containers: [] });
    expect(byKind(result, 'router_dangling')).toHaveLength(1);
    expect(byKind(result, 'router_dangling')[0].details.reason).toBe('service_not_found');
    expect(result.chains[0].state).toBe('warning');
  });

  it('router_dangling when a file service has zero servers', () => {
    const model = {
      routers: [{ name: 'r1', rule: 'Host(`a.b`)', hosts: ['a.b'], service: 's1', source: 'file' }],
      services: [{ name: 's1', source: 'file', servers: [], containerId: null }],
      middlewares: [],
    };
    const result = correlate({ instance: TRAEFIK, model, containers: [] });
    expect(byKind(result, 'router_dangling')[0].details.reason).toBe('service_has_no_servers');
  });

  it('evaluates services no router references (their findings still matter)', () => {
    const model = {
      routers: [],
      services: [{ name: 'orphan', source: 'file', servers: [{ url: 'http://172.19.0.9:80' }], containerId: null }],
      middlewares: [],
    };
    const result = correlate({ instance: TRAEFIK, model, containers: [] });
    expect(kinds(result)).toContain('upstream_missing');
  });

  it('@internal services are never dangling (secure-dashboard setup)', () => {
    const model = {
      routers: [
        { name: 'dashboard', rule: 'Host(`traefik.x.io`)', hosts: ['traefik.x.io'], service: 'api@internal', source: 'labels' },
        { name: 'redirect', rule: 'Host(`x.io`)', hosts: ['x.io'], service: 'noop@internal', source: 'file' },
      ],
      // The API merge adds the built-in with zero servers — still not a finding.
      services: [{ name: 'api@internal', source: 'api', servers: [], containerId: null }],
      middlewares: [],
    };
    const result = correlate({ instance: TRAEFIK, model, containers: [] });
    expect(byKind(result, 'router_dangling')).toHaveLength(0);
    expect(result.chains.map(c => c.state)).toEqual(['ok', 'ok']);
  });

  it('provider-suffixed references resolve to the bare stored name (and back)', () => {
    const model = {
      routers: [
        { name: 'r1', rule: 'Host(`a.b`)', hosts: ['a.b'], service: 'web@file', source: 'file' },
        { name: 'r2', rule: 'Host(`c.d`)', hosts: ['c.d'], service: 'plain', source: 'file' },
      ],
      services: [
        { name: 'web', source: 'file', servers: [{ url: 'http://172.19.0.9:80' }], containerId: null },
        { name: 'plain@file', source: 'api', servers: [{ url: 'http://172.19.0.9:81' }], containerId: null },
      ],
      middlewares: [],
    };
    const result = correlate({
      instance: TRAEFIK, model,
      containers: [{ id: 'c9', name: 'web', state: 'running', networks: { proxy_default: { ipAddress: '172.19.0.9', aliases: [] } } }],
    });
    expect(byKind(result, 'router_dangling')).toHaveLength(0);
  });

  it('flags an invalid upstream URL as unresolvable', () => {
    const model = {
      routers: [],
      services: [{ name: 'bad', source: 'file', servers: [{ url: 'not a url' }], containerId: null }],
      middlewares: [],
    };
    expect(kinds(correlate({ instance: TRAEFIK, model, containers: [] }))).toContain('upstream_unresolvable');
  });
});

describe('correlate — posture findings', () => {
  const emptyModel = { routers: [], services: [], middlewares: [] };

  it('api_public (critical) only when insecure AND published', () => {
    const published = correlate({ instance: { ...TRAEFIK, apiInsecure: true, apiPublished: true }, model: emptyModel, containers: [] });
    expect(byKind(published, 'api_public')).toHaveLength(1);
    expect(byKind(published, 'api_public')[0].severity).toBe('critical');
    const internalOnly = correlate({ instance: { ...TRAEFIK, apiInsecure: true, apiPublished: false }, model: emptyModel, containers: [] });
    expect(byKind(internalOnly, 'api_public')).toHaveLength(0);
  });

  it('exposed_by_default when the docker provider routes everything', () => {
    const instance = { ...TRAEFIK, providers: { docker: { network: 'proxy_default', exposedByDefault: true } } };
    expect(kinds(correlate({ instance, model: emptyModel, containers: [] }))).toContain('exposed_by_default');
  });

  it('resolver_staging and acme_not_persistent from the detect acme summary', () => {
    const result = correlate({
      instance: TRAEFIK, model: emptyModel, containers: [],
      acmeResolvers: [
        { resolver: 'le', caEnv: 'staging', mount: { type: 'volume', name: 'le_data' } },
        { resolver: 'ephemeral', caEnv: 'production', mount: null, storage: '/acme.json' },
      ],
    });
    expect(kinds(result)).toEqual(expect.arrayContaining(['resolver_staging', 'acme_not_persistent']));
  });

  it('default_cert_served from TLS probe results, acme findings passed through', () => {
    const result = correlate({
      instance: TRAEFIK, model: emptyModel, containers: [],
      probeResults: [
        { hostname: 'ok.amond.ro', ok: true, defaultCert: false },
        { hostname: 'broken.amond.ro', ok: true, defaultCert: true },
        { hostname: 'down.amond.ro', ok: false },
      ],
      acmeFindings: [{ kind: 'acme_bad_mode', severity: 'warning', details: { mode: '644' } }],
    });
    const served = byKind(result, 'default_cert_served');
    expect(served).toHaveLength(1);
    expect(served[0].targetRef).toBe('host:broken.amond.ro');
    expect(kinds(result)).toContain('acme_bad_mode');
  });

  it('deduplicates findings by kind + targetRef', () => {
    const model = {
      routers: [],
      services: [
        { name: 's1', source: 'file', servers: [{ url: 'http://172.19.0.5:81' }, { url: 'http://172.19.0.5:82' }], containerId: null },
      ],
      middlewares: [],
    };
    const result = correlate({ instance: TRAEFIK, model, containers: [] });
    expect(byKind(result, 'upstream_missing')).toHaveLength(1);
  });
});

describe('correlate — purity and internals', () => {
  it('declares every finding kind the UI knows about', () => {
    expect(FINDING_KINDS).toEqual(expect.arrayContaining([
      'upstream_unreachable_network', 'upstream_missing', 'upstream_wrong_network',
      'upstream_unresolvable', 'upstream_ambiguous_alias', 'router_dangling',
      'api_public', 'acme_not_persistent', 'acme_bad_mode', 'resolver_staging',
      'exposed_by_default', 'default_cert_served',
    ]));
  });

  it('imports no I/O module at all (fs, dockerode, child_process, net, http banned)', () => {
    const fs = require('fs');
    const path = require('path');
    const source = fs.readFileSync(path.join(__dirname, '..', 'services', 'reverse-proxy', 'correlate.js'), 'utf8');
    expect(source).not.toMatch(/require\(/);
  });

  it('upstreamHost parses hosts and rejects junk', () => {
    const { upstreamHost } = _internals;
    expect(upstreamHost('http://app:3000')).toBe('app');
    expect(upstreamHost('https://API.Example.COM')).toBe('api.example.com');
    expect(upstreamHost('not a url')).toBeNull();
    expect(upstreamHost('')).toBeNull();
    expect(upstreamHost('http://' + 'a'.repeat(2100))).toBeNull();
  });
});
