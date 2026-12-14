'use strict';

// Reverse Proxy Visibility P1 — orchestration (T7). Wires detection, the
// collectors, the TLS probe, the acme store and the pure correlation core
// together, and owns all persistence into the rp_* tables. Strictly read-only
// toward Docker/Traefik (the short-lived probe container excepted).
//
// detect runs at startup (cheap: inspect only); a full scan runs only
// on demand (feature-spec open question, applied as proposed).

const { getDb } = require('../../db');
const log = require('../../utils/logger')('reverse-proxy');

const INSPECT_CONCURRENCY = 8;
const MAX_FILE_PROVIDER_CERTS = 50;
// Upper bound on SNI probes per scan: beyond this, helper-container churn on
// openssl-less Traefik images would run for hours.
const MAX_PROBE_HOSTNAMES = 200;

// One scan at a time per instance: concurrent scans would each spawn their own
// probe/helper containers on the host.
const activeScans = new Set();

function defaultDeps() {
  return {
    dockerService: require('../docker'),
    detect: require('./detect'),
    collect: require('./collect'),
    tlsProbe: require('./tls-probe'),
    acmeStore: require('./acme-store'),
    traefikClient: require('./traefik-client'),
    containerFiles: require('./container-files'),
    correlate: require('./correlate').correlate,
    notifications: require('../misc').notifications,
    certificates: require('../certificates'),
  };
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** Inspect every container on the host; tolerate ones that vanish mid-listing. */
async function inspectHostContainers(hostId, deps) {
  const docker = deps.dockerService.getDocker(hostId);
  const listed = await docker.listContainers({ all: true });
  const inspects = await mapLimit(listed, INSPECT_CONCURRENCY, async entry => {
    try { return await docker.getContainer(entry.Id).inspect(); }
    catch { return null; } // recreated/removed between list and inspect → stale, next scan sees it
  });
  return inspects.filter(Boolean);
}

/** correlate.js input shape for one inspect payload. */
function toCorrelationContainer(inspect) {
  const networks = {};
  for (const [name, attachment] of Object.entries(inspect?.NetworkSettings?.Networks || {})) {
    networks[name] = {
      ipAddress: attachment?.IPAddress || null,
      aliases: []
        .concat(Array.isArray(attachment?.Aliases) ? attachment.Aliases : [])
        .concat(Array.isArray(attachment?.DNSNames) ? attachment.DNSNames : []),
    };
  }
  return {
    id: inspect?.Id || null,
    name: String(inspect?.Name || '').replace(/^\//, ''),
    state: inspect?.State?.Status || null,
    networks,
  };
}

/** Whether the API entry-point port is bound on all interfaces (posture). */
function apiPublished(inspect, apiPort) {
  if (!apiPort) return false;
  const bindings = inspect?.HostConfig?.PortBindings || {};
  const binding = bindings[`${apiPort}/tcp`];
  if (!Array.isArray(binding)) return false;
  return binding.some(b => !b?.HostIp || b.HostIp === '0.0.0.0' || b.HostIp === '::');
}

/** websecure entry-point port for the TLS probe (default 443). */
function tlsEntrypointPort(staticConfig) {
  const address = staticConfig?.entrypoints?.websecure?.address;
  if (typeof address === 'string') {
    const match = /:(\d{1,5})/.exec(address);
    if (match) return Number(match[1]);
  }
  return 443;
}

function upsertInstanceRow(db, hostId, detected, existing) {
  const payload = {
    container_id: detected.containerId,
    flavor: detected.flavor,
    version: detected.version,
    providers_json: JSON.stringify(detected.providers),
    static_config_json: JSON.stringify({
      source: detected.configSource,
      config: detected.staticConfig,
      acme: detected.acme,
      signals: detected.signals,
      score: detected.score,
      image: detected.image,
    }),
    networks_json: JSON.stringify(detected.networks),
  };
  // api_port is a USER override only: the detected port lives in the fresh
  // detection at scan time, so a config change is picked up on the next scan
  // instead of being frozen to the first value ever detected.
  if (existing) {
    db.prepare(`UPDATE rp_instances SET container_id=@container_id, flavor=@flavor, version=@version,
      providers_json=@providers_json, static_config_json=@static_config_json,
      networks_json=@networks_json WHERE id=@id`)
      .run({ ...payload, id: existing.id });
    return existing.id;
  }
  const result = db.prepare(`INSERT INTO rp_instances
    (host_id, container_id, container_name, kind, flavor, version, providers_json,
     static_config_json, networks_json, api_access_method, api_port)
    VALUES (?, ?, ?, 'traefik', @flavor, @version, @providers_json, @static_config_json,
     @networks_json, 'none', NULL)`)
    .run(hostId, payload.container_id, detected.containerName, payload);
  return result.lastInsertRowid;
}

/**
 * Detect Traefik instances on one host (inspect-only, no exec, no probes).
 * Upserts rp_instances; admin opt-ins (acme_read_enabled, ignored) survive.
 */
async function detectInstances(hostId, deps = defaultDeps()) {
  const db = getDb();
  const inspects = await inspectHostContainers(hostId, deps);
  const detected = [];
  for (const inspect of inspects) {
    const instance = deps.detect.detectInstanceFromInspect(inspect);
    if (!instance || !instance.containerName) continue;
    const existing = db.prepare('SELECT id FROM rp_instances WHERE host_id = ? AND container_name = ?')
      .get(hostId, instance.containerName);
    const id = upsertInstanceRow(db, hostId, instance, existing);
    detected.push({ id, hostId, containerName: instance.containerName, flavor: instance.flavor });
  }
  return detected;
}

/** Startup sweep over all active hosts — best-effort, never throws. */
async function detectAllHosts(deps = defaultDeps()) {
  let hosts = [];
  try { hosts = getDb().prepare('SELECT id FROM docker_hosts WHERE is_active = 1').all(); }
  catch { return; }
  for (const host of hosts) {
    try { await detectInstances(host.id, deps); }
    catch (error) { log.debug('startup detect skipped', { hostId: host.id, error: error.message }); }
  }
}

function parseJsonColumn(value, fallback) {
  try { return value ? JSON.parse(value) : fallback; } catch { return fallback; }
}

/** Rebuild the detect-shape instance from a DB row + fresh inspect. */
async function refreshDetected(row, deps) {
  const docker = deps.dockerService.getDocker(row.host_id);
  let inspect = null;
  try { inspect = await docker.getContainer(row.container_id || row.container_name).inspect(); }
  catch { /* container recreated under a new id — try by name */ }
  if (!inspect && row.container_id) {
    try { inspect = await docker.getContainer(row.container_name).inspect(); }
    catch { /* gone entirely */ }
  }
  if (!inspect) return { inspect: null, detected: null };
  return { inspect, detected: deps.detect.detectInstanceFromInspect(inspect) };
}

function persistCertificates(db, instanceId, certs, now) {
  const upsert = db.prepare(`INSERT INTO rp_certificates
      (instance_id, resolver, main_domain, sans_json, issuer, ca_env, serial, fingerprint,
       not_before, not_after, source, served, first_seen, last_seen)
    VALUES (@instanceId, @resolver, @mainDomain, @sans, @issuer, @caEnv, @serial, @fingerprint,
       @notBefore, @notAfter, @source, @served, @now, @now)
    ON CONFLICT(instance_id, fingerprint, source) DO UPDATE SET
      resolver=excluded.resolver, main_domain=excluded.main_domain, sans_json=excluded.sans_json,
      issuer=excluded.issuer, ca_env=excluded.ca_env, not_before=excluded.not_before,
      not_after=excluded.not_after, served=excluded.served, last_seen=excluded.last_seen`);
  for (const cert of certs) {
    if (!cert.fingerprint) continue;
    upsert.run({
      instanceId,
      resolver: cert.resolver || null,
      mainDomain: cert.mainDomain || null,
      sans: JSON.stringify(cert.sans || []),
      issuer: cert.issuer || null,
      caEnv: cert.caEnv || null,
      serial: cert.serial || null,
      fingerprint: cert.fingerprint,
      notBefore: cert.notBefore || null,
      notAfter: cert.notAfter || null,
      source: cert.source,
      served: cert.served ? 1 : 0,
      now,
    });
  }
}

/**
 * Diff the new findings against the open ones (keyed kind + target_ref):
 * new → INSERT, still present → bump last_seen, gone → resolved_at.
 * Returns { added: [rows], resolved: n, active: n }.
 */
function persistFindings(db, instanceId, findings, now) {
  const open = db.prepare('SELECT * FROM rp_findings WHERE instance_id = ? AND resolved_at IS NULL').all(instanceId);
  const openByKey = new Map(open.map(f => [`${f.kind}|${f.target_ref || ''}`, f]));
  const added = [];
  const seenKeys = new Set();
  for (const finding of findings) {
    const key = `${finding.kind}|${finding.targetRef || ''}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    const existing = openByKey.get(key);
    if (existing) {
      db.prepare('UPDATE rp_findings SET last_seen = ?, severity = ?, details_json = ? WHERE id = ?')
        .run(now, finding.severity, JSON.stringify(finding.details || {}), existing.id);
    } else {
      const result = db.prepare(`INSERT INTO rp_findings
        (instance_id, kind, severity, target_ref, details_json, first_seen, last_seen)
        VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(instanceId, finding.kind, finding.severity, finding.targetRef || null,
          JSON.stringify(finding.details || {}), now, now);
      added.push({ id: result.lastInsertRowid, ...finding });
    }
  }
  let resolved = 0;
  for (const [key, row] of openByKey) {
    if (!seenKeys.has(key)) {
      db.prepare('UPDATE rp_findings SET resolved_at = ? WHERE id = ?').run(now, row.id);
      resolved++;
    }
  }
  return { added, resolved, active: seenKeys.size };
}

/**
 * Full on-demand scan of one instance: collect → probe → acme → correlate →
 * persist → notify on NEW criticals. Partial sources degrade, never fail the scan.
 */
async function scanInstance(hostId, instanceId, deps = defaultDeps()) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM rp_instances WHERE id = ? AND host_id = ?').get(instanceId, hostId);
  if (!row) throw Object.assign(new Error('Instance not found'), { status: 404 });
  if (activeScans.has(row.id)) return { ok: false, error: 'scan_in_progress' };
  activeScans.add(row.id);
  const now = new Date().toISOString();

  try {
    const { inspect, detected } = await refreshDetected(row, deps);
    if (!detected) {
      db.prepare('UPDATE rp_instances SET last_scan_at = ?, last_error = ? WHERE id = ?')
        .run(now, 'Traefik container not found on host', row.id);
      return { ok: false, error: 'container_not_found' };
    }
    upsertInstanceRow(db, hostId, detected, row);

    const partial = [];

    // 1. Routing model (labels + file provider + API enrichment when present).
    let apiMethod = null;
    const apiFetcher = detected.apiEnabled
      ? ({ path }) => deps.traefikClient.fetchApi({
        hostId, containerId: detected.containerId, containerName: detected.containerName,
        apiPort: row.api_port || detected.apiPort, path, networks: detected.networks,
      }).then(r => { apiMethod = r.method; return r.data; })
      : null;
    const model = await deps.collect.collectRoutingModel({ hostId, instance: detected }, { apiFetcher });
    partial.push(...(model.partial || []));

    // 2. Reality: every container's network attachments.
    const inspects = await inspectHostContainers(hostId, deps);
    const containers = inspects.map(toCorrelationContainer);

    // 3. Effectively-served certificates (SNI probe from the host).
    const hostnames = [...new Set((model.routers || []).flatMap(r => Array.isArray(r.hosts) ? r.hosts : []))]
      .slice(0, MAX_PROBE_HOSTNAMES);
    let probeResults = [];
    if (hostnames.length > 0) {
      try {
        probeResults = await deps.tlsProbe.probeInstance({
          hostId, instance: detected, hostnames, port: tlsEntrypointPort(detected.staticConfig),
        });
      } catch (error) {
        partial.push({ source: 'tls_probe', reason: 'unavailable' });
        log.debug('tls probe unavailable', { instanceId, error: error.message });
      }
    }

    // 4. acme.json (opt-in only) — keys are stripped inside acme-store.
    const acmeCertificates = [];
    const acmeFindings = [];
    if (row.acme_read_enabled === 1) {
      for (const resolver of detected.acme) {
        const store = await deps.acmeStore.readAcmeStore({
          hostId, containerId: detected.containerId, storagePath: resolver.storage, enabled: true,
        });
        if (store.ok) {
          const caEnv = store.account?.caEnv || resolver.caEnv || null;
          acmeCertificates.push(...store.certificates.map(c => ({ ...c, caEnv })));
          acmeFindings.push(...store.findings);
        } else if (store.error !== 'not_enabled') {
          partial.push({ source: 'acme_json', reason: store.error });
        }
      }
    }

    // 5. Static certificates from the file provider (certFile only, never keys).
    const fileCertificates = [];
    for (const certPath of (model.tlsCertFiles || []).slice(0, MAX_FILE_PROVIDER_CERTS)) {
      try {
        const file = await deps.containerFiles.readContainerFile(hostId, detected.containerId, certPath);
        const text = file.content.toString('utf8');
        const match = text.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/);
        if (!match) continue;
        const info = deps.certificates.parsePem(match[0]);
        fileCertificates.push({
          resolver: null, mainDomain: firstDnsName(info) || certPath.split('/').pop(),
          sans: dnsNames(info), issuer: info.issuer, notBefore: info.notBefore, notAfter: info.notAfter,
          fingerprint: String(info.fingerprintSha256 || '').replace(/^.*?=/, ''),
          source: 'file_provider',
        });
      } catch { partial.push({ source: 'file_provider', reason: `unreadable certificate ${certPath.split('/').pop()}` }); }
    }

    // 6. Correlate (pure) and persist.
    const { findings, chains } = deps.correlate({
      instance: {
        ...detected,
        apiPublished: apiPublished(inspect, detected.apiEnabled ? (row.api_port || detected.apiPort) : null),
      },
      model, containers, probeResults,
      acmeResolvers: detected.acme, acmeFindings,
    });

    const servedFingerprints = new Set(probeResults.filter(p => p.ok && p.cert).map(p => p.cert.fingerprint));
    const probeCertificates = [];
    for (const probe of probeResults) {
      if (!probe.ok || !probe.cert) continue;
      probeCertificates.push({
        resolver: null, mainDomain: probe.hostname, sans: dnsNamesFromSans(probe.cert.sans),
        issuer: probe.cert.issuer, notBefore: probe.cert.notBefore, notAfter: probe.cert.notAfter,
        fingerprint: probe.cert.fingerprint, source: 'tls_probe', served: true,
      });
    }
    const allCertificates = probeCertificates
      .concat(acmeCertificates.map(c => ({ ...c, served: servedFingerprints.has(c.fingerprint) })))
      .concat(fileCertificates.map(c => ({ ...c, served: servedFingerprints.has(c.fingerprint) })));

    let diff;
    db.transaction(() => {
      db.prepare(`INSERT INTO rp_routes_snapshot (instance_id, captured_at, payload_json)
        VALUES (?, ?, ?) ON CONFLICT(instance_id) DO UPDATE SET captured_at=excluded.captured_at, payload_json=excluded.payload_json`)
        .run(row.id, now, JSON.stringify({
          routers: model.routers, services: model.services, middlewares: model.middlewares,
          skipped: model.skipped, partial, chains, apiMethod,
        }));
      persistCertificates(db, row.id, allCertificates, now);
      diff = persistFindings(db, row.id, findings, now);
      db.prepare('UPDATE rp_instances SET last_scan_at = ?, last_error = NULL, api_access_method = ? WHERE id = ?')
        .run(now, apiMethod || 'none', row.id);
    })();

    // 7. Notify on NEW criticals only (no periodic monitor in P1). An instance
    // the admin marked as ignored still scans on demand, but stays silent.
    const newCriticals = row.ignored === 1 ? [] : diff.added.filter(f => f.severity === 'critical');
    if (newCriticals.length > 0) {
      try {
        deps.notifications.create({
          userId: null, type: 'error',
          title: `Reverse proxy: ${newCriticals.length} critical finding${newCriticals.length > 1 ? 's' : ''} on ${row.container_name}`,
          message: newCriticals.slice(0, 5).map(f => `${f.kind}${f.targetRef ? ` (${f.targetRef})` : ''}`).join(', '),
          link: '/reverse-proxy',
        });
      } catch (error) { log.debug('notification failed', { error: error.message }); }
    }

    return {
      ok: true, instanceId: row.id, partial,
      findings: { added: diff.added.length, resolved: diff.resolved, active: diff.active },
      certificates: allCertificates.length, routers: (model.routers || []).length,
    };
  } catch (error) {
    // Error classification only — collector errors are already sanitized.
    db.prepare('UPDATE rp_instances SET last_scan_at = ?, last_error = ? WHERE id = ?')
      .run(now, String(error.message || 'scan failed').slice(0, 300), row.id);
    throw error;
  } finally {
    activeScans.delete(row.id);
  }
}

function dnsNamesFromSans(sans) {
  if (typeof sans !== 'string') return [];
  return sans.split(',').map(s => s.trim()).filter(s => s.startsWith('DNS:')).map(s => s.slice(4));
}
function dnsNames(info) { return dnsNamesFromSans(info?.sans); }
function firstDnsName(info) {
  const names = dnsNames(info);
  if (names.length > 0) return names[0];
  const cn = /CN=([^,\n]+)/.exec(String(info?.subject || ''));
  return cn ? cn[1].trim() : null;
}

module.exports = {
  detectInstances, detectAllHosts, scanInstance,
  _internals: { persistFindings, persistCertificates, toCorrelationContainer, apiPublished, tlsEntrypointPort, parseJsonColumn },
};
