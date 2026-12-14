'use strict';

// Reverse Proxy P1 — T6: host-side SNI probe. All Docker interaction is mocked.

const { PassThrough } = require('node:stream');
const { probeInstance, _validateHostname, _extractFirstPem } = require('../services/reverse-proxy/tls-probe');

const LAN_PEM = `-----BEGIN CERTIFICATE-----
MIIDRjCCAi6gAwIBAgIUCYwB9OLGz0qGHRGThqPAslTB85owDQYJKoZIhvcNAQEL
BQAwITEfMB0GA1UEAwwWZG9ja2VyLWxhbi5ldGljaGV0ZS5ybzAeFw0yNjEyMTQx
MTAwMzlaFw0zNjEyMTExMTAwMzlaMCExHzAdBgNVBAMMFmRvY2tlci1sYW4uZXRp
Y2hldGUucm8wggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQCKkvCckoCx
SE1FjCTKXEWEsbpX3TPoC5gsZMoCPWA3YQ1RG6yV4kb/0+rPB/hPgS5jqQwvNdZc
YJEZXOsbyzMeyzXRnBRVUdAsxJZ5dSY+vM7W7EQDMgSjLYQn145WKPJvug7tYYAM
NZfLV8N5qHMtbXoqZb7aRRAcsJbZRFlGTj4sGUn+no5sJf1lXsC8VKHag6chKmnK
x0eL4C539N2Y2HQjwb4flXcTwiWGCWIjVB6gPu5YdHHmyX4auZyKgWN74kKgUz1C
51PcbvKM6+jNAkfuMuP8ZvS0p4MxSrDzBKArpSPOBONW+gIDAl7Slc7vyoV0tnnC
ETK76sSeQg+tAgMBAAGjdjB0MB0GA1UdDgQWBBR/3PpyHKUgPQbe8uz/r8uDK8HI
YTAfBgNVHSMEGDAWgBR/3PpyHKUgPQbe8uz/r8uDK8HIYTAPBgNVHRMBAf8EBTAD
AQH/MCEGA1UdEQQaMBiCFmRvY2tlci1sYW4uZXRpY2hldGUucm8wDQYJKoZIhvcN
AQELBQADggEBAHfZXOZRBhfsWfjsIwhxbN/6lx78HhY/J4hE+PDkKFxBSzzByBS0
ETP4RIoD7GgzVGWVXlixAl8qHIKi9J7IcVhv+cKbwsWa+1nOK4wuuyXypUquP9Uk
KEVJyjAr8e9M+aAXPaLwbxT4KO2zn2NsrsLtJkLg0la+N5iQIQawDgSVH0jwO0pb
qQM0q69FQwto7k6LHlUFmIWE1at03dW4msNbwGeoAUkvvi7+v5tBryTyhJOUKcMj
EdQRdRszHjq1OrAYXU/c81uBjYLgxgkakO5SuiI2VzloD/8FHGjjEEHsKXtKmb9i
GZygOKYNSipJSeMJUH4OBQPzEn5qoyocIbA=
-----END CERTIFICATE-----`;
const DEFAULT_PEM = `-----BEGIN CERTIFICATE-----
MIIDHzCCAgegAwIBAgIUcghSrROc6vLG+ulKU5Spdp/azIwwDQYJKoZIhvcNAQEL
BQAwHzEdMBsGA1UEAwwUVFJBRUZJSyBERUZBVUxUIENFUlQwHhcNMjYxMjE0MTEw
MDM5WhcNMzYxMjExMTEwMDM5WjAfMR0wGwYDVQQDDBRUUkFFRklLIERFRkFVTFQg
Q0VSVDCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBALKr+2kfsbrRpFv3
EjeFbxqUsUWZtqEehtbUzv6wDvIKajSdyZVoXCAjU/gsDA8Z/3MDJG1POXneXve3
m/rEdDnxWWpmbsYGgQ5IHS+EVqighWGmKK1Y2/6/ZQZuVfkr3Ymrv+/IdMsPYUAW
V6b2RFo5p2sWd+0BX4Dm7tPZlk6+BLpHHYf43BZ/TvO8EH8mOFUsSddHOuFejXJw
hBjtxJ+RX3Tr9q2GhE7rmuxPvnBQmLvaHlOQtkl7xoUc7vp/Um862ux8T/mDG9R+
ZmApHrll+tk4cPD41Nwb8LzK+MQBQCFGrQo9wcpFvZaIcY+7RwckbWiMHi+qAYEo
LyIUEkUCAwEAAaNTMFEwHQYDVR0OBBYEFBzUdpe5XXM/elkKBaU4kV/lVa5hMB8G
A1UdIwQYMBaAFBzUdpe5XXM/elkKBaU4kV/lVa5hMA8GA1UdEwEB/wQFMAMBAf8w
DQYJKoZIhvcNAQELBQADggEBACHBGz1uzbr6aI6eIA5bxVXAHrjZdiF5nTLGtBjh
I5OTq0dI6/Mwx05v9CY5rj2ydgQJG0LvaORla9r2DDLpKk/cXqYT50fZrtr11q+R
2LE4+5GnFocMDM+1WczO+9gjyRaJB8wUvxlVHBA7xKebpeSHsxYtxKlRfN5mjBJG
12ghQQg3AtMQMfDV9wGh5hImSzpkVvh/TpGnk2D1OaeKFcfnwwAzpX3jYY0ct8XX
UMxnLxu8h0ctVXs8/VuRbPnVAKgUW6uXuzmcvr6FNZMp1IzoAMuQIvplrHhXJkMM
F2bslztQOfWPAt9Y4C9ZEJKKWjtVDKZF8uQs8J54D3gcs7c=
-----END CERTIFICATE-----`;

const instance = { containerId: 'c1', containerName: 'ppwr-traefik', networks: ['proxy'] };
const sclient = pem => `CONNECTED(00000003)\ndepth=0 CN = x\n---\nCertificate chain\n 0 s:CN = x\n${pem}\n---\nServer certificate\nDONE\n`;

function execFor(output, calls = []) {
  return async (id, argv) => {
    calls.push(argv);
    return argv[2].startsWith('command -v') ? '/usr/bin/openssl\n' : output;
  };
}

describe('tls-probe', () => {
  test('exec method: parses the served cert, hostname is the last argv element', async () => {
    const calls = [];
    const res = await probeInstance(
      { hostId: 0, instance, hostnames: ['docker-lan.etichete.ro'] },
      { exec: execFor(sclient(LAN_PEM), calls) },
    );
    expect(res).toHaveLength(1);
    expect(res[0].ok).toBe(true);
    expect(res[0].cert.subject).toContain('CN=docker-lan.etichete.ro');
    expect(res[0].cert.fingerprint).toMatch(/^[0-9A-F:]+$/);
    expect(res[0].defaultCert).toBe(false);
    expect(res[0].source).toBe('tls_probe');
    expect(JSON.stringify(res[0])).not.toContain('BEGIN CERTIFICATE');
    expect(calls[0]).toEqual(['sh', '-c', 'command -v openssl || which openssl || true']);
    expect(calls[1][0]).toBe('sh');
    expect(calls[1][1]).toBe('-c');
    // The handshake is bounded in-container too, when `timeout` exists.
    expect(calls[1][2]).toContain('timeout 6 openssl s_client -connect 127.0.0.1:443 -servername "$1" -showcerts');
    expect(calls[1][3]).toBe('sh');
    expect(calls[1][4]).toBe('docker-lan.etichete.ro');
  });

  test('flags the Traefik default certificate', async () => {
    const res = await probeInstance(
      { hostId: 0, instance, hostnames: ['a.example.com'] },
      { exec: execFor(sclient(DEFAULT_PEM)) },
    );
    expect(res[0].ok).toBe(true);
    expect(res[0].defaultCert).toBe(true);
  });

  test('absent certificate yields no_certificate without raw output', async () => {
    const res = await probeInstance(
      { hostId: 0, instance, hostnames: ['a.example.com'] },
      { exec: execFor('connect: Connection refused') },
    );
    expect(res[0]).toEqual({ hostname: 'a.example.com', ok: false, error: 'no_certificate' });
  });

  test('concurrency is capped at 4 and all probes resolve', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const exec = async (id, argv) => {
      if (argv[2].startsWith('command -v')) return '/usr/bin/openssl';
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise(r => setTimeout(r, 15));
      inFlight--;
      return sclient(LAN_PEM);
    };
    const hostnames = Array.from({ length: 10 }, (_, i) => `h${i}.example.com`);
    const res = await probeInstance({ hostId: 0, instance, hostnames }, { exec });
    expect(res).toHaveLength(10);
    expect(res.every(r => r.ok)).toBe(true);
    expect(maxInFlight).toBeLessThanOrEqual(4);
    expect(maxInFlight).toBeGreaterThan(1);
  });

  test('a hanging probe times out without affecting the others', async () => {
    const exec = async (id, argv) => {
      if (argv[2].startsWith('command -v')) return '/usr/bin/openssl';
      if (argv[4] === 'slow.example.com') return new Promise(() => {});
      return sclient(LAN_PEM);
    };
    const res = await probeInstance(
      { hostId: 0, instance, hostnames: ['slow.example.com', 'fast.example.com'] },
      { exec, timeoutMs: 50 },
    );
    expect(res[0]).toEqual({ hostname: 'slow.example.com', ok: false, error: 'timeout' });
    expect(res[1].ok).toBe(true);
  });

  test('wildcard and invalid hostnames are skipped and never executed', async () => {
    const calls = [];
    const long = 'a'.repeat(300);
    const res = await probeInstance(
      { hostId: 0, instance, hostnames: ['*.etichete.ro', 'bad host!', long, 'ok.etichete.ro', 'ok.etichete.ro'] },
      { exec: execFor(sclient(LAN_PEM), calls) },
    );
    expect(res).toHaveLength(4);
    expect(res[0]).toEqual({ hostname: '*.etichete.ro', ok: false, skipped: 'wildcard' });
    expect(res[1].skipped).toBe('invalid_hostname');
    expect(res[2].skipped).toBe('invalid_hostname');
    expect(res[3].ok).toBe(true);
    const probeCalls = calls.filter(a => a[2].includes('s_client'));
    expect(probeCalls).toHaveLength(1);
    expect(probeCalls[0][4]).toBe('ok.etichete.ro');
  });

  test('invalid port throws before any exec', async () => {
    const exec = jest.fn();
    await expect(probeInstance({ hostId: 0, instance, hostnames: ['a.example.com'], port: '443; reboot' }, { exec })).rejects.toThrow('Invalid port');
    await expect(probeInstance({ hostId: 0, instance, hostnames: ['a.example.com'], port: 0 }, { exec })).rejects.toThrow('Invalid port');
    expect(exec).not.toHaveBeenCalled();
  });

  test('falls back to an ephemeral helper container and always removes it', async () => {
    const exec = jest.fn(async () => '');
    const remove = jest.fn(async () => {});
    let created;
    const container = {
      attach: async () => {
        const s = new PassThrough();
        setImmediate(() => { s.end(); });
        return s;
      },
      start: async () => {},
      wait: async () => ({ StatusCode: 0 }),
      remove,
    };
    const docker = {
      createContainer: async opts => { created = opts; return container; },
      modem: {
        demuxStream: (stream, out) => { stream.on('end', () => out.end()); stream.resume(); out.write(sclient(LAN_PEM)); },
      },
    };
    const res = await probeInstance(
      { hostId: 0, instance, hostnames: ['docker-lan.etichete.ro'] },
      { exec, docker, helperImage: async () => 'sha256:img' },
    );
    expect(res[0].ok).toBe(true);
    expect(res[0].cert.subject).toContain('docker-lan.etichete.ro');
    expect(remove).toHaveBeenCalledWith({ force: true });
    expect(created.Image).toBe('sha256:img');
    expect(created.Entrypoint).toEqual(['sh', '-c']);
    expect(created.Cmd[0]).toContain('-connect ppwr-traefik:443');
    expect(created.Cmd.slice(1)).toEqual(['sh', 'docker-lan.etichete.ro']);
    expect(created.HostConfig).toMatchObject({
      NetworkMode: 'proxy', ReadonlyRootfs: true, CapDrop: ['ALL'], SecurityOpt: ['no-new-privileges'], PidsLimit: 16,
    });
  });

  test('no openssl and no helper image yields probe_unavailable without throwing', async () => {
    const res = await probeInstance(
      { hostId: 0, instance, hostnames: ['a.example.com', 'b.example.com'] },
      { exec: async () => '', docker: {}, helperImage: async () => null },
    );
    expect(res.map(r => r.error)).toEqual(['probe_unavailable', 'probe_unavailable']);
  });

  test('_validateHostname', () => {
    expect(_validateHostname('a.b-c.example.com')).toBe(true);
    expect(_validateHostname('a b')).toBe(false);
    expect(_validateHostname('a;reboot')).toBe(false);
    expect(_validateHostname('')).toBe(false);
  });

  test('_extractFirstPem', () => {
    expect(_extractFirstPem('no certs here')).toBeNull();
    const out = _extractFirstPem(LAN_PEM + '\n' + DEFAULT_PEM);
    expect(out).toBe(LAN_PEM.trim());
    expect(out).not.toContain(DEFAULT_PEM.trim().slice(40, 80));
  });
});
