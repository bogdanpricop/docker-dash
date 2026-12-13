'use strict';

// Security (2026-12 audit H8d): webhook credentials were stored in plaintext
// and therefore rode along in DB backups. After this migration:
//   - git_stacks.webhook_token / container_webhooks.token hold the SHA-256 hex
//     of the token (lookup key — the unique indexes keep working),
//   - *_enc columns hold an AES-256-GCM copy for admin display,
//   - git_stacks.webhook_secret moves to webhook_secret_enc (it must stay
//     recoverable because HMAC signature verification needs the raw value).
const { sha256, encrypt } = require('../../utils/crypto');

const HEX64 = /^[0-9a-f]{64}$/;

exports.up = (db) => {
  for (const stmt of [
    `ALTER TABLE git_stacks ADD COLUMN webhook_token_enc TEXT`,
    `ALTER TABLE git_stacks ADD COLUMN webhook_secret_enc TEXT`,
    `ALTER TABLE container_webhooks ADD COLUMN token_enc TEXT`,
  ]) {
    try { db.exec(stmt); } catch { /* column already exists */ }
  }

  const stacks = db.prepare(
    `SELECT id, webhook_token, webhook_secret FROM git_stacks
     WHERE webhook_token IS NOT NULL OR webhook_secret IS NOT NULL`
  ).all();
  const updStack = db.prepare(
    `UPDATE git_stacks SET webhook_token = ?, webhook_token_enc = ?, webhook_secret = NULL, webhook_secret_enc = ? WHERE id = ?`
  );
  for (const s of stacks) {
    const alreadyHashed = s.webhook_token && HEX64.test(s.webhook_token);
    updStack.run(
      s.webhook_token ? (alreadyHashed ? s.webhook_token : sha256(s.webhook_token)) : null,
      s.webhook_token && !alreadyHashed ? encrypt(s.webhook_token) : null,
      s.webhook_secret ? encrypt(s.webhook_secret) : null,
      s.id
    );
  }

  let hooks = [];
  try {
    hooks = db.prepare(`SELECT id, token FROM container_webhooks WHERE token IS NOT NULL`).all();
  } catch { /* table may not exist on very old DBs */ }
  const updHook = db.prepare(`UPDATE container_webhooks SET token = ?, token_enc = ? WHERE id = ?`);
  for (const h of hooks) {
    if (HEX64.test(h.token)) continue; // already migrated
    updHook.run(sha256(h.token), encrypt(h.token), h.id);
  }
};
