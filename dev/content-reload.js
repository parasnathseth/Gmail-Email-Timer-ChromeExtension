// Dev-only content script: refreshes Gmail after the unpacked extension reloads, so the new
// content scripts and styles are injected. Does nothing unless dev/background.js says the
// reloader is active (unpacked install with `npm run dev` running). Left out of the store zip.
(() => {
  const PING_MS = 2000;
  const DRAFT_SELECTOR = '.aoI'; // Same as COMPOSE_WINDOW_SELECTOR in content.js
  let pingTimer = null;

  const hasOpenDraft = () => document.querySelector(DRAFT_SELECTOR) !== null;

  // After chrome.runtime.reload(), this old copy of the script loses its connection to the extension.
  function onExtensionReloaded() {
    clearInterval(pingTimer);
    document.removeEventListener('visibilitychange', checkEnabled);
    if (!hasOpenDraft()) {
      location.reload();
      return;
    }
    // Don't throw away a draft that's being written: refresh once every draft is closed.
    console.info('[dev reload] Extension reloaded. Gmail will refresh when you close your open drafts.');
    const waitTimer = setInterval(() => {
      if (!hasOpenDraft()) {
        clearInterval(waitTimer);
        location.reload();
      }
    }, PING_MS);
  }

  function ping() {
    if (!chrome.runtime?.id) {
      onExtensionReloaded();
      return;
    }
    // Wakes the dev background worker so it reconnects to the reload server.
    chrome.runtime.sendMessage({ type: 'gmt-dev-ping' }).catch(() => {});
  }

  // Asks once on load and again whenever the tab comes back into view
  // (e.g. after starting `npm run dev` and switching back to Chrome).
  async function checkEnabled() {
    if (pingTimer || document.visibilityState !== 'visible' || !chrome.runtime?.id) return;
    try {
      const response = await chrome.runtime.sendMessage({ type: 'gmt-dev-hello' });
      if (response?.enabled && !pingTimer) pingTimer = setInterval(ping, PING_MS);
    } catch {
      // Extension context gone or background not ready; try again next time the tab is shown.
    }
  }

  checkEnabled();
  document.addEventListener('visibilitychange', checkEnabled);
})();
