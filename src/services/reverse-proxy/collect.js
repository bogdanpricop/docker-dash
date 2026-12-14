'use strict';

// Reverse Proxy Visibility — unified routing model for ONE Traefik instance.
//
// Merges three sources, each element tagged with where it came from:
//   labels  docker-provider labels of the host's containers
//   file    file-provider dynamic YAML read through container-files
//   api     optional enrichment via an injected fetcher (never required here)
//
// Labels, rules and YAML are UNTRUSTED (anyone who can start a container or
// drop a file controls them): no RegExp is ever built from them, lengths are
// capped, and middleware configs are never carried (name + type only).

const YAML = require('yaml');
const { redactDeep } = require('./redact');

const MAX_LABEL_LENGTH = 1000;
const MAX_RULE_LENGTH = 2000;
const MAX_HOST_GROUPS = 50;
const MAX_NAME_LENGTH = 200;
const MAX_ITEMS = 2000;

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const cap = (v, n = MAX_NAME_LENGTH) => (typeof v === 'string' ? v.slice(0, n) : v);

function isWordChar(ch) {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch === '_';
}

// ── Rule parser ───────────────────────────────────────────────────────────────

/**
 * Hostnames of every Host()/HostSNI() matcher in a Traefik rule.
 * [] = no host matcher, null = not comprehensible. Plain scanner, no regex.
 */
function extractHostsFromRule(rule) {
  if (typeof rule !== 'string' || rule.length > MAX_RULE_LENGTH) return null;
  const lower = rule.toLowerCase();
  const hosts = [];
  let groups = 0;
  let i = 0;
  const n = rule.length;

  const skipQuoted = (start) => { // start at an opening quote; returns index of closing quote or -1
    return rule.indexOf(rule[start], start + 1);
  };
  const isQuote = ch => ch === '`' || ch === '"' || ch === '\'';

  while (i < n) {
    const ch = rule[i];
    if (isQuote(ch)) {
      const end = skipQuoted(i);
      if (end === -1) return null;
      i = end + 1;
      continue;
    }
    let tokenLen = 0;
    if ((i === 0 || !isWordChar(rule[i - 1]))) {
      if (lower.startsWith('hostsni(', i)) tokenLen = 8;
      else if (lower.startsWith('host(', i)) tokenLen = 5;
    }
    if (!tokenLen) { i++; continue; }

    groups++;
    if (groups > MAX_HOST_GROUPS) break;
    let j = i + tokenLen;
    let depth = 1;
    while (j < n && depth > 0) {
      const c = rule[j];
      if (isQuote(c)) {
        const end = skipQuoted(j);
        if (end === -1) return null;
        const value = rule.slice(j + 1, end);
        if (value && !hosts.includes(value)) hosts.push(value);
        j = end + 1;
        continue;
      }
      if (c === '(') depth++;
      else if (c === ')') depth--;
      j++;
    }
    if (depth !== 0) return null;
    i = j;
  }
  return hosts;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Drop userinfo (user:pass@) from a backend URL — it is a credential. */
function sanitizeUrl(value) {
  if (typeof value !== 'string') return null;
  const v = value.slice(0, 500);
  const scheme = v.indexOf('://');
  if (scheme === -1) return v;
  const slash = v.indexOf('/', scheme + 3);
  const authorityEnd = slash === -1 ? v.length : slash;
  const at = v.lastIndexOf('@', authorityEnd);
  if (at > scheme && at < authorityEnd) return v.slice(0, scheme + 3) + v.slice(at + 1);
  return v;
}

function entryPointsOf(value) {
  if (Array.isArray(value)) return value.filter(x => typeof x === 'string').map(x => cap(x)).slice(0, 50);
  if (typeof value === 'string') return value.split(',').map(s => s.trim()).filter(Boolean).map(x => cap(x)).slice(0, 50);
  return [];
}

function tlsOf(value) {
  if (value === true) return { certResolver: null };
  if (isObject(value)) {
    const resolver = value.certResolver ?? value.certresolver;
    return { certResolver: typeof resolver === 'string' ? cap(resolver) : null };
  }
  return null;
}

function makeRouter(base) {
  const rule = typeof base.rule === 'string' ? base.rule.slice(0, MAX_RULE_LENGTH) : null;
  return {
    name: base.name,
    rule,
    hosts: rule === null ? null : extractHostsFromRule(rule),
    service: base.service ?? null,
    entryPoints: base.entryPoints || [],
    tls: base.tls ?? null,
    source: base.source,
    containerId: base.containerId ?? null,
    containerName: base.containerName ?? null,
    status: base.status ?? null,
    errors: base.errors ?? null,
  };
}

// ── Source (a): docker labels ─────────────────────────────────────────────────

function parseTraefikLabels(containers, { exposedByDefault = true } = {}) {
  const routers = [];
  const services = [];
  const middlewares = [];

  for (const c of Array.isArray(containers) ? containers : []) {
    const labels = isObject(c && c.labels) ? c.labels : {};
    const enable = labels['traefik.enable'];
    const participates = enable === 'true' || (exposedByDefault && enable !== 'false');
    if (!participates) continue;
    // Traefik's docker provider only ever routes RUNNING containers. A stopped
    // container with no traefik.* labels would otherwise yield a false-critical
    // implicit router; one with explicit labels stays (that 404 is real).
    const hasTraefikLabels = Object.keys(labels).some(k => k.startsWith('traefik.'));
    if (!hasTraefikLabels && typeof c.state === 'string' && c.state !== 'running') continue;

    const rMap = new Map(); // `${proto}:${name}` -> fields
    const sMap = new Map();
    const mSeen = new Set();

    for (const [key, value] of Object.entries(labels)) {
      if (key.length > MAX_LABEL_LENGTH || typeof value !== 'string' || value.length > MAX_LABEL_LENGTH) continue;
      if (!key.startsWith('traefik.')) continue;
      const parts = key.split('.');
      const proto = parts[1];
      if ((proto !== 'http' && proto !== 'tcp') || parts.length < 5) continue;
      const kind = parts[2];
      const name = cap(parts[3]);
      const rest = parts.slice(4).join('.');
      if (kind === 'routers') {
        const entry = rMap.get(`${proto}:${name}`) || { name };
        if (rest === 'rule') entry.rule = value;
        else if (rest === 'service') entry.service = cap(value);
        else if (rest === 'entrypoints') entry.entryPoints = entryPointsOf(value);
        else if (rest === 'tls') { if (value === 'true' && !entry.tls) entry.tls = { certResolver: null }; }
        else if (rest === 'tls.certresolver') entry.tls = { certResolver: cap(value) };
        else continue;
        rMap.set(`${proto}:${name}`, entry);
      } else if (kind === 'services') {
        const entry = sMap.get(`${proto}:${name}`) || { name, port: null };
        if (rest === 'loadbalancer.server.port') entry.port = cap(value, 10);
        sMap.set(`${proto}:${name}`, entry);
      } else if (kind === 'middlewares') {
        const type = cap(parts[4]);
        const id = `${name}\u0000${type}`;
        if (!mSeen.has(id)) { mSeen.add(id); middlewares.push({ name, type, source: 'labels' }); }
      }
    }

    const common = { containerId: c.id ?? null, containerName: c.name ?? null };
    for (const s of sMap.values()) {
      services.push({ name: s.name, source: 'labels', servers: [], port: s.port, ...common });
    }

    if (rMap.size === 0) {
      // No router labels: Traefik still builds a default router for the container.
      const name = `${c.name || c.id}@docker`;
      routers.push(makeRouter({ name, rule: null, service: `${name}-implicit`, source: 'labels', ...common }));
      routers[routers.length - 1].enabledByDefault = enable !== 'true';
      services.push({ name: `${name}-implicit`, source: 'labels', servers: [], port: null, ...common });
      continue;
    }

    const own = [...sMap.values()];
    for (const r of rMap.values()) {
      let service = r.service;
      if (!service) {
        if (own.length === 1) service = own[0].name;
        else {
          service = `${r.name}@docker-implicit`;
          services.push({ name: service, source: 'labels', servers: [], port: null, ...common });
        }
      }
      routers.push(makeRouter({ ...r, service, source: 'labels', ...common }));
    }
  }
  return { routers, services, middlewares };
}

// ── Source (b): file provider ─────────────────────────────────────────────────

function parseDynamicYaml(content, fileName) {
  const out = { routers: [], services: [], middlewares: [], tlsCertFiles: [], error: null };
  let doc;
  try {
    doc = YAML.parse(String(content));
  } catch {
    out.error = 'parse_error';
    return out;
  }
  if (!isObject(doc)) return out;

  for (const proto of ['http', 'tcp']) {
    const section = doc[proto];
    if (!isObject(section)) continue;
    if (isObject(section.routers)) {
      for (const [name, r] of Object.entries(section.routers).slice(0, MAX_ITEMS)) {
        if (!isObject(r)) continue;
        out.routers.push(makeRouter({
          name: cap(name),
          rule: r.rule,
          service: typeof r.service === 'string' ? cap(r.service) : null,
          entryPoints: entryPointsOf(r.entryPoints ?? r.entrypoints),
          tls: tlsOf(r.tls),
          source: 'file',
        }));
      }
    }
    if (isObject(section.services)) {
      for (const [name, s] of Object.entries(section.services).slice(0, MAX_ITEMS)) {
        const lb = isObject(s) ? (s.loadBalancer ?? s.loadbalancer) : null;
        const servers = [];
        if (isObject(lb) && Array.isArray(lb.servers)) {
          for (const sv of lb.servers.slice(0, 100)) {
            const raw = isObject(sv) ? (sv.url ?? sv.address) : null;
            const url = sanitizeUrl(raw);
            if (url) servers.push({ url });
          }
        }
        out.services.push({ name: cap(name), source: 'file', servers, port: null, containerId: null, containerName: null });
      }
    }
    if (isObject(section.middlewares)) {
      for (const [name, m] of Object.entries(section.middlewares).slice(0, MAX_ITEMS)) {
        const type = isObject(m) ? Object.keys(m)[0] : null;
        out.middlewares.push({ name: cap(name), type: type ? cap(type) : null, source: 'file' });
      }
    }
  }

  const certs = isObject(doc.tls) && Array.isArray(doc.tls.certificates) ? doc.tls.certificates : [];
  for (const c of certs.slice(0, 200)) {
    const file = isObject(c) ? c.certFile : null; // keyFile is deliberately never read
    if (typeof file === 'string' && file.length <= 500 && (file.endsWith('.crt') || file.endsWith('.pem'))) {
      if (!out.tlsCertFiles.includes(file)) out.tlsCertFiles.push(file);
    }
  }
  void fileName;
  return out;
}

function baseNameOf(p) {
  let trimmed = String(p);
  while (trimmed.endsWith('/')) trimmed = trimmed.slice(0, -1);
  return trimmed.slice(trimmed.lastIndexOf('/') + 1);
}

async function collectFile({ hostId, instance, readArchiveEntries, model }) {
  const fileCfg = instance.providers && instance.providers.file;
  if (!fileCfg) return;
  const target = fileCfg.directory || fileCfg.filename;
  if (!target) return;
  const isDir = !!fileCfg.directory;
  const prefix = isDir ? `${baseNameOf(target)}/` : '';
  const topYaml = rel => rel.indexOf('/') === -1 && (rel.endsWith('.yml') || rel.endsWith('.yaml'));
  const relOf = name => (prefix && name.startsWith(prefix) ? name.slice(prefix.length) : name);

  let entries;
  try {
    entries = await readArchiveEntries(hostId, instance.containerId, target, {
      withContent: header => topYaml(relOf(header.name)),
    });
  } catch {
    model.partial.push({ source: 'file', reason: 'unreadable' });
    return;
  }

  for (const entry of entries) {
    const rel = relOf(entry.name);
    if (isDir && rel === '') continue; // the directory itself
    if (entry.type !== 'file' || !topYaml(rel) || !entry.content) {
      model.skipped.push(rel);
      continue;
    }
    const parsed = parseDynamicYaml(entry.content.toString('utf8'), rel);
    if (parsed.error) {
      model.skipped.push(rel);
      model.partial.push({ source: 'file', reason: `${rel} unparsable` });
      continue;
    }
    model.routers.push(...parsed.routers);
    model.services.push(...parsed.services);
    model.middlewares.push(...parsed.middlewares);
    for (const f of parsed.tlsCertFiles) if (!model.tlsCertFiles.includes(f)) model.tlsCertFiles.push(f);
  }
}

// ── Source (c): API enrichment ────────────────────────────────────────────────

function stripProvider(name) {
  const at = name.indexOf('@');
  return at === -1 ? name : name.slice(0, at);
}

function mergeApi(model, raw) {
  if (!isObject(raw)) return;

  const find = (list, apiName) => list.find(x => x.name === apiName)
    || list.find(x => stripProvider(x.name) === stripProvider(apiName));

  // Redact each entry's VALUE only, never the name-map keys: router/service/
  // middleware names are user-chosen (authelia, keycloak, oauth2-proxy…) and
  // matching them against the secret-key regex would silently drop the entry.
  const entriesOf = section => (isObject(section)
    ? Object.entries(section).slice(0, MAX_ITEMS).map(([name, value]) => [name, redactDeep(value)])
    : []);

  for (const [name, r] of entriesOf(raw.routers)) {
    if (!isObject(r)) continue;
    const status = typeof r.status === 'string' ? r.status : null;
    let errors = null;
    if (Array.isArray(r.error)) errors = r.error.filter(e => typeof e === 'string').map(e => e.slice(0, 500)).slice(0, 20);
    else if (typeof r.error === 'string') errors = [r.error.slice(0, 500)];
    const existing = find(model.routers, name);
    if (existing) {
      existing.status = status;
      existing.errors = errors;
    } else {
      model.routers.push(makeRouter({
        name: cap(name),
        rule: r.rule,
        service: typeof r.service === 'string' ? cap(r.service) : null,
        entryPoints: entryPointsOf(r.entryPoints ?? r.entrypoints),
        tls: tlsOf(r.tls),
        source: 'api',
        status,
        errors,
      }));
    }
  }
  for (const [name, s] of entriesOf(raw.services)) {
    if (find(model.services, name)) continue;
    const lb = isObject(s) ? s.loadBalancer : null;
    const servers = [];
    if (isObject(lb) && Array.isArray(lb.servers)) {
      for (const sv of lb.servers.slice(0, 100)) {
        const url = sanitizeUrl(isObject(sv) ? (sv.url ?? sv.address) : null);
        if (url) servers.push({ url });
      }
    }
    model.services.push({ name: cap(name), source: 'api', servers, port: null, containerId: null, containerName: null });
  }
  for (const [name, m] of entriesOf(raw.middlewares)) {
    if (find(model.middlewares, name)) continue;
    const type = isObject(m) && typeof m.type === 'string' ? cap(m.type) : null;
    model.middlewares.push({ name: cap(name), type, source: 'api' });
  }
}

// ── Orchestration ─────────────────────────────────────────────────────────────

async function collectRoutingModel({ hostId, instance }, deps = {}) {
  const listContainers = deps.listContainers || ((...a) => require('../docker').listContainers(...a));
  const readArchiveEntries = deps.readArchiveEntries || ((...a) => require('./container-files').readArchiveEntries(...a));
  const apiFetcher = deps.apiFetcher || null;

  const model = { routers: [], services: [], middlewares: [], skipped: [], partial: [], tlsCertFiles: [] };
  const providers = (instance && instance.providers) || {};

  if (providers.docker) {
    try {
      const all = await listContainers(hostId, {});
      const others = (Array.isArray(all) ? all : []).filter(c => c.id !== instance.containerId);
      const parsed = parseTraefikLabels(others, { exposedByDefault: providers.docker.exposedByDefault !== false });
      model.routers.push(...parsed.routers);
      model.services.push(...parsed.services);
      model.middlewares.push(...parsed.middlewares);
    } catch {
      model.partial.push({ source: 'labels', reason: 'unavailable' });
    }
  }

  await collectFile({ hostId, instance, readArchiveEntries, model });

  if (instance && instance.apiEnabled && apiFetcher) {
    try {
      mergeApi(model, await apiFetcher({ path: 'rawdata' }));
    } catch {
      model.partial.push({ source: 'api', reason: 'unavailable' });
    }
  }

  return model;
}

module.exports = { collectRoutingModel, parseTraefikLabels, parseDynamicYaml, extractHostsFromRule };
