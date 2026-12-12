// The popup's trend chart: average time per draft over a chosen range (1M, 3M, 6M, 1Y),
// with the user's target as a dashed line. Times are grouped by the user's local calendar.
// Uses gmtFormatTime from settings.js.

const GMT_CHART_RANGES = Object.freeze({
  '1m': { label: '1M', name: 'last month', unit: 'day', count: 30 },
  '3m': { label: '3M', name: 'last 3 months', unit: 'week', count: 13 },
  '6m': { label: '6M', name: 'last 6 months', unit: 'week', count: 26 },
  '1y': { label: '1Y', name: 'last year', unit: 'month', count: 12 },
});
const GMT_DEFAULT_CHART_RANGE = '3m';

/** Start (local midnight) of the day, week (Monday) or month containing `date`. */
function gmtStartOfPeriod(date, unit) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  if (unit === 'week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  if (unit === 'month') start.setDate(1);
  return start;
}

/** The period `steps` before `start` (negative steps go back). Uses calendar math, so DST is safe. */
function gmtShiftPeriod(start, unit, steps) {
  const shifted = new Date(start);
  if (unit === 'day') shifted.setDate(shifted.getDate() + steps);
  if (unit === 'week') shifted.setDate(shifted.getDate() + steps * 7);
  if (unit === 'month') shifted.setMonth(shifted.getMonth() + steps);
  return shifted;
}

/**
 * Groups sessions into the range's periods, oldest first, ending with the current one.
 * Each entry: { start: Date, average: seconds (null when nothing was timed), count }.
 */
function gmtTrendData(sessions, rangeKey, now = new Date()) {
  const { unit, count } = GMT_CHART_RANGES[rangeKey];
  const current = gmtStartOfPeriod(now, unit);
  const periods = [];
  for (let i = count - 1; i >= 0; i--) {
    periods.push({ start: gmtShiftPeriod(current, unit, -i), total: 0, count: 0 });
  }
  const firstStart = periods[0].start.getTime();

  for (const session of sessions) {
    const time = new Date(session.date).getTime();
    const seconds = Number(session.seconds);
    if (!Number.isFinite(time) || !Number.isFinite(seconds) || time < firstStart) continue;
    const period = periods.findLast((p) => p.start.getTime() <= time);
    period.total += seconds;
    period.count += 1;
  }

  return periods.map(({ start, total, count }) => ({ start, count, average: count ? total / count : null }));
}

/** How a period is named in the tooltip, table and axis. */
function gmtPeriodLabel(start, unit, { isCurrent = false, short = false } = {}) {
  if (isCurrent && !short) return { day: 'Today', week: 'This week', month: 'This month' }[unit];
  if (unit === 'month') {
    return start.toLocaleDateString(undefined, short ? { month: 'short' } : { month: 'long', year: 'numeric' });
  }
  const date = start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return unit === 'week' && !short ? `Week of ${date}` : date;
}

/**
 * Draws the chart for `rangeKey` into `container`: an SVG column chart, a hover/focus
 * tooltip and a table view with the same numbers.
 */
function gmtRenderTrendChart(container, sessions, rangeKey, targetSeconds) {
  const range = GMT_CHART_RANGES[rangeKey];
  const periods = gmtTrendData(sessions, rangeKey);
  const lastIndex = periods.length - 1;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const width = 268;
  const height = 124;
  const plot = { left: 30, right: width - 2, top: 16, bottom: 100 };
  const slot = (plot.right - plot.left) / periods.length;
  const barWidth = Math.min(14, slot - 2); // Leaves at least a 2px gap between columns

  // Y scale: from 0 to a whole number of minutes above both the tallest column and the target.
  const maxValue = Math.max(targetSeconds, ...periods.map((p) => p.average ?? 0));
  const yMax = Math.max(60, Math.ceil((maxValue * 1.1) / 60) * 60);
  const y = (seconds) => plot.bottom - (seconds / yMax) * (plot.bottom - plot.top);

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('class', 'chart-svg');
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', `Average time per draft, ${range.name}, by ${range.unit}`);

  const el = (name, attributes, parent = svg) => {
    const node = document.createElementNS(SVG_NS, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    parent.appendChild(node);
    return node;
  };
  const text = (content, attributes) => {
    const node = el('text', attributes);
    node.textContent = content;
    return node;
  };

  // Gridlines and y-axis ticks: 0 and the top of the scale.
  for (const value of [0, yMax]) {
    el('line', { x1: plot.left, x2: plot.right, y1: y(value), y2: y(value), class: 'chart-grid' });
    text(gmtFormatTime(value), { x: plot.left - 6, y: y(value) + 3, class: 'chart-tick', 'text-anchor': 'end' });
  }

  // Columns: rounded top (up to 4px), square at the baseline.
  const bars = el('g', {});
  periods.forEach((period, i) => {
    if (period.average === null) return;
    const x = plot.left + i * slot + (slot - barWidth) / 2;
    const top = y(period.average);
    const r = Math.min(4, plot.bottom - top, barWidth / 2);
    el(
      'path',
      {
        d: `M${x},${plot.bottom} V${top + r} Q${x},${top} ${x + r},${top} H${x + barWidth - r} Q${x + barWidth},${top} ${x + barWidth},${top + r} V${plot.bottom} Z`,
        class: 'chart-bar',
        'data-index': i,
      },
      bars
    );
  });

  // Target: dashed reference line over the columns. Its name and number are in the chart's key.
  el('line', { x1: plot.left, x2: plot.right, y1: y(targetSeconds), y2: y(targetSeconds), class: 'chart-target' });

  // Label only the most recent column that has data, on its cap.
  const labelIndex = periods.findLastIndex((p) => p.average !== null);
  if (labelIndex >= 0) {
    const cx = plot.left + labelIndex * slot + slot / 2;
    text(gmtFormatTime(periods[labelIndex].average), {
      x: Math.max(plot.left + 12, Math.min(cx, plot.right - 12)),
      y: Math.max(y(periods[labelIndex].average) - 5, 9),
      class: 'chart-value',
      'text-anchor': 'middle',
    });
  }

  // X labels: the first period and the current one.
  text(gmtPeriodLabel(periods[0].start, range.unit, { short: true }), {
    x: plot.left,
    y: plot.bottom + 14,
    class: 'chart-tick',
    'text-anchor': 'start',
  });
  text(gmtPeriodLabel(periods[lastIndex].start, range.unit, { isCurrent: true }), {
    x: plot.right,
    y: plot.bottom + 14,
    class: 'chart-tick',
    'text-anchor': 'end',
  });

  // Tooltip, shown on hover or keyboard focus of a column slot.
  const tooltip = document.createElement('div');
  tooltip.className = 'chart-tooltip hidden';
  const tooltipValue = document.createElement('strong');
  const tooltipLabel = document.createElement('span');
  tooltip.append(tooltipValue, tooltipLabel);

  const describe = (period, i) => {
    const when = gmtPeriodLabel(period.start, range.unit, { isCurrent: i === lastIndex });
    if (period.average === null) return { value: 'No drafts', label: when };
    const drafts = `${period.count} draft${period.count === 1 ? '' : 's'}`;
    return { value: `${gmtFormatTime(period.average)} average`, label: `${when} · ${drafts}` };
  };

  const show = (i, hit) => {
    const { value, label } = describe(periods[i], i);
    tooltipValue.textContent = value;
    tooltipLabel.textContent = label;
    tooltip.classList.remove('hidden');
    bars.querySelectorAll('.chart-bar').forEach((bar) => bar.classList.toggle('active', Number(bar.dataset.index) === i));
    // Centre above the column, kept inside the chart.
    const box = container.getBoundingClientRect();
    const hitBox = hit.getBoundingClientRect();
    const left = hitBox.left - box.left + hitBox.width / 2 - tooltip.offsetWidth / 2;
    tooltip.style.left = `${Math.max(0, Math.min(left, box.width - tooltip.offsetWidth))}px`;
  };
  const hide = () => {
    tooltip.classList.add('hidden');
    bars.querySelectorAll('.chart-bar.active').forEach((bar) => bar.classList.remove('active'));
  };

  // Hit targets: the whole column slot (bigger than the bar), reachable by keyboard too.
  const hits = el('g', {});
  periods.forEach((period, i) => {
    const hit = el(
      'rect',
      { x: plot.left + i * slot, y: plot.top, width: slot, height: plot.bottom - plot.top, class: 'chart-hit', tabindex: 0 },
      hits
    );
    const { value, label } = describe(period, i);
    hit.setAttribute('aria-label', `${label}: ${value}`);
    hit.addEventListener('pointerenter', () => show(i, hit));
    hit.addEventListener('focus', () => show(i, hit));
    hit.addEventListener('pointerleave', hide);
    hit.addEventListener('blur', hide);
  });

  // Table view: the same numbers without hovering, newest first.
  const details = document.createElement('details');
  details.className = 'chart-table';
  const summary = document.createElement('summary');
  summary.textContent = 'Show as table';
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const heading of [{ day: 'Day', week: 'Week', month: 'Month' }[range.unit], 'Average', 'Drafts']) {
    const th = document.createElement('th');
    th.textContent = heading;
    head.appendChild(th);
  }
  const body = table.createTBody();
  periods
    .map((period, i) => ({ period, i }))
    .reverse()
    .forEach(({ period, i }) => {
      const row = body.insertRow();
      row.insertCell().textContent = gmtPeriodLabel(period.start, range.unit, { isCurrent: i === lastIndex });
      row.insertCell().textContent = period.average === null ? '–' : gmtFormatTime(period.average);
      row.insertCell().textContent = String(period.count);
    });
  details.append(summary, table);
  details.open = Boolean(container.querySelector('.chart-table')?.open); // Stay open when switching ranges

  container.replaceChildren(svg, tooltip, details);
}
