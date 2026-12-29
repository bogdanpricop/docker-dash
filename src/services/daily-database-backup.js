'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('../config');
const { encryptBackupFile } = require('../utils/backup-crypto');
const log = require('../utils/logger')('daily-database-backup');

const dailyName = /^backup-daily-(\d{4}-\d{2}-\d{2})\.db(?:\.enc)?$/;
const retention = 3;

function rotateDailyCopies(directory) {
  const copies = fs.readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && dailyName.test(entry.name))
    .map(entry => entry.name).sort().reverse();
  for (const name of copies.slice(retention)) fs.unlinkSync(path.join(directory, name));
}

async function createDailyCopy(db, options = {}) {
  const directory = options.directory || path.join(process.env.DATA_DIR || '/data', 'backups');
  const dbPath = options.dbPath || config.db.path;
  const key = options.key ?? process.env.BACKUP_ENCRYPTION_KEY;
  if (key && key.length < 32) throw new Error('BACKUP_ENCRYPTION_KEY must be at least 32 characters');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (!fs.lstatSync(directory).isDirectory()) throw new Error('Backup path must be a directory');
  const size = fs.statSync(dbPath, { throwIfNoEntry: false })?.size ?? 0;
  const wal = fs.statSync(dbPath + '-wal', { throwIfNoEntry: false })?.size ?? 0;
  const stats = fs.statfsSync(directory);
  const estimatedBytes = (size + wal) * (key ? 2 : 1);
  if (stats.bavail * stats.bsize < estimatedBytes + 64 * 1024 ** 2) {
    throw new Error('Insufficient free space for the daily database backup');
  }
  const date = (options.now || new Date()).toISOString().slice(0, 10);
  const filename = path.join(directory, 'backup-daily-' + date + '.db' + (key ? '.enc' : ''));
  const temp = path.join(directory, '.' + path.basename(filename) + '-' + crypto.randomUUID());
  try {
    fs.closeSync(fs.openSync(temp, 'wx', 0o600));
    await db.backup(temp);
    if (key) await encryptBackupFile(temp, temp + '.enc', key);
    const staged = key ? temp + '.enc' : temp;
    const fd = fs.openSync(staged, 'r+');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(staged, filename);
    if (process.platform !== 'win32') {
      const dir = fs.openSync(directory, 'r');
      try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
    }
    rotateDailyCopies(directory);
    const result = { path: filename, size: fs.statSync(filename).size, encrypted: !!key };
    log.info('Daily backup completed', result);
    return result;
  } finally {
    fs.rmSync(temp, { force: true });
    fs.rmSync(temp + '.enc', { force: true });
  }
}

module.exports = { createDailyCopy, rotateDailyCopies };
