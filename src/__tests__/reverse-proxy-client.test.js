'use strict';

// Reverse Proxy P1 — T3: Traefik API client + acme.json reader. No real Docker:
// everything is injected through `deps`. The anti-leak test is the contract that
// matters most here — acme.json carries private keys and the account email.

const { PassThrough } = require('node:stream');
const { fetchApi, API_PATHS } = require('../services/reverse-proxy/traefik-client');
const { readAcmeStore } = require('../services/reverse-proxy/acme-store');

// Self-signed test certificate (CN/SAN docker-lan.etichete.ro). Holds no key material.
const CERT_PEM = `-----BEGIN CERTIFICATE-----
MIIDRjCCAi6gAwIBAgIUIdZyOwTcIwXDG2MEJkM2YYBC+lAwDQYJKoZIhvcNAQEL
BQAwITEfMB0GA1UEAwwWZG9ja2VyLWxhbi5ldGljaGV0ZS5ybzAeFw0yNjEyMTQx
MTAwNDBaFw0zNjEyMTExMTAwNDBaMCExHzAdBgNVBAMMFmRvY2tlci1sYW4uZXRp
Y2hldGUucm8wggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQCaA6aFJ/LD
pDOvVsfqfW7nzNFS5kZUjzE62tipgesXMmKtiDa3xm5IZTd6z6IKISJyd7egcxSY
tTdUSAZ6Add2rjWk0H9+TvZ9eSD80qvBXY2pSI/6WoFOfkKgcFjFOEzJaPGHy33l
VHjGuPciVwkgkYAu/nj0z26bcEZJq55CSKGFr1Cb+3iHIaF9w2CYPx9WFPqz/h9E
V2dQVBp2e+PB3yyioqsYIvFxFbsrgG0pxlnCAGv9yqm2P58e24SuQmyrTUdbYYXH
ls5mP73+eeCTITgzOu96XFNZnLOQy3USGmw8NpbCzmYznCV3R5tyUkoLD4aJDP4z
ZRLv+pdtMl0tAgMBAAGjdjB0MB0GA1UdDgQWBBQ15nUrqlJQFK9ELAWEkhfW2k3u
/DAfBgNVHSMEGDAWgBQ15nUrqlJQFK9ELAWEkhfW2k3u/DAPBgNVHRMBAf8EBTAD
AQH/MCEGA1UdEQQaMBiCFmRvY2tlci1sYW4uZXRpY2hldGUucm8wDQYJKoZIhvcN
AQELBQADggEBAHOyd7jKSfK6DRxCcB41eedAgO2x9Hn9pXHyJOhXC239N65jRefN
knAAQBkCM0zCC389csVXeTJ6wB+/eYLe7APnHho+fLBGGggngjmXPi2KVYETLCcR
CTKB1d5t/C20hzYlY3TheirShodAzPxcnB3O9fI9HcbD5HNrFkKyBS1m3BSKyG+v
/4ltBULfoN/QknKo+umVN8tLSxcL351VR3Se+z/1MGYUYDSrE/GLHblYSyaJUapG
Ts4LX0SgOZ3t+Cjg3GGA3YFH87koSFWQUdyCKkpRaud0JeeTYWTGn/4bSUmtZ4Ns
VnmS+soNTHKMrPIdPdkCzr9bmrXtZtB0p0w=
-----END CERTIFICATE-----
`;

const b64 = text => Buffer.from(text).toString('base64');
const ACCOUNT_KEY = b64('TEST ACCOUNT PRIVATE KEY MATERIAL do-not-leak-1');
const CERT_KEY_A = b64('TEST CERT PRIVATE KEY do-not-leak-2');
const CERT_KEY_B = b64('TEST CERT PRIVATE KEY do-not-leak-3');
const RAW_EMAIL = 'administrator@etichete.ro';

const fixture = () => ({
  le: {
    Account: {
      Email: RAW_EMAIL,
      Registration: { uri: 'https://acme-v02.api.letsencrypt.org/acme/acct/123' },
      PrivateKey: ACCOUNT_KEY,
      KeyType: '4096',
    },
    Certificates: [
      { domain: { main: 'docker-lan.etichete.ro', sans: ['a.etichete.ro'] }, certificate: b64(CERT_PEM), key: CERT_KEY_A, Store: 'default' },
      { domain: { main: 'second.etichete.ro' }, certificate: b64(CERT_PEM), key: CERT_KEY_B, Store: 'default' },
    ],
  },
});

const acmeFile = (mode = 0o600, data = fixture()) => {
  const content = Buffer.from(JSON.stringify(data));
  return { content, mode, size: content.length };
};

// Everything the suite observes from the modules (results and errors) lands here
// so the anti-leak test can scan it in one pass.
const observed = [];
async function capture(promise) {
  try { return await promise; } catch (error) {
    observed.push(`${error.message}\n${error.stack}`);
    return { thrown: error };
  }
}

const base = { hostId: 1, containerId: 'abc123', containerName: 'ppwr-traefik', apiPort: 8080, networks: ['proxy_default'] };

describe('traefik-client — allowlist and validation', () => {
  test.each(['support-dump', 'debug/vars', '../rawdata', 'http/routers/../../support-dump', 'rawdata?x=1', ''])(
    'rejects path %p without any exec', async path => {
      const exec = jest.fn();
      const { thrown } = await capture(fetchApi({ ...base, path }, { exec }));
      expect(thrown.message).toBe('API path not allowed');
      expect(exec).not.toHaveBeenCalled();
    });

  test('accepts an allowlisted path and runs the exact fixed wget', async () => {
    const exec = jest.fn().mockResolvedValue('{"routers":{}}');
    const result = await fetchApi({ ...base, path: 'rawdata' }, { exec });
    expect(result).toEqual({ ok: true, method: 'exec', data: { routers: {} } });
    expect(exec).toHaveBeenCalledWith('abc123', ['wget', '-qO-', '-T', '5', 'http://127.0.0.1:8080/api/rawdata'], 1);
    expect(API_PATHS).toContain('rawdata');
  });

  test.each(['8080; rm -rf /', 0, 70000, 8080.5, -1, null])('rejects apiPort %p before exec', async apiPort => {
    const exec = jest.fn();
    const { thrown } = await capture(fetchApi({ ...base, path: 'rawdata', apiPort }, { exec }));
    expect(thrown).toBeInstanceOf(Error);
    expect(exec).not.toHaveBeenCalled();
  });
});

describe('traefik-client — response cap', () => {
  test('rejects >5 MiB output without echoing its content', async () => {
    const marker = 'SECRETLEAKMARKER';
    const exec = jest.fn().mockResolvedValue(marker.repeat(Math.ceil((5 * 1024 * 1024 + 1) / marker.length)));
    const { thrown } = await capture(fetchApi({ ...base, path: 'rawdata' }, { exec }));
    expect(thrown.message).toMatch(/5 MiB/);
    expect(thrown.message).not.toContain(marker);
    expect(thrown.stack).not.toContain(marker);
  });
});

describe('traefik-client — ephemeral fallback', () => {
  function fakeDocker({ waitImpl, output = '{"ok":true}' } = {}) {
    const container = {
      stream: new PassThrough(),
      attach: jest.fn(async () => container.stream),
      start: jest.fn(async () => { setImmediate(() => { container.stream.write(output); container.stream.end(); }); }),
      wait: jest.fn(waitImpl || (async () => ({ StatusCode: 0 }))),
      remove: jest.fn(async () => {}),
    };
    const docker = {
      createContainer: jest.fn(async () => container),
      modem: { demuxStream: (stream, out) => { stream.on('data', chunk => out.write(chunk)); } },
    };
    return { docker, container };
  }

  test('falls back when exec fails and removes the helper', async () => {
    const { docker, container } = fakeDocker();
    const exec = jest.fn().mockRejectedValue(new Error('wget: not found'));
    const result = await fetchApi({ ...base, path: 'overview' }, { exec, docker, helperImage: async () => 'sha256:img' });
    expect(result).toEqual({ ok: true, method: 'ephemeral', data: { ok: true } });
    const spec = docker.createContainer.mock.calls[0][0];
    expect(spec.Entrypoint).toEqual(['wget']);
    expect(spec.Cmd).toEqual(['-qO-', '-T', '5', 'http://ppwr-traefik:8080/api/overview']);
    expect(spec.HostConfig).toMatchObject({ NetworkMode: 'proxy_default', ReadonlyRootfs: true, CapDrop: ['ALL'], SecurityOpt: ['no-new-privileges'], PidsLimit: 16 });
    expect(container.remove).toHaveBeenCalledWith({ force: true });
  });

  test('removes the helper even when wait fails', async () => {
    const { docker, container } = fakeDocker({ waitImpl: async () => { throw new Error('daemon gone'); } });
    const exec = jest.fn().mockResolvedValue('');
    const { thrown } = await capture(fetchApi({ ...base, path: 'overview' }, { exec, docker, helperImage: async () => 'img' }));
    expect(thrown.message).toBe('Traefik API unreachable via exec and ephemeral helper');
    expect(container.remove).toHaveBeenCalledWith({ force: true });
  });

  test('rejects an unsafe container name and a missing helper image', async () => {
    const { docker } = fakeDocker();
    const exec = jest.fn().mockResolvedValue('not json');
    const bad = await capture(fetchApi({ ...base, containerName: 'x/../evil', path: 'overview' }, { exec, docker, helperImage: async () => 'img' }));
    expect(bad.thrown).toBeInstanceOf(Error);
    expect(docker.createContainer).not.toHaveBeenCalled();
    const none = await capture(fetchApi({ ...base, path: 'overview' }, { exec, docker, helperImage: async () => null }));
    expect(none.thrown.message).toBe('No helper image available');
  });
});

describe('acme-store', () => {
  const results = [];
  const args = { hostId: 1, containerId: 'abc123', storagePath: '/letsencrypt/acme.json', enabled: true };

  test('refuses without opt-in and does no I/O', async () => {
    const readFile = jest.fn();
    const result = await readAcmeStore({ ...args, enabled: false }, { readFile });
    expect(result).toEqual({ ok: false, error: 'not_enabled', certificates: [], findings: [], account: null });
    expect(readFile).not.toHaveBeenCalled();
    const truthy = await readAcmeStore({ ...args, enabled: 'yes' }, { readFile });
    expect(truthy.error).toBe('not_enabled');
  });

  test('happy path: certificates and masked account', async () => {
    const result = await readAcmeStore(args, { readFile: async () => acmeFile() });
    results.push(result);
    expect(result.ok).toBe(true);
    expect(result.certificates).toHaveLength(2);
    expect(result.certificates[0]).toMatchObject({ resolver: 'le', mainDomain: 'docker-lan.etichete.ro', sans: ['a.etichete.ro'], source: 'acme_json' });
    expect(result.certificates[0].fingerprint).toMatch(/^[0-9A-F:]+$/);
    expect(result.certificates[1].mainDomain).toBe('second.etichete.ro');
    expect(result.account).toEqual({ emailMasked: 'a***@etichete.ro', caEnv: 'production' });
    expect(result.findings).toEqual([]);
  });

  test('loose file mode becomes a finding, not an error', async () => {
    const result = await readAcmeStore(args, { readFile: async () => acmeFile(0o644) });
    results.push(result);
    expect(result.ok).toBe(true);
    expect(result.findings).toEqual([{ kind: 'acme_bad_mode', severity: 'warning', details: { mode: '644' } }]);
  });

  test('size cap and unparsable certificate are classified', async () => {
    const capErr = Object.assign(new Error('Archive exceeds the 5 MiB read cap'), { code: 'RP_SIZE_CAP' });
    const big = await readAcmeStore(args, { readFile: async () => { throw capErr; } });
    expect(big).toMatchObject({ ok: false, error: 'too_large' });
    const data = fixture();
    data.le.Certificates[0].certificate = b64('not a pem');
    const result = await readAcmeStore(args, { readFile: async () => acmeFile(0o600, data) });
    results.push(result);
    expect(result.certificates).toHaveLength(1);
    expect(result.findings).toEqual([{ kind: 'acme_cert_unparsable', severity: 'info', details: { resolver: 'le', mainDomain: 'docker-lan.etichete.ro' } }]);
  });

  test('parse_error carries no content excerpt', async () => {
    const result = await readAcmeStore(args, { readFile: async () => ({ content: Buffer.from('{broken'), mode: 0o600 }) });
    expect(result).toMatchObject({ ok: false, error: 'parse_error' });
    expect(JSON.stringify(result)).not.toContain('{broken');
  });

  test('ANTI-LEAK: no private key material, key strings or raw email in any result or error', () => {
    const haystack = JSON.stringify(results) + observed.join('\n');
    expect(results.length).toBeGreaterThanOrEqual(3);
    expect(haystack).not.toContain('PRIVATE KEY');
    for (const secret of [ACCOUNT_KEY, CERT_KEY_A, CERT_KEY_B, RAW_EMAIL]) {
      expect(haystack).not.toContain(secret);
    }
  });
});
