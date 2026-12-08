(function (root) {
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const clamp01 = (t) => Math.max(0, Math.min(1, t));
  const CHARGE = 0.7, SWEEP = 2.2, FLIGHT = 1.0;

  function start(el, events, ramp) {
    const canvas = document.createElement('canvas');
    el.append(canvas);
    const ctx = canvas.getContext('2d');

    const keys = [...new Set(events.map((e) => e.time.slice(0, 10)))].sort();
    const first = new Date(keys[0] + 'T00:00Z');
    const cols = d3.utcDay.count(first, new Date(keys.at(-1) + 'T00:00Z')) + 1;
    const colOf = (time) => d3.utcDay.count(first, new Date(time.slice(0, 10) + 'T00:00Z'));
    const counts = d3.rollup(events, (v) => v.length, (e) => colOf(e.time) * 24 + +e.time.slice(11, 13));
    const color = d3.scaleSequentialLog(ramp).domain([1, d3.max(counts.values())]);
    const monthOf = (col) => d3.utcFormat('%b %Y')(d3.utcDay.offset(first, col));

    const particles = events.map((e) => {
      const col = colOf(e.time), row = +e.time.slice(11, 13);
      const angle = Math.random() * Math.PI * 2;
      return {
        col, row, cell: col * 24 + row,
        jx: Math.random(), jy: Math.random(),
        angle, burst: 0.35 + Math.random() * 0.9,
        delay: CHARGE + (col / cols) * SWEEP + Math.random() * 0.25,
        dur: FLIGHT * (0.7 + Math.random() * 0.6),
        hue: Math.random() < 0.8 ? '68, 188, 227' : '230, 255, 245',
        landed: false,
      };
    });

    const heat = new Map();
    const flashes = [];
    const pings = [];
    let W = 0, H = 0, dpr = 1;

    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = el.clientWidth; H = el.clientHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    const cw = () => W / cols, ch = () => H / 24;
    const target = (p) => [(p.col + 0.15 + p.jx * 0.7) * cw(), (p.row + 0.15 + p.jy * 0.7) * ch()];

    function position(p, t, cx, cy) {
      const k = ease(clamp01((t - p.delay) / p.dur));
      const R = Math.max(W, H) * 0.45 * p.burst;
      const sx = cx + Math.cos(p.angle) * 6, sy = cy + Math.sin(p.angle) * 6;
      const qx = cx + Math.cos(p.angle) * R, qy = cy + Math.sin(p.angle) * R * 0.6;
      const [tx, ty] = target(p);
      const u = 1 - k;
      return [u * u * sx + 2 * u * k * qx + k * k * tx, u * u * sy + 2 * u * k * qy + k * k * ty, k];
    }

    function drawCells() {
      const w = cw(), h = ch();
      for (const [cell, n] of heat) {
        ctx.fillStyle = color(n);
        ctx.fillRect(Math.floor(cell / 24) * w, (cell % 24) * h, w + 0.5, h + 0.5);
      }
    }

    function drawGlow(x, y, r, rgb, alpha) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    function frame(t, dt) {
      const cx = W / 2, cy = H / 2;
      ctx.clearRect(0, 0, W, H);
      drawCells();
      ctx.globalCompositeOperation = 'lighter';

      if (t < CHARGE + 0.4) {
        const charge = clamp01(t / CHARGE);
        const pulse = 1 + Math.sin(t * 40) * 0.08 * charge;
        drawGlow(cx, cy, (20 + charge * 70) * pulse, '68, 188, 227', 0.9 * (1 - clamp01((t - CHARGE) / 0.4)));
        drawGlow(cx, cy, (6 + charge * 22) * pulse, '230, 255, 245', 1 - clamp01((t - CHARGE) / 0.4));
      }
      if (t > CHARGE && t < CHARGE + 0.6) {
        const s = (t - CHARGE) / 0.6;
        ctx.strokeStyle = `rgba(60, 240, 185, ${0.7 * (1 - s)})`;
        ctx.lineWidth = 3 * (1 - s) + 0.5;
        ctx.beginPath();
        ctx.ellipse(cx, cy, s * W * 0.7, s * H * 0.9, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      let flying = 0;
      ctx.lineCap = 'round';
      for (const p of particles) {
        if (p.landed) continue;
        if (t < p.delay) {
          if (t < CHARGE) continue;
          const [x, y] = position(p, p.delay, cx, cy);
          ctx.fillStyle = `rgba(${p.hue}, 0.5)`;
          ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
          flying++;
          continue;
        }
        const [x, y, k] = position(p, t, cx, cy);
        if (k >= 1) {
          p.landed = true;
          heat.set(p.cell, (heat.get(p.cell) ?? 0) + 1);
          flashes.push({x, y, life: 1});
          continue;
        }
        const [px, py] = position(p, t - 0.035, cx, cy);
        ctx.strokeStyle = `rgba(${p.hue}, ${0.35 + k * 0.5})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
        flying++;
      }

      const sweepCol = ((t - CHARGE) / SWEEP) * cols;
      if (t > CHARGE && sweepCol < cols + 2) {
        const x = Math.min(cols, sweepCol) * cw();
        const g = ctx.createLinearGradient(x - 40, 0, x + 2, 0);
        g.addColorStop(0, 'rgba(68, 188, 227, 0)');
        g.addColorStop(1, 'rgba(60, 240, 185, 0.35)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 40, 0, 42, H);
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = 'rgba(230, 255, 245, 0.9)';
        ctx.font = '400 12px "Fira Code", ui-monospace, Menlo, monospace';
        ctx.textAlign = x > W - 80 ? 'right' : 'left';
        ctx.fillText(monthOf(Math.min(cols - 1, Math.max(0, Math.floor(sweepCol)))), x + (x > W - 80 ? -8 : 8), 14);
        ctx.globalCompositeOperation = 'lighter';
      }

      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i];
        drawGlow(f.x, f.y, 3 + (1 - f.life) * 7, '230, 255, 245', f.life * 0.6);
        f.life -= dt * 3;
        if (f.life <= 0) flashes.splice(i, 1);
      }

      if (!flying && t > CHARGE + SWEEP) {
        if (Math.random() < dt * 9) {
          const p = particles[particles.length - 1 - Math.floor(Math.random() * Math.min(particles.length, 2500))];
          const [tx, ty] = target(p);
          pings.push({x: tx, y: -10, tx, ty, cell: p.cell, v: 0});
        }
      }
      for (let i = pings.length - 1; i >= 0; i--) {
        const g = pings[i];
        g.v += dt * 2.2;
        const y = g.y + (g.ty - g.y) * ease(clamp01(g.v));
        ctx.strokeStyle = 'rgba(230, 255, 245, 0.8)';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(g.tx, Math.max(-10, y - 18)); ctx.lineTo(g.tx, y); ctx.stroke();
        if (g.v >= 1) {
          if (g.v < 1.05) heat.set(g.cell, (heat.get(g.cell) ?? 0) + 0.2);
          const r = (g.v - 1) * 60;
          ctx.strokeStyle = `rgba(68, 188, 227, ${Math.max(0, 0.7 - (g.v - 1) * 1.2)})`;
          ctx.beginPath(); ctx.arc(g.tx, g.ty, r, 0, Math.PI * 2); ctx.stroke();
          if (g.v > 1.6) pings.splice(i, 1);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    resize();
    new ResizeObserver(resize).observe(el);

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const p of particles) heat.set(p.cell, (heat.get(p.cell) ?? 0) + 1);
      const still = () => { ctx.clearRect(0, 0, W, H); drawCells(); };
      still();
      new ResizeObserver(still).observe(el);
      return;
    }

    let visible = true, t = 0, last = null, raf = 0;
    const loop = (now) => {
      const dt = last == null ? 0 : Math.min(0.05, (now - last) / 1000);
      last = now; t += dt;
      frame(t, dt);
      raf = visible && !document.hidden ? requestAnimationFrame(loop) : 0;
    };
    const resume = () => { if (!raf && visible && !document.hidden) { last = null; raf = requestAnimationFrame(loop); } };
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; resume(); }).observe(el);
    document.addEventListener('visibilitychange', resume);
    raf = requestAnimationFrame(loop);
  }

  root.ActivityHero = {start};
})(window);
