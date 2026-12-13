'use strict';

// Security: /api/remediate/apply used to accept the full plan object from the
// request body, which let any admin session or API key execute arbitrary
// commands via step.liveUpdate and write arbitrary files via step.composeFile.
// Plans are now persisted server-side at /plan time and /apply accepts only a
// planId, so the executed steps are always server-generated.
exports.up = db => db.exec(`
  CREATE TABLE IF NOT EXISTS remediation_plans (
    id TEXT PRIMARY KEY,
    plan_json TEXT NOT NULL,
    scope_type TEXT,
    scope_id TEXT,
    host_id INTEGER NOT NULL DEFAULT 0,
    created_by INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_remediation_plans_expires ON remediation_plans(expires_at);
`);
