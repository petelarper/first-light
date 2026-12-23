// The sums behind the map: how high the land stands toward the sun, from map tiles of elevation. Runs in a worker, a page or Node.
// Everything is in web-mercator "world" units: x and y from 0 to 1 across the whole world, y running south.
export const RAD = Math.PI / 180, EARTH = 40075016.686, CURVE = 1 / (2 * 7320000);   // CURVE matches light.js: the earth's curve less ordinary refraction
export const lonX = lon => (lon + 180) / 360;
export const latY = lat => (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2;
export const xLon = x => x * 360 - 180;
export const yLat = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD;
export const metresPerWorld = lat => EARTH * Math.cos(lat * RAD);
export const REACH = 120000;   // how far off a mountain can still hide the sun, metres

// The tiles needed to look toward `azimuths` from every point of a box: fine ones close by, coarser ones further off.
// floor: the coarsest zoom there is.
// box: { x0, y0, x1, y1 } in world units. Returns levels, finest first: { z, tx0, ty0, nx, ny, from, to } with from/to in metres.
export function plan(box, z, azimuths, lat, floor = 5, reach = REACH) {
  const M = metresPerWorld(lat), levels = [];
  let from = 0;
  for (let k = z; ; k = Math.min(k, Math.max(floor, k - 2))) {
    const n = 2 ** k, px = M / n / 256, last = k <= floor || from + px * 110 > reach, to = last ? reach : px * 110;
    let { x0, y0, x1, y1 } = box;
    for (const a of azimuths) { const dx = Math.sin(a * RAD) * to / M, dy = -Math.cos(a * RAD) * to / M; x0 = Math.min(x0, box.x0 + dx); x1 = Math.max(x1, box.x1 + dx); y0 = Math.min(y0, box.y0 + dy); y1 = Math.max(y1, box.y1 + dy); }
    const pad = 1 / n / 256, tx0 = Math.floor((x0 - pad) * n), ty0 = Math.max(0, Math.floor((y0 - pad) * n)), tx1 = Math.floor((x1 + pad) * n), ty1 = Math.min(n - 1, Math.floor((y1 + pad) * n));
    levels.push({ z: k, tx0, ty0, nx: tx1 - tx0 + 1, ny: ty1 - ty0 + 1, from, to });
    if (last) return levels;
    from = to;
  }
}

// Joins the tiles of a plan into one grid per level. tile(z, x, y) gives a 256 x 256 Float32Array, or null where there is none.
export async function gather(levels, tile) {
  let missing = 0, all = 0;
  const grids = await Promise.all(levels.map(async L => {
    const w = L.nx * 256, h = L.ny * 256, d = new Float32Array(w * h), n = 2 ** L.z, jobs = [];
    for (let j = 0; j < L.ny; j++) for (let i = 0; i < L.nx; i++) jobs.push((async () => {
      const own = L === levels[0], t = await tile(L.z, ((L.tx0 + i) % n + n) % n, L.ty0 + j).catch(() => null); if (own) all++;
      if (!t) { if (own) missing++; return; }   // only the tiles of the place itself count; far ones missing just means nothing seen there
      for (let r = 0; r < 256; r++) d.set(t.subarray(r * 256, r * 256 + 256), (j * 256 + r) * w + i * 256);
    })());
    await Promise.all(jobs);
    let top = 0; for (let i = 0; i < d.length; i++) { if (d[i] < 0) d[i] = 0; else if (d[i] > top) top = d[i]; }   // the sea is flat: its floor comes as negative heights
    return { ...L, w, h, d, top, s: n * 256, ox: L.tx0 * 256 + .5, oy: L.ty0 * 256 + .5 };
  }));
  return { grids, missing, all };
}

function at(g, x, y) {
  let u = x * g.s - g.ox, v = y * g.s - g.oy;
  u = u < 0 ? 0 : u > g.w - 1.001 ? g.w - 1.001 : u; v = v < 0 ? 0 : v > g.h - 1.001 ? g.h - 1.001 : v;
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * g.w + i, d = g.d;
  return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + g.w] * (1 - a) + d[k + g.w + 1] * a) * b;
}
export const groundAt = (grids, x, y) => at(grids[0], x, y);

// The tangent of the angle up to the skyline from (x, y), looking along a bearing. `stop`: give up once it is this high.
// `far`, if given, receives the distance of the ridge that makes the skyline.
export function skyline(grids, x, y, eye, sin, cos, M, stop = Infinity, start = 0, far) {
  let best = -1, tops = grids.reduce((m, g) => Math.max(m, g.top), -1e9), q = 0, g = grids[0];
  const px = M / g.s;
  for (let d = Math.max(start, px); d < REACH; d += Math.max(px * .8, d * .03)) {
    while (d > g.to && q < grids.length - 1) g = grids[++q];
    const drop = d * d * CURVE;
    if ((tops - drop - eye) / d <= best) break;   // nothing further off can stand higher
    const t = (at(g, x + sin * d / M, y - cos * d / M) - drop - eye) / d;
    if (t > best) { best = t; if (far) far[0] = d; if (t > stop) break; }
  }
  return best;
}

// Where the sun is as it goes down: path is [{ alt, az }] from high to low, degrees, the last one at sunset.
// Returns the altitude (degrees) at which the sun's last edge is lost behind the land; path's last altitude or lower means it stays to the end.
export function lostAt(path, sky) {
  const end = path[path.length - 1]; let lo = sky(end), a = end;
  if (lo <= end.alt) return lo;
  for (let i = path.length - 2; i >= 0; i--) {
    const b = path[i], hi = sky(b);
    if (hi <= b.alt) {   // clear here, hidden lower down: join the two skylines up and find where the sun crosses
      const u = (b.alt - hi) / ((b.alt - hi) + (lo - a.alt)); return b.alt + (a.alt - b.alt) * u;
    }
    a = b; lo = hi;
  }
  return 90;
}

// One value for each cell of a w x h grid over box: the altitude at which the sun is lost (degrees), as in lostAt
export function sunsetGrid(grids, box, w, h, path, lat) {
  const M = metresPerWorld(lat), out = new Float32Array(w * h), P = path.map(p => ({ ...p, s: Math.sin(p.az * RAD), c: Math.cos(p.az * RAD) }));
  let k = 0;
  for (let j = 0; j < h; j++) { const y = box.y0 + (box.y1 - box.y0) * (j + .5) / h;
    for (let i = 0; i < w; i++, k++) { const x = box.x0 + (box.x1 - box.x0) * (i + .5) / w, eye = groundAt(grids, x, y) + 2;
      out[k] = lostAt(P, p => Math.atan(skyline(grids, x, y, eye, p.s, p.c, M)) / RAD); } }
  return out;
}

// 1 where the sun reaches the ground now, 0 where the land shades it. sun: { alt, az, dx, dy }, dx and dy the change in altitude across the box.
export function shadeGrid(grids, box, w, h, sun, lat) {
  const M = metresPerWorld(lat), out = new Float32Array(w * h), s = Math.sin(sun.az * RAD), c = Math.cos(sun.az * RAD);
  let k = 0;
  for (let j = 0; j < h; j++) { const v = (j + .5) / h, y = box.y0 + (box.y1 - box.y0) * v;
    for (let i = 0; i < w; i++, k++) { const u = (i + .5) / w, x = box.x0 + (box.x1 - box.x0) * u, a = sun.alt + sun.dx * (u - .5) + sun.dy * (v - .5);
      const t = skyline(grids, x, y, groundAt(grids, x, y) + 1, s, c, M, Math.tan((a + .3) * RAD));
      out[k] = Math.min(1, Math.max(0, (a + .27 - Math.atan(t) / RAD) / .54)); } }
  return out;
}

// All round one spot, every 5 degrees from north: sky = skyline (tenths of a degree), clear = 1 where the view passes over treetops, far = km to the skyline, sea = 1 where the skyline is the sea.
// tree(bearing index, metres) can say whether trees stand there; without it any land from 90 m out is taken to be wooded.
const CANOPY = 15;
export function profile(grids, x, y, lat, tree, bearings = 72, first = 0) {
  const M = metresPerWorld(lat), eye = groundAt(grids, x, y) + 2, sky = [], clear = [], far = [], sea = [];
  for (let b = first; b < first + bearings; b++) {
    const s = Math.sin(b * 5 * RAD), c = Math.cos(b * 5 * RAD), f = [0], t = skyline(grids, x, y, eye, s, c, M, Infinity, 15, f);
    let ok = 1;
    for (let d = tree ? 25 : 90; d < 1500 && ok; d *= 1.12) if (!tree || tree(b, d)) if ((groundAt(grids, x + s * d / M, y - c * d / M) + CANOPY - eye) / d > Math.max(t, 0) + .012) ok = 0;
    sky.push(Math.round(Math.atan(t) / RAD * 10)); clear.push(ok); far.push(Math.round(f[0] / 100) / 10);
    let g = 0; while (f[0] > grids[g].to && g < grids.length - 1) g++; sea.push(at(grids[g], x + s * f[0] / M, y - c * f[0] / M) <= .5 ? 1 : 0);
  }
  return { sky, clear, far, ...(sea.includes(1) ? { sea } : {}), ground: Math.round(eye - 2) };
}
