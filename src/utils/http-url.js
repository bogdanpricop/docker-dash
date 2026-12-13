'use strict';

const net = require('net');
const dns = require('dns');

function httpUrl(value, { httpsOnly = false } = {}) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value.trim())) return null;
  const url = URL.parse(value.trim());
  if (!url || !url.hostname || url.username || url.password || url.hash) return null;
  if (url.protocol === 'https:' || (!httpsOnly && url.protocol === 'http:')) return url;
  return null;
}

// Security (2026-12 audit H8a): outbound-destination guard for URLs that users
// configure (webhooks, workflows, procedures). Docker Dash is a self-hosted
// tool, so private/LAN destinations are legitimate and stay allowed by
// default (opt into blocking them with DD_OUTBOUND_BLOCK_PRIVATE=true).
// Link-local/metadata destinations (169.254.0.0/16 — cloud IMDS — and fe80::)
// are never a legitimate webhook target and are always refused.

function _normalizeIp(ip) {
  // ::ffff:a.b.c.d → a.b.c.d so IPv4 checks apply to IPv4-mapped IPv6.
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  return m ? m[1] : ip;
}

function isLinkLocalOrMetadataIp(raw) {
  const ip = _normalizeIp(String(raw || '').toLowerCase());
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 169 && b === 254; // link-local incl. 169.254.169.254 (IMDS)
  }
  if (net.isIPv6(ip)) {
    return ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb');
  }
  return false;
}

function isPrivateIp(raw) {
  const ip = _normalizeIp(String(raw || '').toLowerCase());
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
      || (a === 100 && b >= 64 && b <= 127) || a === 0;
  }
  if (net.isIPv6(ip)) {
    return ip === '::1' || ip === '::' || ip.startsWith('fc') || ip.startsWith('fd')
      || ip.startsWith('fec') || ip.startsWith('64:ff9b');
  }
  return false;
}

const METADATA_HOSTNAMES = new Set(['metadata.google.internal', 'metadata', 'instance-data']);

/**
 * Resolve a user-configured outbound URL and throw when the destination is a
 * link-local/metadata address, or a private address with
 * DD_OUTBOUND_BLOCK_PRIVATE=true. Returns the resolved addresses so callers
 * CAN pin them; callers that don't pin still get the lookup-time check.
 */
async function assertSafeOutboundUrl(urlOrString, opts = {}) {
  const url = typeof urlOrString === 'string' ? httpUrl(urlOrString, opts) : urlOrString;
  if (!url) throw new Error('Invalid outbound URL');
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (METADATA_HOSTNAMES.has(host)) throw new Error('Outbound URL refused: metadata endpoint');
  const blockPrivate = process.env.DD_OUTBOUND_BLOCK_PRIVATE === 'true';
  const check = (ip) => {
    if (isLinkLocalOrMetadataIp(ip)) throw new Error('Outbound URL refused: link-local/metadata address');
    if (blockPrivate && isPrivateIp(ip)) throw new Error('Outbound URL refused: private address (DD_OUTBOUND_BLOCK_PRIVATE=true)');
  };
  if (net.isIP(host)) { check(host); return { url, addresses: [host] }; }
  const results = await dns.promises.lookup(host, { all: true, verbatim: true });
  if (!results.length) throw new Error(`Outbound URL refused: ${host} does not resolve`);
  for (const r of results) check(r.address);
  return { url, addresses: results.map(r => r.address) };
}

module.exports = httpUrl;
module.exports.assertSafeOutboundUrl = assertSafeOutboundUrl;
module.exports.isPrivateIp = isPrivateIp;
module.exports.isLinkLocalOrMetadataIp = isLinkLocalOrMetadataIp;
