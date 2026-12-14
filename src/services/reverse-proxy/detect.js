'use strict';

// Reverse Proxy Visibility — Traefik instance detection (pure, fixture-testable).
//
// The primary signal is the command-line flag namespace, NOT the image name:
// the real fleet runs custom hardened images (local/sec-traefik-v3-3,
// local/sec-traefik-v2-11) where "traefik" never appears in the repository
// position (deep-spec D12). Flags are case-insensitive because Traefik accepts
// both `exposedbydefault` and `exposedByDefault`.
//
// Everything here takes a `docker inspect` object and returns plain data; no
// I/O, no dockerode. The YAML parser is the existing `yaml` dependency.

const YAML = require('yaml');
const { redactDeep, maskEmail } = require('./redact');

const DETECTION_THRESHOLD = 40;

// Strong: namespaced static-config flags only Traefik uses.
const STRONG_FLAG_RE = /^--(providers|entrypoints|entryPoints|certificatesresolvers)\./i;
// Weak: flags Traefik uses but other binaries could too.
const WEAK_FLAG_RE = /^--(api|configfile|ping|metrics\.|accesslog|log\.level)([.=]|$)/i;

const OFFICIAL_IMAGE_RE = /(^|\/)traefik(:|@|$)/i;

function commandStrings(inspect) {
  const config = inspect?.Config || {};
  const parts = []
    .concat(Array.isArray(config.Entrypoint) ? config.Entrypoint : [])
    .concat(Array.isArray(config.Cmd) ? config.Cmd : [])
    .concat(Array.isArray(inspect?.Args) ? inspect.Args : []);
  return parts.filter(part => typeof part === 'string');
}

function envStrings(inspect) {
  const env = inspect?.Config?.Env;
  return Array.isArray(env) ? env.filter(e => typeof e === 'string') : [];
}

/** Score the detection signals for one inspect payload. */
function scoreContainer(inspect) {
  const signals = [];
  let score = 0;

  const cmd = commandStrings(inspect);
  const strongFlags = cmd.filter(part => STRONG_FLAG_RE.test(part));
  const weakFlags = cmd.filter(part => WEAK_FLAG_RE.test(part));
  if (strongFlags.length > 0) {
    score += Math.min(60, 30 * strongFlags.length);
    signals.push('cli_flags');
  }
  if (weakFlags.length > 0) {
    score += 10;
    signals.push('cli_flags_weak');
  }

  if (envStrings(inspect).some(e => /^TRAEFIK_/.test(e))) {
    score += 40;
    signals.push('env_config');
  }

  const image = String(inspect?.Config?.Image || '');
  if (OFFICIAL_IMAGE_RE.test(image)) {
    score += 30;
    signals.push('image_official');
  } else if (/traefik/i.test(image)) {
    score += 15;
    signals.push('image_name');
  }

  const labels = inspect?.Config?.Labels || {};
  const title = String(labels['org.opencontainers.image.title'] || '');
  const vendor = String(labels['org.opencontainers.image.vendor'] || '');
  if (/^traefik$/i.test(title) || /traefik labs/i.test(vendor)) {
    score += 20;
    signals.push('oci_labels');
  }

  const mounts = Array.isArray(inspect?.Mounts) ? inspect.Mounts : [];
  if (mounts.some(m => String(m?.Destination || '') === '/var/run/docker.sock')) {
    score += 10;
    signals.push('docker_sock_mount');
  }
  if (mounts.some(m => String(m?.Destination || '').startsWith('/etc/traefik'))) {
    score += 10;
    signals.push('traefik_config_mount');
  }

  return { score, signals };
}

// Flags and config keys come from untrusted container command lines: these
// segments would walk or overwrite Object.prototype instead of plain data.
const FORBIDDEN_KEY_RE = /^(__proto__|constructor|prototype)$/;

/** Set a value at a dotted lowercase path inside a nested plain object. */
function setPath(target, dottedKey, value) {
  const parts = String(dottedKey).toLowerCase().split('.').filter(Boolean);
  if (parts.length === 0 || parts.some(p => FORBIDDEN_KEY_RE.test(p))) return;
  let node = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    const existing = Object.prototype.hasOwnProperty.call(node, part) ? node[part] : undefined;
    if (typeof existing !== 'object' || existing === null || Array.isArray(existing)) {
      node[part] = {};
    }
    node = node[part];
  }
  const leaf = parts[parts.length - 1];
  if (typeof node[leaf] === 'object' && node[leaf] !== null && value === true) return; // `--providers.docker` after `--providers.docker.network=x`
  node[leaf] = value;
}

function coerce(raw) {
  if (raw === undefined) return true;
  const value = String(raw);
  if (/^(true|false)$/i.test(value)) return value.toLowerCase() === 'true';
  return value;
}

/** Parse Traefik CLI flags (`--a.b.c=value`, bare `--a.b.c`) into a nested object. */
function parseCliFlags(parts) {
  const config = {};
  let found = false;
  for (const part of parts) {
    const match = /^--([A-Za-z0-9_.-]+)(?:=([\s\S]*))?$/.exec(part);
    if (!match) continue;
    found = true;
    setPath(config, match[1], coerce(match[2]));
  }
  return found ? config : null;
}

/** Parse TRAEFIK_* env vars into the same nested shape. */
function parseEnvConfig(envEntries) {
  const config = {};
  let found = false;
  for (const entry of envEntries) {
    const eq = entry.indexOf('=');
    if (eq <= 0) continue;
    const name = entry.slice(0, eq);
    if (!/^TRAEFIK_./i.test(name)) continue;
    found = true;
    const dotted = name.slice('TRAEFIK_'.length).split('_').filter(Boolean).join('.');
    setPath(config, dotted, coerce(entry.slice(eq + 1)));
  }
  return found ? config : null;
}

/** Lowercase every key of a parsed YAML static-config document, recursively. */
function lowercaseKeys(value, depth = 0) {
  if (depth > 12 || Array.isArray(value)) return value;
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      const lower = String(key).toLowerCase();
      if (FORBIDDEN_KEY_RE.test(lower)) continue;
      out[lower] = lowercaseKeys(val, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * Parse a static config FILE's content. TOML is reported unsupported (D15 —
 * the real fleet uses CLI flags exclusively; no new dependency for TOML).
 */
function parseStaticConfigFile(content, filename) {
  if (/\.toml$/i.test(String(filename || ''))) return { unsupported: 'toml' };
  try {
    const parsed = YAML.parse(String(content || ''));
    if (!parsed || typeof parsed !== 'object') return null;
    return lowercaseKeys(parsed);
  } catch {
    return { unsupported: 'parse_error' };
  }
}

function get(config, dottedKey) {
  let node = config;
  for (const part of dottedKey.split('.')) {
    if (!node || typeof node !== 'object') return undefined;
    node = node[part];
  }
  return node;
}

/** Map an in-container path to the mount that provides it (longest prefix wins). */
function mountFor(containerPath, mounts) {
  if (!containerPath) return null;
  const normalized = String(containerPath);
  let best = null;
  for (const mount of Array.isArray(mounts) ? mounts : []) {
    const dest = String(mount?.Destination || '');
    if (!dest) continue;
    if (normalized === dest || normalized.startsWith(dest.endsWith('/') ? dest : dest + '/')) {
      if (!best || dest.length > String(best.Destination).length) best = mount;
    }
  }
  if (!best) return null;
  return {
    type: best.Type || null,
    name: best.Name || null,
    source: best.Source || null,
    destination: best.Destination || null,
    rw: best.RW !== false,
  };
}

/** Resolve the acme storage path: absolute, or relative to the working dir. */
function resolveStoragePath(storage, workingDir) {
  const raw = String(storage || 'acme.json');
  if (raw.startsWith('/')) return raw;
  const base = String(workingDir || '/').replace(/\/$/, '');
  return `${base}/${raw}`;
}

/** Extract the ACME resolvers (+ storage mount mapping) from a lowercased config. */
function extractAcmeResolvers(config, inspect) {
  const resolvers = get(config, 'certificatesresolvers');
  if (!resolvers || typeof resolvers !== 'object') return [];
  const mounts = inspect?.Mounts;
  const workingDir = inspect?.Config?.WorkingDir;
  const out = [];
  for (const [name, def] of Object.entries(resolvers)) {
    const acme = def && typeof def === 'object' ? def.acme : null;
    if (!acme || typeof acme !== 'object') continue;
    const storagePath = resolveStoragePath(acme.storage, workingDir);
    const caServer = typeof acme.caserver === 'string' ? acme.caserver : null;
    out.push({
      resolver: name,
      storage: storagePath,
      caServer,
      caEnv: caServer === null ? 'production'
        : /acme-staging/i.test(caServer) ? 'staging'
          : /acme-v\d+\.api\.letsencrypt\.org/i.test(caServer) ? 'production' : 'other',
      email: maskEmail(typeof acme.email === 'string' ? acme.email : null),
      challenge: acme.dnschallenge ? 'dns' : acme.httpchallenge ? 'http' : acme.tlschallenge ? 'tls' : null,
      dnsProvider: typeof get(acme, 'dnschallenge.provider') === 'string' ? get(acme, 'dnschallenge.provider') : null,
      mount: mountFor(storagePath, mounts),
    });
  }
  return out;
}

const V3_IMAGE_RE = /v3[-.]\d|[:-]3\.\d/;
const V2_IMAGE_RE = /v2[-.]\d|[:-]2\.\d/;

/** Derive the v2/v3 flavor from an explicit version, the image string, or flags. */
function flavorOf({ version, image, config }) {
  const v = String(version || '');
  if (/^v?2\./.test(v)) return 'v2';
  if (/^v?3\./.test(v)) return 'v3';
  const img = String(image || '');
  if (V3_IMAGE_RE.test(img)) return 'v3';
  if (V2_IMAGE_RE.test(img)) return 'v2';
  if (config && get(config, 'providers.swarm')) return 'v3'; // swarm provider split out in v3
  if (config && get(config, 'pilot')) return 'v2'; // pilot removed in v3
  return null;
}

/** Entry-point port for the API when api.insecure is on (entrypoint "traefik", default 8080). */
function apiPortOf(config) {
  const address = get(config, 'entrypoints.traefik.address');
  if (typeof address === 'string') {
    const match = /:(\d{1,5})/.exec(address);
    if (match) return Number(match[1]);
  }
  return 8080;
}

/**
 * Detect a Traefik instance from one `docker inspect` payload.
 * Returns null when the container does not look like Traefik, otherwise a
 * fully-redacted description ready to persist into rp_instances.
 */
function detectInstanceFromInspect(inspect) {
  const { score, signals } = scoreContainer(inspect);
  if (score < DETECTION_THRESHOLD) return null;

  // Static-config source precedence mirrors Traefik itself: a single source
  // (file XOR cli XOR env). CLI flags win when present (the real fleet);
  // a --configFile with no other flags defers to the file (read by collect).
  const cmd = commandStrings(inspect);
  const cliConfig = parseCliFlags(cmd);
  const envConfig = parseEnvConfig(envStrings(inspect));
  const configFileFlag = cliConfig ? get(cliConfig, 'configfile') : null;
  const hasRealCliConfig = cliConfig && Object.keys(cliConfig).some(k => k !== 'configfile');
  const config = hasRealCliConfig ? cliConfig : (envConfig || cliConfig || {});
  const configSource = hasRealCliConfig ? 'cli' : envConfig ? 'env' : configFileFlag ? 'file' : cliConfig ? 'cli' : 'none';

  const providersConfig = get(config, 'providers') || {};
  const dockerProvider = providersConfig.docker;
  const fileProvider = providersConfig.file;
  const swarmProvider = providersConfig.swarm;

  const apiConfig = get(config, 'api');
  const apiEnabled = apiConfig === true || !!(apiConfig && typeof apiConfig === 'object');
  const apiInsecure = !!(apiConfig && typeof apiConfig === 'object' && apiConfig.insecure === true);

  const networks = Object.keys(inspect?.NetworkSettings?.Networks || {});
  const version = typeof inspect?.Config?.Labels?.['org.opencontainers.image.version'] === 'string'
    ? inspect.Config.Labels['org.opencontainers.image.version'] : null;

  const exposedByDefaultRaw = dockerProvider && typeof dockerProvider === 'object'
    ? dockerProvider.exposedbydefault : undefined;

  // GDPR-minimal: the ACME account email is a personal identifier — mask it
  // before the static config is persisted or returned (redactDeep keeps it,
  // since "email" is not a secret-material key).
  const resolversNode = get(config, 'certificatesresolvers');
  if (resolversNode && typeof resolversNode === 'object') {
    for (const def of Object.values(resolversNode)) {
      if (def && typeof def === 'object' && def.acme && typeof def.acme === 'object'
        && typeof def.acme.email === 'string') {
        def.acme.email = maskEmail(def.acme.email);
      }
    }
  }

  return {
    kind: 'traefik',
    containerId: inspect?.Id || null,
    containerName: String(inspect?.Name || '').replace(/^\//, '') || null,
    image: String(inspect?.Config?.Image || ''),
    score,
    signals,
    configSource,
    configFile: typeof configFileFlag === 'string' ? configFileFlag : null,
    staticConfig: redactDeep(config),
    providers: {
      docker: dockerProvider
        ? {
          network: typeof get(config, 'providers.docker.network') === 'string' ? get(config, 'providers.docker.network') : null,
          // Traefik's default is true — that itself is a posture finding.
          exposedByDefault: exposedByDefaultRaw === undefined ? true : exposedByDefaultRaw === true,
          endpoint: typeof get(config, 'providers.docker.endpoint') === 'string' ? get(config, 'providers.docker.endpoint') : null,
        }
        : null,
      file: fileProvider
        ? {
          directory: typeof get(config, 'providers.file.directory') === 'string' ? get(config, 'providers.file.directory') : null,
          filename: typeof get(config, 'providers.file.filename') === 'string' ? get(config, 'providers.file.filename') : null,
          watch: get(config, 'providers.file.watch') === true,
        }
        : null,
      swarm: swarmProvider ? {} : null,
    },
    flavor: flavorOf({ version, image: inspect?.Config?.Image, config }),
    version,
    apiEnabled,
    apiInsecure,
    apiPort: apiEnabled ? apiPortOf(config) : null,
    networks,
    acme: extractAcmeResolvers(config, inspect),
  };
}

module.exports = {
  DETECTION_THRESHOLD,
  detectInstanceFromInspect,
  scoreContainer,
  parseCliFlags,
  parseEnvConfig,
  parseStaticConfigFile,
  flavorOf,
  mountFor,
  extractAcmeResolvers,
};
