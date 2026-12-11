'use strict';

const health = require('./connection-health');
const { getDb } = require('../db');

const network = { ECONNREFUSED: 'refused', EHOSTUNREACH: 'unreachable', ENETUNREACH: 'unreachable',
  ENOTFOUND: 'unreachable', EAI_AGAIN: 'unreachable', ETIMEDOUT: 'timeout', ECONNRESET: 'interrupted', EPIPE: 'interrupted' };
const descriptions = {
  refused: 'The host or private tunnel is refusing connections. Check the device and tunnel service.',
  unreachable: 'The AI host cannot be reached. Check its power, network connection and address.',
  timeout: 'The connection timed out. Check the device, network and private tunnel.',
  interrupted: 'The connection was interrupted. Waiting for the host connection to recover.',
  auth: 'Authentication was rejected. Review this host’s credentials in Hosts.',
  hostkey: 'SSH server identity verification failed. Verify the server fingerprint through a trusted connection and review Hosts.',
  starting: 'The SSH connection is being established. Waiting for a verified connection.',
  paused: 'The host connection is paused. Review its credentials and server fingerprint in Hosts.',
};

// Only known transport failures are operational outages. Programming errors still
// reach the central error handler. Never serialize raw errors or stored credentials.
function failure(hostId, error) {
  const starting = error.code === 'HOST_CONNECTING';
  const paused = error.code === 'HOST_CONNECTION_PAUSED';
  let reason = network[error.code];
  if (!starting && !paused && !reason) return null;
  const observed = health.getHealth(hostId);
  if (starting || paused) {
    const kind = health.classifyError(observed?.lastError).kind;
    reason = kind !== 'other' ? kind : paused ? 'paused' : 'starting';
  }
  const blocked = paused || ['auth', 'hostkey'].includes(reason);
  const connection = { state: blocked ? 'blocked' : reason === 'starting' ? 'connecting' : 'unavailable',
    reason, detail: descriptions[reason], retryable: !blocked, checkedAt: new Date().toISOString(),
    lastFailureAt: observed?.lastErrorAt || null,
    lastSampleAt: getDb().prepare('SELECT sampled_at FROM ai_compute_samples WHERE host_id=? ORDER BY bucket DESC LIMIT 1').get(hostId)?.sampled_at || null };
  return { error: `${blocked ? 'AI host connection needs attention' : reason === 'starting' ? 'Connecting to AI host' : 'AI host unavailable'}. ${connection.detail}`,
    code: 'AI_HOST_UNAVAILABLE', connection };
}

module.exports = { failure };
