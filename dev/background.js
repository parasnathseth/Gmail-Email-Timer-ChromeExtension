// Dev-only service worker: reloads the extension when dev/reload-server.mjs reports a change.
//
// It stays inactive unless BOTH are true:
// - the extension is loaded unpacked (installType "development"), and
// - dev/dev-config.json exists, which only `npm run dev` creates (it's gitignored and never packaged).
// So people who load the extension from the source code don't get the reloader.
// dev/package.mjs also leaves this file out of the Chrome Web Store zip entirely.

const DEV_SERVER_URL = 'ws://127.0.0.1:38479/'; // Must match PORT in dev/reload-server.mjs
const RETRY_AFTER_MS = 5000;
const MIN_RELOAD_INTERVAL_MS = 2000;

let socket = null;
let lastAttempt = 0;
let isDevInstall = null;
let connecting = null;

async function checkDevInstall() {
  if (isDevInstall === null) {
    // getSelf() needs no extra permission.
    isDevInstall = (await chrome.management.getSelf()).installType === 'development';
  }
  return isDevInstall;
}

async function readToken() {
  try {
    const response = await fetch(chrome.runtime.getURL('dev/dev-config.json'), { cache: 'no-store' });
    if (!response.ok) return null;
    const { token } = await response.json();
    return typeof token === 'string' && /^[0-9a-f]{64}$/.test(token) ? token : null;
  } catch {
    return null; // No config file: `npm run dev` isn't running
  }
}

const toHex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function hmac(token, text) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(token),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(text)));
}

async function handleMessage(data, token, nonce) {
  if (typeof data !== 'string' || data.length > 500) return;
  let message;
  try {
    message = JSON.parse(data);
  } catch {
    return;
  }
  if (
    message?.type !== 'version' ||
    typeof message.version !== 'string' ||
    !/^\d{1,16}$/.test(message.version) ||
    typeof message.proof !== 'string'
  ) {
    return;
  }

  // Only the real `npm run dev` server knows the secret, so only it can produce this proof.
  if (message.proof !== (await hmac(token, `server:${nonce}:${message.version}`))) {
    console.warn('[dev reload] Ignoring a message that did not come from `npm run dev`.');
    socket?.close();
    return;
  }

  const { gmtDevVersion, gmtDevLastReload = 0 } = await chrome.storage.local.get([
    'gmtDevVersion',
    'gmtDevLastReload',
  ]);
  if (gmtDevVersion === message.version) return;
  if (!gmtDevVersion) {
    // First time we've seen this server: remember where it's at, nothing to reload yet.
    await chrome.storage.local.set({ gmtDevVersion: message.version });
    return;
  }
  // Don't reload more than once every couple of seconds; the next keepalive message retries.
  if (Date.now() - gmtDevLastReload < MIN_RELOAD_INTERVAL_MS) return;

  await chrome.storage.local.set({ gmtDevVersion: message.version, gmtDevLastReload: Date.now() });
  console.log('[dev reload] Files changed, reloading extension.');
  chrome.runtime.reload();
}

// Returns whether the reloader is active (dev install and `npm run dev` running).
async function connect() {
  if (!(await checkDevInstall())) return false;
  if (socket) return true;

  const token = await readToken();
  if (!token) return false;
  if (Date.now() - lastAttempt < RETRY_AFTER_MS) return true; // Avoid spamming errors while it starts up
  lastAttempt = Date.now();

  const nonce = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const auth = await hmac(token, `client:${nonce}`);
  const ws = new WebSocket(`${DEV_SERVER_URL}?nonce=${nonce}&auth=${auth}`);
  socket = ws;
  ws.onmessage = (event) => handleMessage(event.data, token, nonce);
  ws.onclose = () => {
    if (socket === ws) socket = null;
  };
  return true;
}

function connectOnce() {
  connecting ??= connect().finally(() => {
    connecting = null;
  });
  return connecting;
}

// Gmail tabs ask whether the reloader is active, then ping every few seconds while it is
// (dev/content-reload.js). Each message wakes this worker and reconnects if needed.
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'gmt-dev-hello') {
    connectOnce().then(
      (enabled) => sendResponse({ enabled }),
      () => sendResponse({ enabled: false })
    );
    return true; // Responds asynchronously
  }
  if (message?.type === 'gmt-dev-ping') connectOnce();
});

connectOnce();
