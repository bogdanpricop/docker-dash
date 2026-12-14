'use strict';

// Reverse Proxy Visibility — read files out of a container through the Docker
// API's getArchive (a tar stream), read-only, size-capped. This is the single
// channel the feature uses to look at config files, dynamic directories and
// acme.json on any host (socket / TCP / SSH tunnel) — no agent, no writes.

const tar = require('tar-stream');
const dockerService = require('./../docker');

const MAX_BYTES = 5 * 1024 * 1024; // hard cap per read (feature-spec: 5 MiB)
const TIMEOUT_MS = 5_000;

class SizeCapError extends Error {
  constructor() { super(`Archive exceeds the ${MAX_BYTES / 1024 / 1024} MiB read cap`); this.code = 'RP_SIZE_CAP'; }
}

/**
 * Fetch `containerPath` from a container and return its tar entries:
 * [{ name, mode, size, type, content: Buffer|null }]. Directory entries carry
 * content: null. Entries beyond the size cap abort the whole read — this
 * feature never processes partial sensitive files.
 *
 * Error messages never include file content.
 */
async function readArchiveEntries(hostId, containerId, containerPath, { maxBytes = MAX_BYTES, withContent = () => true } = {}) {
  const container = dockerService.getDocker(hostId).getContainer(containerId);
  // The timeout must also cover getArchive itself: a hung Docker API call
  // would otherwise never be bounded by the stream timer below.
  const archive = await Promise.race([
    container.getArchive({ path: containerPath }),
    new Promise((_, reject) => setTimeout(
      () => reject(new Error(`Reading ${containerPath} timed out after ${TIMEOUT_MS / 1000}s`)), TIMEOUT_MS,
    ).unref?.()),
  ]);

  return await new Promise((resolve, reject) => {
    const extract = tar.extract();
    const entries = [];
    let total = 0;
    let settled = false;
    const finish = (err, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) {
        try { archive.destroy(); } catch { /* already closed */ }
        reject(err);
      } else {
        resolve(result);
      }
    };
    const timer = setTimeout(() => finish(new Error(`Reading ${containerPath} timed out after ${TIMEOUT_MS / 1000}s`)), TIMEOUT_MS);

    extract.on('entry', (header, stream, next) => {
      const wantContent = header.type === 'file' && withContent(header);
      const chunks = [];
      stream.on('data', chunk => {
        total += chunk.length;
        if (total > maxBytes) { finish(new SizeCapError()); return; }
        if (wantContent) chunks.push(chunk);
      });
      stream.on('end', () => {
        entries.push({
          name: header.name,
          mode: header.mode,
          size: header.size,
          type: header.type,
          content: wantContent ? Buffer.concat(chunks) : null,
        });
        next();
      });
      stream.on('error', err => finish(err));
      stream.resume();
    });
    extract.on('finish', () => finish(null, entries));
    extract.on('error', err => finish(err));
    archive.on('error', err => finish(err));
    archive.pipe(extract);
  });
}

/**
 * Read one file: returns { content: Buffer, mode } or throws. The tar of a
 * single-file getArchive holds exactly that file as its first file entry.
 */
async function readContainerFile(hostId, containerId, containerPath, options = {}) {
  const entries = await readArchiveEntries(hostId, containerId, containerPath, options);
  const file = entries.find(entry => entry.type === 'file');
  if (!file) throw new Error(`${containerPath} is not a regular file`);
  return { content: file.content, mode: file.mode, size: file.size };
}

module.exports = { readArchiveEntries, readContainerFile, MAX_BYTES, SizeCapError };
