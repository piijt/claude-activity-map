const {parseFile, wallClock} = window.ActivityParse;
const {summarize, mount, draw, hourLabel, ramp} = window.ActivityChart;

const sources = new Map();
let kind = 'both';
let chart = null;
let events = [];

const $ = (id) => document.getElementById(id);
const fmt = d3.format(',');

function showError(message) {
  $('error').textContent = message;
  $('error').hidden = !message;
}

async function addFiles(files) {
  showError('');
  for (const file of files) {
    try {
      const {source, events: found} = await parseFile(file.name, () => file.text(), () => JSZip.loadAsync(file));
      if (!found.length) throw new Error('It holds no messages or commits.');
      sources.set(file.name, {source, events: found});
    } catch (err) {
      showError(`Couldn't read ${file.name}: ${err.message}`);
    }
  }
  render();
}

function sampleEvents() {
  let seed = 7;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const out = [];
  const end = new Date(); end.setHours(0, 0, 0, 0);
  for (let d = 150; d >= 0; d--) {
    const day = new Date(end); day.setDate(end.getDate() - d);
    const weekend = day.getDay() === 0 || day.getDay() === 6;
    if (rand() < (weekend ? 0.55 : 0.08)) continue;
    const ramp = 0.4 + (150 - d) / 150;
    const sessions = Math.round((weekend ? 1 : 3) * ramp + rand() * 2);
    for (let s = 0; s < sessions; s++) {
      const start = (weekend ? 10 : 8) + rand() * (rand() < 0.2 ? 15 : 10);
      const n = Math.round(4 + rand() * 25 * ramp);
      for (let i = 0; i < n; i++) {
        const t = new Date(day.getTime() + (start + i * (0.05 + rand() * 0.15)) * 3.6e6);
        out.push({time: wallClock(t), kind: 'prompt'});
        if (rand() < 0.18) out.push({time: wallClock(new Date(t.getTime() + 6e5)), kind: 'commit'});
      }
    }
  }
  return out;
}

function renderChips() {
  $('chips').replaceChildren(...[...sources].map(([name, {source, events: found}]) => {
    const li = document.createElement('li');
    const count = document.createElement('span');
    count.textContent = `${source} · ${fmt(found.length)}`;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Remove ${name}`);
    remove.addEventListener('click', () => { sources.delete(name); render(); });
    li.append(name, count, remove);
    return li;
  }));
}

function renderStats() {
  const s = summarize(events);
  const dayLabel = d3.timeFormat('%-d %b %Y');
  $('s-prompts').textContent = fmt(s.prompts);
  $('s-commits').textContent = fmt(s.commits);
  $('s-days').textContent = fmt(s.activeDays);
  $('s-peak').textContent = s.peakHour == null ? '—' : `${hourLabel(s.peakHour)}–${hourLabel(s.peakHour + 1)}`;
  const busiest = $('s-busiest');
  busiest.replaceChildren();
  if (s.busiestDay) {
    const note = document.createElement('small');
    note.textContent = dayLabel(new Date(s.busiestDay.date + 'T12:00'));
    busiest.append(fmt(s.busiestDay.count), note);
  } else busiest.textContent = '—';
  const span = d3.timeFormat('%b %Y');
  const from = span(new Date(events[0].time)), to = span(new Date(events[events.length - 1].time));
  $('range').textContent = `· ${from === to ? from : `${from} – ${to}`}`;
}

function render() {
  renderChips();
  events = [...sources.values()].flatMap((s) => s.events).sort((a, b) => d3.ascending(a.time, b.time));
  $('result').hidden = !events.length;
  document.body.classList.toggle('has-data', events.length > 0);
  if (!events.length) return;
  const hasCommits = events.some((e) => e.kind === 'commit');
  document.querySelector('.toggle').hidden = !hasCommits;
  if (!hasCommits) kind = 'both';
  renderStats();
  chart ??= mount($('heatmap'));
  chart.scrolled = false;
  draw(chart, events, kind);
}

for (const b of document.querySelectorAll('.toggle button')) {
  b.addEventListener('click', () => {
    kind = b.dataset.kind;
    for (const o of document.querySelectorAll('.toggle button')) o.setAttribute('aria-pressed', String(o === b));
    draw(chart, events, kind);
  });
}

const drop = $('drop');
for (const type of ['dragenter', 'dragover']) {
  window.addEventListener(type, (e) => { e.preventDefault(); drop.classList.add('over'); });
}
for (const type of ['dragleave', 'drop']) {
  window.addEventListener(type, (e) => {
    e.preventDefault();
    if (type === 'dragleave' && e.relatedTarget) return;
    drop.classList.remove('over');
  });
}
window.addEventListener('drop', (e) => addFiles([...e.dataTransfer.files]));
$('files').addEventListener('change', (e) => { addFiles([...e.target.files]); e.target.value = ''; });
$('sample').addEventListener('click', () => {
  sources.set('sample data', {source: 'made up', events: sampleEvents()});
  render();
});

let lastWidth = 0;
new ResizeObserver(() => {
  const w = $('heatmap').clientWidth;
  if (!chart || !events.length || w === lastWidth) return;
  lastWidth = w;
  draw(chart, events, kind);
}).observe($('heatmap'));

const historyHelp = {
  mac: {path: '~/.claude/history.jsonl', tip: 'Click choose a file, press ⌘⇧G, paste the path and press Enter.'},
  windows: {path: '%USERPROFILE%\\.claude\\history.jsonl', tip: 'Click choose a file, paste the path into the File name box and press Enter.'},
  linux: {path: '~/.claude/history.jsonl', tip: 'Click choose a file, press Ctrl+L, paste the path and press Enter.'},
};

function detectOs() {
  const platform = (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent).toLowerCase();
  if (platform.includes('mac')) return 'mac';
  if (platform.includes('win')) return 'windows';
  if (platform.includes('linux') || platform.includes('x11')) return 'linux';
  return 'mac';
}

function showOs(os) {
  document.body.dataset.os = os;
  $('history-path').textContent = historyHelp[os].path;
  $('history-tip').textContent = `${historyHelp[os].tip} Bare commands such as /clear are left out.`;
}

showOs(detectOs());

function drawPreview() {
  const cells = d3.rollup(sampleEvents(), (v) => v.length, (e) => e.time.slice(0, 10), (e) => +e.time.slice(11, 13));
  const keys = [...cells.keys()].sort();
  const days = d3.utcDay.range(new Date(keys[0] + 'T00:00Z'), d3.utcDay.offset(new Date(keys.at(-1) + 'T00:00Z'), 1)).map(d3.utcFormat('%Y-%m-%d'));
  const color = d3.scaleSequentialLog(ramp).domain([1, d3.max([...cells.values()].flatMap((h) => [...h.values()]))]);
  const svg = d3.select('#preview-chart').append('svg')
    .attr('viewBox', `0 0 ${days.length} 24`).attr('preserveAspectRatio', 'none');
  svg.selectAll('g').data(days).join('g')
    .attr('class', 'col')
    .style('animation-delay', (_, i) => `${(i / days.length) * 1.6}s`)
    .selectAll('rect').data((d, i) => [...(cells.get(d) ?? [])].map(([h, n]) => ({x: i, h, n})))
    .join('rect')
    .attr('x', (c) => c.x).attr('y', (c) => c.h).attr('width', 1.02).attr('height', 1.02)
    .attr('fill', (c) => color(c.n));
}

drawPreview();

if (new URLSearchParams(location.search).has('sample')) $('sample').click();
