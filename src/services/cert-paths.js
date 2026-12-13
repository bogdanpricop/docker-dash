'use strict';

const path = require('path');
const fs = require('fs');

const CERT_ALLOWED_PATHS = (process.env.CERT_ALLOWED_PATHS || '/etc/letsencrypt/live,/etc/ssl/certs,/etc/ssl/private,/data/certs')
  .split(',').map(p => p.trim()).filter(Boolean);

/**
 * Check whether a certificate sourcePath is within the allowed directories.
 * Security (2026-12 audit L4): resolve symlinks first — a link planted inside
 * an allowed, writable directory (/data/certs) must not escape it. The
 * realpath of the closest existing ancestor is checked, so not-yet-existing
 * target files still validate correctly.
 * @param {string} p - the path to check
 * @returns {boolean}
 */
function isAllowedCertPath(p) {
  if (!p) return false;
  let resolved = path.resolve(p);
  try {
    resolved = fs.realpathSync(resolved);
  } catch {
    // Path does not (fully) exist — realpath its deepest existing ancestor and
    // re-append the remainder, so symlinked parents still resolve.
    let dir = path.dirname(resolved);
    const tail = [path.basename(resolved)];
    while (dir !== path.dirname(dir)) {
      try { dir = fs.realpathSync(dir); break; }
      catch { tail.unshift(path.basename(dir)); dir = path.dirname(dir); }
    }
    resolved = path.join(dir, ...tail);
  }
  return CERT_ALLOWED_PATHS.some(allowed => {
    const normalised = allowed.endsWith('/') ? allowed : allowed + '/';
    return resolved === allowed || resolved.startsWith(normalised);
  });
}

module.exports = { CERT_ALLOWED_PATHS, isAllowedCertPath };
