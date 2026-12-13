'use strict';

// v8.9.22-alpha.1 — Firewall input validation (pure, zero-dep). Shared by the
// backend service AND the standalone agent (agent keeps its own copy). Every
// value that reaches a firewall command MUST pass through here first. We validate
// structurally AND reject shell metacharacters as defence-in-depth, because the
// SSH channel can only send a command string (no argv), so a controlled template
// with strictly-validated tokens is the safety boundary.

const net = require('net');

const ACTIONS = ['allow', 'block'];
const SCOPES = ['host', 'docker', 'container'];
const PROTOCOLS = ['tcp', 'udp', 'icmp'];

// Anything that could break out of a token in a shell/nft/ps context.
const DANGEROUS = /[;&|`$><(){}\[\]!*?~\n\r\t\\'"\s]/;

function validateIp(ip) {
  return typeof ip === 'string' && net.isIP(ip) !== 0;
}

// IPv4/IPv6 literal, or CIDR with an in-range prefix length.
function validateCidrOrIp(v) {
  if (typeof v !== 'string' || DANGEROUS.test(v)) return false;
  const slash = v.indexOf('/');
  if (slash === -1) return validateIp(v);
  const addr = v.slice(0, slash);
  const prefix = v.slice(slash + 1);
  const fam = net.isIP(addr);
  if (fam === 0) return false;
  if (!/^\d{1,3}$/.test(prefix)) return false;
  const n = parseInt(prefix, 10);
  return fam === 4 ? n >= 0 && n <= 32 : n >= 0 && n <= 128;
}

function validatePort(p) {
  const n = typeof p === 'number' ? p : parseInt(p, 10);
  return Number.isInteger(n) && n >= 1 && n <= 65535;
}

function validateProtocol(p) { return PROTOCOLS.includes(p); }
function validateScope(s) { return SCOPES.includes(s); }
function validateAction(a) { return ACTIONS.includes(a); }

// Temporary-rule lifetime: 1 minute .. 7 days.
function validateExpiryMinutes(m) {
  const n = typeof m === 'number' ? m : parseInt(m, 10);
  return Number.isInteger(n) && n >= 1 && n <= 10080;
}

// Reason is embedded in a rule comment/tag — keep it human but shell-safe.
// Security (2026-12 audit C4): '/' removed from the allowlist — it closed the
// awk regex the old nftables removal built, and no other backend needs it.
function sanitizeReason(reason) {
  if (!reason) return '';
  return String(reason).replace(/[^\w .:@-]/g, '').slice(0, 120).trim();
}

// Shape of the comment tags this app writes: `APPFW uuid=<uuid>[ reason=<text>]`.
// The reason part accepts '/' because rules created before 2026-12 stored it
// (for example "block 10.0.0.0/8"); the tag is only ever used as execFile argv
// or a plain substring match in Node, never in a shell.
const COMMENT_TAG_RE = /^APPFW(?:_| uuid=)[A-Za-z0-9-]{1,64}( reason=[\w .:@/-]{0,120})?$/;
const RULE_UUID_RE = /^[A-Za-z0-9-]{1,64}$/;
// nftables stores "inet filter input" (with spaces); firewalld stores a zone.
const CHAIN_NAME_RE = /^[A-Za-z0-9_ -]{1,64}$/;

/**
 * Security (2026-12 audit C4): /remove used to pass the raw client payload to
 * the backend builders. Validate every field a builder may consume; anything
 * else is dropped.
 */
function validateRemoveRule(rule) {
  if (!rule || typeof rule !== 'object') throw new Error('Missing rule');
  const out = {};
  if (rule.comment_tag !== undefined && rule.comment_tag !== null && rule.comment_tag !== '') {
    if (typeof rule.comment_tag !== 'string' || !COMMENT_TAG_RE.test(rule.comment_tag)) {
      throw new Error('Invalid comment_tag');
    }
    out.comment_tag = rule.comment_tag;
  }
  if (rule.rule_uuid !== undefined && rule.rule_uuid !== null && rule.rule_uuid !== '') {
    if (typeof rule.rule_uuid !== 'string' || !RULE_UUID_RE.test(rule.rule_uuid)) {
      throw new Error('Invalid rule_uuid');
    }
    out.rule_uuid = rule.rule_uuid;
  }
  if (rule.chain_name !== undefined && rule.chain_name !== null && rule.chain_name !== '') {
    if (typeof rule.chain_name !== 'string' || !CHAIN_NAME_RE.test(rule.chain_name)) {
      throw new Error('Invalid chain_name');
    }
    out.chain_name = rule.chain_name;
  }
  // Spec-rebuilding backends (iptables/firewalld/ufw) need the original tuple —
  // hold it to the same rules as /apply.
  if (rule.action !== undefined || rule.scope !== undefined) {
    const spec = assertSafe({
      action: rule.action, scope: rule.scope, source_ip: rule.source_ip,
      destination_port: rule.destination_port, protocol: rule.protocol, reason: rule.reason,
    });
    Object.assign(out, spec);
  }
  if (!out.comment_tag && !out.rule_uuid && out.action === undefined) {
    throw new Error('Rule must carry a comment_tag, rule_uuid or a full spec');
  }
  return out;
}

/**
 * Validate a normalized rule spec, throwing a clear Error on the first problem.
 * @param {object} spec { action, scope, source_ip?, destination_port?, protocol? }
 * @returns {object} the normalized spec (protocol defaulted to 'tcp', reason sanitized)
 */
function assertSafe(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('Missing rule spec');
  const action = spec.action;
  const scope = spec.scope;
  if (!validateAction(action)) throw new Error(`Invalid action "${action}" (allow|block)`);
  if (!validateScope(scope)) throw new Error(`Invalid scope "${scope}" (host|docker|container)`);

  const out = { action, scope };

  if (spec.source_ip !== undefined && spec.source_ip !== null && spec.source_ip !== '') {
    if (!validateCidrOrIp(spec.source_ip)) throw new Error(`Invalid source IP/CIDR "${spec.source_ip}"`);
    out.source_ip = spec.source_ip;
  }
  if (spec.destination_port !== undefined && spec.destination_port !== null && spec.destination_port !== '') {
    if (!validatePort(spec.destination_port)) throw new Error(`Invalid port "${spec.destination_port}" (1-65535)`);
    out.destination_port = parseInt(spec.destination_port, 10);
  }
  const proto = spec.protocol || 'tcp';
  if (!validateProtocol(proto)) throw new Error(`Invalid protocol "${proto}" (tcp|udp|icmp)`);
  out.protocol = proto;

  // A rule must constrain SOMETHING — refuse an all-traffic allow/block with no
  // source and no port (that would be an accidental blanket rule).
  if (out.source_ip === undefined && out.destination_port === undefined) {
    throw new Error('A rule must specify at least a source IP or a destination port');
  }

  out.reason = sanitizeReason(spec.reason);
  return out;
}

module.exports = {
  ACTIONS, SCOPES, PROTOCOLS, DANGEROUS,
  validateIp, validateCidrOrIp, validatePort, validateProtocol, validateScope,
  validateAction, validateExpiryMinutes, sanitizeReason, assertSafe, validateRemoveRule,
};
