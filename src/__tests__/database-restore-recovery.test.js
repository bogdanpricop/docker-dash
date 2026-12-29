'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const restore = require('../services/database-restore');
const { runMigrations } = require('../db');
const { encryptBackupFile, decryptBackup, decryptBackupFile, encryptBackup } = require('../utils/backup-crypto');
const { rotateDailyCopies } = require('../services/daily-database-backup');

const userId = 1;
let directory;
let active;
let candidate;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-restore-'));
  active = path.join(directory, 'active.db');
  candidate = path.join(directory, 'source.db');
});

afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

function fixture(file, value, migrate = false) {
  const db = new Database(file);
  try {
    if (migrate) runMigrations(db);
    db.exec('CREATE TABLE restore_drill (value TEXT)');
    db.prepare('INSERT INTO restore_drill VALUES (?)').run(value);
  } finally { db.close(); }
}

function value(file) {
  const db = new Database(file, { readonly: true });
  try { return db.prepare('SELECT value FROM restore_drill').pluck().get(); }
  finally { db.close(); }
}

async function stage(data, encrypted = false) {
  const { id } = restore.begin({ size: data.length, userId, encrypted }, active);
  const mid = Math.floor(data.length / 2);
  await restore.append({ id, userId, offset: 0, chunk: data.subarray(0, mid) }, active);
  await restore.append({ id, userId, offset: mid, chunk: data.subarray(mid) }, active);
  const restart = jest.fn();
  const result = restore.commit({ id, userId, restart }, active);
  await result.validate();
  return { id, restart };
}

test('validates, stages and activates a genuine Docker Dash backup, keeping recovery copy', async () => {
  fixture(active, 'old');
  fixture(candidate, 'uploaded', true);
  const { id, restart } = await stage(fs.readFileSync(candidate));
  expect(restart).toHaveBeenCalledTimes(1);
  expect(value(active)).toBe('old');
  await restore.prepareStartup(active);
  expect(restore.status(id, active).phase).toBe('activating');
  expect(value(active)).toBe('uploaded');
  restore.confirmStartup(active);
  expect(restore.status(id, active).phase).toBe('restored');
  await restore.prepareStartup(active);
  expect(value(active)).toBe('uploaded');
  const safety = fs.readdirSync(directory).find(name => name.startsWith('pre-restore-'));
  expect(value(path.join(directory, safety))).toBe('old');
}, 30_000);

test('restores previous database if startup did not confirm the candidate', async () => {
  fixture(active, 'before');
  fixture(candidate, 'after', true);
  const { id } = await stage(fs.readFileSync(candidate));
  await restore.prepareStartup(active);
  expect(value(active)).toBe('after');
  const failedStartup = new Database(active);
  failedStartup.pragma('journal_mode = WAL');
  failedStartup.exec("UPDATE restore_drill SET value = 'failed activation'");
  failedStartup.close();
  await restore.prepareStartup(active);
  expect(restore.status(id, active).phase).toBe('rolled_back');
  expect(value(active)).toBe('before');
}, 30_000);

test('rejects a SQLite file from another application without restarting', async () => {
  fixture(active, 'original');
  fixture(candidate, 'foreign');
  const { id, restart } = await stage(fs.readFileSync(candidate));
  expect(restart).not.toHaveBeenCalled();
  expect(restore.status(id, active).phase).toBe('failed');
  expect(value(active)).toBe('original');
});

test('rejects a corrupted chunk and an incomplete commit while preserving the previous offset', async () => {
  fixture(active, 'original');
  const { id } = restore.begin({ size: 1024, userId }, active);
  await expect(restore.append({ id, userId, offset: 0, checksum: '0'.repeat(64), chunk: Buffer.alloc(512) }, active))
    .rejects.toMatchObject({ status: 400 });
  expect(restore.status(id, active).offset).toBe(0);
  expect(() => restore.commit({ id, userId, restart: jest.fn() }, active)).toThrow('incomplete');
  expect(() => restore.cancel(id, 2, active)).toThrow('not found');
  restore.cancel(id, userId, active);
});

test('keeps three daily backups across encryption modes without touching manual or recovery backups', () => {
  const names = ['backup-daily-2026-01-01.db', 'backup-daily-2026-01-02.db.enc', 'backup-daily-2026-01-03.db',
    'backup-daily-2026-01-04.db.enc', 'backup-daily-2026-01-05.db', 'backup-manual.db', 'pre-restore-example.db'];
  names.forEach(name => fs.writeFileSync(path.join(directory, name), 'fixture'));
  rotateDailyCopies(directory);
  expect(fs.readdirSync(directory).sort()).toEqual(names.slice(2).sort());
});

test('streamed backup encryption remains compatible and rejects a tampered artifact', async () => {
  const key = 'a'.repeat(40);
  const output = path.join(directory, 'copy.db.enc');
  const plain = Buffer.alloc(128 * 1024, 13);
  fs.writeFileSync(candidate, plain);
  await encryptBackupFile(candidate, output, key);
  expect(await decryptBackup(fs.readFileSync(output), key)).toEqual(plain);
  fs.writeFileSync(output, await encryptBackup(plain, key));
  await decryptBackupFile(output, active, key);
  expect(fs.readFileSync(active)).toEqual(plain);
  fs.unlinkSync(active);
  const bad = fs.readFileSync(output);
  bad[bad.length - 1] ^= 1;
  fs.writeFileSync(output, bad);
  await expect(decryptBackupFile(output, active, key)).rejects.toThrow();
  expect(fs.existsSync(active)).toBe(false);
}, 20_000);
