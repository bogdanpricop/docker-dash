'use strict';

const express = require('express');
const restore = require('../services/database-restore');
const audit = require('../services/audit');
const { requireAuth, requireRole, writeable } = require('../middleware/auth');
const { getClientIp } = require('../utils/helpers');
const log = require('../utils/logger')('database-restore');
const router = express.Router();
const admins = [requireAuth, requireRole('admin'), writeable];

function handler(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (error) {
      if (!error.status) return next(error);
      res.status(error.status).json({ error: error.message });
    }
  };
}

function restartAfterResponse(req, res, id) {
  const { state, validate } = restore.commit({
    id, userId: req.user.id, restart: req.app.locals.restartDatabase,
  });
  audit.log({
    userId: req.user.id, username: req.user.username, action: 'db_restore_initiated',
    targetType: 'database_backup', targetId: id, details: { sizeBytes: state.size }, ip: getClientIp(req),
  });
  res.status(202).json({ id, phase: state.phase });
  validate().catch(error => log.error('Could not finalize staged database restore', { id, message: error.message }));
}

// The unguessable operation identifier permits checking the outcome after a
// restore changes the session database. This response exposes no file details.
router.get('/:id/status', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const state = restore.status(req.params.id);
  if (!state) return res.status(404).json({ error: 'Restore operation not found.' });
  res.json(state);
});

router.post('/uploads', ...admins, handler((req, res) => {
  const state = restore.begin({ size: req.body?.size, encrypted: req.body?.encrypted, userId: req.user.id });
  res.status(201).json({ id: state.id, chunkBytes: restore.chunkBytes });
}));

let receivingChunk = false;
function reserveChunk(req, res, next) {
  const size = Number(req.get('Content-Length'));
  if (!Number.isSafeInteger(size) || size < 1 || size > restore.chunkBytes) {
    return res.status(413).json({ error: 'Invalid content length for the database upload chunk.' });
  }
  if (receivingChunk) return res.status(409).json({ error: 'Another database upload chunk is being received.' });
  receivingChunk = true;
  res.once('close', () => { receivingChunk = false; });
  next();
}

router.put('/uploads/:id', ...admins, reserveChunk,
  express.raw({ type: 'application/octet-stream', limit: restore.chunkBytes, inflate: false }),
  handler(async (req, res) => {
    const state = await restore.append({
      id: req.params.id, userId: req.user.id,
      offset: Number(req.get('X-Backup-Offset') ?? NaN),
      checksum: req.get('X-Backup-Sha256'), chunk: req.body,
    });
    res.json({ offset: state.offset });
  }));

router.post('/uploads/:id/commit', ...admins, handler((req, res) => {
  restartAfterResponse(req, res, req.params.id);
}));

router.delete('/uploads/:id', ...admins, handler((req, res) => {
  restore.cancel(req.params.id, req.user.id);
  res.sendStatus(204);
}));

// Preserve the original JSON entry point for clients using small backups.
router.post('/', ...admins, handler(async (req, res) => {
  if (typeof req.body?.content !== 'string') return res.status(400).json({ error: 'Database file content is required.' });
  const chunk = Buffer.from(req.body.content, 'base64');
  const checksum = req.get('X-Backup-Sha256');
  if ((!checksum && process.env.ALLOW_UNCHECKED_DB_RESTORE !== 'true')
    || (checksum && restore.digest(chunk) !== checksum.toLowerCase())) {
    return res.status(400).json({ error: 'A matching X-Backup-Sha256 header is required.' });
  }
  const userId = req.user.id;
  const { id } = restore.begin({ size: chunk.length, userId });
  try {
    await restore.append({ id, userId, offset: 0, checksum, chunk });
  } catch (error) {
    restore.cancel(id, userId);
    throw error;
  }
  restartAfterResponse(req, res, id);
}));

module.exports = router;
