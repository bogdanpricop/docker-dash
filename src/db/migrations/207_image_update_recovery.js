'use strict';

exports.up = db => db.exec(
  'ALTER TABLE image_update_status ADD COLUMN image_states_json TEXT;' +
  'CREATE TABLE image_update_host_status (' +
  ' host_id INTEGER PRIMARY KEY, last_attempt_at TEXT NOT NULL, last_success_at TEXT, error TEXT);' +
  'CREATE TABLE image_update_delivery (' +
  ' host_id INTEGER NOT NULL, image_ref TEXT NOT NULL, digest TEXT NOT NULL,' +
  ' channel_id INTEGER NOT NULL REFERENCES notification_channels(id) ON DELETE CASCADE,' +
  ' delivered_at TEXT, error TEXT, attempted_at TEXT NOT NULL,' +
  ' PRIMARY KEY(host_id,image_ref,digest,channel_id));'
);
