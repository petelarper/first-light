// First Light terrain for any place on Earth. ES module, no dependencies, no build step. See ANYWHERE.md.
//
//   loadTerrainAt(lat, lon, { onProgress, onStage, signal, detail })  three nested grids for the 3D view
//   openWorld(lat, lon, { onProgress, onPatch, signal })              land that follows a moving viewer (see MOVING in ANYWHERE.md)
//   heightGrid({ lat, lon, widthMeters, size, signal })               one plain square grid of heights
//   heightTile(z, x, y, { signal })                                   one 256 px web map tile of heights
//   horizon({ lat, lon, eyeHeight, signal })                          horizon angle every 5 degrees
//   packedAreas()                                                    the regions in the packs: [{ id, name, area: [W, S, E, N] }]
//   configure({ tiles, cover, pack, offline, worker })                sources; call before anything else
//
// Local frame: metres, x east, y up, z south, true north, rows north to south. Earth curvature is not in the heights.

const SELF = new URL(import.meta.url);
const IN_WORKER = typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope && self.name === 'first-light-terrain';
const settings = {
  tiles: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', // Terrarium PNG, 256 px
  cover: new URL('cover/', SELF).href, // folder of 3 degree land cover tiles; null estimates cover from slope, height and latitude
  pack: null,                          // a folder made by tools/build_pack.py, or a list of them, read before the network
  offline: false,                      // true: use the pack only
  worker: true,                        // false: do the work on the page, in slices
};
const MAX_ZOOM = 15, R = 6371000, DROP = 0.87 / (2 * R), RAD = Math.PI / 180;
const GRIDS = [[1024, 8], [1024, 32], [512, 256]];

export function configure(o) {
  const full = u => typeof u === 'string' ? new URL(u.replace(/\/?$/, '/'), globalThis.document?.baseURI ?? SELF).href : u;
  for (const k of ['cover', 'pack']) if (o[k]) o = { ...o, [k]: Array.isArray(o[k]) ? o[k].map(full) : full(o[k]) };
  Object.assign(settings, o);
  tileCache.clear(); coverCache.clear(); blockCache = {}; packJson = null;
  link?.postMessage({ configure: { ...settings } });
}

export const loadTerrainAt = (lat, lon, { onProgress, onStage, signal, detail = 'high' } = {}) => call('loadTerrainAt', [place(lat, lon), detail], { onProgress, onStage, signal });
export const heightGrid = ({ lat, lon, widthMeters, size, signal }) => call('heightGrid', [place(lat, lon), widthMeters, size], { signal });
export const heightTile = (z, x, y, { signal } = {}) => call('heightTile', [z, x, y], { signal });
export const horizon = ({ lat, lon, eyeHeight = 1.7, signal }) => call('horizon', [place(lat, lon), eyeHeight], { signal });

// ---------- land that follows a moving viewer ----------
// One frame for the whole visit: x east and z south in metres at the starting spot. The cells of each grid sit on a fixed lattice and are
// stored wrapped, so moving on replaces only a strip, 64 cells wide (16 in the far grid), at the far edge, and a cell never changes while it is in use.
const blockOf = mpp => mpp > 100 ? 16 : 64, near01 = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
export async function openWorld(lat, lon, { onProgress, onPatch, signal, fine = false } = {}) {
  const at = place(lat, lon), meta = await call('worldStart', [at, fine], { signal }), un = unproject(at), off = [0, 0]; let closed = false, listener = onPatch, stash = [];
  const send = item => listener ? listener(item) : stash.push(item);
  const every = meta.grids.map(([n, mpp], k) => ({ k, n, mpp, block: blockOf(mpp), ...(mpp < 8 && { ground: new Uint8Array(n * n * 4) }), cx: 1e7, cz: 1e7, half: 0, ox: 0, oz: 0, h: new Float32Array(n * n), cover: new Uint8Array(n * n * 4), ...(meta.tall && (mpp === 8 || mpp === 32) && { tall: new Uint8Array(n * n) }), win: null, want: [0, 0], busy: null })), grids = every.slice(0, 3), order = fine ? [every[3], ...grids] : grids;
  // The part in use stops one strip short of the edge, so a strip is always complete before anyone sees it
  const settle = (g, b) => { g.win = b; g.half = b ? (g.n / 2 - g.block) * g.mpp : 0; g.cx = b ? b[0] * g.block * g.mpp - off[0] : 1e7; g.cz = b ? b[1] * g.block * g.mpp - off[1] : 1e7; send({ k: g.k, cx: g.cx, cz: g.cz, half: g.half }); };
  function store(g, p, I, J) {
    const { n } = g;
    for (let j = 0; j < p.h; j++) { const o = (p.y + j) * n + p.x, i = j * p.w; g.h.set(p.heights.subarray(i, i + p.w), o); g.cover.set(p.cover.subarray(i * 4, (i + p.w) * 4), o * 4); if (p.tall) g.tall.set(p.tall.subarray(i, i + p.w), o); if (p.ground) g.ground.set(p.ground.subarray(i * 4, (i + p.w) * 4), o * 4); }
    send({ k: g.k, ...p, I: I + (p.x - I & n - 1), J: J + (p.y - J & n - 1) });   // I, J: which cell of the lattice the first texel is
  }
  async function fetchBlock(g, I, J, w, h) { for (const p of await call('worldPatch', [at, meta, g.k, { I, J, w, h }], { signal })) if (!closed) store(g, p, I, J); }
  async function follow(g) {
    const B = g.block, m = g.n / 2 / B;
    while (!closed && !(g.win && g.win[0] === g.want[0] && g.win[1] === g.want[1])) {
      const [a, b] = g.want, dx = g.win ? a - g.win[0] : 99, dz = g.win ? b - g.win[1] : 99;
      if (Math.max(Math.abs(dx), Math.abs(dz)) >= m) { // a jump: hide this grid and fill it again
        if (g.win) settle(g, null);
        await fetchBlock(g, (a - m) * B, (b - m) * B, g.n, g.n); settle(g, [a, b]); continue;
      }
      const [x, z] = g.win, sx = Math.sign(dx), sz = Math.sign(dz);
      if (Math.abs(dx) >= Math.abs(dz)) { await fetchBlock(g, (sx > 0 ? x + m : x - m - 1) * B, (z - m) * B, B, g.n); settle(g, [x + sx, z]); }
      else { await fetchBlock(g, (x - m) * B, (sz > 0 ? z + m : z - m - 1) * B, g.n, B); settle(g, [x, z + sz]); }
    }
  }
  const start = g => g.busy ??= follow(g).catch(e => { if (!closed && !signal?.aborted) { W.error = e; return new Promise(ok => setTimeout(ok, 2000)); } }).finally(() => { g.busy = null; if (!closed && !signal?.aborted && (g.win?.[0] !== g.want[0] || g.win?.[1] !== g.want[1])) start(g); });
  const cellHeight = (g, x, z) => {
    const n = g.n - 1, u = (x + off[0]) / g.mpp - .5, v = (z + off[1]) / g.mpp - .5, i = Math.floor(u), j = Math.floor(v), f = u - i, e = v - j, a = i & n, b = i + 1 & n, c = (j & n) * g.n, d = (j + 1 & n) * g.n, h = g.h;
    return (h[c + a] * (1 - f) + h[c + b] * f) * (1 - e) + (h[d + a] * (1 - f) + h[d + b] * f) * e;
  };
  const share = (g, x, z) => g.half ? 1 - near01(.8, .97, Math.max(Math.abs(x - g.cx), Math.abs(z - g.cz)) / g.half) : 0; // how much of this grid shows here
  const W = {
    lat: at.lat, lon: at.lon, elevation: meta.elevation, water: meta.water, dry: meta.dry, level: meta.level - meta.elevation, bounds: meta.area, grids, fine: every[3] || null, error: null,
    set onPatch(f) { listener = f; const s = stash; stash = []; if (f) for (const p of s) f(p); },
    // Call every frame with the viewer's place and speed, in metres and metres a second. The grids run a few seconds ahead.
    move(x, z, vx = 0, vz = 0) {
      for (const g of order) {
        if (g.mpp < 8 && Math.hypot(vx, vz) > 120) continue; // too fast to see small shapes: leave the time to the wider grids
        const b = g.block * g.mpp, most = g.n * .17 * g.mpp, lead = v => Math.max(-most, Math.min(most, v * 5));
        const X = (x + off[0] + lead(vx)) / b, Z = (z + off[1] + lead(vz)) / b;
        if (Math.abs(X - g.want[0]) > .7) g.want[0] = Math.round(X); if (Math.abs(Z - g.want[1]) > .7) g.want[1] = Math.round(Z);
        if (!g.busy && (!g.win || g.win[0] !== g.want[0] || g.win[1] !== g.want[1])) start(g);
      }
    },
    // Resolves when every grid has caught up with the last move
    async settled() { while (!closed && every.some(g => g.busy)) await Promise.all(every.map(g => g.busy)); if (W.error) { const e = W.error; W.error = null; throw e; } },
    // The land's height, mixed between the grids just as the picture does it. No curvature.
    heightAt(x, z) {
      let y = 0, left = 1;
      for (const g of order) { const w = g === grids[grids.length - 1] ? 1 : share(g, x, z); if (w > 0) { y += left * w * cellHeight(g, x, z); left *= 1 - w; } if (left <= 0) break; }
      return y;
    },
    // [tree, built, water, sky openness], 0 to 1, from the finest grid here
    coverAt(x, z) { const g = order.find(g => share(g, x, z) > .5) || grids[grids.length - 1], n = g.n - 1, q = ((Math.floor((z + off[1]) / g.mpp) & n) * g.n + (Math.floor((x + off[0]) / g.mpp) & n)) * 4; return [0, 1, 2, 3].map(i => g.cover[q + i] / 255); },
    toLatLon: (x, z) => { const [a, b] = un(x + off[0], z + off[1]); return { lat: a, lon: ((b + 180) % 360 + 360) % 360 - 180 }; },
    fromLatLon(la, lo) {
      lo = at.lon + ((lo - at.lon + 180) % 360 + 360) % 360 - 180; const c = 111320 * Math.cos(at.lat * RAD); let x = (lo - at.lon) * c, z = (at.lat - la) * 111000;
      for (let i = 0; i < 8; i++) { const [a, b] = un(x, z); x += (lo - b) * c; z += (a - la) * 111000; }
      return { x: x - off[0], z: z - off[1] };
    },
    // Degrees to add to a compass bearing here to get the bearing in this frame. 0 at the start, about 0.6 for each 100 km east or west.
    northAt(x, z) { const a = un(x + off[0], z + off[1]), b = W.fromLatLon(a[0] + .01, a[1]); return Math.atan2(b.x - x, z - b.z) / RAD; },
    // Nearest point where someone may stand, in the packed area
    clamp(x, z, margin = 200) {
      if (!meta.area) return { x, z }; const { lat, lon } = W.toLatLon(x, z), [w, s, e, n] = meta.area, a = margin / 111000, o = a / Math.cos(at.lat * RAD), la = Math.min(n - a, Math.max(s + a, lat)), lo = Math.min(e - o, Math.max(w + o, lon));
      return la === lat && lo === lon ? { x, z } : W.fromLatLon(la, lo);
    },
    // The app moved its origin: add (dx, dz) to every position. dx and dz must be multiples of 256 m. Heights stay as they are.
    shift(dx, dy, dz) {
      if (dx % 256 || dz % 256) throw new RangeError('shift by multiples of 256 m'); off[0] -= dx; off[1] -= dz;
      for (const g of every) { g.ox = off[0] / g.mpp; g.oz = off[1] / g.mpp; if (g.half) { g.cx += dx; g.cz += dz; } send({ k: g.k, cx: g.cx, cz: g.cz, half: g.half }); }
    },
    // A plain, unwrapped copy of grid k, centred as it is now: { n, mpp, x0, z0 (centre of the first cell), h, cover }
    unwrapped(k) {
      const g = grids[k], { n } = g, h = new Float32Array(n * n), cover = new Uint8Array(n * n * 4), I = g.win[0] * g.block - n / 2, J = g.win[1] * g.block - n / 2, m = n - 1, s = I & m;
      for (let j = 0; j < n; j++) { const o = (J + j & m) * n; h.set(g.h.subarray(o + s, o + n), j * n); h.set(g.h.subarray(o, o + s), j * n + n - s); cover.set(g.cover.subarray((o + s) * 4, (o + n) * 4), j * n * 4); cover.set(g.cover.subarray(o * 4, (o + s) * 4), (j * n + n - s) * 4); }
      return { n, mpp: g.mpp, x0: (I + .5) * g.mpp - off[0], z0: (J + .5) * g.mpp - off[1], h, cover };
    },
    close() { closed = true; stash = []; listener = null; },
  };
  let done = 0; signal?.addEventListener('abort', () => W.close(), { once: true });
  await Promise.all(every.map(g => (start(g), g.busy).then(() => onProgress?.(++done / every.length)))); signal?.throwIfAborted(); await W.settled();
  return W;
}

export const packedAreas = () => call('packedAreas', [], {});

function place(lat, lon) {
  lat = +lat; lon = +lon;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new TypeError('lat and lon must be numbers');
  if (Math.abs(lat) > 84) throw new RangeError('No elevation tiles beyond 84 degrees north or south');
  return { lat, lon: ((lon + 180) % 360 + 360) % 360 - 180 };
}

// ---------- worker link ----------
let link, nextId = 1;
const waiting = new Map();
function getLink() {
  if (link !== undefined) return link;
  link = null;
  if (settings.worker && !IN_WORKER && typeof Worker !== 'undefined') try {
    const w = new Worker(SELF, { type: 'module', name: 'first-light-terrain' });
    w.onmessage = ({ data: m }) => {
      const p = waiting.get(m.id); if (!p) return;
      if ('progress' in m) p.on.onProgress?.(m.progress);
      else if (m.stage) p.on.onStage?.(m.stage);
      else { waiting.delete(m.id); m.error ? p.no(Object.assign(new Error(m.error.message), { name: m.error.name })) : p.ok(m.result); }
    };
    // If the page's rules forbid workers, repeat the work here instead
    w.onerror = e => { e.preventDefault?.(); w.terminate(); link = null; for (const [id, p] of waiting) { waiting.delete(id); run(p.name, p.args, p.on).then(p.ok, p.no); } };
    w.postMessage({ configure: { ...settings } });
    link = w;
  } catch { link = null; }
  return link;
}
function call(name, args, on) {
  if (on.signal?.aborted) return Promise.reject(on.signal.reason);
  const w = getLink();
  if (!w) return run(name, args, on);
  return new Promise((ok, no) => {
    const id = nextId++;
    waiting.set(id, { ok, no, on, name, args });
    on.signal?.addEventListener('abort', () => { if (waiting.delete(id)) { w.postMessage({ abort: id }); no(on.signal.reason); } }, { once: true });
    w.postMessage({ id, name, args });
  });
}
const run = (name, args, on = {}) => jobs[name](...args, on);
function buffers(o, out = new Set()) {
  if (ArrayBuffer.isView(o)) out.add(o.buffer); else if (o && typeof o === 'object') for (const v of Object.values(o)) buffers(v, out);
  return out;
}
if (IN_WORKER) {
  const live = new Map();
  self.onmessage = async ({ data: m }) => {
    if (m.configure) { Object.assign(settings, m.configure); tileCache.clear(); coverCache.clear(); blockCache = {}; packJson = null; return; }
    if (m.abort) { live.get(m.abort)?.abort(); return; }
    const { id } = m, ac = new AbortController(), send = (o, key) => self.postMessage({ id, [key]: o }, [...buffers(o)]);
    live.set(id, ac);
    try { send(await run(m.name, m.args, { signal: ac.signal, onProgress: p => self.postMessage({ id, progress: p }), onStage: T => send(T, 'stage') }), 'result'); }
    catch (e) { self.postMessage({ id, error: { name: e?.name || 'Error', message: e?.message || String(e) } }); }
    live.delete(id);
  };
}

// ---------- fetching ----------
let active = 0; const queue = [];
async function limited(fn) {
  if (active >= 16) await new Promise(r => queue.push(r)); else active++;
  try { return await fn(); } finally { const next = queue.shift(); next ? next() : active--; }
}
// The bytes, or null when the server says the file doesn't exist
async function bytes(url, signal) {
  for (let k = 0; ; k++) {
    signal?.throwIfAborted();
    try {
      const r = await fetch(url, { signal });
      if (r.status === 404 || r.status === 403) return null;
      if (!r.ok) throw new Error(`${r.status} from ${url}`);
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) {
      signal?.throwIfAborted();
      if (k === 2) throw new Error(`Could not download terrain (${e.message})`);
      await new Promise(r => setTimeout(r, 300 * 3 ** k));
    }
  }
}
// Shares one download between callers. Work for a caller who has gone is dropped, not cached.
function cached(map, key, max, make) {
  let p = map.get(key);
  if (p) { map.delete(key); map.set(key, p); return p; }
  p = make(); map.set(key, p);
  p.catch(() => { if (map.get(key) === p) map.delete(key); });
  if (map.size > max) map.delete(map.keys().next().value);
  return p;
}
async function shared(map, key, max, make, signal) {
  for (;;) {
    signal?.throwIfAborted();
    try { return await cached(map, key, max, () => make(signal)); }
    catch (e) { if (e?.name !== 'AbortError' || signal?.aborted) throw e; } // someone else's abort: try again
  }
}

// PNG decoder. A canvas would be simpler, but some browsers add noise to canvas pixels for privacy, which wrecks heights.
async function png(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), parts = []; let w, h, depth, type;
  for (let p = 8; p < b.length;) {
    const len = v.getUint32(p), tag = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
    if (tag === 'IHDR') { w = v.getUint32(p + 8); h = v.getUint32(p + 12); depth = b[p + 16]; type = b[p + 17]; if (b[p + 20]) throw new Error('Interlaced PNG'); }
    if (tag === 'IDAT') parts.push(b.subarray(p + 8, p + 8 + len));
    p += len + 12;
  }
  const ch = { 0: 1, 2: 3, 6: 4 }[type]; if (!ch || depth < 8) throw new Error('Unsupported PNG');
  const raw = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const bpp = ch * depth / 8, s = w * bpp, d = new Uint8Array(s * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (s + 1)], i = y * (s + 1) + 1, o = y * s, u = o - s;
    for (let x = 0; x < s; x++) {
      const a = x >= bpp ? d[o + x - bpp] : 0, up = y ? d[u + x] : 0; let q = 0;
      if (f === 1) q = a; else if (f === 2) q = up; else if (f === 3) q = (a + up) >> 1;
      else if (f === 4) { const c = x >= bpp && y ? d[u + x - bpp] : 0, pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c); q = pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      d[o + x] = raw[i + x] + q;
    }
  }
  return { w, h, d, ch, depth };
}

// ---------- pack: a local copy of one area, in blocks of tiles ----------
let packJson = null; let blockCache = {};
const packInfo = () => settings.pack ? (packJson ??= Promise.all([settings.pack].flat().map(async dir => {
  const b = await bytes(dir + 'pack.json'); if (!b) throw new Error('pack.json not found');
  return { dir, ...JSON.parse(new TextDecoder().decode(b)) };
})).catch(e => { packJson = null; throw e; })) : [];
async function packTile(kind, z, x, y, signal) {
  for (const P of await packInfo()) {
    const L = (kind !== 'tall' && P.land || P[kind])?.find(l => l.z === z);
    if (L && x >= L.x0 && x <= L.x1 && y >= L.y0 && y <= L.y1) { const t = await blockTile(P, L, kind, z, x, y, signal); if (t) return t; }
  }
  return null;
}
// Undoes save_block in tools/build_pack.py: prediction errors of the heights, high bytes, then low bytes, then (in land files) the land cover
function unpackHeights({ w, h, d, depth }, planes, fit) {
  if (depth === 16) { const q = new Uint16Array(w * h); for (let i = 0; i < q.length; i++) q[i] = d[i * 2] * 256 + d[i * 2 + 1]; return { w, q }; }
  h /= planes; const n = w * h, q = new Uint16Array(n);
  if (fit) { // the newer files, from tools/repack.py: each height is foreseen from 12 neighbours
    const [a, b, c, e, f, g, l, m, o, p, r, s] = fit, W2 = 2 * w, W3 = 3 * w;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const z = d[i] << 8 | d[i + n], v = z & 1 ? -(z + 1 >> 1) : z >> 1;
      if (y > 2 && x > 2 && x < w - 2) q[i] = v + (a * q[i - 1] + b * q[i - w] + c * q[i - w - 1] + e * q[i - 2] + f * q[i - W2] + g * q[i - w + 1] + l * q[i - w - 2] + m * q[i - W2 - 1] + o * q[i - W2 + 1] + p * q[i - w + 2] + r * q[i - 3] + s * q[i - W3] + 512 >> 10);
      else q[i] = v + (x ? q[i - 1] : 0) + (y ? q[i - w] : 0) - (x && y ? q[i - w - 1] : 0);
    }
    return { w, q, d: d.slice(n * 2) };
  }
  for (let x = 0, last = 0; x < w; x++) { const z = d[x] * 256 + d[x + n]; q[x] = last += z & 1 ? -(z + 1) / 2 : z / 2; }
  for (let y = 1, i = w; y < h; y++) for (let x = 0, left = 0, corner = 0; x < w; x++, i++) {
    const z = d[i] << 8 | d[i + n], up = q[i - w]; left = q[i] = left + up - corner + (z & 1 ? -(z + 1 >> 1) : z >> 1) & 65535; corner = up;
  }
  return { w, q, d: planes === 3 ? d.slice(n * 2) : null };
}
async function blockTile(P, L, kind, z, x, y, signal) {
  const k = L.blockTiles ?? P.blockTiles, bx = Math.floor((x - L.x0) / k), by = Math.floor((y - L.y0) / k), file = kind !== 'tall' && P.land ? 'land' : kind;
  const keep = blockCache[file] ??= new Map(), room = file === 'tall' ? 4 : k > 4 ? 9 : 25; // enough for the middle grid, which spans three blocks at worst
  const img = await shared(keep, `${P.dir}${z}-${bx}-${by}`, room, async s => { const b = await limited(() => bytes(`${P.dir}${file}-${z}-${bx}-${by}.png`, s)), i = b && await png(b); return i && (file === 'height' || file === 'land') ? unpackHeights(i, file === 'land' ? 3 : 2, L.fit) : i; }, signal);
  if (!img) return null;
  const ox = (x - L.x0 - bx * k) * 256, oy = (y - L.y0 - by * k) * 256;
  if (kind !== 'height') { const t = new Uint8Array(65536); for (let j = 0; j < 256; j++) t.set(img.d.subarray((oy + j) * img.w + ox, (oy + j) * img.w + ox + 256), j * 256); return t; }
  const t = new Float32Array(65536);
  for (let j = 0, i = 0; j < 256; j++) for (let q = (oy + j) * img.w + ox, e = i + 256; i < e; i++, q++) t[i] = img.q[q] * (L.step ?? P.scale) + P.offset;
  return t;
}
// The part of a missing tile that a coarser packed level has, enlarged
async function coarserCover(z, x, y, signal) {
  const own = await packTile('cover', z, x, y, signal); if (own || z < 8) return own;
  const up = await coarserCover(z - 1, x >> 1, y >> 1, signal); if (!up) return null;
  const t = new Uint8Array(65536), ox = (x & 1) * 128, oy = (y & 1) * 128;
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) t[j * 256 + i] = up[(oy + (j >> 1)) * 256 + ox + (i >> 1)];
  return t;
}

// ---------- elevation tiles, metres above sea level ----------
const tileCache = new Map();
function tile(z, x, y, signal) {
  const n = 2 ** z; x = (x % n + n) % n;
  if (y < 0 || y >= n) return Promise.resolve(new Float32Array(65536));
  return shared(tileCache, `${z}/${x}/${y}`, 160, s => makeTile(z, x, y, s), signal);
}
async function makeTile(z, x, y, signal) {
  if (settings.pack) {
    const own = await packTile('height', z, x, y, signal); if (own) return own;
    const kids = await Promise.all([0, 1, 2, 3].map(k => packTile('height', z + 1, x * 2 + (k & 1), y * 2 + (k >> 1), signal)));
    if (kids.every(Boolean)) {
      const t = new Float32Array(65536);
      for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const a = kids[(i >> 7) + (j >> 7) * 2], q = (j & 127) * 512 + (i & 127) * 2; t[j * 256 + i] = (a[q] + a[q + 1] + a[q + 256] + a[q + 257]) / 4; }
      return t;
    }
  }
  if (!settings.offline && z <= MAX_ZOOM) {
    const b = await limited(() => bytes(settings.tiles.replace('{z}', z).replace('{x}', x).replace('{y}', y), signal));
    if (b) { const { d, ch } = await png(b), t = new Float32Array(65536); for (let i = 0, q = 0; i < 65536; i++, q += ch) { const v = d[q] * 256 + d[q + 1] + d[q + 2] / 256 - 32768; t[i] = Math.abs(v) < 9000 || v < 0 && v > -11100 ? v : i ? t[i - 1] : 0; } return t; } // a few source tiles hold noise
  }
  if (z === 0 || (settings.offline && z < 6)) throw new Error(settings.offline ? 'This place is outside the packed area' : 'No elevation data here');
  if (settings.offline) { // past the last packed land, which is over 60 km from anyone, the land is mirrored
    const L = (await packInfo()).map(P => (P.land || P.height).find(l => l.z === z && !l.part)).find(l => l && x > l.x0 - 4 && x < l.x1 + 4 && y > l.y0 - 4 && y < l.y1 + 4);
    if (L) {
      const fold = (v, a, b) => v < a ? 2 * a - 1 - v : v > b ? 2 * b + 1 - v : v, X = fold(x, L.x0, L.x1), Y = fold(y, L.y0, L.y1);
      if (X !== x || Y !== y) { const a = await tile(z, X, Y, signal), t = new Float32Array(65536); for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) t[j * 256 + i] = a[(Y === y ? j : 255 - j) * 256 + (X === x ? i : 255 - i)]; return t; }
    }
  }
  // Missing: enlarge the matching quarter of the tile above, with smooth curves that run on into its neighbours
  const px = x >> 1, py = y >> 1, sx = x & 1, sy = y & 1, dx = sx ? 1 : -1, dy = sy ? 1 : -1, up = await tile(z - 1, px, py, signal), t = new Float32Array(65536);
  const next = (a, b) => tile(z - 1, a, b, signal).catch(e => { signal?.throwIfAborted(); return null; }), [ax, ay, axy] = await Promise.all([next(px + dx, py), next(px, py + dy), next(px + dx, py + dy)]);
  const W = 134, S = new Float32Array(W * W), X0 = sx * 128 - 3, Y0 = sy * 128 - 3; // the quarter with 3 cells more on every side
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const X = X0 + i, Y = Y0 + j, ox = X < 0 || X > 255, oy = Y < 0 || Y > 255, T = ox && oy ? axy : ox ? ax : oy ? ay : up;
    S[j * W + i] = T ? T[(Y & 255) * 256 + (X & 255)] : up[Math.max(0, Math.min(255, Y)) * 256 + Math.max(0, Math.min(255, X))];
  }
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) t[j * 256 + i] = curve(S, W, i / 2 + 2.75, j / 2 + 2.75);
  return t;
}
const cubic = (a, b, c, d, f) => b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
// The same with a rounder curve that doesn't pass through every height: it takes the stairs off cliffs and roads that cross the cells at an angle
const round = (a, b, c, d, f) => { const g = 1 - f; return (a * g * g * g + b * (4 - 6 * f * f + 3 * f * f * f) + c * (4 - 6 * g * g + 3 * g * g * g) + d * f * f * f) / 6; };
const soft = (t, w, X, Y) => { const i = Math.floor(X), j = Math.floor(Y), f = X - i, q = (j - 1) * w + i, row = q => round(t[q - 1], t[q], t[q + 1], t[q + 2], f); return round(row(q), row(q + w), row(q + 2 * w), row(q + 3 * w), Y - j); };
const curve = (t, w, X, Y) => { const i = Math.floor(X), j = Math.floor(Y), f = X - i, q = (j - 1) * w + i, row = q => cubic(t[q - 1], t[q], t[q + 1], t[q + 2], f); return cubic(row(q), row(q + w), row(q + 2 * w), row(q + 3 * w), Y - j); };

// ---------- local metres to latitude and longitude, on the WGS84 ellipsoid ----------
function unproject({ lat, lon }) {
  const a = 6378137, e2 = 0.00669437999014, p = lat * RAD, sp = Math.sin(p), cp = Math.cos(p), w = 1 - e2 * sp * sp, N = a / Math.sqrt(w), M = a * (1 - e2) / w ** 1.5;
  return (x, z) => { // follows a circle that matches the Earth's curvature in that direction
    const d = Math.hypot(x, z); if (d < 1e-6) return [lat, lon];
    const s = x / d, c = -z / d, r = 1 / (c * c / M + s * s / N), t = r * Math.sin(d / r), k = r * (1 - Math.cos(d / r));
    const X = (N - k) * cp - t * c * sp, Y = t * s, Z = (N * (1 - e2) - k) * sp + t * c * cp, q = Math.hypot(X, Y);
    let f = Math.atan2(Z, q * (1 - e2));
    for (let i = 0; i < 3; i++) { const n = a / Math.sqrt(1 - e2 * Math.sin(f) ** 2); f = Math.atan2(Z + e2 * n * Math.sin(f), q); }
    return [f / RAD, lon + Math.atan2(Y, X) / RAD];
  };
}
const mercY = lat => { const s = Math.sin(Math.max(-85.05, Math.min(85.05, lat)) * RAD); return .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };

const pause = () => IN_WORKER ? null : new Promise(r => setTimeout(r));
// A block of cells on the world lattice: cell (I, J) has its centre at ((I + .5) * mpp, (J + .5) * mpp). A plain number means a square round the origin.
const box = n => typeof n === 'number' ? { I: -n / 2, J: -n / 2, w: n, h: n } : n;
// Calls each(k, u, v) for every cell with its position in 0..1 web mercator, worked out exactly every 16 cells of the lattice and
// interpolated between, so that a cell always lands on the same spot whichever block it is asked for in
async function eachCell(at, n, mpp, each, signal) {
  const { I: I0, J: J0, w, h } = box(n), S = 16, ai = Math.floor(I0 / S) * S, aj = Math.floor(J0 / S) * S, m = Math.ceil((I0 - ai + w) / S) + 1, l = Math.ceil((J0 - aj + h) / S) + 1;
  const U = new Float64Array(m * l), V = new Float64Array(m * l), un = unproject(at);
  for (let j = 0; j < l; j++) for (let i = 0; i < m; i++) { const [la, lo] = un((ai + i * S + .5) * mpp, (aj + j * S + .5) * mpp); U[j * m + i] = lo / 360 + .5; V[j * m + i] = mercY(la); }
  for (let j = 0, k = 0; j < h; j++) {
    const y = (j + J0 - aj) / S, J = y | 0, g = y - J;
    for (let i = 0; i < w; i++, k++) { const x = (i + I0 - ai) / S, I = x | 0, f = x - I, q = J * m + I, A = (1 - f) * (1 - g), B = f * (1 - g), C = (1 - f) * g, D = f * g; each(k, U[q] * A + U[q + 1] * B + U[q + m] * C + U[q + m + 1] * D, V[q] * A + V[q + 1] * B + V[q + m] * C + V[q + m + 1] * D); }
    if (j % 64 === 63) { await pause(); signal?.throwIfAborted(); }
  }
}
// Mercator bounds of a block, with some metres added round it
function bounds(at, n, mpp, more = 0) {
  const { I, J, w, h } = box(n), un = unproject(at), X = I * mpp - more, Z = J * mpp - more, W = w * mpp + 2 * more, H = h * mpp + 2 * more; let a = 9, b = -9, c = 9, d = -9;
  for (let i = 0; i <= 8; i++) for (const [x, z] of [[i / 8, 0], [i / 8, 1], [0, i / 8], [1, i / 8]]) { const [la, lo] = un(X + x * W, Z + z * H), u = lo / 360 + .5, v = mercY(la); a = Math.min(a, u); b = Math.max(b, u); c = Math.min(c, v); d = Math.max(d, v); }
  return [a, b, c, d];
}
const zoomFor = (lat, mpp) => Math.max(0, Math.min(MAX_ZOOM, Math.ceil(Math.log2(40075017 / 256 * Math.cos(lat * RAD) / (mpp * 1.25)))));

// Downloads the tiles under a block and joins them
async function mosaic(at, n, mpp, z, signal, step) {
  const [a, b, c, d] = bounds(at, n, mpp), s = 2 ** z, p = 1.5 / 256;
  const x0 = Math.floor(a * s - p), x1 = Math.floor(b * s + p), y0 = Math.floor(c * s - p), y1 = Math.floor(d * s + p), w = (x1 - x0 + 1) * 256, data = new Float32Array(w * (y1 - y0 + 1) * 256), all = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) all.push([x, y]);
  step?.(0, all.length);
  await Promise.all(all.map(async ([x, y]) => {
    const t = await tile(z, x, y, signal); step?.(1, 0);
    for (let j = 0; j < 256; j++) data.set(t.subarray(j * 256, j * 256 + 256), ((y - y0) * 256 + j) * w + (x - x0) * 256);
  }));
  return { data, w, h: (y1 - y0 + 1) * 256, k: s * 256, ox: x0 * 256 + .5, oy: y0 * 256 + .5 };
}
async function resample(M, at, n, mpp, signal) {
  const out = new Float32Array(box(n).w * box(n).h), { data: t, w, h, k: s, ox, oy } = M;
  await eachCell(at, n, mpp, (k, u, v) => {
    const X = Math.min(w - 1.001, Math.max(0, u * s - ox)), Y = Math.min(h - 1.001, Math.max(0, v * s - oy)), i = X | 0, j = Y | 0, f = X - i, g = Y - j, q = j * w + i;
    out[k] = (t[q] * (1 - f) + t[q + 1] * f) * (1 - g) + (t[q + w] * (1 - f) + t[q + w + 1] * f) * g;
  }, signal);
  return out;
}

// ---------- land cover ----------
// Files hold ESA WorldCover class / 5: tree 2, shrub 4, grass 6, crop 8, built 10, bare 12, snow 14, water 16, wetland 18, mangrove 19, moss 20
const coverCache = new Map(), COVER = 562;
const coverTile = (la, lo, signal) => { // null: the file is missing, which for this data set means open sea
  const name = (la < 0 ? 'S' : 'N') + String(Math.abs(la)).padStart(2, '0') + (lo < 0 ? 'W' : 'E') + String(Math.abs(lo)).padStart(3, '0');
  return shared(coverCache, name, 24, async s => { const b = await limited(() => bytes(settings.cover + name + '.png', s)); return b && png(b); }, signal);
};
// Returns class(u, v) for web mercator positions, or null when no cover source works
async function coverSource(at, n, mpp, signal) {
  const [a, b, c, d] = bounds(at, n, mpp, Math.min(1500, mpp * 8)), packs = await packInfo();
  for (const z of [...new Set(packs.flatMap(P => (P.land || P.cover).map(l => l.z)))].sort((p, q) => q - p)) {
    const s = 2 ** z, size = 40075017 * Math.cos(at.lat * RAD) / s / 256; if (size < mpp / 2) continue; // much finer than the cells: a waste
    const x0 = Math.floor(a * s), x1 = Math.floor(b * s), y0 = Math.floor(c * s), y1 = Math.floor(d * s), w = x1 - x0 + 1, T = [];
    await Promise.all(Array.from({ length: w * (y1 - y0 + 1) }, async (_, k) => { T[k] = await coarserCover(z, x0 + k % w, y0 + (k / w | 0), signal); }));
    if (T.every(Boolean) || (settings.offline && T.some(Boolean))) return { size, k: s * 256, at: (i, j) => { const X = i - x0 * 256, Y = j - y0 * 256, t = T[(Y >> 8) * w + (X >> 8)]; return t ? t[(Y & 255) * 256 + (X & 255)] : 0; } };
    break;
  }
  if (!settings.cover) return null;
  const G = new Map(), un = unproject(at), want = new Set(), B = box(n);
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const [la, lo] = un((B.I + B.w / 2) * mpp + i / 6 * (B.w * mpp / 2 + 1500), (B.J + B.h / 2) * mpp + j / 6 * (B.h * mpp / 2 + 1500)); want.add([Math.floor(la / 3) * 3, Math.floor((((lo + 180) % 360 + 360) % 360 - 180) / 3) * 3].join()); }
  try { await Promise.all([...want].map(async q => { const [la, lo] = q.split(',').map(Number); G.set(q, await coverTile(la, lo, signal)); })); }
  catch (e) { signal?.throwIfAborted(); return null; }
  if (![...G.values()].some(Boolean) && !(await coverTile(36, -81, signal).catch(() => null))) return null; // nothing at all: the folder isn't there
  // Same lookup in mercator cells about the size of the source samples
  const k = 2 ** 16; // 611 m at the equator
  const pick = (i, j) => {
    const la = Math.atan(Math.sinh(Math.PI * (1 - 2 * (j + .5) / k))) / RAD, lo = (((i + .5) / k * 360) % 360 + 360) % 360 - 180, A = Math.floor(la / 3) * 3, O = Math.floor(lo / 3) * 3, t = G.get(A + ',' + O);
    return t ? t.d[Math.min(COVER, (A + 3 - la) / 3 * t.h | 0) * t.w + Math.min(t.w - 1, (lo - O) / 3 * t.w | 0)] : t === null ? 16 : 0;
  };
  return { size: 40075017 * Math.cos(at.lat * RAD) / k, k, at: pick };
}
const hash = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };

// The height of the sea here: 0, except in basins below sea level such as the Dead Sea, where it's the lowest dry land around
async function seaLevel(M, at, signal) {
  const [n, mpp] = [128, 256], src = await coverSource(at, n, mpp, signal), h = await resample(M, at, n, mpp, signal), dry = [];
  if (src) await eachCell(at, n, mpp, (k, u, v) => { const c = src.at(Math.floor(u * src.k), Math.floor(v * src.k)); if (c && c !== 16) dry.push(h[k]); }, signal);
  const low = dry.sort((a, b) => a - b)[Math.floor(dry.length / 50)];
  return dry.length > 300 && low < -15 ? low : 0;
}

// Fills cover (RGBA: tree, built, water, sky openness), bare and snow. Flattens the sea in h to `level`.
async function paint(h, n, mpp, at, level, signal, seaside) {
  const { I: I0, J: J0, w: W, h: Hn } = box(n), N0 = W * Hn, raw = h.slice(), src = await coverSource(at, n, mpp, signal), cover = new Uint8Array(N0 * 4), bare = new Uint8Array(N0), snow = new Uint8Array(N0), F = new Float32Array(5), coarse = !src || src.size > 100;
  let below = 0; for (let k = 0; k < h.length; k += 11) if (h[k] < 0) below++;
  const nearSea = seaside ?? below * 11 > h.length * .01;
  const line = Math.max(0, 4300 - Math.max(0, Math.abs(at.lat) - 25) * 82), memo = new Map(); // rough tree line
  const kind = (i, j) => { const q = j * 8388608 + i; let c = memo.get(q); if (c === undefined) memo.set(q, c = src.at(i, j)); return c; };
  await eachCell(at, n, mpp, (k, u, v) => {
    const i = k % W, j = k / W | 0, L = i ? k - 1 : k, E = i < W - 1 ? k + 1 : k, N = j ? k - W : k, S = j < Hn - 1 ? k + W : k, H = raw[k];
    const gx = (raw[E] - raw[L]) / ((E - L) * mpp), gz = (raw[S] - raw[N]) / ((S - N) / W * mpp), slope = Math.hypot(gx, gz);
    F.fill(0); let known = 0;
    if (src) {
      const X = u * src.k - .5, Y = v * src.k - .5, I = Math.floor(X), J = Math.floor(Y), f = X - I, g = Y - J;
      for (let q = 0; q < 4; q++) {
        const c = coarse ? kind(I + (q & 1), J + (q >> 1)) : src.at(I + (q & 1), J + (q >> 1)), w = (q & 1 ? f : 1 - f) * (q >> 1 ? g : 1 - g); if (!c) continue;
        known += w; if (c === 2 || c === 19) F[0] += w; else if (c === 4) { F[0] += w * .25; F[3] += w * .4; } else if (c === 10) F[1] += w; else if (c === 16 || c === 18) F[2] += w; else if (c === 12) F[3] += w; else if (c === 14) F[4] += w;
      }
      if (known) for (let q = 0; q < 5; q++) F[q] /= known;
      // The cover map takes the shadows of tall buildings for water. Above the sea, a little water with built land on most sides is one of those
      if (!coarse && F[2] > 0 && H > level + 1) { let town = 0, wet = 0; for (let q = 0; q < 16; q++) { const r = (q & 1 ? 90 : 45) / src.size, c = src.at(Math.floor(X + .5 + r * Math.cos(q * .3927)), Math.floor(Y + .5 + r * Math.sin(q * .3927))); if (c === 10) town++; else if (c === 16) wet++; } if (town > 6 && wet < 6) { F[1] += F[2]; F[2] = 0; } }
    }
    if (!known) { F[0] = H > line ? 0 : slope > .12 ? .9 : .45; F[3] = H > line ? 1 : 0; F[4] = H > line + 700 ? 1 : 0; F[2] = H <= 0 ? 1 : 0; }
    if (coarse) {
      // The samples are hundreds of metres apart, so shape them with the land: woods on slopes, water only where it's flat
      const noise = hash(Math.floor((i + I0) * mpp / 48), Math.floor((j + J0) * mpp / 48)) - .5, sea = (H <= level + .5 && F[2] > .02) || (H <= level + 2.5 && F[2] > .12 && slope < .05) || (H <= level + 6 && F[2] > .6 && level === 0 && nearSea) || (level === 0 && H < -12), flat = Math.abs(raw[E] - H) + Math.abs(raw[L] - H) + Math.abs(raw[N] - H) + Math.abs(raw[S] - H) < .03;
      const water = sea || (F[2] > .12 && flat) || (F[2] > .85 && slope < .02) ? 1 : 0;
      if (F[0] > 0 && F[0] < 1) F[0] = 1 / (1 + Math.exp(-8 * (F[0] - .5 + Math.min(slope, .5) * 1.2 - .1 + noise * .5)));
      if (slope > 1) F[0] *= Math.max(0, 1 - (slope - 1) * 1.5);
      F[2] = water; if (water) F[0] = F[1] = F[3] = F[4] = 0;
      if (sea) h[k] = level;
    } else if (level === 0 && H < -12) { h[k] = 0; F.fill(0); F[2] = 1; }
    else if (H <= level + 3 && F[2] > .5 && (H <= level + .5 || slope < .1)) h[k] = level;
    for (let q = 0; q < 3; q++) cover[k * 4 + q] = F[q] * 255 + .5;
    bare[k] = F[3] * 255 + .5; snow[k] = F[4] * 255 + .5;
  }, signal);
  return { cover, bare, snow, nearSea };
}

// Building heights in metres, where a pack has them, else undefined. Cells hold the tallest building in them.
async function buildings(at, n, mpp, signal) {
  const L = (await packInfo()).find(P => P.tall && at.lon > P.area[0] - .5 && at.lon < P.area[2] + .5 && at.lat > P.area[1] - .5 && at.lat < P.area[3] + .5)?.tall[0]; if (!L) return;
  const s = 2 ** L.z, [a, b, c, d] = bounds(at, n, mpp, 50), x0 = Math.floor(a * s), y0 = Math.floor(c * s), w = Math.floor(b * s) - x0 + 1, T = [];
  await Promise.all(Array.from({ length: w * (Math.floor(d * s) - y0 + 1) }, async (_, k) => { T[k] = await packTile('tall', L.z, x0 + k % w, y0 + (k / w | 0), signal); }));
  const out = new Uint8Array(box(n).w * box(n).h), r = Math.max(1, Math.round(mpp * s * 256 / (40075017 * Math.cos(at.lat * RAD))));
  await eachCell(at, n, mpp, (k, u, v) => {
    const X = Math.round(u * s * 256 - r / 2) - x0 * 256, Y = Math.round(v * s * 256 - r / 2) - y0 * 256; let top = 0, hit = 0;
    for (let j = Y; j < Y + r; j++) for (let i = X; i < X + r; i++) { const h = T[(j >> 8) * w + (i >> 8)]?.[(j & 255) * 256 + (i & 255)]; if (h) { hit++; if (h > top) top = h; } }
    if (hit * 5 >= r * r) out[k] = top;
  }, signal);
  return out;
}

// Sky openness from the terrain alone, worked out on every second cell. h covers block n; the answer goes into channel 3 of cover, which covers block to.
async function openness(h, n, mpp, cover, signal, to = n) {
  const A = box(n), B = box(to), mw = A.w >> 1, mh = A.h >> 1, p = new Float32Array(mw * mh), o = new Float32Array(mw * mh), s = new Float32Array(mw), dx0 = B.I - A.I, dz0 = B.J - A.J, W = A.w;
  for (let j = 0, k = 0; j < mh; j++) for (let i = 0; i < mw; i++, k++) { const q = j * 2 * W + i * 2; p[k] = (h[q] + h[q + 1] + h[q + W] + h[q + W + 1]) / 4; }
  const dirs = Array.from({ length: 16 }, (_, a) => [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64].map(r => { const dx = Math.round(Math.sin(a * Math.PI / 8) * r), dz = -Math.round(Math.cos(a * Math.PI / 8) * r); return [dx, dz, 1 / (Math.hypot(dx, dz) * mpp * 2)]; }));
  const i0 = Math.max(0, (dx0 >> 1) - 1), i1 = Math.min(mw, (dx0 + B.w >> 1) + 1);
  for (let j = Math.max(0, (dz0 >> 1) - 1), end = Math.min(mh, (dz0 + B.h >> 1) + 1); j < end; j++) {
    for (const dir of dirs) {
      s.fill(0);
      for (const [dx, dz, inv] of dir) {
        const row = Math.min(mh - 1, Math.max(0, j + dz)) * mw, own = j * mw;
        for (let i = i0; i < i1; i++) { const x = i + dx, t = (p[row + (x < 0 ? 0 : x >= mw ? mw - 1 : x)] - p[own + i]) * inv; if (t > s[i]) s[i] = t; }
      }
      for (let i = i0; i < i1; i++) o[j * mw + i] += 1 / (16 * (1 + s[i] * s[i]));
    }
    if (j % 32 === 31) { await pause(); signal?.throwIfAborted(); }
  }
  for (let j = 0, k = 0; j < B.h; j++) for (let i = 0; i < B.w; i++, k++) {
    const X = Math.min(mw - 1.001, Math.max(0, (i + dx0) / 2 - .25)), Y = Math.min(mh - 1.001, Math.max(0, (j + dz0) / 2 - .25)), a = X | 0, b = Y | 0, f = X - a, g = Y - b, q = b * mw + a;
    cover[k * 4 + 3] = 255 * ((o[q] * (1 - f) + o[q + 1] * f) * (1 - g) + (o[q + mw] * (1 - f) + o[q + mw + 1] * f) * g) + .5;
  }
}

// ---------- horizon ----------
function sample(grids, x, z) {
  for (const { n, mpp, h } of grids) {
    const u = x / mpp + (n - 1) / 2, v = z / mpp + (n - 1) / 2; if (u < 0 || v < 0 || u >= n - 1 || v >= n - 1) continue;
    const i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * n + i;
    return (h[k] * (1 - f) + h[k + 1] * f) * (1 - g) + (h[k + n] * (1 - f) + h[k + n + 1] * f) * g;
  }
  return NaN;
}
function horizonOf(grids, eye) { // degrees above level, every 5 degrees clockwise from north, curvature and refraction included, trees not
  const far = grids[grids.length - 1], end = far.n * far.mpp / 2 - far.mpp, eyeY = sample(grids, 0, 0) + eye, out = [];
  for (let b = 0; b < 360; b += 5) {
    let best = -90; const s = Math.sin(b * RAD), c = Math.cos(b * RAD);
    for (let d = 8; d < end; d *= 1.006) { const e = Math.atan2(sample(grids, s * d, -c * d) - d * d * DROP - eyeY, d) / RAD; if (e > best) best = e; }
    out.push(Math.round(best * 100) / 100);
  }
  return out;
}
function dryness({ cover, bare }) { // 0 to 1: how much of the land in the middle grid is bare
  let land = 0, sum = 0; for (let i = 0; i < bare.length; i += 7) if (cover[i * 4 + 2] < 128) { land++; sum += bare[i]; }
  return land ? sum / land / 255 : 0;
}
function openSector(H) { // widest run of bearings with the horizon under 2 degrees
  const n = H.length; let best = [0, 0];
  for (let i = 0; i < n; i++) { let k = 0; while (k < n && H[(i + k) % n] < 2) k++; if (k > best[0]) best = [k, i]; }
  return best[0] === 0 ? null : best[0] === n ? [0, 360] : [best[1] * 5, (best[1] + best[0] - 1) * 5 % 360];
}

// ---------- the jobs ----------
// Half floats, for textures
const HF = new Float32Array(1), HI = new Uint32Array(HF.buffer);
const half = v => { HF[0] = v; const f = HI[0], s = f >>> 16 & 0x8000, e = (f >>> 23 & 255) - 112; return e <= 0 ? s : e > 30 ? s | 0x7bff : s | e << 10 | f >>> 13 & 1023; };
// Slope east, slope south, bare ground and lasting snow with their mip levels, for a piece of a block of heights
function slopes(h, W, ox, oz, w, d, mpp, bare, snow, bw, bx, bz, top) {
  let s = new Float32Array(w * d * 4), a = w, b = d; const out = [];
  for (let j = 0, k = 0; j < d; j++) for (let i = 0; i < w; i++, k += 4) { const q = (j + oz) * W + i + ox, e = (j + bz) * bw + i + bx; s[k] = (h[q + 1] - h[q - 1]) / (2 * mpp); s[k + 1] = (h[q + W] - h[q - W]) / (2 * mpp); s[k + 2] = bare[e] / 255; s[k + 3] = snow[e] / 255; }
  for (let l = 0; l <= top; l++) {
    const t = new Uint16Array(s.length); for (let i = 0; i < t.length; i++) t[i] = half(s[i]); out.push(t); if (l === top) break;
    const c = a >> 1, e = b >> 1, u = new Float32Array(c * e * 4);
    for (let j = 0; j < e; j++) for (let i = 0; i < c; i++) for (let q = 0; q < 4; q++) { const k = (j * 2 * a + i * 2) * 4 + q; u[(j * c + i) * 4 + q] = (s[k] + s[k + 4] + s[k + a * 4] + s[k + a * 4 + 4]) / 4; }
    s = u; a = c; b = e;
  }
  return out;
}

// Cuts a block into pieces that don't cross the edge of the wrapped texture. C is the block with two cells more on every side.
async function cutUp(n, mpp, { I, J, w, h }, C, H, cover, bare, snow, { tall, ground }) {
  const out = [], step = mpp > 100 ? 128 : 256, cut = (from, len) => { const c = []; for (let a = from; a < from + len;) { const e = Math.min(from + len, (Math.floor(a / step) + 1) * step); c.push([a, e - a]); a = e; } return c; };
  for (const [Z, d] of cut(J, h)) for (const [X, c] of cut(I, w)) {
    const ox = X - C.I, oz = Z - C.J, p = { x: X & n - 1, y: Z & n - 1, w: c, h: d, heights: new Float32Array(c * d), cover: new Uint8Array(c * d * 4), slopes: slopes(H, C.w, ox, oz, c, d, mpp, bare, snow, C.w, ox, oz, mpp > 100 ? 4 : 6), ...(tall && { tall: new Uint8Array(c * d) }), ...(ground && { ground: new Uint8Array(c * d * 4) }) };
    for (let j = 0; j < d; j++) {
      const q = (oz + j) * C.w + ox, o = j * c; p.heights.set(H.subarray(q, q + c), o); p.cover.set(cover.subarray(q * 4, (q + c) * 4), o * 4); if (ground) p.ground.set(ground.subarray(q * 4, (q + c) * 4), o * 4);
      if (tall) { const t = (Z - J + j) * w + X - I; p.tall.set(tall.subarray(t, t + c), o); }
    }
    out.push(p); await pause();
  }
  return out;
}

// ---------- the finest grid: small relief that the maps are too coarse to hold, made up from the lie of the land ----------
const step01 = (a, b, v) => { v = v < a ? 0 : v > b ? 1 : (v - a) / (b - a); return v * v * (3 - 2 * v); };
const fract = v => v - Math.floor(v);
// Two layers of smooth noise turned against each other, so that no square pattern shows
const rough2 = (x, y) => noise2(x * .8 + y * .6, y * .8 - x * .6) * .62 + noise2(x * 1.31 - y * 1.47 + 57, y * 1.31 + x * 1.47) * .38;
const noise2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
async function finePatch(at, M, n, mpp, I, J, w, h, signal) {
  const pad = 4, C = { I: I - pad, J: J - pad, w: w + 2 * pad, h: h + 2 * pad }, W = C.w, N = W * C.h, H = new Float32Array(N), px = new Float64Array(N), py = new Float64Array(N);
  const Q = await mosaic(at, { I: C.I - 24, J: C.J - 24, w: W + 48, h: C.h + 48 }, mpp, zoomFor(at.lat, 8), signal), t = Q.data;
  await eachCell(at, C, mpp, (k, u, v) => { // smooth curves through the map's heights, and the place in metres on the whole Earth, so relief is the same on every visit
    px[k] = u * M.metre; py[k] = v * M.metre;
    H[k] = soft(t, Q.w, u * Q.k - Q.ox, v * Q.k - Q.oy);
  }, signal);
  const { cover, bare, snow } = await paint(H, C, mpp, at, M.level, signal, M.seaside);
  // The 8 m grid under this block. In towns the land follows it exactly, because the buildings stand on it
  const S = 8 / mpp, A = { I: Math.floor(C.I / S) - 2, J: Math.floor(C.J / S) - 2 }; A.I -= A.I & 1; A.J -= A.J & 1; A.w = Math.ceil((C.I + W) / S) + 4 - A.I; A.h = Math.ceil((C.J + C.h) / S) + 4 - A.J;
  const B = { I: A.I - 128, J: A.J - 128, w: A.w + 256, h: A.h + 256 }, big = await resample(await mosaic(at, B, 8, zoomFor(at.lat, 8), signal), at, B, 8, signal), sky = new Uint8Array(A.w * A.h * 4);
  for (let i = 0; i < big.length; i++) if (big[i] < M.level) big[i] = M.level;
  for (let j = 0, k = 0; j < C.h; j++) for (let i = 0; i < W; i++, k++) {
    const b = step01(.02, .3, cover[k * 4 + 1] / 255); if (!b) continue; const X = (i + C.I + .5) / S - .5 - B.I, Y = (j + C.J + .5) / S - .5 - B.J, x = X | 0, y = Y | 0, f = X - x, g = Y - y, q = y * B.w + x;
    H[k] += b * ((big[q] * (1 - f) + big[q + 1] * f) * (1 - g) + (big[q + B.w] * (1 - f) + big[q + B.w + 1] * f) * g - H[k]);
  }
  const ground = new Uint8Array(N * 4), base = H.slice(), GX = new Float32Array(N), GZ = new Float32Array(N);
  for (let j = 0, k = 0; j < C.h; j++) for (let i = 0; i < W; i++, k++) { const a = i > 1 ? 2 : i, b = i < W - 2 ? 2 : W - 1 - i, c = j > 1 ? 2 : j, d = j < C.h - 2 ? 2 : C.h - 1 - j; GX[k] = (base[k + b] - base[k - a]) / ((a + b) * mpp); GZ[k] = (base[k + d * W] - base[k - c * W]) / ((c + d) * mpp); }
  // Gullies: waves across the slope, each cell of a loose net turning its own way downhill
  const net = (x, y, gx, gz, size, salt) => {
    const X = x / size, Y = y / size, i = Math.floor(X), j = Math.floor(Y), l = Math.hypot(gx, gz) || 1, ax = -gz / l, az = gx / l; let sum = 0, all = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const A = hash(i + a + salt, j + b), B = hash(i + a, j + b + salt), dx = X - i - a - A, dy = Y - j - b - B, e = Math.exp(-(dx * dx + dy * dy) * 3.2); sum += e * (.25 + 1.1 * fract(A * 7 + B * 3)) * Math.cos((dx * ax + dy * az) * (4.4 + 4.6 * fract(A * 13 + B)) + fract(A * 5 + B * 11) * 6.283); all += e; }
    return sum / all;
  };
  for (let k = 0; k < N; k++) {
    const x = px[k], y = py[k], gx = GX[k], gz = GZ[k], s = Math.hypot(gx, gz), tree = cover[k * 4] / 255, built = cover[k * 4 + 1] / 255, wet = cover[k * 4 + 2] / 255, dry = bare[k] / 255;
    const calm = (1 - step01(.02, .3, built)) * (1 - step01(.02, .4, wet)), n1 = rough2(x / 27, y / 27) - .5, n2 = rough2(x / 11 + 40, y / 11) - .5, n3 = noise2(x / 5.3, y / 5.3 + 90) - .5;
    let d = 0, rock = 0, gully = 0;
    if (calm > 0) {
      const hill = step01(.12, .6, s), cliff = step01(.75, 1.25, s + n1 * .5 + dry * .15);
      if (hill > 0) { const a = net(x + n1 * 14, y + n2 * 14, gx, gz, 58, 17), b = net(x, y, gx, gz, 21, 71); gully = a * .75 + b * .25; d += hill * (.35 + 1.1 * rough2(x / 130, y / 130)) * (1 - .45 * tree) * (1.5 * a - .5 * Math.abs(a) + .3 * b); }
      d += (n1 * .9 + n2 * .45 + n3 * .2) * (.22 + .9 * Math.min(s, 1)) * (1 - .3 * tree);
      // Ledges: the rock comes out in steps along its layers
      if (cliff > 0) { const L = 5 + 4 * noise2(x / 190, y / 190), v = (base[k] + n1 * 6 + n2 * 2.5) / L, f = v - Math.floor(v); d += cliff * L * .55 * step01(.3, .7, rough2(x / 47 + 9, y / 47)) * (step01(.2, .8, f) - f) + cliff * n3 * .9; rock = cliff; }
      rock = Math.max(rock, step01(.14, .3, n2 * .7 + n1 * .8 + dry * .16 + Math.min(s, 1) * .14 - .05) * (1 - .85 * tree)); // here and there a slab in the turf
      H[k] += d * calm;
    }
    const scree = Math.min(1, step01(.5, .85, s) * (1 - rock) * (.4 + .6 * step01(-.2, .3, n1 - gully * .4)) + dry * (1 - rock) + step01(.35, .8, -gully) * step01(.3, .6, s) * .6), leaf = tree * (1 - rock) * (1 - scree * .6), c = rock + scree + leaf;
    ground[k * 4] = rock * 255; ground[k * 4 + 1] = scree * 255; ground[k * 4 + 3] = leaf * 255; ground[k * 4 + 2] = Math.max(0, 1 - c) * 255;
    if (k % 131072 === 131071) { await pause(); signal?.throwIfAborted(); }
  }
  // How much sky the big shapes leave, darkened in the small hollows
  await openness(big, B, 8, sky, signal, A);
  for (let j = 0, k = 0; j < C.h; j++) for (let i = 0; i < W; i++, k++) {
    const X = (i + C.I + .5) / S - .5 - A.I, Y = (j + C.J + .5) / S - .5 - A.J, a = X | 0, b = Y | 0, f = X - a, g = Y - b, q = (b * A.w + a) * 4 + 3, o = (sky[q] * (1 - f) + sky[q + 4] * f) * (1 - g) + (sky[q + A.w * 4] * (1 - f) + sky[q + A.w * 4 + 4] * f) * g;
    const e = i > 1 && i < W - 2 && j > 1 && j < C.h - 2 ? (H[k - 2] + H[k + 2] + H[k - 2 * W] + H[k + 2 * W]) / 4 - H[k] : 0; cover[k * 4 + 3] = Math.max(0, Math.min(255, o * (1 - Math.max(-.12, Math.min(.45, e * .35)))));
  }
  for (let i = 0; i < N; i++) H[i] -= M.elevation;
  return cutUp(n, mpp, { I, J, w, h }, C, H, cover, bare, snow, { ground });
}

const jobs = {
  async worldStart(at, fine, { signal }) {
    const P = await packInfo(), home = P.find(({ area: [w, s, e, n] }) => at.lon > w - 1e-6 && at.lon < e + 1e-6 && at.lat > s - 1e-6 && at.lat < n + 1e-6);
    if (settings.offline && !home) throw new RangeError('This place is outside the packed area');
    const mm = await mosaic(at, ...GRIDS[1], zoomFor(at.lat, 32), signal), level = await seaLevel(mm, at, signal), near = { I: -4, J: -4, w: 8, h: 8 };
    const wide = await resample(mm, at, 256, 128, signal), a = await paint(wide, 256, 128, at, level, signal), h = await resample(await mosaic(at, near, 8, zoomFor(at.lat, 8), signal), at, near, 8, signal), b = await paint(h, near, 8, at, level, signal, a.nearSea);
    return { grids: fine ? [...GRIDS, [1024, 2]] : GRIDS, level, seaside: a.nearSea, elevation: (h[27] + h[28] + h[35] + h[36]) / 4, metre: 40075017 * Math.cos(Math.round(at.lat) * RAD), water: b.cover[27 * 4 + 2] > 127, dry: dryness(a), area: settings.offline ? home.area : null, tall: !!home?.tall };
  },
  // A block of one grid with everything the picture needs, cut into pieces that don't cross the edge of the wrapped texture
  async worldPatch(at, M, k, { I, J, w, h }, { signal }) {
    const [n, mpp] = M.grids[k]; if (mpp < 8) return finePatch(at, M, n, mpp, I, J, w, h, signal);
    const pad = mpp < 100 ? 128 : 2, B = { I: I - pad, J: J - pad, w: w + 2 * pad, h: h + 2 * pad }, C = { I: I - 2, J: J - 2, w: w + 4, h: h + 4 };
    const all = await resample(await mosaic(at, B, mpp, zoomFor(at.lat, mpp), signal), at, B, mpp, signal), H = new Float32Array(C.w * C.h);
    for (let j = 0; j < C.h; j++) H.set(all.subarray((j + pad - 2) * B.w + pad - 2, (j + pad - 2) * B.w + pad + w + 2), j * C.w);
    const { cover, bare, snow } = await paint(H, C, mpp, at, M.level, signal, M.seaside), tall = M.tall && mpp < 100 ? await buildings(at, { I, J, w, h }, mpp, signal) : null;
    for (let i = 0; i < all.length; i++) if (all[i] < M.level) all[i] = M.level; // the sea floor doesn't hide any sky
    await openness(all, B, mpp, cover, signal, C);
    for (let i = 0; i < H.length; i++) H[i] -= M.elevation;
    return cutUp(n, mpp, { I, J, w, h }, C, H, cover, bare, snow, { tall });
  },
  async packedAreas() { return (await packInfo()).map(({ id, name, area }) => ({ id, name, area })); },
  async loadTerrainAt(at, detail, { onProgress, onStage, signal }) {
    if (settings.offline && !(await packInfo()).some(({ area: [w, s, e, n] }) => at.lon > w - 1e-6 && at.lon < e + 1e-6 && at.lat > s - 1e-6 && at.lat < n + 1e-6)) throw new RangeError('This place is outside the packed area');
    let done = 0, all = 0, last = 0;
    const step = (a, b) => { done += a; all += b; if (all) onProgress?.(last = Math.max(last, done / all * .85)); };
    const zoom = GRIDS.map(([, mpp], k) => zoomFor(at.lat, mpp) - (k === 0 && detail === 'fast' ? 1 : 0));
    const load = k => mosaic(at, ...GRIDS[k], zoom[k], signal, step);
    const [pf, pm, pn] = [load(2), load(1), load(0)]; for (const p of [pf, pm, pn]) p.catch(() => {});
    const finish = async (k, h) => { const [n, mpp] = GRIDS[k], { cover, bare, snow } = await paint(h, n, mpp, at, level, signal); await openness(h, n, mpp, cover, signal); const tall = k < 2 ? await buildings(at, n, mpp, signal) : undefined; return { n, mpp, c: (n - 1) / 2, h, cover, bare, snow, ...(tall && { tall }) }; };
    const pack = grids => {
      const g = grids[0], q = (g.n / 2 - 1) * g.n + g.n / 2 - 1, elevation = (g.h[q] + g.h[q + 1] + g.h[q + g.n] + g.h[q + g.n + 1]) / 4;
      const G = grids.map(g => ({ ...g, h: g.h.map(v => v - elevation), cover: g.cover.slice(), bare: g.bare.slice(), snow: g.snow.slice(), ...(g.tall && { tall: g.tall.slice() }) })), H = horizonOf(G, 1.7);
      return { lat: at.lat, lon: at.lon, elevation, water: g.cover[q * 4 + 2] > 127, dry: dryness(grids[1]), grids: G, horizon: H, openView: openSector(H) };
    };
    const mm = await pm, level = await seaLevel(mm, at, signal), mid = await finish(1, await resample(mm, at, ...GRIDS[1], signal)), far = await finish(2, await resample(await pf, at, ...GRIDS[2], signal));
    if (onStage) onStage(pack([await finish(0, await resample(mm, at, ...GRIDS[0], signal)), mid, far]));
    const near = await finish(0, await resample(await pn, at, ...GRIDS[0], signal));
    onProgress?.(.95);
    const T = pack([near, mid, far]); onProgress?.(1);
    return T;
  },
  async heightGrid(at, widthMeters, size, { signal }) {
    if (!(widthMeters > 0) || widthMeters > 1e6 || !(size > 1) || size > 4096) throw new RangeError('widthMeters must be up to 1,000,000 and size from 2 to 4096');
    size = Math.round(size); const mpp = widthMeters / size;
    return { size, metersPerPixel: mpp, heights: await resample(await mosaic(at, size, mpp, zoomFor(at.lat, mpp), signal), at, size, mpp, signal), lat: at.lat, lon: at.lon };
  },
  async heightTile(z, x, y, { signal }) { return (await tile(z, x, y, signal)).slice(); },
  async horizon(at, eyeHeight, { signal }) {
    const grids = await Promise.all([[512, 8], [256, 80], [384, 340]].map(async ([n, mpp]) => ({ n, mpp, h: await resample(await mosaic(at, n, mpp, zoomFor(at.lat, mpp), signal), at, n, mpp, signal) })));
    return horizonOf(grids, eyeHeight);
  },
};
