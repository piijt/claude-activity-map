(function (root) {
  const SITE = 'https://piijt.github.io/claude-activity-map/';
  const fmt = d3.format(',');
  const font = (size, weight = 400, family = '"Fira Sans", system-ui, -apple-system, "Segoe UI", sans-serif') => `${weight} ${size}px ${family}`;
  const DISPLAY = 'Unbounded, "Fira Sans", system-ui, sans-serif', MONO = '"Fira Code", ui-monospace, Menlo, monospace';

  function shareText(stats) {
    return `I've sent Claude ${fmt(stats.prompts)} messages over ${fmt(stats.activeDays)} days. This is when.`;
  }

  function shareLinks(stats, url) {
    const text = shareText(stats);
    const enc = encodeURIComponent;
    return {
      x: `https://x.com/intent/post?text=${enc(text)}&url=${enc(url)}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`,
      bluesky: `https://bsky.app/intent/compose?text=${enc(`${text} ${url}`)}`,
      reddit: `https://www.reddit.com/submit?url=${enc(url)}&title=${enc(text)}`,
    };
  }

  function drawHoursInto(ctx, events, kind, box) {
    const shown = events.filter((e) => kind === 'both' || e.kind === kind);
    const days = d3.utcDay.range(new Date(events[0].time.slice(0, 10) + 'T00:00Z'), d3.utcDay.offset(new Date(events.at(-1).time.slice(0, 10) + 'T00:00Z'), 1));
    const index = new Map(days.map((d, i) => [d3.utcFormat('%Y-%m-%d')(d), i]));
    const cells = d3.rollup(shown, (v) => v.length, (e) => e.time.slice(0, 10), (e) => +e.time.slice(11, 13));
    const color = d3.scaleSequentialLog(ActivityChart.ramp).domain([1, Math.max(2, d3.max([...cells.values()].flatMap((h) => [...h.values()])) || 1)]);
    const cw = box.w / days.length, ch = box.h / 24;
    for (const [d, hours] of cells) {
      for (const [h, n] of hours) {
        ctx.fillStyle = color(n);
        ctx.fillRect(box.x + index.get(d) * cw, box.y + h * ch, Math.max(1, cw + 0.3), ch + 0.3);
      }
    }
  }

  function drawDaysInto(ctx, events, kind, box) {
    const {cells, weeks, color} = ActivityChart.calendar(events, kind);
    const gap = 3, size = Math.max(2, Math.min((box.w + gap) / weeks, (box.h + gap) / 7) - gap), step = size + gap;
    const x0 = box.x + (box.w - (weeks * step - gap)) / 2;
    for (const c of cells) {
      ctx.fillStyle = c.v ? color(c.v.n) : '#161a24';
      ctx.fillRect(x0 + c.week * step, box.y + c.row * step, size, size);
    }
  }

  function renderImage(events, kind, view, stats, rangeText) {
    const W = 1200, H = 630, pad = 56;
    const canvas = document.createElement('canvas');
    canvas.width = W * 2; canvas.height = H * 2;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    ctx.fillStyle = '#0b0b10';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#ecedf3';
    ctx.font = font(42, 800, DISPLAY);
    ctx.fillText('When I talk to Claude', pad, pad + 40);
    ctx.fillStyle = '#b4b7c6';
    ctx.font = font(22);
    const peak = stats.peakHour == null ? '' : `, busiest around ${ActivityChart.hourLabel(stats.peakHour)}`;
    ctx.fillText(`${fmt(stats.prompts)} prompts over ${fmt(stats.activeDays)} days${peak}. ${rangeText}`, pad, pad + 80);

    const box = {x: pad, y: pad + 120, w: W - pad * 2, h: H - pad * 2 - 170};
    (view === 'days' ? drawDaysInto : drawHoursInto)(ctx, events, kind, box);

    ctx.fillStyle = '#3cf0b9';
    ctx.font = font(17, 400, MONO);
    ctx.fillText(SITE.replace(/^https:\/\//, '').replace(/\/$/, ''), pad, H - pad + 10);
    return canvas;
  }

  const toBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));

  root.ActivityShare = {SITE, shareText, shareLinks, renderImage, toBlob};
})(window);
