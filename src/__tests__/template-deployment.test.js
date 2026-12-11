'use strict';

const { healthcheckToDocker, orderServices, waitForHealthy } = require('../utils/template-deployment');

test('healthcheck durations, exec arguments and retries retain Docker semantics', () => {
  expect(healthcheckToDocker({ test: ['CMD', 'python', '-c', 'print(1)'], interval: '1m15s', timeout: '500ms', start_period: '10s', retries: 5 }))
    .toEqual({ Test: ['CMD', 'python', '-c', 'print(1)'], Interval: 75e9, Timeout: 500e6, StartPeriod: 10e9, Retries: 5 });
  expect(healthcheckToDocker({ test: 'exit 0' })).toEqual({ Test: ['CMD-SHELL', 'exit 0'] });
  expect(healthcheckToDocker({ disable: true })).toEqual({ Test: ['NONE'] });
});

test.each([{ test: ['EXEC', 'x'] }, { test: ['CMD'] }, { test: ['CMD', 'x'], interval: 'forever' }, { test: ['CMD', 'x'], timeout: '25h' }, { test: ['CMD', 'x'], retries: -1 }])('rejects invalid healthcheck before deployment: %j', check => {
  expect(() => healthcheckToDocker(check)).toThrow();
});

test('orders dependencies, including a web service declared after its worker', () => {
  const web = { name: 'web', healthcheck: { Test: ['CMD', 'true'] } };
  const worker = { name: 'worker', dependsOn: { web: 'service_healthy' } };
  expect(orderServices([worker, web])).toEqual([web, worker]);
});

test('rejects cycles, missing dependencies and unsupported conditions', () => {
  expect(() => orderServices([{ name: 'a', dependsOn: { b: 'service_started' } }, { name: 'b', dependsOn: { a: 'service_started' } }])).toThrow('Circular');
  expect(() => orderServices([{ name: 'a', dependsOn: { missing: 'service_started' } }])).toThrow('Unknown dependency');
  expect(() => orderServices([{ name: 'a' }, { name: 'b', dependsOn: { a: 'service_completed_successfully' } }])).toThrow('Unsupported');
  expect(() => orderServices([{ name: 'a' }, { name: 'b', dependsOn: { a: 'service_healthy' } }])).toThrow('enabled healthcheck');
});

test('waits for health rather than treating container start as readiness', async () => {
  const container = { inspect: jest.fn().mockResolvedValueOnce({ State: { Running: true, Health: { Status: 'starting' } } }).mockResolvedValue({ State: { Running: true, Health: { Status: 'healthy' } } }) };
  const sleep = jest.fn().mockResolvedValue();
  await waitForHealthy(container, 'web', { sleep });
  expect(sleep).toHaveBeenCalledTimes(1);
  expect(container.inspect).toHaveBeenCalledTimes(2);
});

test('readiness failure and timeout stop dependent deployment', async () => {
  await expect(waitForHealthy({ inspect: async () => ({ State: { Running: false } }) }, 'web')).rejects.toThrow('stopped');
  await expect(waitForHealthy({ inspect: async () => ({ State: { Running: true, Health: { Status: 'unhealthy' } } }) }, 'web')).rejects.toThrow('failed');
  let time = 0;
  await expect(waitForHealthy({ inspect: async () => ({ State: { Running: true, Health: { Status: 'starting' } } }) }, 'web', { timeoutMs: 2000, pollMs: 1000, now: () => time, sleep: async ms => { time += ms; } })).rejects.toThrow('Timed out');
});
