'use strict';

// Reverse Proxy Visibility — read-only access to the Traefik API without
// publishing any port. Primary: a FIXED wget via `docker exec` inside the
// Traefik container. Fallback: an ephemeral, locked-down helper container on
// the proxy's network. Nothing here ever writes to Docker or Traefik except the
// short-lived probe container, which is always removed.

const { PassThrough } = require('node:stream');
const { once } = require('node:events');

// Exact-match allowlist: the path is concatenated into a URL, so anything not
// literally in this list (traversal, query strings, other endpoints such as
// support-dump or debug/vars) must never reach an exec or a container Cmd.
const API_PATHS = ['version', 'overview', 'rawdata', 'entrypoints', 'http/routers', 'http/services', 'http/middlewares', 'tcp/routers', 'tcp/services'];

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
const EPHEMERAL_TIMEOUT_MS = 10_000;
const NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;

// Errors below are deliberately generic: API responses can embed secrets
// (resolver tokens, basic-auth users), so no response content is ever echoed.

function parseJson(text) {
  if (typeof text !== 'string' || text.trim() === '') return { ok: false };
  try { return { ok: true, data: JSON.parse(text) }; } catch { return { ok: false }; }
}

// Never attach the helper to the host namespace or another container's stack.
const UNSAFE_NETWORK_RE = /^(host|none)$|^container:/i;

function firstSafeNetwork(networks) {
  if (!Array.isArray(networks)) return null;
  return networks.find(n => typeof n === 'string' && n !== '' && !UNSAFE_NETWORK_RE.test(n)) || null;
}

async function _runEphemeral({ docker, helperImage, containerName, apiPort, path, networks }) {
  if (!NAME_RE.test(String(containerName || ''))) throw new Error('Invalid container name');
  const network = firstSafeNetwork(networks);
  if (!network) throw new Error('No network available for helper');
  const image = await helperImage(docker);
  if (!image) throw new Error('No helper image available');

  const container = await docker.createContainer({
    Image: image,
    Entrypoint: ['wget'],
    Cmd: ['-qO-', '-T', '5', `http://${containerName}:${apiPort}/api/${path}`],
    Labels: { 'com.docker-dash.reverse-proxy-probe': 'true' },
    HostConfig: {
      NetworkMode: network, ReadonlyRootfs: true, CapDrop: ['ALL'],
      SecurityOpt: ['no-new-privileges'], PidsLimit: 16, Memory: 32 * 1024 * 1024, AutoRemove: false,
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
      received += chunk.length;
      if (received <= MAX_RESPONSE_BYTES + 1) chunks.push(chunk);
    });
    stderr.resume();
    const ended = once(stream, 'end');
    ended.catch(() => {});
    docker.modem.demuxStream(stream, stdout, stderr);
    await container.start();
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Helper timed out')), EPHEMERAL_TIMEOUT_MS);
    });
    const [result] = await Promise.race([Promise.all([container.wait(), ended]), timeout]);
    if (result.StatusCode !== 0) throw new Error('Helper request failed');
    return Buffer.concat(chunks).toString('utf8');
  } finally {
    clearTimeout(timer);
    try { stream?.destroy(); } catch { /* already closed */ }
    await container.remove({ force: true }).catch(() => {});
  }
}

/**
 * Fetch one allowlisted Traefik API endpoint.
 * @returns {Promise<{ok: true, data: any, method: 'exec'|'ephemeral'}>}
 * @throws {Error} generic classification only — never response content.
 */
async function fetchApi({ hostId, containerId, containerName, apiPort, path, networks }, deps = {}) {
  // Validation first, before any I/O.
  if (typeof path !== 'string' || !API_PATHS.includes(path)) throw new Error('API path not allowed');
  if (!Number.isInteger(apiPort) || apiPort < 1 || apiPort > 65535) throw new Error('Invalid API port');

  // Lazy defaults keep this module free of the db/docker import chain in tests.
  const exec = deps.exec || ((...args) => require('../docker').execCommand(...args));
  const getDocker = () => deps.docker || require('../docker').getDocker(hostId);
  const helperImage = deps.helperImage || (docker => require('../docker-helper-image').applicationImage(docker));

  let execOutput = null;
  try {
    execOutput = await exec(containerId, ['wget', '-qO-', '-T', '5', `http://127.0.0.1:${apiPort}/api/${path}`], hostId);
  } catch { execOutput = null; }

  if (typeof execOutput === 'string' && execOutput.length > MAX_RESPONSE_BYTES) {
    throw new Error('API response exceeds 5 MiB cap');
  }
  const viaExec = parseJson(execOutput);
  if (viaExec.ok) return { ok: true, data: viaExec.data, method: 'exec' };

  let output;
  try {
    output = await _runEphemeral({ docker: getDocker(), helperImage, containerName, apiPort, path, networks });
  } catch (error) {
    if (error && error.message === 'No helper image available') throw new Error('No helper image available');
    throw new Error('Traefik API unreachable via exec and ephemeral helper');
  }
  if (output.length > MAX_RESPONSE_BYTES) throw new Error('API response exceeds 5 MiB cap');
  const viaHelper = parseJson(output);
  if (!viaHelper.ok) throw new Error('Traefik API unreachable via exec and ephemeral helper');
  return { ok: true, data: viaHelper.data, method: 'ephemeral' };
}

module.exports = { API_PATHS, fetchApi, _runEphemeral };
