'use strict';

const { getDb } = require('../db');
const { createHash } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const pruneGuard = require('./docker-prune-guard');
const dockerService = require('./docker');

const ACTIONS = new Set(['restart', 'prune']);
const SYSTEM_CONTAINERS = new Set(['docker-dash', 'docker-dash-caddy']);
const MAX_HOSTS = 50;

function _validateAction(action) {
  const value = String(action || '').toLowerCase();
  if (!ACTIONS.has(value)) throw Object.assign(new Error('Action must be restart or prune'), { status: 400 });
  return value;
}

function _resolveHosts(hostIds) {
  if (!Array.isArray(hostIds) || !hostIds.length) {
    throw Object.assign(new Error('Select at least one host'), { status: 400 });
  }
  const parsedIds = hostIds.map(value => Number(value));
  if (parsedIds.some(value => !Number.isInteger(value) || value <= 0)) {
    throw Object.assign(new Error('Every host ID must be a positive integer'), { status: 400 });
  }
  const ids = [...new Set(parsedIds)];
  if (ids.length > MAX_HOSTS) throw Object.assign(new Error(`At most ${MAX_HOSTS} hosts may be targeted`), { status: 400 });
  const placeholders = ids.map(() => '?').join(',');
  const rows = getDb().prepare(`
    SELECT id, name, daemon_type, is_active
    FROM docker_hosts WHERE id IN (${placeholders})
  `).all(...ids);
  if (rows.length !== ids.length) throw Object.assign(new Error('One or more hosts do not exist'), { status: 404 });
  const invalid = rows.find(row => !row.is_active || !['docker', 'podman'].includes(row.daemon_type || 'docker'));
  if (invalid) throw Object.assign(new Error(`Host "${invalid.name}" is not an active Docker/Podman target`), { status: 409 });
  const byId = new Map(rows.map(row => [row.id, row]));
  return ids.map(id => byId.get(id));
}

function _restartCandidates(containers) {
  return containers.filter(container => container.state === 'running'
    && !container.isSelf && !SYSTEM_CONTAINERS.has(container.name));
}

function fingerprint(hosts) {
  const identity = hosts.map(host => [host.host_id, host.status, (host.container_ids || []).slice().sort()]);
  return createHash('sha256').update(JSON.stringify(identity)).digest('hex');
}

async function readiness(hostId, id, deadline, signal) {
  const target = dockerService.getDocker(hostId).getContainer(id);
  let stableSince = 0;
  let restartCount;
  while (Date.now() < deadline) {
    const { State: state, RestartCount: count } = await target.inspect({ abortSignal: signal });
    if (state.Health?.Status === 'unhealthy' || state.Restarting || (restartCount != null && count !== restartCount)) {
      throw new Error('Container failed its post-restart health check');
    }
    restartCount = count;
    if (state.Running && !state.Paused) {
      stableSince ||= Date.now();
      if (state.Health?.Status === 'healthy') return 'healthy';
      if ((!state.Health || state.Health.Status === 'none') && Date.now() - stableSince >= 2000) return 'running';
    } else {
      stableSince = 0;
    }
    await delay(500, undefined, { signal });
  }
  throw new Error('Container did not become ready before the verification deadline');
}

async function preview(action, hostIds) {
  action = _validateAction(action);
  const hosts = _resolveHosts(hostIds);
  const results = await Promise.all(hosts.map(async host => {
    try {
      const containers = await dockerService.listContainers(host.id);
      if (action === 'restart') {
        const candidates = _restartCandidates(containers);
        return {
          host_id: host.id, host_name: host.name, status: 'ready',
          affected: candidates.length, detail: `${candidates.length} running container(s) will restart`,
          containers: candidates.map(container => container.name),
          container_ids: candidates.map(container => container.id),
        };
      }
      await pruneGuard.assertPruneEligible(dockerService.getDocker(host.id));
      const stopped = containers.filter(container => container.state !== 'running').length;
      const usage = await dockerService.getDiskUsage(host.id).catch(() => null);
      return {
        host_id: host.id, host_name: host.name, status: 'ready', affected: stopped,
        detail: `Prune unused containers, images, networks, and build cache; volumes are preserved`,
        reclaimable_bytes: Array.isArray(usage?.BuildCache)
          ? usage.BuildCache.filter(item => item.InUse === false && item.Shared === false).reduce((sum, item) => sum + (item.Size || 0), 0)
          : null,
      };
    } catch (err) {
      return { host_id: host.id, host_name: host.name, status: err.status === 409 ? 'blocked' : 'unreachable', affected: 0, error: err.message };
    }
  }));
  return { action, plan: fingerprint(results), hosts: results, ready: results.filter(result => result.status === 'ready').length };
}

async function run(action, hostIds, plan) {
  action = _validateAction(action);
  const hosts = _resolveHosts(hostIds);
  const reviewed = await preview(action, hostIds);
  if (typeof plan !== 'string' || reviewed.plan !== plan || reviewed.ready !== hosts.length) {
    throw Object.assign(new Error('Fleet targets or prerequisites changed. Review a new preview before execution.'), { status: 409 });
  }
  const results = await Promise.all(hosts.map(async host => {
    try {
      if (action === 'restart') {
        const target = reviewed.hosts.find(item => item.host_id === host.id);
        const containers = [];
        const end = Date.now() + 230000;
        let blocked = false;
        for (const [i, id] of target.container_ids.entries()) {
          const name = target.containers[i];
          if (blocked || Date.now() >= end) {
            containers.push({ name, status: 'skipped', error: 'Remaining restarts stopped after failed verification or time limit' });
            continue;
          }
          try {
            await dockerService.containerAction(id, 'restart', host.id);
            const deadline = Math.min(end, Date.now() + 45000);
            const readinessStatus = await readiness(host.id, id, deadline, AbortSignal.timeout(Math.max(1, deadline - Date.now())));
            containers.push({ name, status: 'success', readiness: readinessStatus });
          } catch (err) {
            blocked = true;
            containers.push({ name, status: 'failed', error: err.message });
          }
        }
        const failures = containers.filter(container => container.status !== 'success').length;
        return {
          host_id: host.id, host_name: host.name,
          status: failures ? (failures === containers.length ? 'failed' : 'partial') : 'success',
          affected: containers.length - failures, failures, containers,
        };
      }
      const prune = await dockerService.prune({
        containers: true, images: true, networks: true, buildCache: true, volumes: false,
      }, host.id);
      return {
        host_id: host.id, host_name: host.name, status: 'success',
        reclaimed_bytes: Number(prune.SpaceReclaimed || 0),
      };
    } catch (err) {
      return { host_id: host.id, host_name: host.name, status: 'failed', error: err.message };
    }
  }));
  const failed = results.filter(result => result.status === 'failed').length;
  const partial = results.filter(result => result.status === 'partial').length;
  return {
    action,
    status: failed === results.length ? 'failed' : (failed || partial ? 'partial' : 'success'),
    hosts: results,
  };
}

function _healthCounts() {
  const rows = getDb().prepare(`
    SELECT id, conn_state, conn_paused
    FROM docker_hosts
    WHERE is_active = 1 AND COALESCE(daemon_type, 'docker') IN ('docker', 'podman')
  `).all();
  const counts = { total_hosts: rows.length, connected: 0, degraded: 0, disconnected: 0 };
  for (const row of rows) {
    const live = dockerService.getHostStatus(row.id).healthy;
    if (live === true || (live === null && row.conn_state === 'ok')) counts.connected++;
    else if (live === false || row.conn_paused || ['auth_failed', 'unreachable'].includes(row.conn_state)) counts.disconnected++;
    else counts.degraded++;
  }
  return counts;
}

function recordHealthSnapshot() {
  const db = getDb();
  const counts = _healthCounts();
  const date = new Date();
  date.setUTCMinutes(Math.floor(date.getUTCMinutes() / 5) * 5, 0, 0);
  const bucket = date.toISOString();
  db.prepare(`
    INSERT INTO fleet_health_snapshots
      (bucket, total_hosts, connected, degraded, disconnected)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(bucket) DO UPDATE SET
      total_hosts = excluded.total_hosts,
      connected = excluded.connected,
      degraded = excluded.degraded,
      disconnected = excluded.disconnected,
      created_at = datetime('now')
  `).run(bucket, counts.total_hosts, counts.connected, counts.degraded, counts.disconnected);
  db.prepare("DELETE FROM fleet_health_snapshots WHERE created_at < datetime('now', '-8 days')").run();
  return counts;
}

function fleetHealth(hours = 24) {
  const db = getDb();
  const counts = recordHealthSnapshot();
  const safeHours = Math.min(Math.max(Number.parseInt(hours, 10) || 24, 1), 168);
  const history = db.prepare(`
    SELECT bucket, total_hosts, connected, degraded, disconnected
    FROM fleet_health_snapshots
    WHERE created_at >= datetime('now', ?)
    ORDER BY bucket
  `).all(`-${safeHours} hours`);
  return { current: counts, history, interval_minutes: 5 };
}

module.exports = { preview, run, recordHealthSnapshot, fleetHealth, _resolveHosts, _restartCandidates };
