document.addEventListener('DOMContentLoaded', async () => {
  const loadingEl = document.getElementById('loading');
  const emptyStateEl = document.getElementById('empty-state');
  const contentEl = document.getElementById('analytics-content');

  document.querySelectorAll('.open-settings').forEach((button) => {
    button.addEventListener('click', () => chrome.runtime.openOptionsPage());
  });

  const [settings, { timerSessions: sessions }] = await Promise.all([
    gmtLoadSettings(),
    chrome.storage.local.get({ timerSessions: [] }),
  ]);

  renderSettingsSummary(settings);
  loadingEl.classList.add('hidden');

  if (sessions.length === 0) {
    emptyStateEl.classList.remove('hidden');
    return;
  }

  contentEl.classList.remove('hidden');
  renderStats(sessions, settings);

  function renderStats(sessions, settings) {
    const totalSeconds = sumSeconds(sessions);
    const averageSeconds = totalSeconds / sessions.length;

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const todaySeconds = sumSeconds(sessions.filter((s) => new Date(s.date) >= startOfToday));
    const weekSeconds = sumSeconds(sessions.filter((s) => new Date(s.date).getTime() >= sevenDaysAgo));

    document.getElementById('average-time').textContent = gmtFormatTime(averageSeconds);
    document.getElementById('today-time').textContent = formatDuration(todaySeconds);
    document.getElementById('week-time').textContent = formatDuration(weekSeconds);
    document.getElementById('total-time').textContent = formatDuration(totalSeconds);

    // Compare the average with the user's target.
    const targetSeconds = settings.targetMinutes * 60;
    const difference = Math.round(averageSeconds) - Math.round(targetSeconds);
    const comparisonEl = document.getElementById('target-comparison');
    if (difference > 0) {
      comparisonEl.textContent = `${gmtFormatTime(difference)} over your ${gmtFormatTime(targetSeconds)} target`;
      comparisonEl.classList.add('bad');
    } else {
      comparisonEl.textContent =
        difference === 0
          ? `Right on your ${gmtFormatTime(targetSeconds)} target`
          : `${gmtFormatTime(-difference)} under your ${gmtFormatTime(targetSeconds)} target`;
      comparisonEl.classList.add('good');
    }
  }

  function renderSettingsSummary(settings) {
    const target = `Target ${gmtFormatTime(settings.targetMinutes * 60)}`;
    const behaviour = {
      roast: `roasts every ${gmtFormatTime(settings.repeatMinutes * 60)}`,
      highlight: 'timer turns red',
      nothing: 'no alerts',
    }[settings.overTimeAction];
    document.getElementById('settings-summary').textContent = `${target} · ${behaviour}`;
  }

  function sumSeconds(list) {
    return list.reduce((total, session) => total + (Number(session.seconds) || 0), 0);
  }

  /** Formats a total like "45s", "12m 40s" or "2h 5m". */
  function formatDuration(totalSeconds) {
    const seconds = Math.round(totalSeconds);
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
    return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  }
});
