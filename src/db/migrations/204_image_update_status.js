'use strict';

// v8.98.0 — Fleet-wide image update detection.
// One row per (host, image reference) holding the last known local digest
// (from RepoDigests) vs. the registry digest (distribution API), the derived
// status, and notified_digest: the last remote digest we alerted on, so a
// restart never re-sends the same "update available" notification.
//
// Settings (in the existing `settings` table, read with runtime defaults, not
// seeded here): image_update_check_enabled ('true'), image_update_check_interval_hours
// ('6'), image_update_ignore_list (JSON array of references, '[]').
exports.up = db => db.exec(`
  CREATE TABLE IF NOT EXISTS image_update_status (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    host_id INTEGER NOT NULL DEFAULT 0,
    image_ref TEXT NOT NULL,
    local_digest TEXT,
    remote_digest TEXT,
    status TEXT NOT NULL DEFAULT 'unknown'
      CHECK (status IN ('up_to_date','update_available','unknown','error')),
    error TEXT,
    notified_digest TEXT,
    checked_at TEXT,
    UNIQUE (host_id, image_ref)
  );
  CREATE INDEX IF NOT EXISTS idx_imgupd_status ON image_update_status (status);
`);
