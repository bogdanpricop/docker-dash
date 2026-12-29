'use strict';

// Versioned at-rest encryption for backup artifacts (2026-12 audit H5/H6).
//
// v2 format: "DDBK" magic (4) + version (1, =2) + salt (16) + nonce (12) +
// GCM tag (16) + ciphertext. The key is derived per backup with
// scrypt(key, salt, N=131072) — OWASP-level work factor — so equal keys no
// longer produce equal file keys and offline brute-force gets expensive.
//
// The legacy (v1) format had no header: salt(16)+nonce(12)+tag(16)+ciphertext,
// with the salt WRITTEN BUT UNUSED and the key a bare sha256(key).
// decryptBackup still reads it so existing .db.enc files stay restorable.

const crypto = require('crypto');
const fs = require('node:fs');
const { pipeline } = require('node:stream/promises');
const { promisify } = require('util');

const MAGIC = Buffer.from('DDBK');
const VERSION = 2;
const SCRYPT_OPTS = { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
// Async scrypt (libuv threadpool): a 131072-N derivation takes ~200ms and the
// stack-archive job runs one per stack — scryptSync would stall the event loop
// and WS heartbeats (2026-12 review #8).
const scrypt = promisify(crypto.scrypt);

async function encryptBackup(plain, encKey) {
  if (!encKey || String(encKey).length < 32) throw new Error('BACKUP_ENCRYPTION_KEY must be at least 32 characters');
  const salt = crypto.randomBytes(16);
  const nonce = crypto.randomBytes(12);
  const key = await scrypt(String(encKey), salt, 32, SCRYPT_OPTS);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, Buffer.from([VERSION]), salt, nonce, cipher.getAuthTag(), ciphertext]);
}

async function decryptBackup(buf, encKey) {
  if (!Buffer.isBuffer(buf) || buf.length < 45) throw new Error('Backup file too short');
  if (buf.subarray(0, 4).equals(MAGIC)) {
    if (buf[4] !== VERSION) throw new Error(`Unsupported backup format version ${buf[4]}`);
    const salt = buf.subarray(5, 21);
    const nonce = buf.subarray(21, 33);
    const tag = buf.subarray(33, 49);
    const data = buf.subarray(49);
    const key = await scrypt(String(encKey), salt, 32, SCRYPT_OPTS);
    const d = crypto.createDecipheriv('aes-256-gcm', key, nonce);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]);
  }
  // Legacy v1 — salt at [0,16) is ignored, matching how these files were written.
  const nonce = buf.subarray(16, 28);
  const tag = buf.subarray(28, 44);
  const data = buf.subarray(44);
  const key = crypto.createHash('sha256').update(String(encKey)).digest();
  const d = crypto.createDecipheriv('aes-256-gcm', key, nonce);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]);
}

async function encryptBackupFile(source, target, encKey) {
  if (!encKey || encKey.length < 32) throw new Error('BACKUP_ENCRYPTION_KEY must be at least 32 characters');
  const salt = crypto.randomBytes(16);
  const nonce = crypto.randomBytes(12);
  const key = await scrypt(String(encKey), salt, 32, SCRYPT_OPTS);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  const header = Buffer.concat([MAGIC, Buffer.from([VERSION]), salt, nonce, Buffer.alloc(16)]);
  await fs.promises.writeFile(target, header, { flag: 'wx', mode: 0o600 });
  await pipeline(fs.createReadStream(source), cipher, fs.createWriteStream(target, { flags: 'r+', start: header.length }));
  const out = await fs.promises.open(target, 'r+');
  try {
    const { bytesWritten } = await out.write(cipher.getAuthTag(), 0, 16, 33);
    if (bytesWritten !== 16) throw new Error('Incomplete backup authentication tag');
    await out.sync();
  } finally { await out.close(); }
}

async function decryptBackupFile(source, target, encKey) {
  if (!encKey) throw new Error('BACKUP_ENCRYPTION_KEY is required');
  const input = await fs.promises.open(source, 'r');
  try {
    const header = Buffer.alloc(49);
    const { bytesRead } = await input.read(header, 0, header.length, 0);
    if (bytesRead < header.length) throw new Error('Backup file too short');
    const versioned = header.subarray(0, 4).equals(MAGIC);
    if (versioned && header[4] !== VERSION) throw new Error('Unsupported backup format version');
    const key = versioned
      ? await scrypt(String(encKey), header.subarray(5, 21), 32, SCRYPT_OPTS)
      : crypto.createHash('sha256').update(String(encKey)).digest();
    const nonce = versioned ? header.subarray(21, 33) : header.subarray(16, 28);
    const tag = versioned ? header.subarray(33, 49) : header.subarray(28, 44);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
    decipher.setAuthTag(tag);
    await fs.promises.writeFile(target, '', { flag: 'wx', mode: 0o600 });
    try {
      await pipeline(fs.createReadStream(source, { start: versioned ? 49 : 44 }), decipher,
        fs.createWriteStream(target, { flags: 'r+' }));
    } catch (error) {
      await fs.promises.rm(target, { force: true });
      throw error;
    }
  } finally { await input.close(); }
}

module.exports = { encryptBackup, decryptBackup, encryptBackupFile, decryptBackupFile, MAGIC, VERSION };