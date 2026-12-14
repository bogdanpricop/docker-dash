'use strict';

// Reverse Proxy P1 — T2: detection + redaction on fixtures modeled on the real
// fleet (deep-spec §5.1): both instances run CUSTOM images whose repository
// name never matches /(^|\/)traefik(:|@|$)/, so the flag namespace has to be
// the primary signal. One is v3 file-provider-only, one is v2 docker+file.

const {
  detectInstanceFromInspect, scoreContainer, parseCliFlags, parseEnvConfig,
  parseStaticConfigFile, flavorOf, DETECTION_THRESHOLD,
} = require('../services/reverse-proxy/detect');
const { redactDeep, REDACTED, maskEmail, isSecretKey } = require('../services/reverse-proxy/redact');

const CF_TOKEN = 'cf-test-token-9a8b7c6d5e4f3a2b1c0d';

// ── Fixtures (shapes taken from real `docker inspect` output) ────────────────

const lanInspect = {
  Id: 'aaa111',
  Name: '/ppwr-traefik',
  Args: [],
  Config: {
    Image: 'local/sec-traefik-v3-3:20261118-hardened',
    Entrypoint: ['/usr/local/bin/traefik'],
    Cmd: [
      '--entryPoints.web.address=:80',
      '--entryPoints.websecure.address=:443',
      '--providers.file.directory=/etc/traefik/dynamic',
      '--providers.file.watch=true',
      '--certificatesresolvers.le.acme.storage=/letsencrypt/acme.json',
      '--certificatesresolvers.le.acme.dnsChallenge.provider=cloudflare',
      '--certificatesresolvers.le.acme.email=administrator@etichete.ro',
      '--log.level=INFO',
    ],
    Env: [`CF_DNS_API_TOKEN=${CF_TOKEN}`, 'PATH=/usr/local/bin'],
    Labels: {},
    WorkingDir: '/',
  },
  Mounts: [
    { Type: 'volume', Name: 'ppwr_ppwr_letsencrypt', Source: '/var/lib/docker/volumes/ppwr_ppwr_letsencrypt/_data', Destination: '/letsencrypt', RW: true },
    { Type: 'bind', Source: '/srv/ppwr/traefik/dynamic', Destination: '/etc/traefik/dynamic', RW: false },
  ],
  NetworkSettings: { Networks: { ppwr_default: { Aliases: ['traefik'] } } },
};

const vpsInspect = {
  Id: 'bbb222',
  Name: '/traefik',
  Args: [],
  Config: {
    Image: 'local/sec-traefik-v2-11:20261118-hardened',
    Entrypoint: ['/traefik'],
    Cmd: [
      '--entrypoints.web.address=:80',
      '--entrypoints.websecure.address=:443',
      '--providers.docker=true',
      '--providers.docker.exposedbydefault=false',
      '--providers.docker.network=proxy_default',
      '--providers.file.directory=/dynamic',
      '--certificatesresolvers.le.acme.storage=/letsencrypt/acme.json',
      '--certificatesresolvers.le.acme.dnschallenge.provider=cloudflare',
    ],
    Env: [`CF_DNS_API_TOKEN=${CF_TOKEN}`],
    Labels: {},
    WorkingDir: '/',
  },
  Mounts: [
    { Type: 'bind', Source: '/srv/docker/proxy/letsencrypt', Destination: '/letsencrypt', RW: true },
    { Type: 'bind', Source: '/srv/docker/proxy/dynamic', Destination: '/dynamic', RW: false },
    { Type: 'bind', Source: '/var/run/docker.sock', Destination: '/var/run/docker.sock', RW: false },
  ],
  NetworkSettings: { Networks: { proxy_default: { Aliases: ['traefik'] } } },
};

const nginxInspect = {
  Id: 'ccc333',
  Name: '/web-frontend',
  Args: ['-g', 'daemon off;'],
  Config: {
    Image: 'nginx:1.27-alpine',
    Entrypoint: ['/docker-entrypoint.sh'],
    Cmd: ['nginx', '-g', 'daemon off;'],
    Env: ['NGINX_VERSION=1.27.0'],
    Labels: {},
  },
  Mounts: [{ Type: 'bind', Source: '/srv/web/nginx.conf', Destination: '/etc/nginx/nginx.conf', RW: false }],
  NetworkSettings: { Networks: { proxy_default: { Aliases: ['app'] } } },
};

// ── Detection ────────────────────────────────────────────────────────────────

describe('detect — real-fleet fixtures', () => {
  it('detects the LAN v3 instance (custom image, file provider only, API off)', () => {
    const instance = detectInstanceFromInspect(lanInspect);
    expect(instance).not.toBeNull();
    expect(instance.kind).toBe('traefik');
    expect(instance.containerName).toBe('ppwr-traefik');
    expect(instance.flavor).toBe('v3');
    expect(instance.configSource).toBe('cli');
    expect(instance.apiEnabled).toBe(false);
    expect(instance.apiPort).toBeNull();
    expect(instance.providers.docker).toBeNull();
    expect(instance.providers.file).toEqual({ directory: '/etc/traefik/dynamic', filename: null, watch: true });
    expect(instance.networks).toEqual(['ppwr_default']);
    expect(instance.signals).toContain('cli_flags');
    // Image name never contributed the primary signal (custom repo name).
    expect(instance.signals).not.toContain('image_official');
  });

  it('maps acme storage through Mounts[] to the named volume (LAN)', () => {
    const instance = detectInstanceFromInspect(lanInspect);
    expect(instance.acme).toHaveLength(1);
    const le = instance.acme[0];
    expect(le.resolver).toBe('le');
    expect(le.storage).toBe('/letsencrypt/acme.json');
    expect(le.caEnv).toBe('production');
    expect(le.challenge).toBe('dns');
    expect(le.dnsProvider).toBe('cloudflare');
    expect(le.mount).toMatchObject({ type: 'volume', name: 'ppwr_ppwr_letsencrypt' });
  });

  it('detects the VPS v2 instance (docker+file providers)', () => {
    const instance = detectInstanceFromInspect(vpsInspect);
    expect(instance).not.toBeNull();
    expect(instance.flavor).toBe('v2');
    expect(instance.providers.docker).toEqual({ network: 'proxy_default', exposedByDefault: false, endpoint: null });
    expect(instance.providers.file.directory).toBe('/dynamic');
    expect(instance.acme[0].mount).toMatchObject({ type: 'bind', source: '/srv/docker/proxy/letsencrypt' });
  });

  it('does NOT detect nginx', () => {
    expect(detectInstanceFromInspect(nginxInspect)).toBeNull();
    expect(scoreContainer(nginxInspect).score).toBeLessThan(DETECTION_THRESHOLD);
  });

  it('parses flags case-insensitively (entryPoints vs entrypoints)', () => {
    const lan = detectInstanceFromInspect(lanInspect);
    expect(lan.staticConfig.entrypoints.websecure.address).toBe(':443');
    const config = parseCliFlags(['--providers.docker.exposedByDefault=false']);
    expect(config.providers.docker.exposedbydefault).toBe(false);
  });

  it('defaults exposedByDefault to true when the flag is absent (posture-relevant)', () => {
    const inspect = JSON.parse(JSON.stringify(vpsInspect));
    inspect.Config.Cmd = inspect.Config.Cmd.filter(f => !f.includes('exposedbydefault'));
    expect(detectInstanceFromInspect(inspect).providers.docker.exposedByDefault).toBe(true);
  });

  it('reads static config from TRAEFIK_* env when there are no CLI flags', () => {
    const inspect = {
      Id: 'ddd', Name: '/edge-proxy',
      Config: {
        Image: 'local/custom-edge:1',
        Cmd: [],
        Env: [
          'TRAEFIK_PROVIDERS_DOCKER=true',
          'TRAEFIK_CERTIFICATESRESOLVERS_LE_ACME_STORAGE=/data/acme.json',
          'TRAEFIK_API_INSECURE=true',
        ],
        Labels: {},
      },
      Mounts: [{ Type: 'volume', Name: 'edge_data', Destination: '/data', RW: true }],
      NetworkSettings: { Networks: {} },
    };
    const instance = detectInstanceFromInspect(inspect);
    expect(instance).not.toBeNull();
    expect(instance.configSource).toBe('env');
    expect(instance.apiEnabled).toBe(true);
    expect(instance.apiInsecure).toBe(true);
    expect(instance.apiPort).toBe(8080);
    expect(instance.acme[0].storage).toBe('/data/acme.json');
  });

  it('reports TOML static config as unsupported, YAML parses with lowercased keys', () => {
    expect(parseStaticConfigFile('[api]\ninsecure = true\n', 'traefik.toml')).toEqual({ unsupported: 'toml' });
    const parsed = parseStaticConfigFile('entryPoints:\n  webSecure:\n    address: ":443"\n', 'traefik.yml');
    expect(parsed.entrypoints.websecure.address).toBe(':443');
  });

  it('derives the flavor from image tags and flags', () => {
    expect(flavorOf({ image: 'traefik:v3.3' })).toBe('v3');
    expect(flavorOf({ image: 'traefik:2.11.3' })).toBe('v2');
    expect(flavorOf({ version: '3.3.1', image: 'local/opaque:1' })).toBe('v3');
    expect(flavorOf({ image: 'local/opaque:1', config: { providers: { swarm: {} } } })).toBe('v3');
    expect(flavorOf({ image: 'local/opaque:latest' })).toBeNull();
  });
});

// ── Redaction ────────────────────────────────────────────────────────────────

describe('redact — nothing secret survives', () => {
  it('redacts values under secret-looking keys, Cloudflare token included', () => {
    const redacted = redactDeep({
      certificatesresolvers: { le: { acme: { storage: '/letsencrypt/acme.json' } } },
      env: { CF_DNS_API_TOKEN: CF_TOKEN, OVH_APPLICATION_SECRET: 'ovh-secret-1' },
      middlewares: { auth: { basicauth: { users: ['admin:$apr1$hash'] } } },
    });
    const serialized = JSON.stringify(redacted);
    expect(serialized).not.toContain(CF_TOKEN);
    expect(serialized).not.toContain('ovh-secret-1');
    expect(serialized).not.toContain('$apr1$');
    expect(redacted.env.CF_DNS_API_TOKEN).toBe(REDACTED);
    // "auth" itself is a secret-family key, so the whole middleware subtree is cut.
    expect(redacted.middlewares.auth).toBe(REDACTED);
    // Non-secret values are preserved.
    expect(redacted.certificatesresolvers.le.acme.storage).toBe('/letsencrypt/acme.json');
  });

  it('never leaks the host env token through the whole detect output', () => {
    for (const inspect of [lanInspect, vpsInspect]) {
      const serialized = JSON.stringify(detectInstanceFromInspect(inspect));
      expect(serialized).not.toContain(CF_TOKEN);
    }
  });

  it('masks the ACME account email in both the resolver summary and the static config', () => {
    const instance = detectInstanceFromInspect(lanInspect);
    expect(instance.acme[0].email).toBe('a***@etichete.ro');
    expect(JSON.stringify(instance)).not.toContain('administrator@etichete.ro');
    expect(maskEmail('bogdan@example.com')).toBe('b***@example.com');
    expect(maskEmail(null)).toBeNull();
  });

  it('matches the secret-key families from the spec and the existing SECRET regex', () => {
    for (const key of ['password', 'clientSecret', 'CF_DNS_API_TOKEN', 'keyFile', 'credentials',
      'users', 'apikey', 'basicAuth', 'Authorization', 'Cookie', 'privateKey']) {
      expect(isSecretKey(key)).toBe(true);
    }
    for (const key of ['address', 'network', 'directory', 'storage', 'rule', 'certFile', 'email']) {
      expect(isSecretKey(key)).toBe(false);
    }
  });

  it('caps recursion depth instead of following hostile nesting', () => {
    let deep = { leaf: 'x' };
    for (let i = 0; i < 40; i++) deep = { nested: deep };
    const out = redactDeep(deep);
    expect(JSON.stringify(out)).toContain(REDACTED);
  });

  it('redacts EAB/HMAC keys and credential-bearing URLs by value', () => {
    const redacted = redactDeep({
      certificatesresolvers: { le: { acme: { eab: { kid: 'kid-1', hmacencoded: 'hmac-secret-1' } } } },
      providers: { http: { endpoint: 'https://user:pw-secret-2@config.example.com/dynamic' } },
    });
    const serialized = JSON.stringify(redacted);
    expect(serialized).not.toContain('hmac-secret-1');
    expect(serialized).not.toContain('pw-secret-2');
    // 'eab' itself is a secret-family key, so the whole EAB subtree is cut.
    expect(redacted.certificatesresolvers.le.acme.eab).toBe(REDACTED);
    expect(redacted.providers.http.endpoint).toBe(REDACTED);
    // URLs without userinfo survive untouched.
    expect(redactDeep({ endpoint: 'https://config.example.com/dynamic' }).endpoint)
      .toBe('https://config.example.com/dynamic');
  });

  it('never copies __proto__/constructor/prototype keys', () => {
    const hostile = JSON.parse('{"__proto__":{"polluted":true},"constructor":{"x":1},"safe":"ok"}');
    const out = redactDeep(hostile);
    expect(out.safe).toBe('ok');
    expect(Object.keys(out)).toEqual(['safe']);
    expect({}.polluted).toBeUndefined();
  });

  it('does not import any I/O module (pure on fixtures)', () => {
    const fs = require('fs');
    const path = require('path');
    for (const file of ['detect.js', 'redact.js']) {
      const source = fs.readFileSync(path.join(__dirname, '..', 'services', 'reverse-proxy', file), 'utf8');
      expect(source).not.toMatch(/require\(['"](fs|child_process|net|http|https|dockerode)['"]\)/);
    }
  });
});

describe('prototype-pollution guard (untrusted CLI flags and config keys)', () => {
  it('a container command line cannot pollute Object.prototype through parseCliFlags', () => {
    const config = parseCliFlags([
      '--providers.docker=true',
      '--entrypoints.web.address=:80',
      '--__proto__.shell=/bin/sh',
      '--constructor.prototype.polluted=true',
      '--providers.__proto__.evil=1',
    ]);
    expect({}.shell).toBeUndefined();
    expect({}.polluted).toBeUndefined();
    expect({}.evil).toBeUndefined();
    expect(Object.prototype.shell).toBeUndefined();
    // Legitimate flags still parse.
    expect(config.providers.docker).toBe(true);
    expect(config.entrypoints.web.address).toBe(':80');
  });

  it('TRAEFIK_ env vars cannot pollute Object.prototype through parseEnvConfig', () => {
    parseEnvConfig(['TRAEFIK___PROTO___SHELL=/bin/sh', 'TRAEFIK_API_INSECURE=true']);
    expect({}.shell).toBeUndefined();
    expect(Object.prototype.shell).toBeUndefined();
  });

  it('hostile YAML keys are dropped by the static-config parser', () => {
    const parsed = parseStaticConfigFile('"__proto__":\n  polluted: true\napi:\n  insecure: true\n', 'traefik.yml');
    expect({}.polluted).toBeUndefined();
    expect(parsed && parsed.api && parsed.api.insecure).toBe(true);
    expect(parsed.__proto__).toBe(Object.prototype); // not an own key
  });
});

describe('parseEnvConfig', () => {
  it('ignores non-TRAEFIK env entries entirely', () => {
    expect(parseEnvConfig([`CF_DNS_API_TOKEN=${CF_TOKEN}`, 'PATH=/bin'])).toBeNull();
  });
});
