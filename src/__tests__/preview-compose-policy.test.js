'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
jest.mock('../db', () => ({ getDb: jest.fn() }));
jest.mock('../services/git', () => ({ _execFile: jest.fn() }));
const git = require('../services/git');
const policy = require('../services/preview-environments')._internals;
let directory, file;
const environment = { id: 9, pr_number: 7, project_name: 'ddp-test-pr7' };
const config = { cpu_limit: 0.5, memory_limit_mb: 128 };
const model = () => ({ name: environment.project_name, services: { web: {
  image: 'alpine', cpus: '0.5', mem_limit: 128 * 1024 * 1024, pids_limit: 256,
  deploy: { replicas: 1, resources: { limits: { cpus: '0.5', memory: 128 * 1024 * 1024, pids: 256 } } },
  labels: { 'docker-dash.preview.id': '9' },
} }, networks: { default: { name: 'ddp-test-pr7_default' } } });
beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-private-preview-policy-'));
  file = path.join(directory, 'compose.yml');
  fs.writeFileSync(file, 'services:\n  web:\n    image: alpine\n');
  git._execFile.mockReset();
});
afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

test.each([
  'x-base: &base {privileged: true, volumes: ["/:/host"]}\nservices: {web: {<<: *base, image: alpine}}',
  'x-base: &base {network_mode: host}\nservices: {web: {<<: [*base], image: alpine}}',
  'x-base: &base {driver_opts: {device: /, type: none, o: bind}}\nvolumes: {data: {<<: *base}}\nservices: {web: {image: alpine}}',
  'x-base: &base {context: /}\nservices: {web: {image: alpine, build: {<<: *base}}}',
  'x-base: &base {file: /etc/passwd}\nsecrets: {host: {<<: *base}}\nservices: {web: {image: alpine}}',
  'services: {web: {image: alpine, "<<": {privileged: true}}}',
  'services: {web: {image: alpine, !!merge "<<": {privileged: true}}}',
  'services: {web: {image: alpine, privileged: false, privileged: true}}',
  'services: {web: {image: alpine, volumes: !override ["/:/host"]}}',
  'services: {web: {image: alpine, volumes: !reset []}}',
])('rejects ambiguous YAML before Compose receives it (%#)', text => {
  fs.writeFileSync(file, text);
  expect(() => policy._guardrailOverride([file], environment, config, directory))
    .toThrow(expect.objectContaining({ code: 'UNSAFE_PREVIEW_COMPOSE' }));
  expect(git._execFile).not.toHaveBeenCalled();
});

test('direct anchor aliases remain supported and their forbidden properties are checked', () => {
  fs.writeFileSync(file, 'x-base: &base {image: alpine, environment: {MODE: test}}\nservices: {web: *base}');
  expect(policy._validatePreviewCompose([file], directory)).toEqual(['web']);
  fs.writeFileSync(file, 'x-base: &base {image: alpine, privileged: true}\nservices: {web: *base}');
  expect(() => policy._validatePreviewCompose([file], directory)).toThrow('cannot use privileged');
});

test('alias expansion is bounded', () => {
  const text = `x-a: &a [${Array(12).fill('item').join(',')}]\nx-b: &b [${Array(12).fill('*a').join(',')}]\nservices: {web: {image: alpine, environment: {VALUE: [${Array(12).fill('*b').join(',')}]}}}`;
  expect(() => policy._parsePreviewCompose(text)).toThrow(expect.objectContaining({ code: 'UNSAFE_PREVIEW_COMPOSE' }));
});

test.each([
  s => { s.privileged = true; },
  s => { s.volumes = [{ type: 'bind', source: '/', target: '/host' }]; },
  s => { s.use_api_socket = true; },
  s => { s.post_start = [{ command: 'true', privileged: true }]; },
  s => { s.deploy.resources.reservations = { devices: [{ capabilities: ['gpu'] }] }; },
  s => { s.mem_limit = 0; },
  s => { s.deploy.replicas = 2; },
  s => { s.labels['docker-dash.preview.id'] = 'other'; },
])('checks the actual resolved model and guardrails (%#)', mutate => {
  const value = model(); mutate(value.services.web);
  git._execFile.mockReturnValue(JSON.stringify(value));
  expect(() => policy._resolvedPreviewCompose([file], directory, environment, config, {}))
    .toThrow(expect.objectContaining({ code: 'UNSAFE_PREVIEW_COMPOSE' }));
  expect(git._execFile).toHaveBeenCalledTimes(1);
  expect(git._execFile.mock.calls[0][1]).not.toContain('up');
});

test.each([
  m => { m.networks.default.name = 'production'; },
  m => { m.volumes = { data: { name: 'production' } }; },
  m => { m.volumes = { data: { name: 'ddp-test-pr7_data', driver_opts: { device: '/' } } }; },
  m => { m.name = 'production'; },
  m => { m.secrets = { host: { file: path.resolve(directory, '..', 'outside') } }; },
])('rejects resolved references outside the assigned project/checkout (%#)', mutate => {
  const value = model(); mutate(value);
  git._execFile.mockReturnValue(JSON.stringify(value));
  expect(() => policy._resolvedPreviewCompose([file], directory, environment, config, {})).toThrow();
});

test('freezes the resolved model without double-escaping Compose serialization', () => {
  const value = model(); value.services.web.environment = { LITERAL: '$$TOKEN $${KEEP} $$$$' };
  git._execFile.mockReturnValue(JSON.stringify(value));
  const snapshot = JSON.parse(policy._resolvedPreviewCompose([file], directory, environment, config, { COMPOSE_DISABLE_ENV_FILE: '1' }));
  expect(snapshot.services.web.environment.LITERAL).toBe('$$TOKEN $${KEEP} $$$$');
  expect(git._execFile.mock.calls[0][2]).toMatchObject({ timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  expect(snapshot.networks.default.name).toBe('ddp-test-pr7_default');
});

test('resolution failures do not disclose interpolated secrets in errors', () => {
  git._execFile.mockImplementation(() => { throw Error('private-preview-value'); });
  expect(() => policy._resolvedPreviewCompose([file], directory, environment, config, {})).toThrow('could not be resolved safely');
  try { policy._resolvedPreviewCompose([file], directory, environment, config, {}); } catch (e) { expect(e.message).not.toContain('private-preview-value'); }
});

test('reserved files cannot overwrite PR files or follow symlinks', () => {
  const reserved = path.join(directory, '.env.preview');
  fs.writeFileSync(reserved, 'keep');
  expect(() => policy._writePreviewControlFile(reserved, 'replace')).toThrow('reserved control file');
  expect(fs.readFileSync(reserved, 'utf8')).toBe('keep');
  const normal = path.join(directory, '.docker-dash-preview.resolved.json');
  policy._writePreviewControlFile(normal, '{}');
  expect(fs.readFileSync(normal, 'utf8')).toBe('{}');
});
