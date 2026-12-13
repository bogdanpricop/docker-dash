#!/usr/bin/env node
'use strict';

// Decrypt a Docker Dash encrypted backup (.db.enc / .json.enc).
// Usage: BACKUP_ENCRYPTION_KEY=... node scripts/decrypt-backup.js <in.enc> <out>
// Supports both the v2 format (DDBK header, scrypt KDF) and the legacy
// headerless v1 format (sha256 key) — see src/utils/backup-crypto.js.

const fs = require('fs');
const { decryptBackup } = require('../src/utils/backup-crypto');

const [, , inFile, outFile] = process.argv;
if (!inFile || !outFile) {
  console.error('Usage: BACKUP_ENCRYPTION_KEY=... node scripts/decrypt-backup.js <in.enc> <out>');
  process.exit(2);
}
const key = process.env.BACKUP_ENCRYPTION_KEY;
if (!key) {
  console.error('Set BACKUP_ENCRYPTION_KEY in the environment.');
  process.exit(2);
}
(async () => {
  try {
    const plain = await decryptBackup(fs.readFileSync(inFile), key);
    fs.writeFileSync(outFile, plain, { mode: 0o600 });
    console.log(`Decrypted ${inFile} -> ${outFile} (${plain.length} bytes)`);
  } catch (err) {
    console.error(`Decryption failed: ${err.message}`);
    process.exit(1);
  }
})();
