'use strict';

// Reverse Proxy Visibility — the correlation core (T5). PURE: no I/O, no
// requires. Input is plain data (the routing model from collect.js, the
// containers' network attachments, the instance's own networks); output is
// findings[] + per-router chains for the UI.
//
// This is the module that would have caught the motivating incident: a
// container recreation dropped the app off the proxy network, Traefik kept
// serving 502 while the container stayed "healthy", and nothing correlated
// "router → service → upstream → container → networks(container) ∩
// networks(Traefik) = ∅". It also detects the second real incident class:
// generic compose aliases (`app`, `frontend`, …) shared by many containers on
// the proxy network, which make `http://app:3000` resolve nondeterministically.

const SEVERITY_RANK = { ok: 0, unknown: 1, info: 1, warning: 2, critical: 3 };

const FINDING_KINDS = [
  'upstream_unreachable_network', 'upstream_missing', 'upstream_wrong_network',
  'upstream_unresolvable', 'upstream_ambiguous_alias', 'router_dangling',
  'api_public', 'acme_not_persistent', 'acme_bad_mode', 'resolver_staging',
  'exposed_by_default', 'default_cert_served',
];

function worst(a, b) {
  return (SEVERITY_RANK[b] || 0) > (SEVERITY_RANK[a] || 0) ? b : a;
}

/** hostname of an upstream URL, or null when the URL is not parseable. */
function upstreamHost(url) {
  if (typeof url !== 'string' || url.length === 0 || url.length > 2000) return null;
  try {
    const parsed = new URL(url);
    return parsed.hostname ? parsed.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** Build lookup maps from the containers' network attachments. */
function indexContainers(containers) {
  const byId = new Map();
  const byIp = new Map(); // ip → [{ container, network }]
  const aliasByNetwork = new Map(); // network → Map(alias → [container])
  for (const container of Array.isArray(containers) ? containers : []) {
    if (!container || typeof container !== 'object') continue;
    if (container.id) byId.set(String(container.id), container);
    const networks = container.networks && typeof container.networks === 'object' ? container.networks : {};
    for (const [networkName, attachment] of Object.entries(networks)) {
      const ip = attachment && typeof attachment.ipAddress === 'string' ? attachment.ipAddress : null;
      if (ip) {
        if (!byIp.has(ip)) byIp.set(ip, []);
        byIp.get(ip).push({ container, network: networkName });
      }
      if (!aliasByNetwork.has(networkName)) aliasByNetwork.set(networkName, new Map());
      const aliasMap = aliasByNetwork.get(networkName);
      const names = new Set(
        (Array.isArray(attachment?.aliases) ? attachment.aliases : [])
          .concat(container.name ? [container.name] : [])
          .map(a => String(a).toLowerCase())
      );
      for (const alias of names) {
        if (!aliasMap.has(alias)) aliasMap.set(alias, []);
        if (!aliasMap.get(alias).includes(container)) aliasMap.get(alias).push(container);
      }
    }
  }
  return { byId, byIp, aliasByNetwork };
}

function containerNetworks(container) {
  return Object.keys(container?.networks && typeof container.networks === 'object' ? container.networks : {});
}

function summarizeContainer(container) {
  return { id: container?.id || null, name: container?.name || null, state: container?.state || null };
}

/**
 * Correlate one instance's routing model with Docker reality.
 *
 * @param {object} input
 *   instance: { containerId, containerName, networks: [names],
 *               providers: { docker: {network, exposedByDefault}|null, ... },
 *               apiInsecure, apiPublished }   // apiPublished: 8080-style port on 0.0.0.0 (from inspect, computed by the orchestrator)
 *   model: { routers[], services[], middlewares[], partial[] }  // collect.js shape
 *   containers: [{ id, name, state, networks: { [name]: { ipAddress, aliases: [] } } }]
 *   probeResults: tls-probe results [{ hostname, ok, defaultCert, cert }]
 *   acmeResolvers: detect.js acme entries [{ resolver, caEnv, mount }]
 *   acmeFindings: findings already produced by acme-store (passed through)
 * @returns {{ findings: [], chains: [] }}
 */
function correlate({ instance, model, containers, probeResults = [], acmeResolvers = [], acmeFindings = [] }) {
  const findings = [];
  const seen = new Set();
  const add = (kind, severity, targetRef, details) => {
    const key = `${kind}|${targetRef || ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ kind, severity, targetRef: targetRef || null, details: details || {} });
  };

  const traefikNetworks = new Set(Array.isArray(instance?.networks) ? instance.networks : []);
  const { byId, byIp, aliasByNetwork } = indexContainers(containers);
  const dockerProvider = instance?.providers?.docker || null;
  const defaultDockerNetwork = dockerProvider?.network || null;

  const routers = Array.isArray(model?.routers) ? model.routers : [];
  const services = Array.isArray(model?.services) ? model.services : [];
  const servicesByName = new Map(services.map(s => [s.name, s]));

  // References may carry a provider suffix the stored name lacks (or the
  // reverse): `service=foo@file` refers to the file-provider service `foo`.
  const stripProvider = name => {
    const at = String(name).indexOf('@');
    return at === -1 ? String(name) : String(name).slice(0, at);
  };
  const servicesByBareName = new Map(services.map(s => [stripProvider(s.name), s]));
  const lookupService = name => servicesByName.get(name) || servicesByBareName.get(stripProvider(name)) || null;
  // Traefik's own built-in services (api@internal, noop@internal, …) have no
  // servers by design — they are never dangling.
  const isInternalService = name => /@internal$/i.test(String(name));

  // Which aliases are actually referenced by an upstream URL (raises the
  // ambiguous-alias severity from warning to critical).
  const referencedHostnames = new Set();
  for (const service of services) {
    for (const server of Array.isArray(service.servers) ? service.servers : []) {
      const host = upstreamHost(server?.url);
      if (host) referencedHostnames.add(host);
    }
  }

  // ── Per-upstream evaluation ────────────────────────────────────────────────

  function evaluateIpUpstream(ip, service) {
    const owners = byIp.get(ip) || [];
    if (owners.length === 0) {
      add('upstream_missing', 'critical', `service:${service.name}`, {
        service: service.name, upstream: ip,
        reason: 'no_container_owns_ip',
      });
      return { state: 'critical', findingKind: 'upstream_missing', container: null, network: null };
    }
    const reachable = owners.find(o => traefikNetworks.has(o.network));
    if (reachable) {
      return { state: 'ok', container: summarizeContainer(reachable.container), network: reachable.network };
    }
    const owner = owners[0];
    add('upstream_unreachable_network', 'critical', `service:${service.name}`, {
      service: service.name, upstream: ip,
      container: owner.container.name, containerId: owner.container.id,
      containerNetworks: containerNetworks(owner.container),
      traefikNetworks: [...traefikNetworks],
    });
    return { state: 'critical', findingKind: 'upstream_unreachable_network', container: summarizeContainer(owner.container), network: owner.network };
  }

  function evaluateNameUpstream(name, service) {
    // Collect matches on networks Traefik shares (Docker DNS scope) and elsewhere.
    const sharedMatches = [];
    const otherMatches = [];
    for (const [networkName, aliasMap] of aliasByNetwork) {
      const matched = aliasMap.get(name) || [];
      for (const container of matched) {
        (traefikNetworks.has(networkName) ? sharedMatches : otherMatches)
          .push({ container, network: networkName });
      }
    }
    if (sharedMatches.length === 1) {
      const match = sharedMatches[0];
      return { state: 'ok', container: summarizeContainer(match.container), network: match.network };
    }
    if (sharedMatches.length > 1) {
      // The dedicated alias scan below emits the finding (critical, since this
      // alias is referenced); the chain still reports the ambiguity.
      return { state: 'critical', findingKind: 'upstream_ambiguous_alias', container: null, network: sharedMatches[0].network };
    }
    if (otherMatches.length > 0) {
      const match = otherMatches[0];
      add('upstream_unreachable_network', 'critical', `service:${service.name}`, {
        service: service.name, upstream: name,
        container: match.container.name, containerId: match.container.id,
        containerNetworks: containerNetworks(match.container),
        traefikNetworks: [...traefikNetworks],
      });
      return { state: 'critical', findingKind: 'upstream_unreachable_network', container: summarizeContainer(match.container), network: match.network };
    }
    // Dotted hostnames that match no container are treated as external
    // upstreams: unknown (grey), not a finding. A dotless name is Docker-DNS
    // territory — unresolved means broken routing.
    if (name.includes('.') || name === 'localhost') {
      return { state: 'unknown', container: null, network: null };
    }
    add('upstream_unresolvable', 'critical', `service:${service.name}`, {
      service: service.name, upstream: name, traefikNetworks: [...traefikNetworks],
    });
    return { state: 'critical', findingKind: 'upstream_unresolvable', container: null, network: null };
  }

  function evaluateLabelService(service) {
    const container = service.containerId ? byId.get(String(service.containerId)) : null;
    if (!container) {
      add('upstream_missing', 'critical', `service:${service.name}`, {
        service: service.name, containerId: service.containerId || null,
        containerName: service.containerName || null, reason: 'container_not_found',
      });
      return { state: 'critical', findingKind: 'upstream_missing', container: null, network: null };
    }
    if (container.state && container.state !== 'running') {
      add('upstream_missing', 'critical', `service:${service.name}`, {
        service: service.name, container: container.name, containerId: container.id,
        reason: 'container_not_running', state: container.state,
      });
      return { state: 'critical', findingKind: 'upstream_missing', container: summarizeContainer(container), network: null };
    }
    const nets = containerNetworks(container);
    const shared = nets.filter(n => traefikNetworks.has(n));
    if (shared.length === 0) {
      add('upstream_unreachable_network', 'critical', `service:${service.name}`, {
        service: service.name, container: container.name, containerId: container.id,
        containerNetworks: nets, traefikNetworks: [...traefikNetworks],
      });
      return { state: 'critical', findingKind: 'upstream_unreachable_network', container: summarizeContainer(container), network: null };
    }
    if (defaultDockerNetwork && !nets.includes(defaultDockerNetwork)) {
      add('upstream_wrong_network', 'warning', `service:${service.name}`, {
        service: service.name, container: container.name, containerId: container.id,
        expectedNetwork: defaultDockerNetwork, containerNetworks: nets,
      });
      return { state: 'warning', findingKind: 'upstream_wrong_network', container: summarizeContainer(container), network: shared[0] };
    }
    const network = nets.includes(defaultDockerNetwork) ? defaultDockerNetwork : shared[0];
    return { state: 'ok', container: summarizeContainer(container), network };
  }

  function evaluateService(service) {
    const servers = Array.isArray(service.servers) ? service.servers : [];
    if (service.containerId) return [evaluateLabelService(service)];
    if (servers.length === 0) {
      add('router_dangling', 'warning', `service:${service.name}`, {
        service: service.name, reason: 'service_has_no_servers',
      });
      return [{ state: 'warning', findingKind: 'router_dangling', container: null, network: null }];
    }
    return servers.map(server => {
      const host = upstreamHost(server?.url);
      if (!host) {
        add('upstream_unresolvable', 'critical', `service:${service.name}`, {
          service: service.name, reason: 'invalid_url',
        });
        return { state: 'critical', findingKind: 'upstream_unresolvable', url: server?.url || null, container: null, network: null };
      }
      const result = /^\d{1,3}(\.\d{1,3}){3}$/.test(host)
        ? evaluateIpUpstream(host, service)
        : evaluateNameUpstream(host, service);
      return { ...result, url: server.url };
    });
  }

  // ── Chains (router → service → upstream → container → network) ───────────
  const chains = [];
  for (const router of routers) {
    const serviceName = router.service || null;
    const service = serviceName && !isInternalService(serviceName) ? lookupService(serviceName) : null;
    let upstreams = [];
    let state = 'ok';
    if (serviceName && isInternalService(serviceName)) {
      // api@internal, dashboard@internal, noop@internal … — nothing to check.
    } else if (!service) {
      add('router_dangling', 'warning', `router:${router.name}`, {
        router: router.name, reason: 'service_not_found', service: serviceName,
      });
      state = 'warning';
    } else {
      upstreams = evaluateService(service);
      for (const upstream of upstreams) state = worst(state, upstream.state);
    }
    if (router.hosts === null) state = worst(state, 'unknown');
    chains.push({
      router: router.name, rule: router.rule || null, hosts: router.hosts ?? null,
      source: router.source || null, service: serviceName,
      upstreams, state,
    });
  }

  // Services referenced by no router still get evaluated (their findings matter).
  const routedServices = new Set();
  for (const r of routers) {
    if (!r.service) continue;
    routedServices.add(r.service);
    routedServices.add(stripProvider(r.service));
  }
  for (const service of services) {
    if (isInternalService(service.name)) continue;
    if (!routedServices.has(service.name) && !routedServices.has(stripProvider(service.name))) evaluateService(service);
  }

  // ── Ambiguous aliases on the proxy networks (the VPS 2026-08 incident) ───
  for (const networkName of traefikNetworks) {
    const aliasMap = aliasByNetwork.get(networkName);
    if (!aliasMap) continue;
    for (const [alias, owners] of aliasMap) {
      if (owners.length < 2) continue;
      const referenced = referencedHostnames.has(alias);
      add('upstream_ambiguous_alias', referenced ? 'critical' : 'warning',
        `alias:${alias}@${networkName}`, {
          alias, network: networkName, referenced,
          containerCount: owners.length,
          containers: owners.slice(0, 20).map(c => c.name),
        });
    }
  }

  // ── Posture ───────────────────────────────────────────────────────────────
  if (instance?.apiInsecure && instance?.apiPublished) {
    add('api_public', 'critical', 'instance', {
      reason: 'api_insecure_published', port: instance.apiPort || 8080,
    });
  }
  if (dockerProvider && dockerProvider.exposedByDefault === true) {
    add('exposed_by_default', 'warning', 'instance', {
      reason: 'every_new_container_is_routed_by_default',
    });
  }
  for (const resolver of Array.isArray(acmeResolvers) ? acmeResolvers : []) {
    if (resolver?.caEnv === 'staging') {
      add('resolver_staging', 'warning', `resolver:${resolver.resolver}`, { resolver: resolver.resolver });
    }
    if (resolver && !resolver.mount) {
      add('acme_not_persistent', 'warning', `resolver:${resolver.resolver}`, {
        resolver: resolver.resolver, storage: resolver.storage || null,
        reason: 'storage_not_on_a_mount_recreation_reissues_all_certificates',
      });
    }
  }
  for (const finding of Array.isArray(acmeFindings) ? acmeFindings : []) {
    if (finding?.kind) add(finding.kind, finding.severity || 'warning', 'instance', finding.details || {});
  }
  for (const probe of Array.isArray(probeResults) ? probeResults : []) {
    if (probe?.ok && probe.defaultCert) {
      add('default_cert_served', 'warning', `host:${probe.hostname}`, {
        hostname: probe.hostname,
        reason: 'traefik_default_certificate_served_issuance_likely_failed',
      });
    }
  }

  return { findings, chains };
}

module.exports = { correlate, FINDING_KINDS, _internals: { upstreamHost, indexContainers, worst } };
