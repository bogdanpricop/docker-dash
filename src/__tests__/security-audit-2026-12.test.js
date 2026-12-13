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

describe('Review follow-ups (2026-12-13)', () => {
  test('#1 — a real stored nftables row passes removal validation', () => {
    const out = validateRemoveRule({
      rule_uuid: 'abc-123',
      comment_tag: 'APPFW uuid=abc-123 reason=block 10.0.0.0/8', // legacy '/' in reason
      chain_name: 'inet filter input', // nftables stores spaces
      action: 'block', scope: 'host', source_ip: '10.0.0.5', protocol: 'tcp', backend: 'nftables',
    });
    expect(out.chain_name).toBe('inet filter input');
    expect(out.comment_tag).toContain('10.0.0.0/8');
  });
  test('#2 — ENCRYPTION_KEY and credential URLs are redacted', () => {
    const { redactInspectSecrets } = require('../routes/containers')._internals;
    const asViewer = { user: { role: 'viewer' } };
    const other = redactInspectSecrets({
      isSelf: false,
      env: ['ENCRYPTION_KEY=supersecret', 'DATABASE_URL=postgres://u:p@db:5432/x', 'PATH=/bin', 'SENTRY_DSN=https://k@sentry/1'],
      labels: {},
    }, asViewer);
    expect(other.env).toContain('ENCRYPTION_KEY=<redacted>');
    expect(other.env).toContain('DATABASE_URL=<redacted>');
    expect(other.env).toContain('SENTRY_DSN=<redacted>');
    expect(other.env).toContain('PATH=/bin');
    // The Docker Dash container itself: EVERY value redacted, for admins too.
    const self = redactInspectSecrets({
      isSelf: true, env: ['APP_PORT=8101', 'ENCRYPTION_KEY=supersecret'], labels: {},
    }, { user: { role: 'admin' } });
    expect(self.env).toEqual(['APP_PORT=<redacted>', 'ENCRYPTION_KEY=<redacted>']);
    expect(self.secretsRedacted).toBe(true);
  });
  test('#3 — hex-form IPv4-mapped IPv6 cannot bypass the outbound guard', async () => {
    const h = require('../utils/http-url');
    expect(h.isLinkLocalOrMetadataIp('::ffff:a9fe:a9fe')).toBe(true);
    expect(h.isLinkLocalOrMetadataIp('0:0:0:0:0:ffff:a9fe:a9fe')).toBe(true);
    expect(h.isPrivateIp('::ffff:7f00:1')).toBe(true);
    await expect(h.assertSafeOutboundUrl('http://[::ffff:a9fe:a9fe]/x')).rejects.toThrow(/link-local|metadata/);
  });
  test('branch names with + and @ stay valid; leading dash stays refused', () => {
    const gitService = require('../services/git');
    expect(() => gitService._validateBranch('feature/x+y@v2')).not.toThrow();
    expect(() => gitService._validateBranch('-option')).toThrow();
  });
});

describe('H5/H6 — backup encryption format', () => {
  const { encryptBackup, decryptBackup, MAGIC } = require('../utils/backup-crypto');
  const key = 'k'.repeat(40);

  test('v2 roundtrip with per-file scrypt salt', async () => {
    const plain = Buffer.from('sqlite-fixture-bytes');
    const a = await encryptBackup(plain, key);
    const b = await encryptBackup(plain, key);
    expect(a.subarray(0, 4).equals(MAGIC)).toBe(true);
    expect(a.equals(b)).toBe(false); // different salt/nonce per file
    expect((await decryptBackup(a, key)).equals(plain)).toBe(true);
    await expect(decryptBackup(a, 'w'.repeat(40))).rejects.toThrow();
  });
  test('legacy v1 files (sha256 key, unused salt) still decrypt', async () => {
    const crypto = require('crypto');
    const plain = Buffer.from('legacy-backup');
    const salt = crypto.randomBytes(16);
    const nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', crypto.createHash('sha256').update(key).digest(), nonce);
    const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
    const legacy = Buffer.concat([salt, nonce, cipher.getAuthTag(), ct]);
    expect((await decryptBackup(legacy, key)).equals(plain)).toBe(true);
  });
  test('refuses weak keys', async () => {
    await expect(encryptBackup(Buffer.from('x'), 'short')).rejects.toThrow(/32 characters/);
  });
});

describe('H8a — outbound URL guard', () => {
  const { assertSafeOutboundUrl, isLinkLocalOrMetadataIp, isPrivateIp } = require('../utils/http-url');

  test('link-local/IMDS is always refused, IPv4-mapped included', async () => {
    await expect(assertSafeOutboundUrl('http://169.254.169.254/latest/meta-data/')).rejects.toThrow(/link-local|metadata/);
    await expect(assertSafeOutboundUrl('http://metadata.google.internal/computeMetadata/')).rejects.toThrow(/metadata/);
    expect(isLinkLocalOrMetadataIp('::ffff:169.254.169.254')).toBe(true);
  });
  test('private ranges allowed by default, blocked in strict mode', async () => {
    await expect(assertSafeOutboundUrl('http://127.0.0.1:9000/hook')).resolves.toBeTruthy();
    process.env.DD_OUTBOUND_BLOCK_PRIVATE = 'true';
    try {
      await expect(assertSafeOutboundUrl('http://127.0.0.1:9000/hook')).rejects.toThrow(/private/);
      expect(isPrivateIp('::ffff:10.0.0.1')).toBe(true);
      expect(isPrivateIp('100.64.1.1')).toBe(true);
    } finally {
      delete process.env.DD_OUTBOUND_BLOCK_PRIVATE;
    }
  });
});

describe('H7 — git branch validation', () => {
  const gitService = require('../services/git');
  test('option-shaped and range-shaped branches are refused', () => {
    for (const branch of ['--upload-pack=/tmp/x', '-evil', 'a..b', 'x y', 'a;b']) {
      expect(() => gitService._validateBranch(branch)).toThrow(/branch/i);
    }
  });
  test('ordinary branch names pass', () => {
    for (const branch of ['main', 'feature/x-1', 'release-1.2', 'v8.96.52', undefined, '']) {
      expect(() => gitService._validateBranch(branch)).not.toThrow();
    }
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
