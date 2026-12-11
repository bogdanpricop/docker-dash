'use strict';

/** Convert Compose health durations to the nanoseconds expected by Docker. */
function duration(value) {
  if (typeof value !== 'string' || !/^(?:\d+(?:\.\d+)?(?:ns|us|ms|s|m|h))+$/.test(value)) {
    throw new Error('Healthcheck durations must include units, for example 15s');
  }
  const units = { ns: 1, us: 1e3, ms: 1e6, s: 1e9, m: 60e9, h: 3600e9 };
  const total = [...value.matchAll(/(\d+(?:\.\d+)?)(ns|us|ms|s|m|h)/g)]
    .reduce((sum, match) => sum + Number(match[1]) * units[match[2]], 0);
  if (!Number.isSafeInteger(total) || total < 1e6 || total > 86400e9) {
    throw new Error('Healthcheck durations must be between 1ms and 24h');
  }
  return total;
}

function healthcheckToDocker(check) {
  if (check == null) return undefined;
  if (typeof check !== 'object' || Array.isArray(check)) throw new Error('Invalid healthcheck');
  if (check.disable === true) return { Test: ['NONE'] };
  const test = typeof check.test === 'string' ? ['CMD-SHELL', check.test] : check.test;
  if (!Array.isArray(test) || !test.length || !test.every(v => typeof v === 'string')
      || !['CMD', 'CMD-SHELL', 'NONE'].includes(test[0])
      || (test[0] !== 'NONE' && test.length < 2)) throw new Error('Invalid healthcheck test');
  const result = { Test: test };
  for (const [source, target] of [['interval', 'Interval'], ['timeout', 'Timeout'], ['start_period', 'StartPeriod']]) {
    if (check[source] != null) result[target] = duration(check[source]);
  }
  if (check.retries != null) {
    if (!Number.isInteger(check.retries) || check.retries < 1 || check.retries > 100) throw new Error('Healthcheck retries must be between 1 and 100');
    result.Retries = check.retries;
  }
  return result;
}

/** Validate the entire graph before any network/container mutation. */
function orderServices(services) {
  const byName = new Map(services.map(service => [service.name, service]));
  const visiting = new Set(), visited = new Set(), ordered = [];
  function visit(service) {
    if (visited.has(service.name)) return;
    if (visiting.has(service.name)) throw new Error('Circular service dependency');
    visiting.add(service.name);
    for (const [name, condition] of Object.entries(service.dependsOn || {})) {
      const dependency = byName.get(name);
      if (!dependency) throw new Error(`Unknown dependency "${name}"`);
      if (!['service_started', 'service_healthy'].includes(condition)) throw new Error(`Unsupported dependency condition "${condition}"`);
      if (condition === 'service_healthy' && (!dependency.healthcheck || dependency.healthcheck.Test[0] === 'NONE')) {
        throw new Error(`Dependency "${name}" requires an enabled healthcheck`);
      }
      visit(dependency);
    }
    visiting.delete(service.name);
    visited.add(service.name);
    ordered.push(service);
  }
  services.forEach(visit);
  return ordered;
}

async function waitForHealthy(container, name, { timeoutMs = 120000, pollMs = 1000, now = Date.now, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  const deadline = now() + timeoutMs;
  do {
    const { State: state } = await container.inspect();
    if (!state?.Running) throw new Error(`Dependency "${name}" stopped before becoming healthy`);
    if (state.Health?.Status === 'healthy') return;
    if (!state.Health || state.Health.Status === 'unhealthy') throw new Error(`Dependency "${name}" failed its healthcheck; inspect its logs before retrying`);
    if (now() >= deadline) break;
    await sleep(pollMs);
  } while (now() <= deadline);
  throw new Error(`Timed out waiting for dependency "${name}" to become healthy`);
}

module.exports = { healthcheckToDocker, orderServices, waitForHealthy };
