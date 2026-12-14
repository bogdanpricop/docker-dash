'use strict';

// Reverse Proxy P1 — T6: SNI probe run FROM the host.
//
// The certificate a public client sees is the CDN edge cert, not what Traefik
// serves. To find the effectively-served certificate (including the
// "TRAEFIK DEFAULT CERT" fallback that signals failed issuance) we run
// `openssl s_client` inside the Traefik container against 127.0.0.1, or, when
// the image has no openssl, from an ephemeral helper container on the same
// network. Hostnames come from router rules (untrusted): they are validated and
// passed as a positional shell argument ($1), never concatenated into script text.

const { PassThrough } = require('node:stream');
const { once } = require('node:events');
const dockerService = require('../docker');
const { applicationImage } = require('../docker-helper-image');
const { parsePem } = require('../certificates');

const HOSTNAME_RE = /^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?)*$/i;
const CONTAINER_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;
const PEM_RE = /-----BEGIN CERTIFICATE-----[A-Za-z0-9+/=\s]+?-----END CERTIFICATE-----/;
const MAX_OUTPUT_BYTES = 256 * 1024;

function _validateHostname(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 253 && HOSTNAME_RE.test(name);
}

function _extractFirstPem(text) {
  if (typeof text !== 'string') return null;
  const match = PEM_RE.exec(text);
  return match ? match[0] : null;
}

function _validatePort(port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port');
  return port;
}

function _script(target) {
  // `timeout` (coreutils/busybox), when the image has it, bounds the openssl
  // process itself: the JS-side timeout only stops waiting — it cannot kill a
  // stalled handshake inside the container, and execCommand would otherwise
  // hold the process until its own 60 s stream timeout.
  const probe = `s_client -connect ${target} -servername "$1" -showcerts </dev/null 2>/dev/null`;
  return `if command -v timeout >/dev/null 2>&1; then timeout 6 openssl ${probe}; else openssl ${probe}; fi`;
}

function _parseOutput(hostname, output) {
  const pem = _extractFirstPem(output);
  if (!pem) return { hostname, ok: false, error: 'no_certificate' };
  try {
    const parsed = parsePem(pem);
    return {
      hostname,
      ok: true,
      cert: {
        subject: parsed.subject,
        issuer: parsed.issuer,
        notBefore: parsed.notBefore,
        notAfter: parsed.notAfter,
        fingerprint: parsed.fingerprintSha256.replace(/^.*=/, ''),
        sans: parsed.sans,
        selfSigned: parsed.selfSigned,
      },
      defaultCert: /TRAEFIK DEFAULT CERT/i.test(parsed.subject),
      source: 'tls_probe',
    };
  } catch {
    return { hostname, ok: false, error: 'no_certificate' };
  }
}

function _withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise(resolve => { timer = setTimeout(() => resolve({ timedOut: true }), ms); });
  promise.catch(() => {}); // a late rejection after the race must not go unhandled
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Real ephemeral helper: openssl from a locked-down container on the Traefik network. */
async function _runEphemeral({ docker, image, network, containerName, port, hostname, timeoutMs }) {
  const container = await docker.createContainer({
    Image: image,
    Entrypoint: ['sh', '-c'],
    Cmd: [_script(`${containerName}:${port}`), 'sh', hostname],
    Labels: { 'com.docker-dash.tls-probe': 'true' },
    HostConfig: {
      NetworkMode: network,
      ReadonlyRootfs: true,
      CapDrop: ['ALL'],
      SecurityOpt: ['no-new-privileges'],
      PidsLimit: 16,
      Memory: 32 * 1024 * 1024,
    },
    Healthcheck: { Test: ['NONE'] },
    AttachStdout: true,
    AttachStderr: true,
  });
  let stream;
  let timer;
  try {
    stream = await container.attach({ stream: true, stdout: true, stderr: true });
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const chunks = [];
    let received = 0;
    stdout.on('data', chunk => {
      if (received < MAX_OUTPUT_BYTES) chunks.push(chunk.subarray(0, MAX_OUTPUT_BYTES - received));
      received += chunk.length;
    });
    stderr.resume();
    const ended = once(stream, 'end');
    ended.catch(() => {});
    docker.modem.demuxStream(stream, stdout, stderr);
    await container.start();
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
    });
    await Promise.race([Promise.all([container.wait(), ended]), timeout]);
    return Buffer.concat(chunks).toString('utf8');
  } finally {
    clearTimeout(timer);
    stream?.destroy?.();
    await container.remove({ force: true }).catch(() => {});
  }
}

async function _pool(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

/**
 * Probe the certificate effectively served by a Traefik instance for each hostname.
 * @param {{hostId:*, instance:{containerId:string, containerName:string, networks:string[]}, hostnames:string[], port?:number}} args
 * @param {object} [deps] test seams: exec, docker, helperImage, timeoutMs, concurrency, _runEphemeral
 * @returns {Promise<object[]>} one result per unique hostname (no raw openssl output, no PEM)
 * @throws {Error} when port is not an integer 1-65535
 */
async function probeInstance({ hostId, instance, hostnames, port = 443 }, deps = {}) {
  _validatePort(port);
  const exec = deps.exec || ((...a) => dockerService.execCommand(...a));
  const timeoutMs = deps.timeoutMs ?? 5000;
  const concurrency = Math.max(1, deps.concurrency ?? 4);
  const runEphemeral = deps._runEphemeral || _runEphemeral;

  const results = new Map();
  const toProbe = [];
  for (const hostname of new Set(hostnames || [])) {
    if (typeof hostname === 'string' && hostname.includes('*')) {
      results.set(hostname, { hostname, ok: false, skipped: 'wildcard' });
    } else if (!_validateHostname(hostname)) {
      results.set(hostname, { hostname, ok: false, skipped: 'invalid_hostname' });
    } else {
      toProbe.push(hostname);
    }
  }

  if (toProbe.length) {
    let method = 'ephemeral';
    try {
      const found = await exec(instance.containerId, ['sh', '-c', 'command -v openssl || which openssl || true'], hostId);
      if (String(found || '').trim().includes('openssl')) method = 'exec';
    } catch { /* no usable shell in the image: fall back to the helper container */ }

    let probe;
    if (method === 'exec') {
      const script = _script(`127.0.0.1:${port}`);
      probe = async hostname => exec(instance.containerId, ['sh', '-c', script, 'sh', hostname], hostId);
    } else {
      let docker = deps.docker || null;
      let image = null;
      // Never attach the helper to the host namespace or another container's stack.
      const network = (instance.networks || []).find(
        n => typeof n === 'string' && n !== '' && !/^(host|none)$|^container:/i.test(n),
      ) || null;
      const name = instance.containerName;
      try {
        if (!docker && !deps._runEphemeral) docker = dockerService.getDocker(hostId);
        if (network && CONTAINER_NAME_RE.test(name || '')) {
          image = await (deps.helperImage || applicationImage)(docker);
        }
      } catch { image = null; }
      probe = image
        ? hostname => runEphemeral({ docker, image, network, containerName: name, port, hostname, timeoutMs })
        : null;
    }

    const probed = await _pool(toProbe, concurrency, async hostname => {
      if (!probe) return { hostname, ok: false, error: 'probe_unavailable' };
      const outcome = await _withTimeout(
        Promise.resolve().then(() => probe(hostname)).then(output => ({ output }), () => ({ failed: true })),
        timeoutMs,
      );
      if (outcome.timedOut) return { hostname, ok: false, error: 'timeout' };
      if (outcome.failed) return { hostname, ok: false, error: 'probe_failed' };
      return _parseOutput(hostname, outcome.output);
    });
    for (const r of probed) results.set(r.hostname, r);
  }

  return [...new Set(hostnames || [])].map(h => results.get(h));
}

module.exports = { probeInstance, _validateHostname, _extractFirstPem };
