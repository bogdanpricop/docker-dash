'use strict';

// Reverse Proxy Visibility — opt-in, read-only view of Traefik's acme.json.
// The file holds ACME account and certificate PRIVATE KEYS. Rules:
//  - keys are deleted from the parsed object immediately after JSON.parse,
//    before any mapping or error handling;
//  - nothing from the file (content, excerpts, parser messages) ever ends up in
//    a result, error message or log.

const { parsePem } = require('../certificates');
const { maskEmail } = require('./redact');

const CERT_BLOCK_RE = /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/;

function emptyResult(error) {
  return { ok: false, error, certificates: [], findings: [], account: null };
}

function stripKeys(parsed) {
  for (const resolver of Object.values(parsed)) {
    if (!resolver || typeof resolver !== 'object') continue;
    const account = resolver.Account || resolver.account;
    if (account && typeof account === 'object') {
      delete account.PrivateKey;
      delete account.privateKey;
    }
    const certs = resolver.Certificates || resolver.certificates;
    if (Array.isArray(certs)) {
      for (const cert of certs) {
        if (cert && typeof cert === 'object') { delete cert.key; delete cert.Key; }
      }
    }
  }
}

function caEnvOf(uri) {
  if (typeof uri !== 'string' || uri === '') return null;
  if (uri.includes('acme-staging')) return 'staging';
  if (/acme-v\d+\.api\.letsencrypt\.org/.test(uri)) return 'production';
  return 'other';
}

function extractFirstPem(b64) {
  if (typeof b64 !== 'string') return null;
  const match = Buffer.from(b64, 'base64').toString('utf8').match(CERT_BLOCK_RE);
  return match ? match[0] : null;
}

function mapCertificate(resolver, entry) {
  const domain = entry.domain || entry.Domain || {};
  const mainDomain = domain.main || domain.Main || null;
  const sans = domain.sans || domain.Sans || [];
  const pem = extractFirstPem(entry.certificate || entry.Certificate);
  if (!pem) return null;
  let info;
  try { info = parsePem(pem); } catch { return null; }
  if (!info) return null;
  return {
    resolver,
    mainDomain,
    sans: Array.isArray(sans) ? sans.slice() : [],
    issuer: info.issuer,
    notBefore: info.notBefore,
    notAfter: info.notAfter,
    fingerprint: String(info.fingerprintSha256 || '').replace(/^.*?=/, ''),
    source: 'acme_json',
  };
}

/**
 * @returns {Promise<{ok: boolean, error?: string, certificates: object[], findings: object[], account: object|null}>}
 */
async function readAcmeStore({ hostId, containerId, storagePath, enabled }, deps = {}) {
  if (enabled !== true) return emptyResult('not_enabled');

  const readFile = deps.readFile || ((...args) => require('./container-files').readContainerFile(...args));
  const findings = [];

  let file;
  try {
    file = await readFile(hostId, containerId, storagePath);
  } catch (error) {
    return emptyResult(error && error.code === 'RP_SIZE_CAP' ? 'too_large' : 'read_error');
  }

  if (typeof file.mode === 'number' && (file.mode & 0o077) !== 0) {
    findings.push({ kind: 'acme_bad_mode', severity: 'warning', details: { mode: (file.mode & 0o777).toString(8) } });
  }

  let parsed;
  try {
    parsed = JSON.parse(file.content.toString('utf8'));
  } catch {
    // Parser messages can quote file content — drop them.
    return { ...emptyResult('parse_error'), findings };
  }
  if (!parsed || typeof parsed !== 'object') return { ...emptyResult('parse_error'), findings };

  stripKeys(parsed);

  const certificates = [];
  let account = null;
  for (const [resolver, data] of Object.entries(parsed)) {
    if (!data || typeof data !== 'object') continue;
    const acct = data.Account || data.account;
    if (acct && !account) {
      const registration = acct.Registration || acct.registration || {};
      const uri = (registration.uri || registration.URI) ?? null;
      account = { emailMasked: maskEmail(acct.Email || acct.email || null), caEnv: caEnvOf(uri) };
    }
    const entries = data.Certificates || data.certificates;
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      const mapped = entry && typeof entry === 'object' ? mapCertificate(resolver, entry) : null;
      if (mapped) certificates.push(mapped);
      else {
        const domain = (entry && (entry.domain || entry.Domain)) || {};
        findings.push({ kind: 'acme_cert_unparsable', severity: 'info', details: { resolver, mainDomain: domain.main || domain.Main || null } });
      }
    }
  }

  return { ok: true, certificates, account, findings };
}

module.exports = { readAcmeStore };
