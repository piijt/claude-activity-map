(function (root) {
  const parse = (t) => new Date(t + ':00Z');
  const fmt = d3.format(',');
  const ramp = d3.interpolateRgbBasis(['#0f2a3d', '#17506a', '#24808f', '#4fb3a6', '#cfe0a0', '#fff3cf']);
  const hourLabel = (h) => `${String(h).padStart(2, '0')}:00`;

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

  function draw(m, allEvents, kind) {
    const {el} = m;
    const events = allEvents.filter((e) => kind === 'both' || e.kind === kind);
    const first = d3.utcDay.floor(parse(allEvents[0].time)), last = d3.utcDay.floor(parse(allEvents[allEvents.length - 1].time));
    const days = d3.utcDay.range(first, d3.utcDay.offset(last, 1));
    const cells = d3.rollup(events, (v) => ({n: v.length, p: v.filter((e) => e.kind === 'prompt').length, c: v.filter((e) => e.kind === 'commit').length}), (e) => e.time.slice(0, 10), (e) => +e.time.slice(11, 13));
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

    const lg = d3.select(m.legend).attr('width', LG).attr('height', H).attr('aria-hidden', 'true');
    lg.selectAll('*').remove();
    const grad = lg.append('defs').append('linearGradient').attr('id', 'heat-grad').attr('x1', 0).attr('x2', 0).attr('y1', 1).attr('y2', 0);
    d3.range(0, 1.01, 0.1).forEach((t) => grad.append('stop').attr('offset', t).attr('stop-color', ramp(t)));
    const ly = d3.scaleLog().domain(color.domain()).range([yh(24), y0]);
    lg.append('rect').attr('x', 10).attr('y', y0).attr('width', 8).attr('height', 24 * ch).attr('rx', 2).style('fill', 'url(#heat-grad)');
    lg.append('g').selectAll('text').data([1, 2, 5, 10, 20, 40, 80, 160].filter((v) => v <= color.domain()[1])).join('text')
      .attr('x', 24).attr('y', (v) => ly(v)).attr('dy', '0.32em').text((v) => v);
    lg.append('text').attr('transform', `translate(${LG - 4},${y0 + 12 * ch}) rotate(90)`).attr('text-anchor', 'middle').text('per hour');

    const label = d3.utcFormat('%a %-d %b %Y');
    svg.append('rect').attr('width', W).attr('height', H - 22).style('fill', 'transparent')
      .on('pointermove', (e) => {
        const [px, py] = d3.pointer(e);
        const day = days[Math.min(days.length - 1, Math.max(0, Math.floor(px / cw)))], key = d3.utcFormat('%Y-%m-%d')(day);
        const lines = [[label(day), '']];
        if (py >= y0) {
          const h = Math.min(23, Math.floor((py - y0) / ch)), v = cells.get(key)?.get(h);
          lines.push([`${hourLabel(h)}–${hourLabel(h + 1)}`, ''], ['Prompts ', fmt(v?.p ?? 0)], ['Commits ', fmt(v?.c ?? 0)]);
        } else {
          lines.push(['That day ', fmt(perDay.get(key) ?? 0)]);
        }
        m.tip.replaceChildren(...lines.map(([a, v]) => {
          const div = document.createElement('div');
          if (v) { const sp = document.createElement('span'); sp.textContent = a; div.append(sp, v); } else div.textContent = a;
          return div;
        }));
        m.tip.hidden = false;
        const [ex, ey] = d3.pointer(e, el), tw = m.tip.offsetWidth;
        m.tip.style.left = Math.max(0, Math.min(ex + 14, el.clientWidth - tw)) + 'px';
        m.tip.style.top = Math.max(0, ey - 60) + 'px';
      })
      .on('pointerleave', () => { m.tip.hidden = true; });

    if (!m.scrolled) { m.scroll.scrollLeft = W; m.scrolled = true; }
  }

  root.ActivityChart = {summarize, mount, draw, hourLabel, ramp};
})(window);
