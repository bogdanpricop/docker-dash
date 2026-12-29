'use strict';

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const config = require('../config');
const log = require('../utils/logger')('db');

let db = null;

function getDb() {
  if (db) return db;

  // Ensure directory exists
  const dir = path.dirname(config.db.path);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const connection = new Database(config.db.path);
  try {
    connection.pragma('journal_mode = WAL');
    connection.pragma('synchronous = NORMAL');
    connection.pragma('foreign_keys = ON');
    connection.pragma('busy_timeout = 5000');
    runMigrations(connection);
  } catch (error) {
    connection.close();
    throw error;
  }
  db = connection;
  return db;
}

function migrationNames() {
  return fs.readdirSync(path.join(__dirname, 'migrations')).filter(f => f.endsWith('.js')).sort();
}

function runMigrations(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS _migrations (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    applied_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  const applied = new Set(
    db.prepare('SELECT name FROM _migrations').all().map(r => r.name)
  );

  const migrationsDir = path.join(__dirname, 'migrations');
  for (const file of migrationNames()) {
    if (applied.has(file)) continue;
    log.info(`Running migration: ${file}`);
    const migration = require(path.join(migrationsDir, file));
    db.transaction(() => {
      migration.up(db);
      db.prepare('INSERT INTO _migrations (name) VALUES (?)').run(file);
    })();
    log.info(`Migration applied: ${file}`);
  }
}

function closeDb() {
  if (db) {
    db.close();
    db = null;
  }
}

module.exports = { getDb, closeDb, runMigrations, migrationNames };
