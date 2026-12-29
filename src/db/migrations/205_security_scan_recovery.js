'use strict';

exports.up = db => db.exec(
  'ALTER TABLE security_scan_runs ADD COLUMN skip_reason TEXT;' +
  'ALTER TABLE security_scan_runs ADD COLUMN delivery_attempts INTEGER NOT NULL DEFAULT 0;' +
  'ALTER TABLE security_scan_runs ADD COLUMN delivery_retry_at TEXT;' +
  'ALTER TABLE security_scan_runs ADD COLUMN delivery_started_at TEXT;' +
  'CREATE TABLE security_scan_clock (id INTEGER PRIMARY KEY CHECK(id=1), last_slot INTEGER NOT NULL);' +
  'CREATE TABLE security_scan_image_coverage (' +
  ' schedule_id INTEGER NOT NULL REFERENCES security_scan_schedules(id) ON DELETE CASCADE,' +
  ' image_id TEXT NOT NULL, last_attempt INTEGER NOT NULL, PRIMARY KEY(schedule_id,image_id));'
);
