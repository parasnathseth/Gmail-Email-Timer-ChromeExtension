// User settings, shared by the Gmail content script, the popup and the settings page.
// Stored in chrome.storage.sync so they follow the user across their Chrome browsers.

const GMT_DEFAULT_SETTINGS = Object.freeze({
  targetMinutes: 3, // How long an email "should" take; roasts start here
  repeatMinutes: 2, // How often a new roast appears after the target
  overTimeAction: 'roast', // 'roast' | 'highlight' (timer turns red, no roasts) | 'nothing'
  showTarget: true, // Show the target next to the timer, e.g. "1:23 / 3:00"
});

const GMT_OVER_TIME_ACTIONS = ['roast', 'highlight', 'nothing'];
const GMT_MINUTES_LIMITS = Object.freeze({ min: 0.5, max: 60 });

function gmtClampMinutes(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  // Round to the nearest 0.5 minute (30 seconds), within limits
  const rounded = Math.round(number * 2) / 2;
  return Math.min(GMT_MINUTES_LIMITS.max, Math.max(GMT_MINUTES_LIMITS.min, rounded));
}

/** Returns a complete, valid settings object from whatever was stored. */
function gmtNormalizeSettings(raw = {}) {
  return {
    targetMinutes: gmtClampMinutes(raw.targetMinutes, GMT_DEFAULT_SETTINGS.targetMinutes),
    repeatMinutes: gmtClampMinutes(raw.repeatMinutes, GMT_DEFAULT_SETTINGS.repeatMinutes),
    overTimeAction: GMT_OVER_TIME_ACTIONS.includes(raw.overTimeAction)
      ? raw.overTimeAction
      : GMT_DEFAULT_SETTINGS.overTimeAction,
    showTarget: typeof raw.showTarget === 'boolean' ? raw.showTarget : GMT_DEFAULT_SETTINGS.showTarget,
  };
}

async function gmtLoadSettings() {
  return gmtNormalizeSettings(await chrome.storage.sync.get(GMT_DEFAULT_SETTINGS));
}

async function gmtSaveSettings(settings) {
  const normalized = gmtNormalizeSettings(settings);
  await chrome.storage.sync.set(normalized);
  return normalized;
}

/** Formats seconds as m:ss, e.g. 90 -> "1:30". */
function gmtFormatTime(totalSeconds) {
  const rounded = Math.round(totalSeconds);
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}
