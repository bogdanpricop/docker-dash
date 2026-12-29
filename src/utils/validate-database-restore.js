'use strict';

const Database = require('better-sqlite3');
const { runMigrations, migrationNames } = require('../db');

function validate(file) {
  const db = new Database(file, { fileMustExist: true });
  try {
    db.pragma('trusted_schema = OFF');
    db.pragma('foreign_keys = ON');
    if (db.pragma('quick_check(1)', { simple: true }) !== 'ok') throw new Error('SQLite integrity check failed');
    const required = ['_migrations', 'users', 'sessions', 'settings'];
    const table = db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?");
    if (!required.every(name => table.get(name))) throw new Error('Missing Docker Dash tables');
    const migrations = new Set(migrationNames());
    const applied = db.prepare('SELECT name FROM _migrations').all();
    if (!applied.length || applied.some(({ name }) => !migrations.has(name))) {
      throw new Error('Unsupported Docker Dash schema version');
    }
    db.prepare('SELECT id, username FROM users LIMIT 1').get();
    runMigrations(db);
    if (db.pragma('quick_check(1)', { simple: true }) !== 'ok') throw new Error('Migrated database failed integrity check');
    if (db.pragma('journal_mode = DELETE', { simple: true }) !== 'delete') throw new Error('Could not finalize database journal');
  } finally { db.close(); }
}

try {
  validate(process.argv[2]);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
