(function (root) {
  const parse = (t) => new Date(t + ':00Z');
  const dayKey = d3.utcFormat('%Y-%m-%d');
  const fmt = d3.format(',');
  const ramp = d3.interpolateRgbBasis(['#14324a', '#185a7d', '#2a8fba', '#44bce3', '#3cf0b9', '#e6fff5']);
  const hourLabel = (h) => `${String(h).padStart(2, '0')}:00`;
  const counts = (v) => ({n: v.length, p: v.filter((e) => e.kind === 'prompt').length, c: v.filter((e) => e.kind === 'commit').length});
  const mondayIndex = (d) => (d.getUTCDay() + 6) % 7;

  function summarize(events) {
    const perDay = d3.rollup(events, (v) => v.length, (e) => e.time.slice(0, 10));
    const perHour = d3.rollup(events, (v) => v.length, (e) => +e.time.slice(11, 13));
    const busiestDay = d3.greatest(perDay, ([, n]) => n);
    const peakHour = d3.greatest(perHour, ([, n]) => n);
    return {
      prompts: events.filter((e) => e.kind === 'prompt').length,
      commits: events.filter((e) => e.kind === 'commit').length,
      activeDays: perDay.size,
      busiestDay: busiestDay && {date: busiestDay[0], count: busiestDay[1]},
      peakHour: peakHour && peakHour[0],
    };
  }

  function dayRange(allEvents) {
    const first = d3.utcDay.floor(parse(allEvents[0].time));
    const last = d3.utcDay.floor(parse(allEvents[allEvents.length - 1].time));
    return {first, last, days: d3.utcDay.range(first, d3.utcDay.offset(last, 1))};
  }

  function mount(el) {
    el.replaceChildren();
    const row = document.createElement('div'); row.className = 'row';
    const axis = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const scroll = document.createElement('div'); scroll.className = 'scroll';
    const legend = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true;
    row.append(axis, scroll, legend); el.append(row, tip);
    return {el, axis, scroll, legend, tip, scrolled: false};
  }

  function drawLegend(m, color, top, height, H) {
    const LG = 60;
    const lg = d3.select(m.legend).attr('width', LG).attr('height', H).attr('aria-hidden', 'true');
    lg.selectAll('*').remove();
    const grad = lg.append('defs').append('linearGradient').attr('id', 'heat-grad').attr('x1', 0).attr('x2', 0).attr('y1', 1).attr('y2', 0);
    d3.range(0, 1.01, 0.1).forEach((t) => grad.append('stop').attr('offset', t).attr('stop-color', ramp(t)));
    const ly = d3.scaleLog().domain(color.domain()).range([top + height, top]);
    lg.append('rect').attr('x', 10).attr('y', top).attr('width', 8).attr('height', height).attr('rx', 2).style('fill', 'url(#heat-grad)');
    const ticks = [1, 2, 5, 10, 20, 50, 100, 200, 500].filter((v) => v <= color.domain()[1]);
    lg.append('g').selectAll('text').data(height < 150 ? [ticks[0], ticks.at(-1)] : ticks).join('text')
      .attr('x', 24).attr('y', (v) => ly(v)).attr('dy', '0.32em').text((v) => v);
  }

  function showTip(m, e, lines) {
    m.tip.replaceChildren(...lines.map(([a, v]) => {
      const div = document.createElement('div');
      if (v) { const sp = document.createElement('span'); sp.textContent = a; div.append(sp, v); } else div.textContent = a;
      return div;
    }));
    m.tip.hidden = false;
    const [ex, ey] = d3.pointer(e, m.el), tw = m.tip.offsetWidth;
    m.tip.style.left = Math.max(0, Math.min(ex + 14, m.el.clientWidth - tw)) + 'px';
    m.tip.style.top = Math.max(0, ey - 60) + 'px';
  }

  function drawHours(m, allEvents, kind) {
    const {el} = m;
    const events = allEvents.filter((e) => kind === 'both' || e.kind === kind);
    const {first, days} = dayRange(allEvents);
    const cells = d3.rollup(events, counts, (e) => e.time.slice(0, 10), (e) => +e.time.slice(11, 13));
    const perDay = new Map([...cells].map(([d, hrs]) => [d, d3.sum([...hrs.values()], (x) => x.n)]));

    const AX = 40, LG = 60, top = 96, gap = 10, ch = 18, H = top + gap + 24 * ch + 22;
    const avail = Math.max(200, el.clientWidth - AX - LG);
    const cw = Math.max(3, avail / days.length), W = Math.ceil(cw * days.length);
    const x = (d) => d3.utcDay.count(first, d) * cw;
    const yb = d3.scaleLinear().domain([0, d3.max(perDay.values()) || 1]).nice(3).range([top, 4]);
    const y0 = top + gap, yh = (h) => y0 + h * ch;
    const maxCell = d3.max([...cells.values()].flatMap((h) => [...h.values()].map((v) => v.n))) || 1;
    const color = d3.scaleSequentialLog(ramp).domain([1, Math.max(2, maxCell)]);

    const ax = d3.select(m.axis).attr('width', AX).attr('height', H).attr('aria-hidden', 'true');
    ax.selectAll('*').remove();
    ax.append('g').selectAll('text').data(yb.ticks(3)).join('text').attr('x', AX - 6).attr('y', (v) => yb(v)).attr('dy', '0.32em').attr('text-anchor', 'end').text((v) => fmt(v));
    ax.append('g').selectAll('text').data(d3.range(0, 25, 3)).join('text').attr('x', AX - 6).attr('y', (h) => yh(h)).attr('dy', '0.32em').attr('text-anchor', 'end').text((h) => String(h).padStart(2, '0'));

    const svg = d3.select(m.scroll).selectAll('svg').data([0]).join('svg')
      .attr('width', W).attr('height', H).attr('role', 'img')
      .attr('aria-label', `Heatmap of ${kind === 'both' ? 'prompts and commits' : kind + 's'} by day and hour, with daily totals above`);
    svg.selectAll('*').remove();
    svg.append('g').selectAll('rect').data([...perDay]).join('rect')
      .attr('x', ([d]) => x(new Date(d + 'T00:00Z')) + (cw > 3 ? 0.5 : 0)).attr('width', Math.max(1, cw - (cw > 3 ? 1 : 0)))
      .attr('y', ([, n]) => yb(n)).attr('height', ([, n]) => top - yb(n)).style('fill', 'var(--bar)');
    const flat = [...cells].flatMap(([d, hrs]) => [...hrs].map(([h, v]) => ({d, h, ...v})));
    svg.append('g').selectAll('rect').data(flat).join('rect')
      .attr('x', (c) => x(new Date(c.d + 'T00:00Z'))).attr('width', cw).attr('y', (c) => yh(c.h)).attr('height', ch)
      .style('fill', (c) => color(c.n));
    const ticks = days.filter((d) => d.getUTCDate() === 1 && (cw * 30 > 44 || d.getUTCMonth() % 3 === 0));
    svg.append('g').selectAll('text').data(ticks).join('text').attr('x', (d) => x(d)).attr('y', H - 6)
      .attr('text-anchor', (d) => (x(d) < 20 ? 'start' : 'middle')).text((d) => d.getUTCMonth() === 0 ? d3.utcFormat('%Y')(d) : d3.utcFormat('%b')(d));

    drawLegend(m, color, y0, 24 * ch, H);

    const label = d3.utcFormat('%a %-d %b %Y');
    svg.append('rect').attr('width', W).attr('height', H - 22).style('fill', 'transparent')
      .on('pointermove', (e) => {
        const [px, py] = d3.pointer(e);
        const day = days[Math.min(days.length - 1, Math.max(0, Math.floor(px / cw)))], key = dayKey(day);
        const lines = [[label(day), '']];
        if (py >= y0) {
          const h = Math.min(23, Math.floor((py - y0) / ch)), v = cells.get(key)?.get(h);
          lines.push([`${hourLabel(h)}–${hourLabel(h + 1)}`, ''], ['Prompts ', fmt(v?.p ?? 0)], ['Commits ', fmt(v?.c ?? 0)]);
        } else {
          lines.push(['That day ', fmt(perDay.get(key) ?? 0)]);
        }
        showTip(m, e, lines);
      })
      .on('pointerleave', () => { m.tip.hidden = true; });

    if (!m.scrolled) { m.scroll.scrollLeft = W; m.scrolled = true; }
  }

  function calendar(allEvents, kind) {
    const events = allEvents.filter((e) => kind === 'both' || e.kind === kind);
    const {first, days} = dayRange(allEvents);
    const start = d3.utcMonday.floor(first);
    const perDay = d3.rollup(events, counts, (e) => e.time.slice(0, 10));
    const color = d3.scaleSequentialLog(ramp).domain([1, Math.max(2, d3.max([...perDay.values()], (v) => v.n) || 1)]);
    const cells = days.map((d) => ({d, key: dayKey(d), week: d3.utcMonday.count(start, d), row: mondayIndex(d), v: perDay.get(dayKey(d))}));
    return {cells, weeks: (cells.at(-1)?.week ?? 0) + 1, color};
  }

  function drawDays(m, allEvents, kind) {
    const {el} = m;
    const {cells, weeks, color} = calendar(allEvents, kind);
    const AX = 40, LG = 60, top = 22, gap = 3;
    const size = Math.max(10, Math.min(22, (Math.max(200, el.clientWidth - AX - LG)) / weeks - gap));
    const step = size + gap, W = Math.ceil(weeks * step), H = top + 7 * step + 4;

    const ax = d3.select(m.axis).attr('width', AX).attr('height', H).attr('aria-hidden', 'true');
    ax.selectAll('*').remove();
    ax.append('g').selectAll('text').data([[0, 'Mon'], [2, 'Wed'], [4, 'Fri'], [6, 'Sun']]).join('text')
      .attr('x', AX - 6).attr('y', ([r]) => top + r * step + size / 2).attr('dy', '0.32em').attr('text-anchor', 'end').text(([, t]) => t);

    const svg = d3.select(m.scroll).selectAll('svg').data([0]).join('svg')
      .attr('width', W).attr('height', H).attr('role', 'img')
      .attr('aria-label', `Calendar of ${kind === 'both' ? 'prompts and commits' : kind + 's'} per day, one column per week`);
    svg.selectAll('*').remove();
    svg.append('g').selectAll('rect').data(cells).join('rect')
      .attr('x', (c) => c.week * step).attr('y', (c) => top + c.row * step)
      .attr('width', size).attr('height', size).attr('rx', Math.min(3, size / 5))
      .style('fill', (c) => (c.v ? color(c.v.n) : 'var(--empty)'));
    const months = cells.filter((c) => c.d.getUTCDate() === 1);
    svg.append('g').selectAll('text').data(months).join('text')
      .attr('x', (c) => c.week * step).attr('y', top - 8)
      .text((c) => c.d.getUTCMonth() === 0 ? d3.utcFormat('%Y')(c.d) : d3.utcFormat('%b')(c.d));

    drawLegend(m, color, top, 7 * step - gap, H);

    const byPos = new Map(cells.map((c) => [`${c.week}:${c.row}`, c]));
    const label = d3.utcFormat('%a %-d %b %Y');
    svg.append('rect').attr('width', W).attr('height', H).style('fill', 'transparent')
      .on('pointermove', (e) => {
        const [px, py] = d3.pointer(e);
        const c = byPos.get(`${Math.floor(px / step)}:${Math.floor((py - top) / step)}`);
        if (!c) { m.tip.hidden = true; return; }
        showTip(m, e, [[label(c.d), ''], ['Prompts ', fmt(c.v?.p ?? 0)], ['Commits ', fmt(c.v?.c ?? 0)]]);
      })
      .on('pointerleave', () => { m.tip.hidden = true; });

    if (!m.scrolled) { m.scroll.scrollLeft = W; m.scrolled = true; }
  }

  function draw(m, allEvents, kind, view = 'hours') {
    m.tip.hidden = true;
    (view === 'days' ? drawDays : drawHours)(m, allEvents, kind);
  }

  root.ActivityChart = {summarize, mount, draw, calendar, hourLabel, ramp};
})(window);
