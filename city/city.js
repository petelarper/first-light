// San Francisco for First Light: real buildings, landmarks, streets, trees, docks and ships, built in small blocks round a moving viewer.
// The contract is in ../app/MOVING.md, the rest in README.md. How things look is in look.js, how they are built in build.js.
export { SURFACE, LEAF, BAYS } from './look.js';
const BOX = [-122.53, 37.70, -122.35, 37.86];
// Metres from the eye within which the city plants its own trees
export const WOOD = 1500;
export const covers = (lat, lon) => lat > 37.64 && lat < 37.95 && lon > -122.62 && lon < -122.2;
// True where the city brings its own buildings, so the app's plain blocks make way. x and z are metres from T
export const replaces = (T, x, z) => { const lon = T.lon + x / 111320 / Math.cos(T.lat * Math.PI / 180), lat = T.lat - z / 110990; return lon > BOX[0] && lon < BOX[2] && lat > BOX[1] && lat < BOX[3]; };

// ---- The city round a moving eye ----
// open(T, { base, ground, cover, quality, onSwap, onStreets, onRest }) gives { move(eye), push(x, z, r, y), roof(x, z, y), shift(dx, dy, dz), close() }.
// ground(x, z) is the land's height; cover(x, z), if given, is the share of tree crowns there, 0 to 1. onRest is called when all that is wanted has been sent.
export async function open(T, { base, ground, cover, quality = 1, onSwap, onStreets, onRest }) {
  base = new URL(base, document.baseURI).href; if (!cover && T.W?.coverAt) cover = (x, z) => { const c = T.W.coverAt(x, z); return typeof c === 'number' ? c : c[0]; }; const walls = await openWalls(T, { base, ground }), here = { lat: T.lat, lon: T.lon, elevation: T.elevation }; let ox = 0, oy = 0, oz = 0, shut = false, w = null, tell = null, told = null, last = null, when = 0; const asks = []; let asking = false;
  // The land's heights, worked out a few rows at a time so that no frame waits for them
  function answer() { if (shut) return; const t0 = performance.now(); while (asks.length && performance.now() - t0 < 3) { const q = asks[0]; q.h ??= new Float32Array(q.n * q.n); q.c ??= cover ? new Uint8Array(q.n * q.n) : null; q.j ??= 0; const v = q.z + q.j * q.step + oz; for (let i = 0; i < q.n; i++) { const u = q.x + i * q.step + ox, y = ground(u, v) - oy; q.h[q.j * q.n + i] = y === y ? y : -T.elevation - 9; if (q.c) q.c[q.j * q.n + i] = cover(u, v) * 255; } if (++q.j === q.n) { asks.shift(); tell({ id: q.id, h: q.h, c: q.c }, q.c ? [q.h.buffer, q.c.buffer] : [q.h.buffer]); } } if (asks.length) setTimeout(answer, 4); else asking = false; }
  const moved = t => { if (!ox && !oy && !oz) return t; t.box = t.box.map((v, i) => v + [ox, oy, oz][i % 3]); const [b, s] = t.boxes ? [t.boxes, 8] : t.inst ? [t.inst.buffer, 6] : [t.vert, 7], f = new Float32Array(b); for (let i = 0; i < f.length; i += s) { f[i] += ox; f[i + 1] += oy; f[i + 2] += oz; } const flat = (A, s) => { for (let i = 0; i < A.length; i += s) { A[i] += ox; A[i + 1] += oz; } }; if (t.park) for (let i = 0; i < t.park.length; i += 6) { t.park[i] += ox; t.park[i + 1] += oy; t.park[i + 2] += oz; } if (t.walk) for (let i = 0; i < t.walk.length; i += 5) flat(t.walk.subarray(i, i + 4), 2); t.roads?.forEach(r => flat(r.P, 2)); t.cables?.forEach(P => flat(P, 2)); return t; };
  const hear = m => { if (shut) return; if (m.ask) { asks.push(m.ask); if (!asking) { asking = true; answer(); } } else if (m.swap) { m.swap.add.forEach(moved); m.swap.ground = ground; onSwap(m.swap); } else if (m.streets) onStreets?.({ ...m.streets, x: m.streets.x + ox, z: m.streets.z + oz }); else if (m.rest) onRest?.(); else if (m.warn) console.warn('city', m.warn); };
  const start = async () => { told = null; const opened = { open: { T: { ...here }, base, quality } };
    try { w = new Worker(new URL('./build.js', import.meta.url), { type: 'module', name: 'first-light-city' }); w.onmessage = e => hear(e.data); tell = (m, L = []) => w.postMessage(m, L); w.onerror = async e => { console.warn('city worker', e.message); w = null; await alone(); }; } catch { return alone(); }
    async function alone() { const { engine } = await import('./build.js'), f = engine(m => setTimeout(() => hear(m), 0)); tell = m => f(m); f(opened).then(() => told && tell({ eye: told })); } tell(opened); };
  await start();
  return { push: walls.push, roof: walls.roof, get ready() { return walls.loaded; },
    move(eye) { walls.move(eye); const now = performance.now(); if (last && now - when < 200 && Math.hypot(eye[0] - last[0], eye[1] - last[1], eye[2] - last[2]) < 25) return; when = now; if (last && Math.hypot(eye[0] - last[0], eye[1] - last[1], eye[2] - last[2]) < 3) return; last = eye.slice(0, 3); told = [eye[0] - ox, eye[1] - oy, eye[2] - oz, ground(eye[0], eye[2]) - oy]; tell({ eye: told }); },
    // After a shift the pieces already sent are out of place, so everything is sent again
    async shift(dx, dy, dz) { ox += dx; oy += dy; oz += dz; walls.shift(dx, dy, dz); w?.terminate(); tell?.({ close: true }); asks.length = 0; last = null; await start(); },
    close() { shut = true; walls.close(); tell?.({ close: true }); w?.terminate(); } };
}

// ---- Where the walls are, for walking and flying. Answers at once, from outlines kept on the page ----
// openWalls(T, { base, ground }) gives { move(eye), push(x, z, r, y), roof(x, z, y), shift(dx, dy, dz), close() }. y is the height of the feet.
// push: the nearest [x, z] clear of every wall by r. Buildings whose roof is below the feet, or whose underside is over the head, don't count.
// roof: the highest roof or pier deck at that spot, or null. With y, only surfaces a person at y could stand on (no more than 0.7 m above the feet).
export async function openWalls(T, { base, ground }) {
  if (typeof document !== 'undefined') base = new URL(base, document.baseURI).href;
  const J = await (await fetch(base + 'data/index.json')).json(), CELL = 16, HEAD = 1.9, [W, S, E, N] = J.box, tiles = new Map(), cells = new Map(); let ox = 0, oy = 0, oz = 0, shut = false, w = null, mod = null;
  const kx = 111320 * Math.cos(T.lat * Math.PI / 180), X0 = (W - T.lon) * kx, Z0 = (T.lat - N) * 110990, TW = (E - W) * kx / J.grid[0], TH = (N - S) * 110990 / J.grid[1], here = { lat: T.lat, lon: T.lon, elevation: T.elevation };
  try { w = new Worker(new URL('./build.js', import.meta.url), { type: 'module', name: 'first-light-walls' }); w.onmessage = e => e.data.error ? (tiles.delete(e.data.key), console.warn('walls', e.data.error)) : take(e.data); w.onerror = () => { w = null; }; } catch { w = null; }
  const ask = async key => { tiles.set(key, null); const m = { T: here, base, key }; if (w) return w.postMessage(m); try { mod ??= await import('./build.js'); take(await mod.walls(m)); } catch (x) { tiles.delete(key); console.warn('walls', x); } };
  // d: p corners x, z; at: where each outline starts; h: height and underside above its foot, then its kind (0 building, 1 on a pier, 2 a pier's deck)
  function take(d) { if (shut) return; const t = { ...d, foot: new Float32Array(d.at.length - 1).fill(NaN) }; tiles.set(d.key, t); for (let i = 0; i + 1 < d.at.length; i++) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let k = d.at[i]; k < d.at[i + 1]; k++) { const x = d.p[k * 2], z = d.p[k * 2 + 1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } for (let a = Math.floor(x0 / CELL); a <= Math.floor(x1 / CELL); a++) for (let b = Math.floor(z0 / CELL); b <= Math.floor(z1 / CELL); b++) { const c = a * 65536 + b; let l = cells.get(c); if (!l) cells.set(c, l = []); l.push(t, i); } } }
  const sea = (x, z) => -T.elevation - (x * x + z * z) / 14640000;
  function foot(t, i) { let f = t.foot[i]; if (f === f) return f; let lo = 1e9, hi = -1e9; for (let k = t.at[i]; k < t.at[i + 1]; k++) { const g = ground(t.p[k * 2] + ox, t.p[k * 2 + 1] + oz) - oy; lo = Math.min(lo, g); hi = Math.max(hi, g); } const a = t.at[i], s = sea(t.p[a * 2], t.p[a * 2 + 1]), k = t.h[i * 3 + 2], fx = t.f[i * 2]; f = k === 2 ? s + t.h[i * 3] : k === 1 ? Math.max(lo, s + 3) : fx === fx ? Math.max(lo, Math.min(hi, ground(fx + ox, t.f[i * 2 + 1] + oz) - oy)) + .15 : Math.min((lo + hi) / 2, lo + 3); return t.foot[i] = f; }
  const top = (t, i) => t.h[i * 3 + 2] === 2 ? foot(t, i) : foot(t, i) + t.h[i * 3];
  const holds = (t, i, x, z) => { let c = false; const a = t.at[i], b = t.at[i + 1], p = t.p; for (let k = a, j = b - 1; k < b; j = k++) { const zk = p[k * 2 + 1], zj = p[j * 2 + 1]; if (zk > z !== zj > z && x < (p[j * 2] - p[k * 2]) * (z - zk) / (zj - zk) + p[k * 2]) c = !c; } return c; };
  const at = (x, z) => cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) || [];
  const ready = eye => { const x = eye[0] - ox - X0, z = eye[2] - oz - Z0; const L = []; for (const [i, j] of J.tiles) { const dx = Math.max(i * TW - x, 0, x - i * TW - TW), dz = Math.max(j * TH - z, 0, z - j * TH - TH), key = `${i}-${j}`; const d = Math.hypot(dx, dz); if (d < 700 && !tiles.has(key)) L.push([d, key]); } L.sort((a, b) => a[0] - b[0]).forEach(q => ask(q[1])); };
  const skip = (t, i, y) => t.h[i * 3 + 2] === 2 || (y > -1e8 && (y > top(t, i) - .5 || (t.h[i * 3 + 1] > 0 && y + HEAD < foot(t, i) + t.h[i * 3 + 1])));
  const clear = (x, z, r, y) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = at(x + a * r, z + b * r); for (let q = 0; q < l.length; q += 2) { const t = l[q], i = l[q + 1], p = t.p, s = t.at[i], e = t.at[i + 1]; if (skip(t, i, y)) continue; if (holds(t, i, x, z)) return false; for (let k = s, j = e - 1; k < e; j = k++) { const ax = p[j * 2], az = p[j * 2 + 1], ux = p[k * 2] - ax, uz = p[k * 2 + 1] - az, f = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1e-9))), dx = x - ax - ux * f, dz = z - az - uz * f; if (dx * dx + dz * dz < r * r - 1e-4) return false; } } } return true; };
  return { move: ready, get loaded() { return [...tiles.values()].every(Boolean); },
    push(x, z, r = .35, y = -1e9) { x -= ox; z -= oz; y -= oy; const X = x, Z = z;
      for (let go = 0; go < 6; go++) { let far = 0, mx = 0, mz = 0; const seen = new Set();
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = at(x + a * r, z + b * r); for (let q = 0; q < l.length; q += 2) { const t = l[q], i = l[q + 1], id = t.key + i; if (seen.has(id)) continue; seen.add(id); if (skip(t, i, y)) continue;
          const inside = holds(t, i, x, z), p = t.p, s = t.at[i], e = t.at[i + 1]; let best = 1e9, nx = 0, nz = 0; for (let k = s, j = e - 1; k < e; j = k++) { const ax = p[j * 2], az = p[j * 2 + 1], ux = p[k * 2] - ax, uz = p[k * 2 + 1] - az, l2 = ux * ux + uz * uz || 1e-9, f = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / l2)), dx = x - ax - ux * f, dz = z - az - uz * f, d = Math.hypot(dx, dz); if (d < best) { best = d; if (d > 1e-4) { nx = dx / d; nz = dz / d; } else { const n = Math.sqrt(l2); nx = uz / n; nz = -ux / n; if (inside) { nx = -nx; nz = -nz; } } } }
          const need = inside ? best + r : r - best; if (need > far) { far = need; const s = inside ? -1 : 1; mx = nx * s * (need + .002); mz = nz * s * (need + .002); } } }
        if (!far) return [x + ox, z + oz]; x += mx; z += mz; }
      if (clear(x, z, r, y)) return [x + ox, z + oz];
      for (let d = .15; d < 60; d *= 1.12) for (let k = 0, n = Math.ceil(8 + d * 3); k < n; k++) { const a = k / n * 6.2832, u = X + Math.cos(a) * d, v = Z + Math.sin(a) * d; if (clear(u, v, r, y)) return [u + ox, v + oz]; } // Squeezed between walls: the nearest open spot
      return [X + ox, Z + oz]; },
    roof(x, z, y = 1e9) { x -= ox; z -= oz; y -= oy; let best = null; const l = at(x, z); for (let q = 0; q < l.length; q += 2) if (holds(l[q], l[q + 1], x, z)) { const h = top(l[q], l[q + 1]); if (h <= y + .7 && (best === null || h > best)) best = h; } return best === null ? null : best + oy; },
    shift(dx, dy, dz) { ox += dx; oy += dy; oz += dz; }, close() { shut = true; w?.terminate(); cells.clear(); tiles.clear(); } };
}
