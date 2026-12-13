'use strict';

// Regression tests for the 2026-12 external security audit fixes (P0 batch).
// Each test pins the *input validation boundary* of a fixed finding, so a
// refactor that reopens the hole fails loudly here.

const { validateRemoveRule, sanitizeReason } = require('../services/firewall/validate');
const translations = require('../services/translations');

describe('C4 — firewall remove payload validation', () => {
  test('accepts a well-formed app-generated rule', () => {
    const out = validateRemoveRule({
      comment_tag: 'APPFW uuid=abc-123 reason=vendor ticket.42',
      rule_uuid: 'abc-123',
      action: 'allow', scope: 'host', source_ip: '89.40.10.20',
      destination_port: 8082, protocol: 'tcp',
    });
    expect(out.comment_tag).toBe('APPFW uuid=abc-123 reason=vendor ticket.42');
    expect(out.destination_port).toBe(8082);
  });
  test('rejects awk/shell-shaped comment tags', () => {
    for (const tag of [
      'APPFW uuid=x/{system("id")}/',
      'APPFW uuid=a; rm -rf /',
      'not-appfw uuid=abc',
      'APPFW uuid=abc reason=a"b',
    ]) {
      expect(() => validateRemoveRule({ comment_tag: tag })).toThrow(/Invalid comment_tag/);
    }
  });
  test('rejects spec fields that fail the /apply validator', () => {
    expect(() => validateRemoveRule({ action: 'allow', scope: 'host', source_ip: '1.2.3.4; id' })).toThrow();
    expect(() => validateRemoveRule({ action: 'nuke', scope: 'host', source_ip: '1.2.3.4' })).toThrow(/Invalid action/);
  });
  test('rejects an empty selector', () => {
    expect(() => validateRemoveRule({})).toThrow(/must carry/);
    expect(() => validateRemoveRule(null)).toThrow(/Missing rule/);
  });
  test('sanitizeReason no longer lets "/" through (closed the awk regex)', () => {
    expect(sanitizeReason('a/b c')).toBe('ab c');
  });
});

describe('H4 — WebSocket channel subscribe/broadcast authorization', () => {
  const wsServer = require('../ws');
  const viewer = { user: { id: 7, role: 'viewer' } };
  const operator = { user: { id: 8, role: 'operator' } };
  const admin = { user: { id: 9, role: 'admin' } };

  test('viewers cannot subscribe to job/provider channels', () => {
    for (const ch of ['acme:job:12', 'remediate:job:3', 'procedure:run:5', 'provider:operations', 'provider:operation:44', 'anything:else']) {
      expect(wsServer._canSubscribe(viewer, ch)).toBe(false);
    }
  });
  test('operators get job channels but not provider firehose', () => {
    expect(wsServer._canSubscribe(operator, 'remediate:job:3')).toBe(true);
    expect(wsServer._canSubscribe(operator, 'acme:job:12')).toBe(true);
    expect(wsServer._canSubscribe(operator, 'provider:operations')).toBe(false);
  });
  test('stats/logs channels stay subscribable (delivery is host-checked)', () => {
    expect(wsServer._canSubscribe(viewer, 'stats:abc123')).toBe(true);
    expect(wsServer._canSubscribe(viewer, 'logs:abc123')).toBe(true);
  });
  test('admin subscribes to anything; garbage channels are rejected', () => {
    expect(wsServer._canSubscribe(admin, 'provider:operations')).toBe(true);
    expect(wsServer._canSubscribe(viewer, '')).toBe(false);
    expect(wsServer._canSubscribe(viewer, 'x'.repeat(300))).toBe(false);
    expect(wsServer._canSubscribe(viewer, 42)).toBe(false);
  });
  test('privileged broadcast types are role-gated at delivery too', () => {
    expect(wsServer._canReceiveBroadcast(viewer, 'remediate:job:update', {})).toBe(false);
    expect(wsServer._canReceiveBroadcast(viewer, 'provider:operation:update', {})).toBe(false);
    expect(wsServer._canReceiveBroadcast(viewer, 'git_stack_deployed', {})).toBe(false);
    expect(wsServer._canReceiveBroadcast(operator, 'remediate:job:update', {})).toBe(true);
    expect(wsServer._canReceiveBroadcast(operator, 'provider:operation:update', {})).toBe(false);
    expect(wsServer._canReceiveBroadcast(admin, 'provider:operation:update', {})).toBe(true);
    // non-host, non-privileged types keep flowing (e.g. alert, matching HTTP)
    expect(wsServer._canReceiveBroadcast(viewer, 'alert', {})).toBe(true);
  });
});

describe('C2 — translations language validation at the service boundary', () => {
  const bad = ['../../../tmp/evil', '..%2Fetc', 'en.js', 'EN', 'ro"; x', 'a'.repeat(40)];
  test('listMissingKeys refuses traversal-shaped codes before touching anything', () => {
    for (const lang of bad) {
      expect(() => translations.listMissingKeys(lang)).toThrow(/Invalid language code/);
    }
  });
  test('exportLocale refuses traversal-shaped codes', () => {
    for (const lang of bad) {
      expect(() => translations.exportLocale(lang)).toThrow(/Invalid language code/);
    }
  });
});
