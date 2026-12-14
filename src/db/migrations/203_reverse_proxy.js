'use strict';

// v8.97.0 — Reverse Proxy Visibility P1 (read-only).
// Schema for detected Traefik instances, their last normalized+redacted route
// snapshot, the multi-source certificate inventory and the correlation/posture
// findings. No column anywhere holds private-key material — acme.json keys are
// stripped in memory before anything is persisted (see
// src/services/reverse-proxy/acme-store.js).
//
// kind is CHECKed to 'traefik' for now; the column exists so a Caddy adapter
// can land later without a schema migration (deep-spec §9).
exports.up = db => db.exec(`
  CREATE TABLE IF NOT EXISTS rp_instances (
    id INTEGER PRIMARY KEY,
    host_id INTEGER NOT NULL,
    container_id TEXT,
    container_name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'traefik' CHECK(kind IN ('traefik')),
    flavor TEXT CHECK(flavor IN ('v2','v3') OR flavor IS NULL),
    version TEXT,
    providers_json TEXT,
    static_config_json TEXT,
    networks_json TEXT,
    api_access_method TEXT DEFAULT 'none',
    api_port INTEGER,
    acme_read_enabled INTEGER DEFAULT 0,
    ignored INTEGER DEFAULT 0,
    last_scan_at TEXT,
    last_error TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(host_id, container_name)
  );

  CREATE TABLE IF NOT EXISTS rp_routes_snapshot (
    instance_id INTEGER PRIMARY KEY,
    captured_at TEXT,
    payload_json TEXT
  );

  CREATE TABLE IF NOT EXISTS rp_certificates (
    id INTEGER PRIMARY KEY,
    instance_id INTEGER NOT NULL,
    resolver TEXT,
    main_domain TEXT NOT NULL,
    sans_json TEXT,
    issuer TEXT,
    ca_env TEXT CHECK(ca_env IN ('production','staging','other') OR ca_env IS NULL),
    serial TEXT,
    fingerprint TEXT,
    not_before TEXT,
    not_after TEXT,
    source TEXT NOT NULL CHECK(source IN ('acme_json','tls_probe','file_provider')),
    served INTEGER DEFAULT 0,
    first_seen TEXT,
    last_seen TEXT,
    UNIQUE(instance_id, fingerprint, source)
  );

  CREATE TABLE IF NOT EXISTS rp_findings (
    id INTEGER PRIMARY KEY,
    instance_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    severity TEXT NOT NULL CHECK(severity IN ('critical','warning','info')),
    target_ref TEXT,
    details_json TEXT,
    first_seen TEXT,
    last_seen TEXT,
    resolved_at TEXT,
    acknowledged_by INTEGER,
    acknowledged_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_rp_findings_instance_resolved
    ON rp_findings(instance_id, resolved_at);
`);
