(function (root) {
  const CHARGE = 1.3, SWEEP = 2.0, FLIGHT = 1.1, SPARKS = 3;
  const FOV = 40 * Math.PI / 180;
  const FOCAL = 1 / Math.tan(FOV / 2);

  const PARTICLE_VS = `#version 300 es
in vec2 aTarget;
in vec4 aSeed;
in float aHue;
uniform mat4 uMVP;
uniform float uTime, uDpr, uCharge, uFocal;
out vec3 vColor;
out float vAlpha;
float ease(float t) { return t < .5 ? 4. * t * t * t : 1. - pow(-2. * t + 2., 3.) / 2.; }
void main() {
  float angle = aSeed.x, burst = aSeed.y, delay = aSeed.z, dur = aSeed.w;
  float r = .06 + burst * 1.15;
  float th = angle + r * 4.5 + min(uTime, delay) * 1.4 / (.25 + r);
  vec3 galaxy = vec3(cos(th) * r * 1.9, sin(angle * 9.) * .07 * r, sin(th) * r * 1.4);
  float grow = smoothstep(0., uCharge * .85, uTime);
  galaxy *= mix(.03, 1., grow);
  vec3 target = vec3(aTarget, 0.);
  float k = ease(clamp((uTime - delay) / dur, 0., 1.));
  vec3 ctrl = mix(galaxy, target, .5) + vec3(0., 0., .45 + burst * .7);
  vec3 p = mix(mix(galaxy, ctrl, k), mix(ctrl, target, k), k);
  gl_Position = uMVP * vec4(p, 1.);
  float arc = sin(k * 3.14159);
  float landed = clamp((uTime - delay - dur) / .35, 0., 1.);
  float waiting = 1. - step(.001, k);
  vAlpha = (1. - landed) * (.55 + .45 * arc + .35 * waiting * grow);
  gl_PointSize = uDpr * (1.5 + 3.4 * arc + 2.2 * waiting * grow) * (uFocal / gl_Position.w);
  vColor = mix(vec3(.37, .77, .69), vec3(1., .95, .81), aHue);
}`;

  const PARTICLE_FS = `#version 300 es
precision highp float;
in vec3 vColor;
in float vAlpha;
out vec4 outColor;
void main() {
  vec2 c = gl_PointCoord - .5;
  float a = exp(-dot(c, c) * 18.) * vAlpha;
  if (a < .01) discard;
  outColor = vec4(vColor * a, a);
}`;

  const CELL_VS = `#version 300 es
in vec2 aCorner;
in vec2 aCell;
in vec3 aColor;
in vec2 aTimes;
uniform mat4 uMVP;
uniform vec2 uGrid;
uniform float uAspect, uTime;
out vec3 vColor;
out float vAlpha;
out vec2 vPlane;
void main() {
  float reveal = smoothstep(aTimes.x, aTimes.y + .25, uTime);
  vec2 uv = (aCell + aCorner) / uGrid;
  vec2 plane = vec2(-uAspect + uv.x * 2. * uAspect, 1. - uv.y * 2.);
  gl_Position = uMVP * vec4(plane, (1. - reveal) * .3, 1.);
  vColor = aColor;
  vAlpha = reveal;
  vPlane = plane;
}`;

  const CELL_FS = `#version 300 es
precision highp float;
in vec3 vColor;
in float vAlpha;
in vec2 vPlane;
uniform float uTime, uIdle, uSweep;
uniform vec2 uPointer;
out vec4 outColor;
void main() {
  vec2 d = vPlane - uPointer;
  float spot = exp(-dot(d, d) * 14.) * .7 * uIdle;
  float wave = .09 * sin(uTime * 1.8 - vPlane.x * 2.5) * uIdle;
  float front = exp(-pow(vPlane.x - uSweep, 2.) * 60.) * .8 * (1. - uIdle);
  outColor = vec4(vColor * (1. + wave + spot + front), vAlpha);
}`;

  function compile(gl, type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  function program(gl, vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  function attribute(gl, prog, name, data, size, divisor = 0) {
    const loc = gl.getAttribLocation(prog, name);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(loc, divisor);
  }

  function multiply(a, b) {
    const o = new Float32Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
      o[i * 4 + j] = s;
    }
    return o;
  }

  function perspective(aspect) {
    const f = FOCAL, near = 0.05, far = 50;
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
  }

  function view(pitch, yaw, dist) {
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const rx = new Float32Array([1, 0, 0, 0, 0, cp, sp, 0, 0, -sp, cp, 0, 0, 0, 0, 1]);
    const ry = new Float32Array([cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1]);
    const t = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -dist, 1]);
    return multiply(t, multiply(rx, ry));
  }

  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const clamp01 = (t) => Math.max(0, Math.min(1, t));

  function start(el, events, ramp) {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {antialias: true, premultipliedAlpha: true});
    if (!gl) return false;
    el.append(canvas);

    const keys = [...new Set(events.map((e) => e.time.slice(0, 10)))].sort();
    const first = new Date(keys[0] + 'T00:00Z');
    const cols = d3.utcDay.count(first, new Date(keys.at(-1) + 'T00:00Z')) + 1;
    const colOf = (time) => d3.utcDay.count(first, new Date(time.slice(0, 10) + 'T00:00Z'));
    let aspect = el.clientWidth / el.clientHeight;

    const n = events.length * SPARKS;
    const cellsIndex = new Map();
    const seeds = new Float32Array(n * 4), hues = new Float32Array(n), grid = new Float32Array(n * 2), cellOf = new Int32Array(n);
    events.forEach((e, i) => {
      const col = colOf(e.time), row = +e.time.slice(11, 13), cell = col * 24 + row;
      for (let s = 0; s < SPARKS; s++) {
        const j = i * SPARKS + s;
        const delay = CHARGE + (col / cols) * SWEEP + Math.random() * 0.3;
        const dur = FLIGHT * (0.7 + Math.random() * 0.6);
        seeds.set([Math.random() * Math.PI * 2, Math.pow(Math.random(), 0.7), delay, dur], j * 4);
        hues[j] = Math.random() < 0.75 ? 0 : 1;
        grid.set([col + 0.1 + Math.random() * 0.8, row + 0.1 + Math.random() * 0.8], j * 2);
        cellOf[j] = cell;
        const c = cellsIndex.get(cell) ?? {col, row, count: 0, t0: Infinity, t1: 0};
        if (s === 0) c.count++;
        c.t0 = Math.min(c.t0, delay + dur);
        c.t1 = Math.max(c.t1, delay + dur);
        cellsIndex.set(cell, c);
      }
    });

    const cells = [...cellsIndex.values()];
    const color = d3.scaleSequentialLog(ramp).domain([1, d3.max(cells, (c) => c.count)]);
    const cellPos = new Float32Array(cells.length * 2), cellColor = new Float32Array(cells.length * 3), cellTimes = new Float32Array(cells.length * 2);
    cells.forEach((c, i) => {
      const rgb = d3.rgb(color(c.count));
      cellPos.set([c.col, c.row], i * 2);
      cellColor.set([rgb.r / 255, rgb.g / 255, rgb.b / 255], i * 3);
      cellTimes.set([c.t0, c.t1], i * 2);
    });

    const pProg = program(gl, PARTICLE_VS, PARTICLE_FS);
    const pVao = gl.createVertexArray();
    gl.bindVertexArray(pVao);
    const targets = new Float32Array(n * 2);
    const fillTargets = () => {
      for (let j = 0; j < n; j++) {
        targets[j * 2] = -aspect + (grid[j * 2] / cols) * 2 * aspect;
        targets[j * 2 + 1] = 1 - (grid[j * 2 + 1] / 24) * 2;
      }
    };
    fillTargets();
    const targetLoc = gl.getAttribLocation(pProg, 'aTarget');
    const targetBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, targetBuf);
    gl.bufferData(gl.ARRAY_BUFFER, targets, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(targetLoc);
    gl.vertexAttribPointer(targetLoc, 2, gl.FLOAT, false, 0, 0);
    attribute(gl, pProg, 'aSeed', seeds, 4);
    attribute(gl, pProg, 'aHue', hues, 1);

    const cProg = program(gl, CELL_VS, CELL_FS);
    const cVao = gl.createVertexArray();
    gl.bindVertexArray(cVao);
    attribute(gl, cProg, 'aCorner', new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2);
    attribute(gl, cProg, 'aCell', cellPos, 2, 1);
    attribute(gl, cProg, 'aColor', cellColor, 3, 1);
    attribute(gl, cProg, 'aTimes', cellTimes, 2, 1);

    const u = (prog, name) => gl.getUniformLocation(prog, name);
    const pU = {mvp: u(pProg, 'uMVP'), time: u(pProg, 'uTime'), dpr: u(pProg, 'uDpr'), charge: u(pProg, 'uCharge'), focal: u(pProg, 'uFocal')};
    const cU = {mvp: u(cProg, 'uMVP'), grid: u(cProg, 'uGrid'), aspect: u(cProg, 'uAspect'), time: u(cProg, 'uTime'), idle: u(cProg, 'uIdle'), sweep: u(cProg, 'uSweep'), pointer: u(cProg, 'uPointer')};

    let dpr = 1;
    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = el.clientWidth, H = el.clientHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      gl.viewport(0, 0, canvas.width, canvas.height);
      const next = W / H;
      if (Math.abs(next - aspect) > 1e-3) {
        aspect = next;
        fillTargets();
        gl.bindBuffer(gl.ARRAY_BUFFER, targetBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, targets);
      }
    }
    resize();
    new ResizeObserver(resize).observe(el);

    const pointer = {x: 0, y: 0, sx: 0, sy: 0, inside: 0, sInside: 0};
    el.closest('body').addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      pointer.y = 1 - ((e.clientY - r.top) / r.height) * 2;
      pointer.inside = Math.abs(pointer.x) <= 1.2 && Math.abs(pointer.y) <= 1.4 ? 1 : 0;
    });

    const intro = CHARGE + SWEEP + FLIGHT + 0.8;

    function frame(t, dt) {
      const p = ease(clamp01((t - 0.2) / (intro - 0.6)));
      const idle = clamp01((t - intro) / 1.2);
      const smooth = 1 - Math.exp(-dt * 4);
      pointer.sx += (pointer.x - pointer.sx) * smooth;
      pointer.sy += (pointer.y - pointer.sy) * smooth;
      pointer.sInside += (pointer.inside - pointer.sInside) * smooth;
      const pitch = (-62 * (1 - p) - pointer.sy * 5 * idle) * Math.PI / 180;
      const yaw = (38 * (1 - p) + Math.sin(t * 0.6) * 6 * (1 - p) + pointer.sx * 6 * idle) * Math.PI / 180;
      const dist = FOCAL * (1 + 1.1 * (1 - p));
      const mvp = multiply(perspective(aspect), view(pitch, yaw, dist));

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);

      gl.useProgram(cProg);
      gl.bindVertexArray(cVao);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniformMatrix4fv(cU.mvp, false, mvp);
      gl.uniform2f(cU.grid, cols, 24);
      gl.uniform1f(cU.aspect, aspect);
      gl.uniform1f(cU.time, t);
      gl.uniform1f(cU.idle, idle);
      gl.uniform1f(cU.sweep, -aspect + clamp01((t - CHARGE - FLIGHT * 0.9) / SWEEP) * 2 * aspect);
      gl.uniform2f(cU.pointer, pointer.sx * aspect, pointer.sInside > 0.01 ? pointer.sy : 9);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, cells.length);

      if (t < intro + 0.5) {
        gl.useProgram(pProg);
        gl.bindVertexArray(pVao);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.uniformMatrix4fv(pU.mvp, false, mvp);
        gl.uniform1f(pU.time, t);
        gl.uniform1f(pU.dpr, dpr);
        gl.uniform1f(pU.charge, CHARGE);
        gl.uniform1f(pU.focal, FOCAL);
        gl.drawArrays(gl.POINTS, 0, n);
      }
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const still = () => frame(intro + 5, 0);
      still();
      new ResizeObserver(still).observe(el);
      return true;
    }

    const frozen = parseFloat(new URLSearchParams(location.search).get('hero-t'));
    if (!isNaN(frozen)) {
      const still = () => frame(frozen, 0);
      still();
      new ResizeObserver(still).observe(el);
      return true;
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
    return true;
  }

  root.ActivityHeroGL = {start};
})(window);
