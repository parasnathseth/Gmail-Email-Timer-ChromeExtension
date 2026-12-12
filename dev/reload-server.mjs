// Dev-only: watches the extension's files and tells the unpacked extension to reload.
// Run with `npm run dev` (or `node dev/reload-server.mjs`). No dependencies.
//
// How it fits together:
// - On start, this writes a random secret to dev/dev-config.json (gitignored, never packaged).
//   The extension's dev code (dev/background.js) does nothing unless that file exists.
// - The extension connects over a WebSocket and proves it knows the secret; every message
//   this server sends carries a proof too, so a different program on this port can't fake one.
// - The server sends a "version" (changed on every file save). When the extension sees a new
//   version it calls chrome.runtime.reload(), and Gmail tabs refresh (dev/content-reload.js).

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 38479; // Must match DEV_SERVER_URL in dev/background.js
const HOST = '127.0.0.1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_PATH = path.join(ROOT, 'dev', 'dev-config.json');
const KEEPALIVE_MS = 20_000; // Keeps the extension's service worker awake (Chrome 116+)
const DEBOUNCE_MS = 300;
const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);

// Changes to these don't affect the running extension.
const IGNORED_DIRS = ['.git', 'dist', 'node_modules', 'screenshots'];
const IGNORED_FILES = ['dev/reload-server.mjs', 'dev/package.mjs', 'dev/dev-config.json', 'package.json'];

const token = crypto.randomBytes(32).toString('hex');
let version = String(Date.now());
const clients = new Map(); // socket -> nonce

const hmac = (text) => crypto.createHmac('sha256', token).update(text).digest('hex');
const printable = (text) => text.replace(/[\x00-\x1f\x7f-\x9f]/g, '?');

function safeEqual(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function encodeTextFrame(text) {
  const payload = Buffer.from(text);
  if (payload.length >= 126) throw new Error('Message too long'); // Our messages are ~150 bytes
  return Buffer.concat([Buffer.from([0x81, payload.length]), payload]);
}

function send(socket, nonce) {
  if (socket.destroyed || !socket.writable) {
    clients.delete(socket);
    return;
  }
  const proof = hmac(`server:${nonce}:${version}`);
  socket.write(encodeTextFrame(JSON.stringify({ type: 'version', version, proof })));
}

function broadcast() {
  for (const [socket, nonce] of clients) send(socket, nonce);
}

function reject(socket, status) {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

// Plain HTTP requests get nothing, so web pages can't learn anything from this server.
const server = http.createServer((_req, res) => {
  res.writeHead(404);
  res.end();
});

server.on('upgrade', (req, socket) => {
  socket.on('error', () => clients.delete(socket));

  const origin = req.headers.origin || '';
  const url = new URL(req.url, `http://${HOST}`);
  const nonce = url.searchParams.get('nonce') || '';
  const auth = url.searchParams.get('auth') || '';
  const key = req.headers['sec-websocket-key'];

  if (
    !ALLOWED_HOSTS.has(req.headers.host) ||
    (req.headers.upgrade || '').toLowerCase() !== 'websocket' ||
    !key ||
    !origin.startsWith('chrome-extension://') ||
    url.pathname !== '/' ||
    !/^[0-9a-f]{32}$/.test(nonce) ||
    !safeEqual(auth, hmac(`client:${nonce}`))
  ) {
    reject(socket, '403 Forbidden');
    return;
  }

  const accept = crypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );

  clients.set(socket, nonce);
  console.log(`Extension connected (${clients.size} connection${clients.size === 1 ? '' : 's'}).`);
  socket.on('close', () => clients.delete(socket));
  socket.on('end', () => clients.delete(socket));
  socket.on('data', (buf) => {
    // Opcode 0x8 = close frame: reply with a close frame and hang up. Other client messages are ignored.
    if ((buf[0] & 0x0f) === 0x8) {
      clients.delete(socket);
      socket.end(Buffer.from([0x88, 0x00]));
    }
  });

  send(socket, nonce);
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Is another \`npm run dev\` running?`);
  } else {
    console.error('Dev reload server error:', error.message);
  }
  cleanUpAndExit(1);
});

let debounceTimer = null;
const watcher = fs.watch(ROOT, { recursive: true }, (_event, filename) => {
  if (!filename) return;
  const rel = filename.split(path.sep).join('/');
  if (IGNORED_DIRS.some((dir) => rel === dir || rel.startsWith(`${dir}/`))) return;
  if (IGNORED_FILES.includes(rel) || rel.endsWith('.md') || rel.endsWith('.DS_Store')) return;

  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    version = String(Date.now());
    console.log(`${new Date().toLocaleTimeString()}  ${printable(rel)} changed, reloading extension.`);
    broadcast();
  }, DEBOUNCE_MS);
});
watcher.on('error', (error) => {
  console.error('File watcher error:', error.message);
  cleanUpAndExit(1);
});

// The extension only runs its dev code while this file exists, so remove it on the way out.
// Only remove it if this process wrote it (not when another server already holds the port).
let wroteConfig = false;
function cleanUpAndExit(code) {
  if (wroteConfig) fs.rmSync(CONFIG_PATH, { force: true });
  process.exit(code);
}
process.on('SIGINT', () => cleanUpAndExit(0));
process.on('SIGTERM', () => cleanUpAndExit(0));
process.on('SIGHUP', () => cleanUpAndExit(0));

setInterval(broadcast, KEEPALIVE_MS);

server.listen(PORT, HOST, () => {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify({ token }) + '\n', { mode: 0o600 });
  wroteConfig = true;
  console.log(`Watching ${ROOT}`);
  console.log(`Dev reload server on ws://${HOST}:${PORT}. Save a file to reload the extension and Gmail.`);
  console.log('Switch to (or refresh) your Gmail tab once so the extension connects. Press Ctrl+C to stop.');
});
