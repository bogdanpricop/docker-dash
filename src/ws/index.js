'use strict';

const { WebSocketServer } = require('ws');
const authService = require('../services/auth');
const dockerService = require('../services/docker');
const alertService = require('../services/alerts');
const { dockerEvents } = require('../services/misc');
const config = require('../config');
const log = require('../utils/logger')('ws');
const { tryParseJson } = require('../utils/helpers');
const cluster = require('../services/cluster');
const terminalAccess = require('../services/terminal-access');
const { sha256 } = require('../utils/crypto');
const { parseHostId, isDockerCompatible } = require('../utils/host-id');
const proxyaddr = require('proxy-addr');

// Security (2026-12 audit M7): secure-transport detection must not trust the
// client-supplied Origin header. TLS is proven by the socket itself, or by
// X-Forwarded-Proto when (and only when) the direct peer is a proxy listed in
// TRUST_PROXY — the same trust model as the HTTP stack.
const _proxyTrustValue = require('../utils/proxy-trust')(process.env.TRUST_PROXY);
const _trustedProxy = _proxyTrustValue === false
  ? () => false
  : proxyaddr.compile(typeof _proxyTrustValue === 'string' && _proxyTrustValue.includes(',')
    ? _proxyTrustValue.split(',').map(s => s.trim()).filter(Boolean)
    : _proxyTrustValue);
function _isSecureTransport(req) {
  if (req.socket?.encrypted) return true;
  let viaTrusted = false;
  try { viaTrusted = _trustedProxy(req.socket?.remoteAddress || '', 0); } catch { viaTrusted = false; }
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return viaTrusted && proto === 'https';
}
const HOST_BROADCASTS = new Set(['event', 'stats:overview', 'stats:update', 'sandbox:expired']);

// Security (2026-12 audit H4): WS delivery mirrors the HTTP authorization of
// the data each event type carries. provider operations are a cross-host
// firehose (HTTP filters per-operation, WS cannot) → admin only; job outputs
// match their admin/operator HTTP routes; git deploy events match the git
// routes' roles.
const TYPE_MIN_ROLE = [
  { re: /^provider:operation/, roles: ['admin'] },
  { re: /^(acme:job|remediate:job|procedure:run)/, roles: ['admin', 'operator'] },
  { re: /^(git:|git_stack_)/, roles: ['admin', 'operator'] },
];

class WsServer {
  constructor() {
    this.wss = null;
    this.clients = new Map(); // ws → { user, subscriptions: Set }
    this._eventStreams = new Map(); // hostId → stream
  }

  attach(server) {
    // ─── Per-IP connection tracking ──────────────────────────
    const _ipCounts = new Map(); // ip → count
    const _wsMaxPerIp = parseInt(process.env.WS_MAX_CONNECTIONS_PER_IP || '10', 10);
    const _wsQueryTokenEnabled = process.env.WS_QUERY_TOKEN_ENABLED === 'true';

    // ─── Origin allow-list ───────────────────────────────────
    function _getAllowedOrigins(host) {
      const raw = process.env.WS_ALLOWED_ORIGINS;
      if (raw && raw.trim()) {
        return new Set(raw.split(',').map(o => o.trim()).filter(Boolean));
      }
      // Default: same-host origins
      return new Set([
        `http://${host}`,
        `https://${host}`,
      ]);
    }

    const verifyClient = ({ req }, cb) => {
      const origin = req.headers.origin;
      const host = req.headers.host || 'localhost';
      const allowed = _getAllowedOrigins(host);

      // Reject cross-origin connections
      if (origin && !allowed.has(origin)) {
        log.warn('WS rejected: origin not allowed', { origin, allowed: [...allowed] });
        return cb(false, 403, 'Origin not allowed');
      }

      // Reject query token auth if not explicitly enabled
      if (!_wsQueryTokenEnabled) {
        const url = new URL(req.url, 'http://localhost');
        if (url.searchParams.has('token')) {
          log.warn('WS rejected: query token auth disabled (set WS_QUERY_TOKEN_ENABLED=true to enable)', { ip: req.socket?.remoteAddress });
          return cb(false, 403, 'Query token auth disabled');
        }
      }

      // Per-IP connection limit
      const ip = req.socket?.remoteAddress || 'unknown';
      const count = _ipCounts.get(ip) || 0;
      if (count >= _wsMaxPerIp) {
        log.warn('WS rejected: per-IP limit reached', { ip, limit: _wsMaxPerIp });
        return cb(false, 429, 'Too many connections');
      }
      _ipCounts.set(ip, count + 1);

      // Attach cleanup to socket close
      req.socket.once('close', () => {
        const cur = _ipCounts.get(ip) || 1;
        if (cur <= 1) _ipCounts.delete(ip);
        else _ipCounts.set(ip, cur - 1);
      });

      cb(true);
    };

    // Use explicit noServer routing so this endpoint coexists with dedicated
    // WebSocket gateways. `new WebSocketServer({ server, path })` aborts every
    // non-matching upgrade with HTTP 400 instead of allowing another upgrade
    // listener to handle it.
    // Security (2026-12 audit L2): bound inbound frames — the ws default is
    // 100 MiB per message. Control messages here are tiny JSON; terminal input
    // is line-sized. Compression off like the other gateways.
    this.wss = new WebSocketServer({ noServer: true, verifyClient, maxPayload: 256 * 1024, perMessageDeflate: false });
    this._upgradeHandler = (req, socket, head) => {
      let pathname;
      try { pathname = new URL(req.url, 'http://localhost').pathname; }
      catch { return; }
      if (pathname !== '/ws') return;
      this.wss.handleUpgrade(req, socket, head, ws => this.wss.emit('connection', ws, req));
    };
    server.on('upgrade', this._upgradeHandler);

    // Heartbeat: ping every 30s, terminate dead connections
    this._heartbeatInterval = setInterval(() => {
      for (const [ws, client] of this.clients) {
        if (client.isAlive === false) {
          this._cleanupClient(ws);
          ws.terminate();
          continue;
        }
        client.isAlive = false;
        try { ws.ping(); } catch {}
      }
    }, 30000);
    this._sessionInterval = setInterval(() => this._revalidateSessions(), 5000);
    this._sessionInterval.unref?.();
    this.wss.once('close', () => {
      clearInterval(this._heartbeatInterval);
      clearInterval(this._sessionInterval);
    });

    this.wss.on('connection', (ws, req) => {
      // Authenticate via cookie (preferred) or query param (fallback for blocked cookies)
      // NOTE: Query param auth is a fallback for browsers that block cookies (Edge Tracking Prevention).
      // Cookie-based auth is preferred as tokens in URLs can leak via logs/referrer.
      const cookieToken = this._extractCookie(req, config.session.cookieName);
      const url = new URL(req.url, 'http://localhost');
      const queryToken = url.searchParams.get('token');

      // In strict security mode, reject query-string token auth (cookie-only)
      let token;
      if (config.security.disableWsQueryAuth) {
        token = cookieToken;
        if (queryToken && !cookieToken) {
          log.warn('WS query-string auth rejected (strict mode)', { ip: req.socket?.remoteAddress });
        }
      } else {
        token = cookieToken || queryToken;
        if (queryToken && !cookieToken) {
          log.debug('WS auth via query param (cookie blocked)', { ip: req.socket?.remoteAddress });
        }
      }
      let user;
      try { user = authService.validateSession(token); } catch { /* refuse on storage failure */ }

      if (!user || user.mustChangePassword) {
        ws.close(user ? 4003 : 4001, 'Authentication required');
        return;
      }

      // v8.7.18 — capture connection IP so exec/audit events can attribute correctly.
      const ip = req.socket?.remoteAddress || 'unknown';
      const client = {
        user, ip, sessionHash: sha256(token), subscriptions: new Set(), logStreams: new Map(),
        // Security (2026-12 audit M7): socket TLS, or X-Forwarded-Proto from a
        // TRUST_PROXY-listed peer — never the client-controlled Origin header.
        secureTransport: _isSecureTransport(req),
        isAlive: true, msgCount: 0, msgResetTime: Date.now(),
      };
      this.clients.set(ws, client);
      this._bindSession(ws, client);
      log.debug('Client connected', { username: user.username });
      // v6.15.0: Prometheus gauge
      try { require('../services/metrics').recordWsConnection(1); } catch { /* best-effort */ }

      ws.on('pong', () => {
        const c = this.clients.get(ws);
        if (c) c.isAlive = true;
      });

      ws.on('message', (data) => this._handleMessage(ws, data));
      ws.on('close', () => {
        this._cleanupClient(ws);
        try { require('../services/metrics').recordWsConnection(-1); } catch { /* best-effort */ }
      });
      ws.on('error', (err) => log.error('WS error', err.message));

      ws.send(JSON.stringify({ type: 'connected', user: { id: user.id, username: user.username } }));
    });

    // Set up alert notifier
    alertService.setNotifier((type, data) => this.broadcast(type, data));

    // v6.17.1 Phase 3 — subscribe to cross-replica WS broadcasts from other
    // HA replicas. In standalone mode this is a no-op. The cluster module
    // filters out self-echoes via `nodeId`, so local delivery still happens
    // exactly once (via the direct `_localBroadcast` call in our own
    // `broadcast()`); only messages from OTHER replicas arrive here.
    cluster.subscribe('ws:broadcast', (payload) => {
      if (!payload || !payload.type) return;
      if (payload.kind === 'all') {
        this._localBroadcastAll(payload.type, payload.data);
      } else {
        this._localBroadcast(payload.type, payload.data, payload.channel || null);
      }
    });

    // Emergency terminal locks must take effect on every HA replica, not only
    // the node that served the administrative HTTP request.
    cluster.subscribe('terminal:lock', (payload) => {
      this.terminateExecSessions({
        hostId: payload?.hostId ?? null,
        reason: payload?.reason || 'Terminal access locked by an administrator',
      });
    });

    // v6.17.2 Phase 4 — Docker event streams are leader-only. Each replica
    // subscribing to Docker independently would deliver events N× to users
    // (because Phase 3 cross-replica broadcast now propagates them). Gate
    // start/stop on role transition.
    cluster.onBecomeLeader(() => {
      log.info('Became leader — starting Docker event streams');
      this._startAllEventStreams();
    });
    cluster.onBecomeReader(() => {
      log.info('Became reader — stopping Docker event streams');
      this._stopAllEventStreams();
    });

    log.info('WebSocket server attached', { mode: cluster.isHa() ? 'ha' : 'standalone', nodeId: cluster.nodeId() });
  }

  _authorizeClient(ws, client) {
    if (!client || this.clients.get(ws) !== client || ws.readyState !== 1) return false;
    let current;
    try { current = authService.validateSessionHash(client.sessionHash); } catch { /* fail closed */ }
    if (!current || current.id !== client.user.id || current.role !== client.user.role || current.mustChangePassword) {
      this._cleanupClient(ws);
      try { ws.close(4003, 'Session no longer valid'); } catch { try { ws.terminate(); } catch {} }
      return false;
    }
    return true;
  }

  _bindSession(ws, client) {
    const send = ws.send.bind(ws);
    // Covers broadcasts and every streaming callback, including asynchronous
    // callbacks that would otherwise keep forwarding after session revocation.
    ws.send = (...args) => {
      if (!this._authorizeClient(ws, client)) {
        const callback = args.at(-1);
        if (typeof callback === 'function') callback(new Error('Session no longer valid'));
        return;
      }
      return send(...args);
    };
  }

  _revalidateSessions() {
    for (const [ws, client] of this.clients) this._authorizeClient(ws, client);
  }

  /** Stop all Docker event streams. Used on leader→reader transition. */
  _stopAllEventStreams() {
    for (const [hostId, stream] of this._eventStreams) {
      try { stream.destroy(); } catch { /* ignore */ }
      this._eventStreams.delete(hostId);
    }
  }

  _stopClientLogStreams(client, containerIds = null) {
    if (!client) return;
    if (!(client.logStreams instanceof Map)) client.logStreams = new Map();
    if (!containerIds) client.logBatch = Symbol('log batch');
    const ids = containerIds
      ? new Set(containerIds.map(id => String(id).trim()))
      : new Set([...client.logStreams.keys(), ...(client.logRequests?.keys() || [])]);
    for (const containerId of ids) {
      const stream = client.logStreams.get(containerId);
      client.logStreams.delete(containerId);
      client.logRequests?.delete(containerId);
      if (stream) {
        try { stream.destroy(); } catch { /* best-effort cleanup */ }
      }
    }
  }

  async _canViewContainerLogs(client, containerId, hostId) {
    const isAdmin = client.user.role === 'admin'
      || (Array.isArray(client.user.roles) && client.user.roles.includes('admin'));
    if (!isAdmin) {
      const hostPermissions = require('../services/host-permissions');
      const permission = hostPermissions.resolveEffectivePermission(client.user.id, hostId, false);
      if (!['view', 'operate', 'admin'].includes(permission)) return false;
    }

    const inspection = await dockerService.inspectContainer(containerId, hostId);
    const stack = inspection.labels?.['com.docker.compose.project']
      || inspection.Config?.Labels?.['com.docker.compose.project']
      || '_standalone';
    const stackPermissions = require('../services/permissions');
    const effectiveRole = stackPermissions.getEffectiveRole(
      client.user.id, stack, client.user.role
    );
    return stackPermissions.hasPermission(effectiveRole, 'view');
  }

  async _subscribeClientLogs(ws, client, { containerId, hostId, tail, requestId }) {
    if (!this._authorizeClient(ws, client)) return;
    const id = String(containerId || '').trim();
    if (!id) throw Object.assign(new Error('containerId is required'), { status: 400 });
    if (id.length > 128 || /[\x00-\x1f]/.test(id)) {
      throw Object.assign(new Error('Invalid containerId'), { status: 400 });
    }
    hostId = parseHostId(hostId);
    if (hostId === null) {
      throw Object.assign(new Error('Invalid hostId'), { status: 400 });
    }
    hostId = require('../services/host-permissions').normalizeHostId(hostId);
    client.logRequests ||= new Map();
    const token = Symbol(id);
    client.logRequests.set(id, token);
    const current = () => client.logRequests.get(id) === token && this._authorizeClient(ws, client);
    let stream;
    try {
      const allowed = await this._canViewContainerLogs(client, id, hostId);
      if (!current()) return;
      if (!allowed) throw Object.assign(new Error('Insufficient permissions for container logs'), { status: 403 });
      const container = dockerService.getDocker(hostId).getContainer(id);
      stream = await container.logs({ follow: true, stdout: true, stderr: true, tail, timestamps: true });
      if (!current()) { stream.destroy(); return; }
    } catch (err) {
      if (current()) throw err;
      return;
    } finally {
      if (client.logRequests.get(id) === token) client.logRequests.delete(id);
    }
    client.logStreams.set(id, stream);
    let ended = false;
    let pending = Buffer.alloc(0);
    const send = (type, data = {}) => {
      if (ws.readyState !== 1) return;
      const payload = { containerId: id, ...(requestId ? { requestId, hostId } : {}), ...data };
      try { ws.send(JSON.stringify({ type, ...payload, data: payload })); } catch { /* disconnected */ }
    };
    const flushPending = () => {
      if (!pending.length) return;
      send('logs:data', { lines: [pending.toString('utf8')] });
      pending = Buffer.alloc(0);
    };
    const finish = () => {
      if (ended || client.logStreams.get(id) !== stream) return;
      flushPending();
      ended = true;
      if (client.logStreams.get(id) === stream) client.logStreams.delete(id);
      send('logs:end');
    };

    stream.on('data', (chunk) => {
      if (client.logStreams.get(id) !== stream) return;
      const lines = [];
      let offset = 0;
      const incoming = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      const buf = pending.length ? Buffer.concat([pending, incoming]) : incoming;
      pending = Buffer.alloc(0);
      while (offset < buf.length) {
        const remaining = buf.length - offset;
        const prefixLength = Math.min(4, remaining);
        const couldBeHeader = buf[offset] <= 2
          && [...buf.slice(offset + 1, offset + prefixLength)].every(byte => byte === 0);
        if (!couldBeHeader) {
          lines.push(buf.slice(offset).toString('utf8'));
          break;
        }
        if (remaining < 8) {
          pending = buf.slice(offset);
          break;
        }
        const size = buf.readUInt32BE(offset + 4);
        if (size > 16 * 1024 * 1024) {
          lines.push(buf.slice(offset).toString('utf8'));
          break;
        }
        if (remaining < 8 + size) {
          pending = buf.slice(offset);
          break;
        }
        if (size === 0) {
          offset += 8;
          continue;
        }
        lines.push(buf.slice(offset + 8, offset + 8 + size).toString('utf8'));
        offset += 8 + size;
      }
      if (lines.length) send('logs:data', { lines });
    });
    stream.once('end', finish);
    stream.once('error', finish);
    stream.once('close', finish);
    send('logs:subscribed');
  }

  async _handleMessage(ws, raw) {
    const msg = tryParseJson(raw.toString());
    if (!msg) return;

    const client = this.clients.get(ws);
    if (!this._authorizeClient(ws, client)) return;

    // Rate limiting: max 100 messages per second
    const now = Date.now();
    if (now - client.msgResetTime > 1000) {
      client.msgCount = 0;
      client.msgResetTime = now;
    }
    client.msgCount++;
    if (client.msgCount > 100) return;

    switch (msg.type) {
      case 'subscribe':
        // Security (2026-12 audit H4): channels are authorized at subscribe
        // time; unknown channels are denied for non-admins.
        if (!this._canSubscribe(client, msg.channel) || client.subscriptions.size >= 500) {
          ws.send(JSON.stringify({ type: 'subscribe:denied', channel: String(msg.channel ?? '').slice(0, 200) }));
          break;
        }
        client.subscriptions.add(msg.channel);
        ws.send(JSON.stringify({ type: 'subscribed', channel: msg.channel }));
        break;

      case 'unsubscribe':
        client.subscriptions.delete(msg.channel);
        ws.send(JSON.stringify({ type: 'unsubscribed', channel: msg.channel }));
        break;

      case 'ping':
        ws.send(JSON.stringify({ type: 'pong', time: Date.now() }));
        break;

      case 'exec:start':
        this.startExec(ws, msg.containerId, msg.shell, msg.cols, msg.rows, msg.hostId === undefined ? 0 : msg.hostId);
        break;

      case 'exec:input':
        this._handleExecInput(ws, msg);
        break;

      case 'exec:resize':
        this._handleExecResize(ws, msg);
        break;

      // v8.9.15-alpha.1 — interactive SSH console to a vSphere/ESXi host.
      case 'ssh:start':
        this.startVsphereSsh(ws, msg.hostId || 0, msg.cols, msg.rows);
        break;
      case 'ssh:input':
        this._handleSshInput(ws, msg);
        break;
      case 'ssh:resize':
        this._handleSshResize(ws, msg);
        break;

      case 'host-ssh:start':
        this.startHostSsh(ws, msg.hostId || 0, msg.cols, msg.rows);
        break;
      case 'host-ssh:input':
        this._handleHostSshInput(ws, msg);
        break;
      case 'host-ssh:resize':
        this._handleHostSshResize(ws, msg);
        break;
      case 'host-ssh:stop':
        this._stopHostSsh(ws);
        break;

      case 'logs:subscribe': {
        const client2 = this.clients.get(ws);
        if (!client2) break;
        const requestId = typeof msg.requestId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(msg.requestId)
          ? msg.requestId : undefined;
        try {
          const hostId = msg.hostId === undefined ? 0 : parseHostId(msg.hostId);
          if (hostId === null) throw new Error('Invalid hostId');
          this._stopClientLogStreams(client2);
          const parsedTail = Number.parseInt(msg.tail, 10);
          await this._subscribeClientLogs(ws, client2, {
            containerId: msg.containerId,
            hostId,
            requestId,
            tail: Number.isInteger(parsedTail) ? Math.min(Math.max(parsedTail, 0), 2_000) : 100,
          });
        } catch (err) {
          const payload = { containerId: String(msg.containerId || ''), error: err.message, ...(requestId ? { requestId } : {}) };
          ws.send(JSON.stringify({ type: 'logs:error', ...payload, data: payload }));
        }
        break;
      }

      case 'logs:subscribe-many': {
        const logClient = this.clients.get(ws);
        if (!logClient) break;
        const hostId = msg.hostId === undefined ? 0 : parseHostId(msg.hostId);
        const containerIds = [...new Set(
          (Array.isArray(msg.containerIds) ? msg.containerIds : [])
            .map(value => String(value).trim())
            .filter(value => value && value.length <= 128 && !/[\x00-\x1f]/.test(value))
        )];
        if (hostId === null || !containerIds.length || containerIds.length > 25) {
          const payload = { error: hostId === null ? 'Invalid hostId' : 'Select between 1 and 25 containers' };
          ws.send(JSON.stringify({ type: 'logs:error', ...payload, data: payload }));
          break;
        }
        this._stopClientLogStreams(logClient);
        const batch = logClient.logBatch;
        const parsedTail = Number.parseInt(msg.tail, 10);
        const tail = Number.isInteger(parsedTail) ? Math.min(Math.max(parsedTail, 0), 2_000) : 100;
        for (const containerId of containerIds) {
          if (logClient.logBatch !== batch) break;
          try {
            await this._subscribeClientLogs(ws, logClient, { containerId, hostId, tail });
          } catch (err) {
            const payload = { containerId, error: err.message };
            ws.send(JSON.stringify({ type: 'logs:error', ...payload, data: payload }));
          }
        }
        break;
      }

      case 'logs:unsubscribe': {
        const client3 = this.clients.get(ws);
        const ids = Array.isArray(msg.containerIds)
          ? msg.containerIds
          : (msg.containerId ? [msg.containerId] : null);
        this._stopClientLogStreams(client3, ids);
        break;
      }

      default:
        ws.send(JSON.stringify({ type: 'error', message: `Unknown type: ${msg.type}` }));
    }
  }

  /** Broadcast to all clients subscribed to a channel or globally.
   *  v6.17.1: in HA mode, also publishes to Redis pub/sub so other replicas
   *  relay to their local clients. Loop-safe via `nodeId` filter in cluster.js. */
  broadcast(type, data, channel = null) {
    // Cross-replica publish (best-effort, fire-and-forget in HA; no-op standalone)
    cluster.publish('ws:broadcast', { kind: 'channel', type, data, channel }).catch(() => {});
    this._localBroadcast(type, data, channel);
  }

  /** Broadcast to all authenticated clients. HA-aware like `broadcast`. */
  broadcastAll(type, data) {
    cluster.publish('ws:broadcast', { kind: 'all', type, data }).catch(() => {});
    this._localBroadcastAll(type, data);
  }

  _canSubscribe(client, channel) {
    if (typeof channel !== 'string' || channel.length === 0 || channel.length > 200) return false;
    const role = client.user?.role;
    if (role === 'admin') return true;
    // stats/logs delivery is host-checked (_canReceiveBroadcast) / flow-checked
    // (logs:subscribe), so viewers may hold the channel itself.
    if (/^(stats|logs):/.test(channel)) return true;
    if (/^(acme:job|remediate:job|procedure:run):\d+$/.test(channel)) return role === 'operator';
    // provider:operations / provider:operation:<id> stay admin-only — see
    // TYPE_MIN_ROLE. Everything unknown is denied for non-admins.
    return false;
  }

  _canReceiveBroadcast(client, type, data) {
    const role = client.user.role;
    if (role !== 'admin') {
      for (const rule of TYPE_MIN_ROLE) {
        if (rule.re.test(type) && !rule.roles.includes(role)) return false;
      }
    }
    if (!HOST_BROADCASTS.has(type) || role === 'admin') return true;
    const hostId = parseHostId(data?.hostId);
    if (hostId === null) return false;
    try {
      const permission = require('../services/host-permissions').resolveEffectivePermission(client.user.id, hostId, false);
      return ['view', 'operate', 'admin'].includes(permission);
    } catch { return false; }
  }

  /** Local delivery for both direct and cross-replica channel broadcasts. */
  _localBroadcast(type, data, channel = null) {
    const message = JSON.stringify({ type, data, channel, time: Date.now() });
    for (const [ws, client] of this.clients) {
      if (ws.readyState !== 1) continue; // OPEN
      if (channel && !client.subscriptions.has(channel)) continue;
      if (!this._canReceiveBroadcast(client, type, data)) continue;
      try { ws.send(message); } catch { /* ignore */ }
    }
  }

  /** Local-only delivery for broadcastAll. */
  _localBroadcastAll(type, data) {
    const message = JSON.stringify({ type, data, time: Date.now() });
    for (const [ws, client] of this.clients) {
      if (ws.readyState !== 1) continue;
      if (!this._canReceiveBroadcast(client, type, data)) continue;
      try { ws.send(message); } catch { /* ignore */ }
    }
  }

  /** Send live stats to subscribed clients */
  broadcastStats(containerId, stats) {
    this.broadcast('stats:update', stats, `stats:${containerId}`);
  }

  /** Send live log line */
  broadcastLog(containerId, line) {
    this.broadcast('logs:line', { line }, `logs:${containerId}`);
  }

  /** Start Docker events streams for all active hosts */
  _startAllEventStreams() {
    const hosts = dockerService.getActiveHosts().filter(host => isDockerCompatible(host.daemonType));
    for (const host of hosts) {
      this._startEventStream(host.id, host.name);
    }
  }

  /** Refresh event streams (call when hosts are added/removed) */
  refreshEventStreams() {
    const hosts = dockerService.getActiveHosts().filter(host => isDockerCompatible(host.daemonType));
    const activeIds = new Set(hosts.map(h => h.id));

    // Stop streams for removed hosts
    for (const [hostId, stream] of this._eventStreams) {
      if (!activeIds.has(hostId)) {
        try { stream.destroy(); } catch {}
        this._eventStreams.delete(hostId);
      }
    }

    // Start streams for new hosts
    for (const host of hosts) {
      if (!this._eventStreams.has(host.id)) {
        this._startEventStream(host.id, host.name);
      }
    }
  }

  /** Start Docker events stream for a specific host */
  async _startEventStream(hostId = 0, hostName = 'Local') {
    try {
      const stream = await dockerService.getEventStream(hostId);
      stream.on('data', (chunk) => {
        try {
          const event = JSON.parse(chunk.toString());
          const data = {
            type: event.Type,
            action: event.Action,
            actorId: event.Actor?.ID,
            actorName: event.Actor?.Attributes?.name,
            attributes: event.Actor?.Attributes,
            time: event.time,
            hostId,
            hostName,
          };

          if (data.type === 'container' && ['start', 'die', 'destroy'].includes(data.action)) {
            require('../services/log-forwarder-source').onContainerEvent(data);
          }

          // Store in DB — but skip the high-frequency `exec_*` noise
          // (exec_create / exec_start / exec_die). Container healthchecks emit
          // 3 of these every few seconds per container; persisting them bloats
          // docker_events (>95% of rows on busy hosts) with no diagnostic value.
          // They're still broadcast live + fed to the notifier below; we only
          // skip PERSISTING them. Opt back in with DD_STORE_EXEC_EVENTS=true.
          const isExecNoise = data.type === 'container' && /^exec_/.test(String(data.action || ''));
          if (config.retention.storeExecEvents || !isExecNoise) {
            dockerEvents.store({
              eventType: data.type,
              action: data.action,
              actorId: data.actorId,
              actorName: data.actorName,
              attributes: data.attributes,
              eventTime: new Date(event.time * 1000).toISOString(),
              hostId,
            });
          }

          // Broadcast to WebSocket clients
          this.broadcastAll('event', data);

          // Send notifications for important events (crash, OOM, health fail)
          try {
            const eventNotifier = require('../services/eventNotifier');
            eventNotifier.processEvent(data);
            eventNotifier.evaluateWorkflows(data);
          } catch { /* notifier not critical */ }
        } catch { /* malformed event */ }
      });

      stream.on('error', (err) => {
        log.error(`Event stream error (host ${hostId})`, err.message);
        this._eventStreams.delete(hostId);
        setTimeout(() => this._startEventStream(hostId, hostName), 5000);
      });

      stream.on('end', () => {
        log.warn(`Event stream ended for host ${hostId}, reconnecting...`);
        this._eventStreams.delete(hostId);
        setTimeout(() => this._startEventStream(hostId, hostName), 5000);
      });

      this._eventStreams.set(hostId, stream);
    } catch (err) {
      // Rate-limit reconnect attempts for failing hosts (back off to 60s)
      if (!this._eventRetryCount) this._eventRetryCount = new Map();
      const retries = (this._eventRetryCount.get(hostId) || 0) + 1;
      this._eventRetryCount.set(hostId, retries);
      const delay = Math.min(10000 * retries, 60000);
      if (retries <= 3) {
        log.warn(`Event stream failed for host ${hostId}: ${err.message} (retry ${retries} in ${delay / 1000}s)`);
      }
      setTimeout(() => this._startEventStream(hostId, hostName), delay);
    }
  }

  // ─── Exec Handling ────────────────────────────────────────

  async _handleExecInput(ws, msg) {
    const client = this.clients.get(ws);
    if (!this._authorizeClient(ws, client) || !client.execStream) return;
    try { client.execStream.write(msg.data); } catch { /* ignore */ }
  }

  async _handleExecResize(ws, msg) {
    const client = this.clients.get(ws);
    if (!this._authorizeClient(ws, client) || !client.exec) return;
    try { await client.exec.resize({ w: msg.cols, h: msg.rows }); } catch { /* ignore */ }
  }

  // ─── vSphere/ESXi SSH console (v8.9.15-alpha.1) ─────────────
  _handleSshInput(ws, msg) {
    const c = this.clients.get(ws);
    if (!this._authorizeClient(ws, c) || !c.sshStream) return;
    try { c.sshStream.write(msg.data); } catch { /* ignore */ }
  }

  _handleSshResize(ws, msg) {
    const c = this.clients.get(ws);
    if (!this._authorizeClient(ws, c) || !c.sshStream) return;
    try { c.sshStream.setWindow(msg.rows, msg.cols, 0, 0); } catch { /* ignore */ }
  }

  /** Open an interactive SSH shell to a vSphere host's ESXi over ssh2. */
  async startVsphereSsh(ws, hostId, cols = 80, rows = 24) {
    const client = this.clients.get(ws);
    if (!this._authorizeClient(ws, client)) return;
    // SSH to the hypervisor is powerful — admin only.
    if (!client || client.user.role !== 'admin') {
      ws.send(JSON.stringify({ type: 'ssh:error', message: 'Admin role required for the SSH console' }));
      return;
    }
    let sshConfig, hostName, identity;
    try {
      const { getDb } = require('../db');
      const row = getDb().prepare('SELECT * FROM docker_hosts WHERE id = ?').get(hostId);
      if (!row || row.daemon_type !== 'vsphere') throw new Error('Not a vSphere host');
      hostName = row.name;
      const cfg = require('../services/vsphere').decryptDaemonConfig(row.daemon_config);
      sshConfig = cfg.sshConfig;
      identity = require('../utils/ssh-host-key').hostKeyOptions(sshConfig);
      if (!sshConfig || !sshConfig.host || !sshConfig.user || !(sshConfig.password || sshConfig.privateKey)) {
        throw new Error('No SSH credentials configured for this host (Hosts → Edit → SSH access)');
      }
    } catch (err) {
      ws.send(JSON.stringify({ type: 'ssh:error', message: err.message }));
      return;
    }
    const { Client: SshClient } = require('ssh2');
    if (client.sshStream) { try { client.sshStream.close(); } catch {} client.sshStream = null; }
    if (client.sshConn) { try { client.sshConn.end(); } catch {} client.sshConn = null; }
    const conn = new SshClient();
    // Track the connection before ready, so logout also closes pending SSH.
    client.sshConn = conn;
    conn.on('ready', () => {
      if (!this._authorizeClient(ws, client) || client.sshConn !== conn) { conn.end(); return; }
      conn.shell({ term: 'xterm-256color', cols, rows }, (err, stream) => {
        if (!this._authorizeClient(ws, client) || client.sshConn !== conn) {
          try { stream?.close(); } catch {} try { conn.end(); } catch {} return;
        }
        if (err) { ws.send(JSON.stringify({ type: 'ssh:error', message: err.message })); try { conn.end(); } catch { /* ignore */ } return; }
        client.sshConn = conn;
        client.sshStream = stream;
        ws.send(JSON.stringify({ type: 'ssh:ready' }));
        const send = (d) => { if (ws.readyState === 1 && client.sshStream === stream) ws.send(JSON.stringify({ type: 'ssh:output', data: d.toString('utf8') })); };
        stream.on('data', send);
        if (stream.stderr) stream.stderr.on('data', send);
        stream.on('close', () => {
          if (client.sshConn !== conn) return;
          if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'ssh:end' }));
          try { conn.end(); } catch { /* ignore */ }
          if (client.sshConn === conn) { client.sshConn = null; client.sshStream = null; }
        });
      });
      try {
        require('../services/audit').log({
          userId: client.user.id, username: client.user.username,
          action: 'vsphere_ssh_console', targetType: 'host', targetId: String(hostId),
          details: { host: hostName }, ip: client.ip,
        });
      } catch { /* ignore */ }
    });
    conn.on('error', (err) => {
      let m = err.message || 'SSH connection failed';
      if (/ECONNREFUSED/.test(m)) m = 'SSH not enabled on this ESXi host (Services → start TSM-SSH), or the port is blocked.';
      else if (/authentication|All configured authentication methods failed/i.test(m)) m = 'SSH authentication failed — check the SSH credentials.';
      ws.send(JSON.stringify({ type: 'ssh:error', message: m }));
    });
    const opts = { ...identity, host: sshConfig.host, port: sshConfig.port || 22, username: sshConfig.user,
      passphrase: sshConfig.passphrase, readyTimeout: 20000 };
    if (sshConfig.privateKey) opts.privateKey = sshConfig.privateKey; else opts.password = sshConfig.password;
    try { conn.connect(opts); } catch (err) { ws.send(JSON.stringify({ type: 'ssh:error', message: err.message })); }
  }

  _handleHostSshInput(ws, msg) {
    const client = this.clients.get(ws);
    if (!this._authorizeClient(ws, client) || !client.hostSshStream) return;
    try { client.hostSshStream.write(String(msg.data || '')); } catch { /* ignore */ }
  }

  _handleHostSshResize(ws, msg) {
    const client = this.clients.get(ws);
    if (!this._authorizeClient(ws, client) || !client.hostSshStream) return;
    const rows = Math.min(Math.max(Number.parseInt(msg.rows, 10) || 24, 2), 500);
    const cols = Math.min(Math.max(Number.parseInt(msg.cols, 10) || 80, 2), 1000);
    try { client.hostSshStream.setWindow(rows, cols, 0, 0); } catch { /* ignore */ }
  }

  _stopHostSsh(ws) {
    const client = this.clients.get(ws);
    if (!client) return;
    const stream = client.hostSshStream;
    const conn = client.hostSshConn;
    client.hostSshStream = null;
    client.hostSshConn = null;
    client.hostSshHostId = null;
    client.hostSshStartedAt = null;
    try { stream?.write('\x03exit\n'); } catch { /* best effort */ }
    try { stream?.close(); } catch { /* best effort */ }
    try { conn?.end(); } catch { /* best effort */ }
  }

  /** Open an administrator-only, pinned-key SSH shell on a Docker/Podman host. */
  async startHostSsh(ws, hostId, cols = 80, rows = 24) {
    const client = this.clients.get(ws);
    if (!this._authorizeClient(ws, client)) return;
    const isAdmin = client.user.role === 'admin'
      || (Array.isArray(client.user.roles) && client.user.roles.includes('admin'));
    if (!isAdmin) {
      ws.send(JSON.stringify({ type: 'host-ssh:error', message: 'Administrator role required for the host terminal' }));
      return;
    }
    if (!client.secureTransport) {
      ws.send(JSON.stringify({
        type: 'host-ssh:error', code: 'secure_transport_required',
        message: 'HTTPS is required for the host terminal',
      }));
      return;
    }

    let resolvedHostId, row, sshConfig, identity;
    try {
      resolvedHostId = terminalAccess.normalizeHostId(hostId);
      const access = terminalAccess.effective(resolvedHostId);
      if (access.locked) throw Object.assign(new Error(access.reason || 'Terminal access is locked by an administrator'), { code: 'terminal_access_locked' });
      const { getDb } = require('../db');
      row = getDb().prepare('SELECT * FROM docker_hosts WHERE id = ?').get(resolvedHostId);
      if (!row) throw new Error('Host not found');
      const daemonType = row.daemon_type || 'docker';
      if (!['docker', 'podman'].includes(daemonType)) throw new Error('The system terminal is available for Docker and Podman hosts');
      sshConfig = require('../services/host-config-crypto').decryptSshConfig(row.ssh_config) || {};
      identity = require('../utils/ssh-host-key').hostKeyOptions(sshConfig);
      if (!sshConfig.host || !sshConfig.username || !(sshConfig.password || sshConfig.privateKey)) {
        throw new Error('Configure SSH access for this host in Hosts → Edit');
      }
    } catch (err) {
      ws.send(JSON.stringify({ type: 'host-ssh:error', code: err.code, message: err.message }));
      return;
    }

    this._stopHostSsh(ws);
    const { Client: SshClient } = require('ssh2');
    const conn = new SshClient();
    client.hostSshConn = conn;
    client.hostSshHostId = resolvedHostId;
    const safeCols = Math.min(Math.max(Number.parseInt(cols, 10) || 80, 2), 1000);
    const safeRows = Math.min(Math.max(Number.parseInt(rows, 10) || 24, 2), 500);

    conn.on('ready', () => {
      if (!this._authorizeClient(ws, client) || client.hostSshConn !== conn) { conn.end(); return; }
      const access = terminalAccess.effective(resolvedHostId);
      if (access.locked) {
        ws.send(JSON.stringify({ type: 'host-ssh:error', code: 'terminal_access_locked', message: access.reason || 'Terminal access is locked by an administrator' }));
        this._stopHostSsh(ws);
        return;
      }
      conn.shell({ term: 'xterm-256color', cols: safeCols, rows: safeRows }, (err, stream) => {
        if (!this._authorizeClient(ws, client) || client.hostSshConn !== conn) {
          try { stream?.close(); } catch {} try { conn.end(); } catch {} return;
        }
        if (err) {
          ws.send(JSON.stringify({ type: 'host-ssh:error', message: err.message }));
          this._stopHostSsh(ws);
          return;
        }
        client.hostSshStream = stream;
        client.hostSshStartedAt = new Date().toISOString();
        ws.send(JSON.stringify({ type: 'host-ssh:ready', hostId: resolvedHostId }));
        const send = data => {
          if (ws.readyState === 1 && client.hostSshStream === stream) {
            ws.send(JSON.stringify({ type: 'host-ssh:output', data: data.toString('utf8') }));
          }
        };
        stream.on('data', send);
        if (stream.stderr) stream.stderr.on('data', send);
        stream.on('close', () => {
          if (client.hostSshStream !== stream) return;
          client.hostSshStream = null;
          client.hostSshConn = null;
          client.hostSshHostId = null;
          client.hostSshStartedAt = null;
          if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'host-ssh:end' }));
          try { conn.end(); } catch { /* ignore */ }
        });
        try {
          require('../services/audit').log({
            userId: client.user.id, username: client.user.username,
            action: 'host_ssh_console', targetType: 'host', targetId: String(resolvedHostId),
            details: { host: row.name }, ip: client.ip,
          });
        } catch { /* audit is best effort for an already authenticated session */ }
      });
    });
    conn.on('error', err => {
      if (client.hostSshConn !== conn) return;
      client.hostSshConn = null;
      client.hostSshStream = null;
      client.hostSshHostId = null;
      client.hostSshStartedAt = null;
      let message = err.message || 'SSH connection failed';
      if (/authentication|All configured authentication methods failed/i.test(message)) message = 'SSH authentication failed; update the host credentials';
      ws.send(JSON.stringify({ type: 'host-ssh:error', message }));
    });
    const options = {
      ...identity, host: sshConfig.host, port: sshConfig.port || 22,
      username: sshConfig.username, passphrase: sshConfig.passphrase, readyTimeout: 20000,
    };
    if (sshConfig.privateKey) options.privateKey = sshConfig.privateKey;
    else options.password = sshConfig.password;
    try { conn.connect(options); }
    catch (err) { ws.send(JSON.stringify({ type: 'host-ssh:error', message: err.message })); this._stopHostSsh(ws); }
  }

  /** Start exec session for a client */
  async startExec(ws, containerId, shell = '/bin/sh', cols = 80, rows = 24, hostId = 0) {
    if (!config.features.exec || config.features.readOnly) {
      ws.send(JSON.stringify({ type: 'exec:error', message: 'Exec is disabled' }));
      return;
    }

    const client = this.clients.get(ws);
    if (!this._authorizeClient(ws, client)) return;
    if (!client || client.user.role === 'viewer') {
      ws.send(JSON.stringify({ type: 'exec:error', message: 'Insufficient permissions' }));
      return;
    }

    hostId = parseHostId(hostId);
    if (hostId === null) {
      ws.send(JSON.stringify({ type: 'exec:error', code: 'terminal_access_invalid_host', message: 'Invalid hostId' }));
      return;
    }

    if (client.execOpening) {
      ws.send(JSON.stringify({ type: 'exec:error', message: 'Terminal startup already in progress' }));
      return;
    }
    client.execOpening = true;
    try {
      if (client.execStream) {
        const previous = client.execStream;
        client.execStream = null; client.exec = null;
        try { previous.destroy(); } catch {}
      }
      let access;
      try {
        access = terminalAccess.effective(hostId);
      } catch (err) {
        ws.send(JSON.stringify({ type: 'exec:error', code: 'terminal_access_invalid_host', message: err.message }));
        return;
      }
      if (access.locked) {
        ws.send(JSON.stringify({
          type: 'exec:error',
          code: 'terminal_access_locked',
          message: access.reason || 'Terminal access is locked by an administrator',
          source: access.source,
        }));
        return;
      }
      // Pin the daemon for this request before yielding to container inspection.
      hostId = access.hostId;
      if (client.user.role !== 'admin'
        && !['operate', 'admin'].includes(require('../services/host-permissions').resolveEffectivePermission(client.user.id, hostId, false))) {
        ws.send(JSON.stringify({ type: 'exec:error', code: 'HOST_ACCESS_DENIED', message: 'Insufficient permissions for this host' }));
        return;
      }

      // v8.7.18 SECURITY — per-stack permission check, matching the HTTP
      // pattern for container actions in src/routes/containers.js:329-334.
      // Without this, an operator restricted to specific stacks via the
      // per-stack permission system (admins set this via Settings → Users →
      // Stack Permissions) could exec into a container on ANY stack via
      // WebSocket. The HTTP container-action route (start/stop/restart) has
      // always checked this; the WS exec gate was the gap.
      try {
        const permService = require('../services/permissions');
        const inspect = await dockerService.inspectContainer(containerId, hostId);
        if (!this._authorizeClient(ws, client)) return;
        const stack = inspect.labels?.['com.docker.compose.project'] || inspect.Config?.Labels?.['com.docker.compose.project'] || '_standalone';
        const effectiveRole = permService.getEffectiveRole(client.user.id, stack, client.user.role);
        if (!permService.hasPermission(effectiveRole, 'operate')) {
          ws.send(JSON.stringify({ type: 'exec:error', message: 'Insufficient stack permissions for exec' }));
          return;
        }
      } catch (err) {
        // inspect failed — container missing, host unreachable, etc.
        // Treat as deny rather than allow; surface the original error.
        ws.send(JSON.stringify({ type: 'exec:error', message: err.message || 'Container inspect failed' }));
        return;
      }

      try {
        // Close the inspect→exec race: a lock may have been enabled while the
        // permission inspection was in flight.
        access = terminalAccess.effective(hostId);
        if (access.locked) {
          ws.send(JSON.stringify({
            type: 'exec:error',
            code: 'terminal_access_locked',
            message: access.reason || 'Terminal access is locked by an administrator',
            source: access.source,
          }));
          return;
        }
        const exec = await dockerService.createExec(containerId, shell, hostId);
        if (!this._authorizeClient(ws, client)) return;
        const stream = await exec.start({ hijack: true, stdin: true, Tty: true });
        if (!this._authorizeClient(ws, client)) { stream.destroy(); return; }

        client.exec = exec;
        client.execStream = stream;
        client.execHostId = access.hostId;
        client.execContainerId = containerId;
        client.execStartedAt = new Date().toISOString();

        // Try to set initial terminal size
        try { await exec.resize({ w: cols, h: rows }); } catch {}
        if (!this._authorizeClient(ws, client)) return;

        stream.on('data', (chunk) => {
          if (ws.readyState === 1 && client.execStream === stream) {
            ws.send(JSON.stringify({ type: 'exec:output', data: chunk.toString() }));
          }
        });

        stream.on('end', () => {
          if (client.execStream !== stream) return;
          ws.send(JSON.stringify({ type: 'exec:end' }));
          client.exec = null;
          client.execStream = null;
          client.execHostId = null;
          client.execContainerId = null;
          client.execStartedAt = null;
        });

        // v8.7.18 — audit exec session start. The HTTP container actions
        // (start/stop/restart/remove) all audit; WS exec was the only state-
        // changing action that didn't, leaving operators able to run arbitrary
        // commands inside containers with no audit trail.
        try {
          const auditService = require('../services/audit');
          auditService.log({
            userId: client.user.id,
            username: client.user.username,
            action: 'container_exec',
            targetType: 'container',
            targetId: containerId,
            details: { hostId, shell },
            ip: client.ip,
          });
        } catch { /* audit best-effort; don't break the session if logging fails */ }

        ws.send(JSON.stringify({ type: 'exec:started', containerId }));
      } catch (err) {
        ws.send(JSON.stringify({ type: 'exec:error', message: err.message }));
      }
    } finally { client.execOpening = false; }
  }

  _cleanupClient(ws) {
    const client = this.clients.get(ws);
    if (!client) return;
    this._stopHostSsh(ws);
    // Detach first: destroying streams can synchronously emit output/close events.
    this.clients.delete(ws);
    if (client.execStream) {
      const stream = client.execStream;
      client.execStream = null;
      try { stream.destroy(); } catch {}
    }
    client.exec = null;
    client.execHostId = null;
    client.execContainerId = null;
    client.execStartedAt = null;
    this._stopClientLogStreams(client);
    if (client.sshStream) { try { client.sshStream.close(); } catch {} client.sshStream = null; }
    if (client.sshConn) { try { client.sshConn.end(); } catch {} client.sshConn = null; }
    log.debug('Client cleaned up', { username: client.user?.username });
  }

  _extractCookie(req, name) {
    const cookies = req.headers.cookie?.split(';') || [];
    for (const c of cookies) {
      const [k, v] = c.trim().split('=');
      if (k === name) return v;
    }
    return null;
  }

  getConnectedCount() {
    return this.clients.size;
  }

  getActiveExecSessions() {
    const sessions = [];
    for (const client of this.clients.values()) {
      if (client.execStream) {
        sessions.push({
          username: client.user?.username || 'unknown',
          userId: client.user?.id || null,
          hostId: client.execHostId ?? 0,
          containerId: client.execContainerId || null,
          startedAt: client.execStartedAt || null,
          terminalType: 'container',
        });
      }
      if (client.hostSshStream) {
        sessions.push({
          username: client.user?.username || 'unknown',
          userId: client.user?.id || null,
          hostId: client.hostSshHostId ?? 0,
          containerId: null,
          startedAt: client.hostSshStartedAt || null,
          terminalType: 'host',
        });
      }
    }
    return { count: sessions.length, sessions };
  }

  /** Terminate active interactive container terminals globally or for one host. */
  terminateExecSessions({ hostId = null, reason = 'Terminal access locked by an administrator' } = {}) {
    const resolvedHostId = hostId === null ? null : terminalAccess.normalizeHostId(hostId);
    let terminated = 0;
    for (const [ws, client] of this.clients) {
      if (client.execStream && (resolvedHostId === null || client.execHostId === resolvedHostId)) {
        const stream = client.execStream;
        client.exec = null;
        client.execStream = null;
        client.execHostId = null;
        client.execContainerId = null;
        client.execStartedAt = null;
        try { stream.write('\x03exit\n'); } catch { /* best effort */ }
        try { stream.destroy(); } catch { /* best effort */ }
        terminated++;
        if (ws.readyState === 1) {
          try { ws.send(JSON.stringify({ type: 'exec:error', code: 'terminal_access_locked', message: reason })); }
          catch { /* disconnected */ }
        }
      }
      if (client.hostSshConn && (resolvedHostId === null || client.hostSshHostId === resolvedHostId)) {
        this._stopHostSsh(ws);
        terminated++;
        if (ws.readyState === 1) {
          try { ws.send(JSON.stringify({ type: 'host-ssh:error', code: 'terminal_access_locked', message: reason })); }
          catch { /* disconnected */ }
        }
      }
    }
    return terminated;
  }
}

const wsServer = new WsServer();
wsServer.WsServer = WsServer;
module.exports = wsServer;
