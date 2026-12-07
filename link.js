// A shared map lives in the URL fragment, which browsers never send to a server.
// It holds prompt and commit counts per hour, deflated and base64url-encoded.
(function (root) {
  const DAY = 864e5;
  const VERSION = 1;
  const MAX_EVENTS = 2_000_000;
  const pad = (n) => String(n).padStart(2, '0');

  function writeVarint(out, n) {
    while (n > 127) { out.push((n & 127) | 128); n = Math.floor(n / 128); }
    out.push(n);
  }

  function readVarint(bytes, pos) {
    let n = 0, mul = 1, b;
    do {
      if (pos.i >= bytes.length) throw new Error('truncated');
      b = bytes[pos.i++];
      n += (b & 127) * mul;
      mul *= 128;
    } while (b & 128);
    return n;
  }

  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

  function toBase64Url(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  const fromBase64Url = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

  const hourIndex = (time) => Math.floor(Date.parse(time.slice(0, 10) + 'T00:00Z') / DAY) * 24 + +time.slice(11, 13);

  async function encode(events) {
    const cells = new Map();
    for (const e of events) {
      const key = hourIndex(e.time), cell = cells.get(key) ?? [0, 0];
      cell[e.kind === 'commit' ? 1 : 0]++;
      cells.set(key, cell);
    }
    const out = [VERSION];
    let prev = 0;
    for (const key of [...cells.keys()].sort((a, b) => a - b)) {
      const [prompts, commits] = cells.get(key);
      writeVarint(out, key - prev);
      writeVarint(out, prompts);
      writeVarint(out, commits);
      prev = key;
    }
    return toBase64Url(await pipe(new Uint8Array(out), new CompressionStream('deflate-raw')));
  }

  async function decode(text) {
    const bytes = await pipe(fromBase64Url(text), new DecompressionStream('deflate-raw'));
    if (bytes[0] !== VERSION) throw new Error('unknown version');
    const events = [];
    const pos = {i: 1};
    let key = 0;
    while (pos.i < bytes.length) {
      key += readVarint(bytes, pos);
      const prompts = readVarint(bytes, pos), commits = readVarint(bytes, pos);
      if (events.length + prompts + commits > MAX_EVENTS) throw new Error('too large');
      const time = `${new Date(Math.floor(key / 24) * DAY).toISOString().slice(0, 10)}T${pad(key % 24)}:00`;
      for (let i = 0; i < prompts; i++) events.push({time, kind: 'prompt'});
      for (let i = 0; i < commits; i++) events.push({time, kind: 'commit'});
    }
    return events;
  }

  root.ActivityLink = {encode, decode};
})(window);
