const $ = (id) => document.getElementById(id);
const fmt = d3.format(',');
const pct = d3.format('.0%');
const PROMPT_COLOR = '#5fc4b0', COMMIT_COLOR = '#cfe0a0';

function tile(id, value, note) {
  const el = $(id);
  el.replaceChildren(value);
  if (note) {
    const small = document.createElement('small');
    small.textContent = note;
    el.append(small);
  }
}

function barChart(el, rows, series, label) {
  const W = el.clientWidth, H = 220, top = 20, bottom = 24;
  const x = d3.scaleBand().domain(rows.map((r) => r.key)).range([0, W]).padding(0.2);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => d3.sum(series, (s) => r[s.key])) || 1]).range([H - bottom, top]);
  const svg = d3.select(el).selectAll('svg').data([0]).join('svg').attr('width', W).attr('height', H);
  svg.selectAll('*').remove();
  for (const r of rows) {
    let base = 0;
    for (const s of series) {
      const v = r[s.key];
      if (!v) continue;
      svg.append('rect').attr('x', x(r.key)).attr('width', x.bandwidth())
        .attr('y', y(base + v)).attr('height', y(base) - y(base + v)).attr('rx', 2).style('fill', s.color);
      base += v;
    }
    if (x.bandwidth() >= 26 && base) {
      svg.append('text').attr('class', 'bar-value').attr('x', x(r.key) + x.bandwidth() / 2).attr('y', y(base) - 6)
        .attr('text-anchor', 'middle').text(fmt(base));
    }
  }
  const every = Math.ceil(rows.length / Math.max(1, Math.floor(W / 44)));
  svg.append('g').selectAll('text').data(rows.filter((_, i) => i % every === 0)).join('text')
    .attr('x', (r) => x(r.key) + x.bandwidth() / 2).attr('y', H - 6).attr('text-anchor', 'middle').text((r) => label(r));
  svg.attr('role', 'img').attr('aria-label', rows.map((r) => `${label(r)}: ${fmt(d3.sum(series, (s) => r[s.key]))}`).join(', '));
}

function render(stats) {
  const r = stats.rhythm;
  $('rhythm-label').textContent = r.label;
  $('rhythm-line').textContent = `${pct(r.night)} of your ${stats.basisLabel} come between 22:00 and 05:00, ${pct(r.early)} before 09:00, and ${pct(r.weekend)} at the weekend.`;

  const days = (n) => `${fmt(n)} ${n === 1 ? 'day' : 'days'}`;
  tile('s-current', days(stats.streaks.current), 'ending on your last active day');
  tile('s-longest', days(stats.streaks.longest), 'in a row');
  tile('s-active', fmt(stats.activeDays), `of ${fmt(stats.spanDays)} days (${pct(stats.activeDays / stats.spanDays)})`);
  tile('s-perday', fmt(Math.round(stats.perActiveDay.mean)), `${stats.basisLabel} on average, median ${fmt(stats.perActiveDay.median)}`);
  $('tile-sessions').hidden = !stats.sessions;
  if (stats.sessions) {
    tile('s-sessions', fmt(stats.sessions.count), `usually ${Math.round(stats.sessions.medianMinutes)} min and ${fmt(stats.sessions.medianCount)} ${stats.basisLabel}`);
  }
  tile('s-day', `${stats.typicalDay.first}–${stats.typicalDay.last}`, `first to last ${stats.basisLabel.replace(/s$/, '')}`);

  $('basis-note').textContent = stats.sessions
    ? `Streaks, active days and sessions count ${stats.basisLabel}. A session ends after ${ActivityStats.SESSION_GAP_MIN} minutes without one.`
    : `This map came from a shared link, which keeps whole hours only, so session lengths are left out and times are rounded to the hour.`;

  const hasCommits = stats.months.some(([, v]) => v.commits);
  $('months-legend').hidden = !hasCommits;
  const monthRows = stats.months.map(([key, v]) => ({key, ...v}));
  const monthLabel = (row) => {
    const d = new Date(row.key + '-01T00:00Z');
    return d.getUTCMonth() === 0 || row === monthRows[0] ? d3.utcFormat("%b '%y")(d) : d3.utcFormat('%b')(d);
  };
  const series = [{key: 'prompts', color: PROMPT_COLOR}, ...(hasCommits ? [{key: 'commits', color: COMMIT_COLOR}] : [])];
  barChart($('months'), monthRows, series, monthLabel);
  barChart($('weekdays'), stats.weekdays.map((w) => ({key: w.name, prompts: w.count})), [{key: 'prompts', color: PROMPT_COLOR}], (row) => row.key);
}

async function loadEvents() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.get('d')) {
    for (const link of document.querySelectorAll('.map-link')) link.href = './' + location.hash;
    return {events: await ActivityLink.decode(params.get('d')), precise: false};
  }
  const sources = ActivitySession.load();
  const events = [...sources.values()].flatMap((s) => s.events);
  return events.length ? {events, precise: !sources.has(ActivitySession.SHARED)} : null;
}

(async () => {
  let loaded = null;
  try { loaded = await loadEvents(); } catch { }
  if (!loaded) { $('empty').hidden = false; return; }
  $('page').hidden = false;
  const stats = ActivityStats.compute(loaded.events, {precise: loaded.precise});
  render(stats);
  let lastWidth = $('months').clientWidth;
  new ResizeObserver(() => {
    if ($('months').clientWidth === lastWidth) return;
    lastWidth = $('months').clientWidth;
    render(stats);
  }).observe($('months'));
})();
