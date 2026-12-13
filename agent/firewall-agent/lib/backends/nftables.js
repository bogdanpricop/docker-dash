'use strict';

// v8.9.25-alpha.1 — nftables backend builder (pure). Targets `inet filter input`
// (the standard chain on nftables-native systems). Host scope only — container
// traffic on nft-backed Docker still lives in iptables-nft tables, so the service
// refuses docker/container scope here (like ufw). Rules carry an `APPFW uuid=…`
// comment; removal finds the rule's handle by that comment and deletes it.
//
// Security (2026-12 audit C4): removal used to interpolate the comment tag into
// an awk regex executed via `sh -c`, which allowed awk code injection as root.
// It is now a two-phase execFile-only flow: list the chain with handles
// (buildRemoveLookup), parse the handle in Node (parseRemoveHandle), then
// delete strictly by handle (buildRemoveByHandle). No shell is ever involved.

const NAME = 'nftables';
const net = require('net');

const TABLE = 'inet filter';
const CHAIN = 'input';

function commentTag(uuid, reason) {
  return reason ? `APPFW uuid=${uuid} reason=${reason}` : `APPFW uuid=${uuid}`;
}
function _sfam(ip) { return net.isIP(ip) === 6 ? 'ip6' : 'ip'; }

function _match(spec) {
  const m = [];
  if (spec.source_ip) m.push(_sfam(spec.source_ip), 'saddr', spec.source_ip);
  if (spec.destination_port) m.push(spec.protocol, 'dport', String(spec.destination_port));
  return m;
}

function buildApply(spec, ctx) {
  const tag = commentTag(ctx.uuid, ctx.reason);
  const verdict = spec.action === 'allow' ? 'accept' : 'drop';
  const argv = ['add', 'rule', 'inet', 'filter', CHAIN, ..._match(spec), verdict, 'comment', tag];
  return {
    commands: [{ bin: 'nft', argv }],
    chain: `${TABLE} ${CHAIN}`,
    comment_tag: tag,
    rule_expression: `nft add rule inet filter ${CHAIN} ${_match(spec).join(' ')} ${verdict} comment "${tag}"`,
  };
}

// nft deletes by handle, not by spec. Phase 1: list the chain with handles.
function buildRemoveLookup() {
  return { bin: 'nft', argv: ['-a', 'list', 'chain', 'inet', 'filter', CHAIN] };
}

// Phase 2 (pure, runs in Node): find the handle of the rule whose comment is
// exactly our tag. Returns null when the rule is not present.
function parseRemoveHandle(raw, tag) {
  if (typeof raw !== 'string' || !tag) return null;
  for (const line of raw.split('\n')) {
    if (!line.includes(`comment "${tag}"`)) continue;
    const m = line.match(/# handle (\d+)\s*$/);
    if (m) return parseInt(m[1], 10);
  }
  return null;
}

// Phase 3: delete strictly by numeric handle.
function buildRemoveByHandle(handle) {
  if (!Number.isInteger(handle) || handle <= 0) throw new Error('Invalid nftables rule handle');
  return { commands: [{ bin: 'nft', argv: ['delete', 'rule', 'inet', 'filter', CHAIN, 'handle', String(handle)] }] };
}

function buildSnapshot() { return { bin: 'nft', argv: ['list', 'ruleset'] }; }
function buildList() { return { bin: 'nft', argv: ['-a', 'list', 'chain', 'inet', 'filter', CHAIN] }; }
function buildDetect() { return { bin: 'nft', argv: ['list', 'ruleset'] }; }

module.exports = {
  name: NAME, buildApply, buildSnapshot, buildList, buildDetect,
  removeNeedsHandle: true, buildRemoveLookup, parseRemoveHandle, buildRemoveByHandle,
  _internals: { _match, commentTag },
};
