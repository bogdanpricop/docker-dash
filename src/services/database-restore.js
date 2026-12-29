'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const Database = require('better-sqlite3');
const config = require('../config');
const log = require('../utils/logger')('database-restore');

const run = promisify(execFile);
const MiB = 1024 ** 2;
const chunkBytes = 32 * MiB;
const maxBytes = 16 * 1024 * MiB;
const ttl = 60 * 60 * 1000;
const busyStates = new Set(['uploading', 'validating', 'staged', 'activating', 'rolling_back']);
let inFlight = false;

function failure(status, message) {
  return Object.assign(new Error(message), { status });
}

function locations(dbPath, id) {
  const parent = path.dirname(dbPath);
  const scope = path.basename(dbPath);
  const stem = path.join(parent, '.' + scope + '.restore-' + id);
  return {
    parent,
    state: path.join(parent, '.' + scope + '.restore.json'),
    upload: stem + '.upload',
    candidate: stem + '.candidate',
    safety: path.join(parent, 'pre-restore-' + id + '-' + scope + '.db'),
  };
}

function read(dbPath) {
  try {
    return JSON.parse(fs.readFileSync(locations(dbPath).state, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function syncDirectory(directory) {
  if (process.platform === 'win32') return;
  const fd = fs.openSync(directory, 'r');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

function save(dbPath, state, phase, message = null) {
  const files = locations(dbPath, state.id);
  const pending = files.state + '.tmp';
  const next = { ...state, phase, message, updatedAt: Date.now() };
  const fd = fs.openSync(pending, 'w', 0o600);
  try {
    fs.writeFileSync(fd, JSON.stringify(next));
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  fs.renameSync(pending, files.state);
  syncDirectory(files.parent);
  return next;
}

function removeTransient(dbPath, id) {
  const { upload, candidate } = locations(dbPath, id);
  for (const file of [upload, candidate, candidate + '-wal', candidate + '-shm', candidate + '-journal']) {
    fs.rmSync(file, { force: true });
  }
}

function begin({ size, encrypted = false, userId }, dbPath = config.db.path) {
  if (dbPath === ':memory:' || process.env.DD_MODE === 'ha') {
    throw failure(409, 'Use an offline database restore for in-memory or HA deployments.');
  }
  if (!Number.isSafeInteger(size) || size < 100 || size > maxBytes || typeof encrypted !== 'boolean') {
    throw failure(400, 'Select a database file between 100 bytes and 16 GiB.');
  }
  if (encrypted && !process.env.BACKUP_ENCRYPTION_KEY) {
    throw failure(409, 'The backup encryption key is not configured on this instance.');
  }
  const current = read(dbPath);
  if (inFlight || (current && busyStates.has(current.phase)
    && (current.phase !== 'uploading' || Date.now() - current.updatedAt < ttl))) {
    throw failure(409, 'Another database restore is in progress.');
  }
  if (current?.phase === 'uploading') removeTransient(dbPath, current.id);
  const currentBytes = fs.statSync(dbPath).size + (fs.statSync(dbPath + '-wal', { throwIfNoEntry: false })?.size ?? 0);
  const fsInfo = fs.statfsSync(path.dirname(dbPath));
  if (fsInfo.bavail * fsInfo.bsize < size * (encrypted ? 2 : 1) + currentBytes + 64 * MiB) {
    throw failure(507, 'Insufficient space for the staged file and the recovery copy.');
  }
  const state = { id: crypto.randomUUID(), size, offset: 0, encrypted, userId };
  const { upload } = locations(dbPath, state.id);
  fs.closeSync(fs.openSync(upload, 'wx', 0o600));
  try {
    return save(dbPath, state, 'uploading');
  } catch (error) {
    fs.rmSync(upload, { force: true });
    throw error;
  }
}

function ownUpload(dbPath, id, userId) {
  const state = read(dbPath);
  if (!state || state.id !== id || state.userId !== userId) throw failure(404, 'Restore upload not found.');
  if (inFlight || state.phase !== 'uploading') throw failure(409, 'Restore upload is not writable.');
  return state;
}

async function append({ id, userId, offset, checksum, chunk }, dbPath = config.db.path) {
  const state = ownUpload(dbPath, id, userId);
  if (!Buffer.isBuffer(chunk) || chunk.length < 1 || chunk.length > chunkBytes) {
    throw failure(400, 'Invalid restore chunk.');
  }
  const hash = digest(chunk);
  if (checksum && (!/^[a-f0-9]{64}$/i.test(checksum) || hash !== checksum.toLowerCase())) {
    throw failure(400, 'Checksum mismatch for the uploaded chunk.');
  }
  if (state.lastChunk?.offset === offset && state.lastChunk?.hash === hash && state.offset === offset + chunk.length) {
    return state;
  }
  if (offset !== state.offset || state.offset + chunk.length > state.size) {
    throw failure(409, 'Restore chunk does not match the next byte range.');
  }
  inFlight = true;
  try {
    const { upload } = locations(dbPath, id);
    const file = await fs.promises.open(upload, 'r+');
    try {
      await file.truncate(offset);
      for (let written = 0; written < chunk.length;) {
        const { bytesWritten } = await file.write(chunk, written, chunk.length - written, offset + written);
        if (!bytesWritten) throw new Error('Empty write to restore staging file');
        written += bytesWritten;
      }
    } finally { await file.close(); }
    return save(dbPath, { ...state, offset: offset + chunk.length, lastChunk: { offset, hash } }, 'uploading');
  } finally { inFlight = false; }
}

function digest(chunk) {
  return crypto.createHash('sha256').update(chunk).digest('hex');
}

function commit({ id, userId, restart }, dbPath = config.db.path) {
  const state = ownUpload(dbPath, id, userId);
  if (state.offset !== state.size) throw failure(409, 'The database upload is incomplete.');
  const validating = save(dbPath, state, 'validating');
  return {
    state: validating,
    validate: async () => {
      const files = locations(dbPath, id);
      try {
        if (state.encrypted) {
          await require('../utils/backup-crypto').decryptBackupFile(files.upload, files.candidate, process.env.BACKUP_ENCRYPTION_KEY);
          fs.rmSync(files.upload);
        } else {
          fs.renameSync(files.upload, files.candidate);
        }
        await run(process.execPath, [path.join(__dirname, '../utils/validate-database-restore.js'), files.candidate], {
          timeout: 15 * 60 * 1000,
        });
        const handle = await fs.promises.open(files.candidate, 'r+');
        try { await handle.sync(); } finally { await handle.close(); }
        save(dbPath, state, 'staged');
      } catch (error) {
        log.warn('Restore validation failed', { id, reason: error.stderr?.trim() || error.message });
        removeTransient(dbPath, id);
        save(dbPath, state, 'failed', 'The backup could not be decrypted, or its database failed integrity or compatibility checks.');
        return;
      }
      restart();
    },
  };
}

function cancel(id, userId, dbPath = config.db.path) {
  const state = ownUpload(dbPath, id, userId);
  removeTransient(dbPath, id);
  save(dbPath, state, 'cancelled');
}

function expireUpload(dbPath = config.db.path) {
  if (dbPath === ':memory:' || process.env.DD_MODE === 'ha' || inFlight) return;
  const state = read(dbPath);
  if (state?.phase === 'uploading' && Date.now() - state.updatedAt >= ttl) {
    removeTransient(dbPath, state.id);
    save(dbPath, state, 'cancelled', 'The restore upload expired after an hour without progress.');
  }
}

function status(id, dbPath = config.db.path) {
  if (dbPath === ':memory:') return null;
  const state = read(dbPath);
  return state?.id === id ? { id, phase: state.phase, offset: state.offset, message: state.message } : null;
}

function clearSidecars(dbPath) {
  for (const suffix of ['-wal', '-shm', '-journal']) fs.rmSync(dbPath + suffix, { force: true });
}

function fileIdentity(file) {
  const stat = fs.statSync(file, { bigint: true, throwIfNoEntry: false });
  return stat ? String(stat.dev) + ':' + String(stat.ino) : null;
}

async function prepareStartup(dbPath = config.db.path) {
  if (dbPath === ':memory:') return;
  const state = read(dbPath);
  if (!state || !busyStates.has(state.phase)) return;
  const files = locations(dbPath, state.id);

  if (['uploading', 'validating'].includes(state.phase)) {
    removeTransient(dbPath, state.id);
    save(dbPath, state, 'failed', 'The application stopped before the backup finished staging.');
    return;
  }

  if (['activating', 'rolling_back'].includes(state.phase)) {
    save(dbPath, state, 'rolling_back');
    const source = fileIdentity(files.safety);
    const active = fileIdentity(dbPath);
    if (!state.safetyIdentity || (source !== state.safetyIdentity && active !== state.safetyIdentity)) {
      throw new Error('Restore rollback stopped because the original database copy could not be identified.');
    }
    if (source === state.safetyIdentity) {
      clearSidecars(dbPath);
      fs.renameSync(files.safety, dbPath);
      syncDirectory(files.parent);
    }
    removeTransient(dbPath, state.id);
    save(dbPath, state, 'rolled_back', 'The restored database did not finish starting. The previous database was recovered.');
    return;
  }

  const temporary = files.safety + '.tmp';
  let activation;
  try {
    const current = new Database(dbPath, { fileMustExist: true });
    try {
      const [checkpoint] = current.pragma('wal_checkpoint(TRUNCATE)');
      if (checkpoint?.busy) throw new Error('The active database still has another writer.');
      fs.rmSync(temporary, { force: true });
      fs.closeSync(fs.openSync(temporary, 'wx', 0o600));
      await current.backup(temporary);
    } finally { current.close(); }
    const fd = fs.openSync(temporary, 'r+');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(temporary, files.safety);
    syncDirectory(files.parent);
    activation = save(dbPath, { ...state, safetyIdentity: fileIdentity(files.safety) }, 'activating');
    clearSidecars(dbPath);
    fs.renameSync(files.candidate, dbPath);
    syncDirectory(files.parent);
  } catch (error) {
    log.error('Could not activate restored database', { id: state.id, error: error.message });
    if (activation) throw error;
    fs.rmSync(temporary, { force: true });
    removeTransient(dbPath, state.id);
    save(dbPath, state, 'failed', 'The recovery copy could not be prepared. The original database was kept.');
  }
}

function confirmStartup(dbPath = config.db.path) {
  if (dbPath === ':memory:') return;
  const state = read(dbPath);
  if (state?.phase === 'activating') save(dbPath, state, 'restored');
}

module.exports = { begin, chunkBytes, append, commit, cancel, expireUpload, status, digest, prepareStartup, confirmStartup };
