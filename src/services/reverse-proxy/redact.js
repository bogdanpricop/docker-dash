'use strict';

// Reverse Proxy Visibility — server-side redaction.
//
// Everything this feature reads (static Traefik config, dynamic file-provider
// YAML, API payloads, env-derived settings) passes through here BEFORE it is
// persisted or returned by any route. Labels and config files are untrusted
// input: anyone who can start a container controls them.
//
// The key regex is the union of the feature-spec's rule
// (/password|secret|token|key|credential|users|apikey|auth/i) and the SECRET
// regex already used by the network-*-inventory services (cookie,
// authorization, private key, provider url, native ref), so nothing that one
// of the two would have caught slips through the other.

const REDACTED = '«redacted»';

const SECRET_KEY_RE = /password|secret|token|key|credential|users|apikey|auth|cookie|authorization|private|native.?ref|provider.?url|hmac|eab/i;

// Keys that would walk or overwrite Object.prototype when copied onto a plain
// object — untrusted configs may carry them deliberately.
const FORBIDDEN_KEY_RE = /^(__proto__|constructor|prototype)$/;

// Any URL-shaped string carrying userinfo (user:pass@host) is a credential,
// whatever its key is called.
const CREDENTIAL_URL_RE = /^[a-z][a-z0-9+.-]*:\/\/[^/@\s]+@/i;

// Values longer than this are truncated during normalization — nothing in a
// legitimate Traefik config value (paths, URLs, rules) needs more.
const MAX_VALUE_LENGTH = 2000;
const MAX_DEPTH = 12;

function isSecretKey(key) {
  return SECRET_KEY_RE.test(String(key));
}

/**
 * Deep-copy `value`, replacing every value whose key matches SECRET_KEY_RE
 * with the REDACTED marker. Arrays are walked; strings are length-capped.
 * Depth-capped so hostile deeply-nested YAML cannot recurse unbounded.
 */
function redactDeep(value, depth = 0) {
  if (depth > MAX_DEPTH) return REDACTED;
  if (Array.isArray(value)) return value.map(item => redactDeep(item, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (FORBIDDEN_KEY_RE.test(key)) continue;
      out[key] = isSecretKey(key) ? (val == null ? val : REDACTED) : redactDeep(val, depth + 1);
    }
    return out;
  }
  if (typeof value === 'string') {
    if (CREDENTIAL_URL_RE.test(value)) return REDACTED;
    if (value.length > MAX_VALUE_LENGTH) return value.slice(0, MAX_VALUE_LENGTH) + '…';
  }
  return value;
}

/**
 * Mask an email's local part for display/persistence: GDPR-minimal handling of
 * the ACME account email (it is a personal identifier). "bogdan@example.com"
 * → "b***@example.com". Non-emails pass through redaction-safe unchanged.
 */
function maskEmail(email) {
  if (typeof email !== 'string') return email;
  const at = email.indexOf('@');
  if (at <= 0) return email;
  return email[0] + '***' + email.slice(at);
}

module.exports = { REDACTED, SECRET_KEY_RE, isSecretKey, redactDeep, maskEmail, MAX_VALUE_LENGTH };
