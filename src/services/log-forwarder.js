'use strict';

const http = require('http');
const https = require('https');
const dgram = require('dgram');
const net = require('net');
const { createHash, randomUUID } = require('node:crypto');
const { getDb } = require('../db');
const { encrypt, decrypt } = require('../utils/crypto');
const log = require('../utils/logger')('log-forwarder');
const httpUrl = require('../utils/http-url');
const { httpDiagnostic, networkDiagnostic } = require('../utils/notification-diagnostics');
const config = require('../config');

// The queue and source cursor are committed together before reading more logs.
const _buffers = new Map();
const BATCH_SIZE = 100;
const FLUSH_INTERVAL_MS = 5000;
const MAX_BUFFERED_LINES = 1000;
const MAX_TOTAL_LINES = 10000;

function ingestLines(lines, checkpoint) {
  if (!lines.length || config.features.readOnly) return;
  const db = getDb();
  const destinationIds = db.transaction(() => {
    const rows = db.prepare('SELECT id FROM log_forwarders WHERE enabled = 1').all();
    const count = db.prepare('SELECT COUNT(*) AS n FROM log_forwarder_queue WHERE forwarder_id=?');
    const insert = db.prepare('INSERT OR IGNORE INTO log_forwarder_queue(forwarder_id,event_id,payload) VALUES(?,?,?)');
    let globalRoom = Math.max(0, MAX_TOTAL_LINES - db.prepare('SELECT COUNT(*) AS n FROM log_forwarder_queue').get().n);
    const payloads = lines.map(line => {
      const eventId = line.eventId || randomUUID();
      return { eventId, payload: encrypt(JSON.stringify({ ...line, eventId })) };
    });
    for (const { id } of rows) {
      const room = Math.max(0, Math.min(globalRoom, MAX_BUFFERED_LINES - count.get(id).n));
      for (const row of payloads.slice(0, room)) globalRoom -= insert.run(id, row.eventId, row.payload).changes;
      if (payloads.length > room) {
        const reason = 'Log forwarding queue reached its limit';
        const dropped = payloads.length - room;
        db.prepare('UPDATE log_forwarders SET last_delivery_error_at=?,last_delivery_error_json=? WHERE id=?')
          .run(new Date().toISOString(), JSON.stringify({ reason, dropped }), id);
        log.warn(reason, { forwarderId: id, dropped });
      }
    }
    if (checkpoint && rows.length) db.prepare('INSERT INTO log_forwarder_cursors(host_id,container_id,state,updated_at) VALUES(?,?,?,?)' +
      ' ON CONFLICT(host_id,container_id) DO UPDATE SET state=excluded.state,updated_at=excluded.updated_at')
      .run(checkpoint.hostId, checkpoint.id, JSON.stringify(checkpoint.cursors), Date.now());
    return rows.map(({ id }) => id);
  }).immediate();
  for (const id of destinationIds) schedule(id, lines.length >= BATCH_SIZE ? 0 : undefined);
}

function resume() {
  const db = getDb();
  const rows = db.prepare('SELECT DISTINCT q.forwarder_id AS id FROM log_forwarder_queue q JOIN log_forwarders f ON f.id=q.forwarder_id WHERE f.enabled=1').all();
  for (const { id } of rows) schedule(id);
}

function schedule(id, wait) {
  if (config.features.readOnly) return;
  if (!_buffers.has(id)) _buffers.set(id, {});
  const buffer = _buffers.get(id);
  if (buffer.sending || (buffer.timer && (wait !== 0 || buffer.backoff))) return;
  clearTimeout(buffer.timer);
  buffer.backoff = wait >= FLUSH_INTERVAL_MS;
  buffer.timer = setTimeout(() => {
    buffer.timer = null;
    flush(id, buffer).catch(error => log.error('Log queue flush failed', { forwarderId: id, error: error.code }));
  }, wait ?? FLUSH_INTERVAL_MS).unref();
}

function eventIdentity(entry, record, ordinal) {
  return createHash('sha256').update(JSON.stringify([entry.hostId, entry.id, record.stream, record.timestamp, ordinal, record.line])).digest('hex');
}

function retryable(error) {
  const status = error.details?.httpStatus;
  if (error.retryItems?.size) return true;
  return status === 408 || status === 429 || status >= 500 ||
    ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH'].includes(error.code);
}

function deliveryDiagnostic(error) {
  const details = error.details || networkDiagnostic(error);
  return { ...details, reason: details.reason || 'Docker Dash could not send the log batch.' };
}

function recordDelivery(destination, buffer, details, now) {
  if (!destination || _buffers.get(destination.id) !== buffer) return;
  try {
    const db = getDb();
    const where = 'WHERE id = ? AND enabled = 1 AND type = ? AND config_json_encrypted = ?';
    const identity = [destination.id, destination.type, destination.config_json_encrypted];
    const timestamp = new Date(now).toISOString();
    if (details) {
      db.prepare(`UPDATE log_forwarders SET last_delivery_error_at = ?, last_delivery_error_json = ? ${where}`)
        .run(timestamp, JSON.stringify(details), ...identity);
    } else {
      db.prepare(`UPDATE log_forwarders SET last_delivery_at = ? ${where}`).run(timestamp, ...identity);
    }
  } catch {
    // Recording the outcome must never cause an already delivered batch to be sent again.
    log.warn('Could not save log delivery status', { forwarderId: destination.id });
  }
}

async function flush(id, buffer) {
  if (_buffers.get(id) !== buffer || buffer.sending) return;
  buffer.sending = true;
  let retryDelay, rows, lines, destination;
  try {
    const db = getDb();
    destination = !config.features.readOnly && db.prepare('SELECT * FROM log_forwarders WHERE id=? AND enabled=1').get(id);
    if (!destination) return;
    rows = db.prepare('SELECT id,payload,attempts FROM log_forwarder_queue WHERE forwarder_id=? ORDER BY id LIMIT ?').all(id, BATCH_SIZE);
    if (!rows.length) return;
    lines = rows.map(row => JSON.parse(decrypt(row.payload)));
    await deliver(destination, lines);
    if (_buffers.get(id) !== buffer) return;
    const remove = db.prepare('DELETE FROM log_forwarder_queue WHERE id=? AND forwarder_id=?');
    db.transaction(() => { for (const row of rows) remove.run(row.id, id); })();
    recordDelivery(destination, buffer, null, Date.now());
  } catch (error) {
    if (_buffers.get(id) !== buffer) return;
    const attempt = 1 + Math.max(0, ...(rows || []).map(row => row.attempts));
    const retry = retryable(error);
    if (rows?.length) {
      const db = getDb();
      const remove = db.prepare('DELETE FROM log_forwarder_queue WHERE id=? AND forwarder_id=?');
      const increment = db.prepare('UPDATE log_forwarder_queue SET attempts=attempts+1 WHERE id=? AND forwarder_id=?');
      db.transaction(() => rows.forEach((row, i) => {
        if (retry && (!error.retryItems || error.retryItems.has(i))) increment.run(row.id, id);
        else remove.run(row.id, id);
      }))();
    }
    if (retry || !rows) retryDelay = Math.min(60000, Math.max(5000 * attempt, (error.details?.retryAfterSeconds || 0) * 1000));
    const now = Date.now();
    if (error.acceptedItems > 0) recordDelivery(destination, buffer, null, now);
    recordDelivery(destination, buffer, {
      ...deliveryDiagnostic(error), attempt, batchSize: lines?.length,
      ...(retryDelay && { retryAt: new Date(now + retryDelay).toISOString() }),
    }, now);
    log.warn('Log batch could not be fully delivered', { forwarderId: id, lines: lines?.length });
  } finally {
    buffer.sending = false;
    if (_buffers.get(id) === buffer && rows?.length) schedule(id, retryDelay ?? (rows.length === BATCH_SIZE ? 0 : undefined));
  }
}

function discardBuffer(id) {
  const buffer = _buffers.get(id);
  if (buffer?.timer) clearTimeout(buffer.timer);
  _buffers.delete(id);
  getDb().prepare('DELETE FROM log_forwarder_queue WHERE forwarder_id=?').run(id);
}

function collectorPath(value, suffix) {
  const url = httpUrl(value);
  if (!url) throw Object.assign(new Error('Invalid collector URL'), { code: 'ERR_INVALID_URL' });
  url.pathname = url.pathname.replace(/\/+$/, '') + suffix;
  return url.href;
}

// ─── Loki Push API ──────────────────────────────────────────
async function _sendLoki(config, lines) {
  const streams = new Map();
  for (const l of lines) {
    const labels = { container: l.containerName || 'unknown', job: 'docker-dash' };
    if (l.hostId != null) labels.host_id = String(l.hostId);
    if (l.stream) labels.stream = l.stream;
    const key = JSON.stringify(labels);
    if (!streams.has(key)) streams.set(key, { stream: labels, values: [] });
    const fraction = (/\.(\d{1,9})Z$/.exec(l.timestamp)?.[1] || '').padEnd(9, '0');
    const seconds = BigInt(Math.floor(Date.parse(l.timestamp) / 1000));
    const timestamp = (seconds * 1000000000n + BigInt(fraction)).toString();
    streams.get(key).values.push([timestamp, l.line]);
  }

  const payload = {
    streams: [...streams.values()],
  };

  await _httpPost(collectorPath(config.url, '/loki/api/v1/push'), payload, config.headers || {});
}

// ─── Elasticsearch Bulk API ─────────────────────────────────
async function _sendElasticsearch(config, lines) {
  const index = config.index || 'docker-dash-logs';
  let bulk = '';
  for (const l of lines) {
    bulk += JSON.stringify({ index: { _index: index, _id: l.eventId || randomUUID() } }) + '\n';
    bulk += JSON.stringify({
      '@timestamp': l.timestamp,
      container_name: l.containerName,
      container_id: l.containerId,
      host_id: l.hostId,
      host_name: l.hostName,
      stream: l.stream,
      message: l.line,
    }) + '\n';
  }

  const data = await _httpPost(collectorPath(config.url, '/_bulk'), bulk, {
    'Content-Type': 'application/x-ndjson',
    ...(config.headers || {}),
  }, true);
  let response;
  try { response = JSON.parse(data); } catch { /* Report malformed acknowledgements below. */ }
  if (response?.errors !== false) {
    const statuses = Array.isArray(response?.items) && response.items.length === lines.length
      ? response.items.map(item => item?.index?.status) : null;
    const complete = statuses?.every(status => Number.isInteger(status) && status >= 200 && status <= 599);
    const rejected = complete ? statuses.filter(status => status >= 300) : [];
    const reason = rejected.length ? 'Elasticsearch rejected one or more log entries.' : 'Elasticsearch did not return a successful bulk acknowledgement.';
    const retryItems = new Set(complete ? statuses.flatMap((status, i) => status === 408 || status === 429 || status >= 500 ? [i] : [])
      : lines.map((_line, i) => i));
    throw Object.assign(new Error(reason), {
      retryItems, acceptedItems: complete ? statuses.filter(status => status >= 200 && status < 300).length : 0,
      details: { reason, rejected: rejected.length, itemStatuses: [...new Set(rejected)].sort() },
    });
  }
}

// ─── Generic HTTP Webhook ───────────────────────────────────
async function _sendHttp(config, lines) {
  const payload = {
    source: 'docker-dash',
    timestamp: new Date().toISOString(),
    logs: lines.map(l => ({
      timestamp: l.timestamp,
      eventId: l.eventId,
      container: l.containerName,
      containerId: l.containerId,
      hostId: l.hostId,
      hostName: l.hostName,
      stream: l.stream,
      message: l.line,
    })),
  };

  await _httpPost(config.url, payload, config.headers || {});
}

// ─── Syslog (UDP/TCP, RFC 5424) ────────────────────────────
async function _sendSyslog(config, lines) {
  const host = config.host || 'localhost';
  const port = parseInt(config.port) || 514;
  const protocol = (config.protocol || 'udp').toLowerCase();
  const facility = 1; // user-level
  const severity = 6; // informational
  const priority = facility * 8 + severity;

  for (const l of lines) {
    const ts = new Date(l.timestamp).toISOString();
    // RFC 5424 format
    const msg = `<${priority}>1 ${ts} docker-dash ${l.containerName || '-'} - - - ${l.line}`;

    if (protocol === 'udp') {
      await new Promise((resolve, reject) => {
        const client = dgram.createSocket(net.isIP(host) === 6 ? 'udp6' : 'udp4');
        const buf = Buffer.from(msg);
        client.send(buf, 0, buf.length, port, host, (err) => {
          client.close();
          if (err) reject(err); else resolve();
        });
      });
    } else {
      await new Promise((resolve, reject) => {
        const client = new net.Socket();
        client.connect(port, host, () => {
          client.write(msg + '\n', () => { client.end(); resolve(); });
        });
        client.on('error', reject);
        client.setTimeout(5000, () => { client.destroy(); reject(Object.assign(new Error('Syslog TCP timeout'), { code: 'ETIMEDOUT' })); });
      });
    }
  }
}

// ─── Shared HTTP POST helper ────────────────────────────────
function _httpPost(url, body, extraHeaders = {}, rawBody = false) {
  return new Promise((resolve, reject) => {
    const parsedUrl = httpUrl(url);
    if (!parsedUrl) return reject(Object.assign(new Error('Invalid collector URL'), { code: 'ERR_INVALID_URL' }));

    const isHttps = parsedUrl.protocol === 'https:';
    const transport = isHttps ? https : http;
    const payload = rawBody ? body : JSON.stringify(body);

    const custom = Object.fromEntries(Object.entries(extraHeaders).filter(([name]) => !/^(content-length|transfer-encoding)$/i.test(name)));
    const headers = {
      'Content-Type': rawBody ? (extraHeaders['Content-Type'] || 'text/plain') : 'application/json',
      ...custom,
      'Content-Length': Buffer.byteLength(payload),
    };

    const req = transport.request({
      method: 'POST',
      hostname: parsedUrl.hostname.replace(/^\[|\]$/g, ''),
      port: parsedUrl.port || (isHttps ? 443 : 80),
      path: parsedUrl.pathname + parsedUrl.search,
      headers,
      rejectUnauthorized: true,
    }, (res) => {
      res.on('error', reject);
      if (res.statusCode < 200 || res.statusCode >= 300) {
        const details = httpDiagnostic(res.statusCode, res.headers['retry-after']);
        details.reason = {
          400: 'The destination rejected the request. Check the expected payload and collector settings.',
          401: 'The destination rejected the credentials. Check the authentication headers.',
          403: 'The destination denied access. Check the permissions for this collector.',
          404: 'The destination endpoint was not found. Check the configured URL.',
          408: 'The destination timed out while handling the request.',
          410: 'The configured destination endpoint is gone.',
          413: 'The destination rejected the batch because the request was too large.',
          429: 'The destination is rate limiting requests.',
        }[res.statusCode] || details.reason || 'The destination returned an unsuccessful HTTP response.';
        reject(Object.assign(new Error(`HTTP ${res.statusCode}`), { details }));
        res.destroy();
        return;
      }
      let size = 0;
      const chunks = [];
      if (rawBody) res.on('data', chunk => {
        size += chunk.length;
        if (size > 1024 * 1024) {
          const reason = 'The Elasticsearch bulk acknowledgement exceeded the 1 MiB response limit.';
          reject(Object.assign(new Error(reason), { details: { reason } }));
          res.destroy();
        } else chunks.push(chunk);
      });
      else res.resume();
      res.on('end', () => resolve(rawBody ? Buffer.concat(chunks).toString('utf8') : undefined));
    });

    req.on('error', reject);
    const timer = setTimeout(() => req.destroy(Object.assign(new Error('HTTP POST timeout'), { code: 'ETIMEDOUT' })), 15000).unref();
    req.once('close', () => clearTimeout(timer));
    req.write(payload);
    req.end();
  });
}

/**
 * Test a forwarder by sending a test log line.
 */
async function testForwarder(forwarder) {
  const testLines = [{
    containerName: 'docker-dash-test',
    containerId: 'test-0000',
    line: 'Docker Dash log forwarder test message — ' + new Date().toISOString(),
    timestamp: new Date().toISOString(),
  }];

  const destination = await deliver(forwarder, testLines);
  const udp = forwarder.type === 'syslog' && (destination.protocol || 'udp').toLowerCase() === 'udp';
  return { ok: true, message: udp ? 'Test datagram sent. Check the Syslog collector for receipt.' : 'Test message sent successfully' };
}

async function deliver(forwarder, lines) {
  let destination;
  try { destination = JSON.parse(decrypt(forwarder.config_json_encrypted)); }
  catch {
    const reason = 'The saved destination settings could not be decrypted or read. Re-enter the destination settings.';
    throw Object.assign(new Error(reason), { details: { reason } });
  }
  switch (forwarder.type) {
    case 'loki': await _sendLoki(destination, lines); break;
    case 'elasticsearch': await _sendElasticsearch(destination, lines); break;
    case 'http': await _sendHttp(destination, lines); break;
    case 'syslog': await _sendSyslog(destination, lines); break;
    default: throw new Error('Unknown forwarder type');
  }
  return destination;
}

/**
 * Stop all flush timers (for graceful shutdown).
 */
function stopAll() {
  for (const [, buf] of _buffers) {
    if (buf.timer) clearTimeout(buf.timer);
  }
  _buffers.clear();
}

module.exports = { ingestLines, resume, eventIdentity, testForwarder, deliveryDiagnostic, discardBuffer, stopAll };
