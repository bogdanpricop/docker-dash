'use strict';

exports.up = db => db.exec(
  'CREATE TABLE log_forwarder_queue (' +
  ' id INTEGER PRIMARY KEY AUTOINCREMENT, forwarder_id INTEGER NOT NULL REFERENCES log_forwarders(id) ON DELETE CASCADE,' +
  ' event_id TEXT NOT NULL, payload TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,' +
  ' UNIQUE(forwarder_id,event_id));' +
  'CREATE INDEX idx_log_forwarder_queue ON log_forwarder_queue(forwarder_id,id);' +
  'CREATE TABLE log_forwarder_cursors (' +
  ' host_id INTEGER NOT NULL, container_id TEXT NOT NULL, state TEXT NOT NULL, updated_at INTEGER NOT NULL,' +
  ' PRIMARY KEY(host_id,container_id));' +
  'CREATE TABLE log_forwarder_clock (id INTEGER PRIMARY KEY CHECK(id=1), last_poll INTEGER NOT NULL);'
);
