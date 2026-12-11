'use strict';

// Execute inside the candidate image with an isolated network and writable /tmp.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const tls = require('node:tls');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

async function main() {
  assert.equal(process.versions.openssl, '3.5.10');
  assert.equal(process.versions.modules, '137');
  assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED, '0');
  const Database = require('better-sqlite3'), bcrypt = require('bcrypt');
  const db = new Database(':memory:');
  db.exec('CREATE TABLE fixture(value TEXT); INSERT INTO fixture VALUES (\'native-compatible\')');
  assert.equal(db.prepare('SELECT value FROM fixture').get().value, 'native-compatible');
  db.close();
  assert.ok(bcrypt.compareSync('synthetic-native-test', bcrypt.hashSync('synthetic-native-test', 4)));
  const key = crypto.randomBytes(32), iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update('synthetic confidential payload'), cipher.final()]);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(cipher.getAuthTag());
  assert.equal(Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(), 'synthetic confidential payload');
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  assert.ok(crypto.verify('sha256', encrypted, publicKey, crypto.sign('sha256', encrypted, privateKey)));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-tls-'));
  let server;
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
      '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost',
      '-keyout', path.join(dir, 'key.pem'), '-out', path.join(dir, 'cert.pem')], { stdio: 'ignore' });
    const cert = fs.readFileSync(path.join(dir, 'cert.pem'));
    server = tls.createServer({ key: fs.readFileSync(path.join(dir, 'key.pem')), cert, minVersion: 'TLSv1.2' }, socket => {
      socket.on('error', () => {});
      socket.end('verified-tls');
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    async function connect(options) {
      return new Promise((resolve, reject) => {
        const socket = tls.connect({ host: '127.0.0.1', port: server.address().port, servername: 'localhost', rejectUnauthorized: true, ...options });
        let text = '';
        socket.setTimeout(5000, () => socket.destroy(new Error('TLS timeout')));
        socket.on('error', reject);
        socket.on('data', data => { text += data; });
        socket.on('end', () => resolve({ text, authorized: socket.authorized }));
      });
    }
    assert.deepEqual(await connect({ ca: cert }), { text: 'verified-tls', authorized: true });
    await assert.rejects(connect({ ca: cert, servername: 'wrong.invalid' }), /Hostname\/IP does not match/);
    await assert.rejects(connect({}), /self-signed certificate/);
    console.log('PASS OpenSSL 3.5.10, native SQLite/bcrypt, AES-GCM/signatures, verified TLS and rejected invalid CA/hostname');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    assert.ok(path.resolve(dir).startsWith(path.resolve(os.tmpdir()) + path.sep + 'dd-tls-'));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
