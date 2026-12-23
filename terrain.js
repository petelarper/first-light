// The land under the viewer: the sliding grids of anywhere.js, made ready for drawing. Axes: x east, y up, z south, metres from the origin.
import { onBridge, onBay } from './bridge.js';

// Block heights are kept in one byte: metres up to 100, then steps of two. The coarser grid holds the tallest thing in each cell, so it is taken down a little
const metres = v => v > 100 ? 100 + (v - 100) * 2 : v;

// Wraps a world of openWorld as the app uses it. ground(x, z): the land with the curve of the earth taken off
export function landOf(W) {
  const T = { W, lat: W.lat, lon: W.lon, elevation: W.elevation, dry: W.dry, grids: W.grids, queue: [], replaces: null, ground: (x, z) => W.heightAt(x, z) - (x * x + z * z) / 14640000 };
  // Heights for the skyline and for shadows, null beyond the land
  for (const g of W.grids) if (g.tall) g.built = g.tall.slice();
  T.sky = (x, z) => { const g = W.grids[W.grids.length - 1]; return Math.max(Math.abs(x - g.cx), Math.abs(z - g.cz)) > g.half ? null : T.ground(x, z); };
  W.onPatch = p => { if (p.heights) mend(T, p); T.queue.push(p); };
  return T;
}
// Puts right what the data gets wrong: bridges taken for land, and blocks on the very spot where someone stands
function mend(T, p) {
  const g = T.W.grids[p.k] || T.W.fine, { mpp, n } = g, bay = Math.abs(T.lat - 37.82) < 1.2 && Math.abs(T.lon + 122.43) < 1.4, gate = bay && onBridge(T), bays = bay && onBay(T), at = (i, j) => [(p.I + i + .5 - g.ox) * mpp, (p.J + j + .5 - g.oz) * mpp];
  if (!bay && !p.tall) return;
  if (p.tall) { p.shade = p.heights.slice(); g.built ??= new Uint8Array(n * n); for (let j = 0; j < p.h; j++) g.built.set(p.tall.subarray(j * p.w, (j + 1) * p.w), (p.y + j) * n + p.x); }
  for (let j = 0, q = 0; j < p.h; j++) for (let i = 0; i < p.w; i++, q++) { const low = bay && p.heights[q] + T.elevation < 2; if (!low && !p.tall?.[q]) continue; const [x, z] = at(i, j), o = (p.y + j) * n + p.x + i;
    if (low && (gate(x, z) || bays(x, z))) { p.heights[q] = g.h[o] = -T.elevation; if (p.shade) p.shade[q] = -T.elevation; p.cover[q * 4] = p.cover[q * 4 + 1] = 0; p.cover[q * 4 + 2] = p.cover[q * 4 + 3] = 255; g.cover.set(p.cover.subarray(q * 4, q * 4 + 4), o * 4); }
    if (p.tall?.[q]) { if (Math.hypot(x, z) < 60 || bay && gate(x, z) || T.replaces?.(x, z)) p.tall[q] = g.tall[o] = 0; else p.shade[q] += metres(p.tall[q]) * (mpp > 20 ? .75 : 1); } }
}
// A city has come with real buildings: the plain blocks where it stands go. Gives back patches for the whole of both grids that hold blocks
export function giveWay(T, replaces) {
  T.replaces = replaces;
  for (const g of T.W.grids) { if (!g.tall || !g.half) continue; const { n, mpp, h, tall, k } = g, shade = new Float32Array(n * n), m = n - 1, I0 = Math.round(g.cx / mpp + g.ox) - n / 2, J0 = Math.round(g.cz / mpp + g.oz) - n / 2;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (J0 + j & m) * n + (I0 + i & m); if (tall[o] && replaces((I0 + i + .5 - g.ox) * mpp, (J0 + j + .5 - g.oz) * mpp)) tall[o] = 0; shade[o] = h[o] + metres(tall[o]) * (mpp > 20 ? .75 : 1); }
    T.queue.push({ k, x: 0, y: 0, w: n, h: n, tall, shade }); }
}
// The block over a spot, in metres above the land
export function blockAt(T, x, z) { const g = T.W.grids[0]; if (!g.tall || Math.max(Math.abs(x - g.cx), Math.abs(z - g.cz)) > g.half * .8) return 0; const m = g.n - 1; return metres(g.tall[(Math.floor(z / g.mpp + g.oz) & m) * g.n + (Math.floor(x / g.mpp + g.ox) & m)]); }

// How high the tallest building stands near a spot, whether it is drawn as a block or by the city: metres above the land, from the packed heights (cells of 8 and 32 m)
export function builtAt(T, x, z) { for (const g of T.W.grids) if (g.built && Math.max(Math.abs(x - g.cx), Math.abs(z - g.cz)) < g.half * .95) { const m = g.n - 1; return metres(g.built[(Math.floor(z / g.mpp + g.oz) & m) * g.n + (Math.floor(x / g.mpp + g.ox) & m)]); } return 0; }

// ---- Textures: near and middle grid as two layers, the far one apart. shade holds the land with its blocks, one texture a grid, for the hill shadows ----
export function makeLand(gl) {
  const an = gl.getExtension('EXT_texture_filter_anisotropic'), A = gl.TEXTURE_2D_ARRAY, D = gl.TEXTURE_2D; let X = null, T = null, G = null, F4 = null, worn = [0, 0, 0];   // F4: where the finest grid (2 m, W.fine) stands. It is layer 2 of the height, slope and cover textures
  const tex = (kind, fmt, n, levels, smooth) => { const t = gl.createTexture(); gl.bindTexture(kind, t); if (kind === A) gl.texStorage3D(A, levels, fmt, n, n, 3); else gl.texStorage2D(D, levels, fmt, n, n);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST], [gl.TEXTURE_MAG_FILTER, smooth ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(kind, k, v); if (smooth && an) gl.texParameterf(kind, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t; };
  function open(land) {
    T = land; const g = T.W.grids; gl.activeTexture(gl.TEXTURE0);
    if (!X) X = { h: tex(A, gl.R32F, 1024, 1), s: tex(A, gl.RGBA16F, 1024, 7, true), c: tex(A, gl.RGBA8, 1024, 7, true), t: tex(A, gl.R8, 1024, 1), hF: tex(D, gl.R32F, 512, 1), sF: tex(D, gl.RGBA16F, 512, 5, true), cF: tex(D, gl.RGBA8, 512, 5, true), m: tex(D, gl.RGBA8, 1024, 7, true), sh: [tex(D, gl.R32F, 1024, 1), tex(D, gl.R32F, 1024, 1)] };
    if (!g[0].tall) { gl.bindTexture(A, X.t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); for (const k of [0, 1]) gl.texSubImage3D(A, 0, 0, 0, k, 1024, 1024, 1, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1 << 20)); }
    G = g.map((g, k) => ({ n: g.n, mpp: g.mpp, cx: 1e7, cz: 1e7, half: 0, ix: g.ox, iz: g.oz, ox: g.ox, oz: g.oz, hTex: k < 2 ? X.sh[k] : X.hF })); F4 = { cx: 1e7, cz: 1e7, half: 0, ox: 0, oz: 0 }; worn = [0, 0, 0, 0]; return G;
  }
  const flat = k => k === 2, layer = k => k === 3 ? 2 : k;
  const put = (k, kindA, kindD, level, x, y, w, h, fmt, type, data) => { if (!flat(k)) { gl.bindTexture(A, kindA); gl.texSubImage3D(A, level, x, y, layer(k), w, h, 1, fmt, type, data); } else { gl.bindTexture(D, kindD); gl.texSubImage2D(D, level, x, y, w, h, fmt, type, data); } };
  function smooth(k) { if (!worn[k]) return; if (!flat(k)) { gl.bindTexture(A, X.c); gl.generateMipmap(A); if (worn[3]) { gl.bindTexture(D, X.m); gl.generateMipmap(D); } worn[0] = worn[1] = worn[3] = 0; } else { gl.bindTexture(D, X.cF); gl.generateMipmap(D); worn[2] = 0; } }
  // Uploads waiting land, strictly in order, up to a budget in bytes. touch(k) is told of new heights. Returns whether anything changed
  function pump(budget, touch) {
    if (!T.queue.length) return false; gl.activeTexture(gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); let left = budget;
    while (T.queue.length && left > 0) { const p = T.queue.shift(), { k, x, y, w, h } = p, F = gl.FLOAT;
      if (!('w' in p)) { smooth(k); if (k === 3) { const g = T.W.fine; F4 = { cx: p.cx, cz: p.cz, half: p.half, ox: g.ox, oz: g.oz }; continue; } Object.assign(G[k], { cx: p.cx, cz: p.cz, half: p.half }); const g = T.W.grids[k]; G[k].ix = G[k].ox = g.ox; G[k].iz = G[k].oz = g.oz; continue; }
      if (p.heights) { put(k, X.h, X.hF, 0, x, y, w, h, gl.RED, F, p.heights); left -= p.heights.byteLength * 4; put(k, X.c, X.cF, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p.cover); worn[k] = 1;
        p.slopes.forEach((s, l) => { if (s && l < (flat(k) ? 5 : 7)) put(k, X.s, X.sF, l, x >> l, y >> l, Math.max(1, w >> l), Math.max(1, h >> l), gl.RGBA, gl.HALF_FLOAT, s); }); }
      if (p.ground) { gl.bindTexture(D, X.m); gl.texSubImage2D(D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p.ground); }
      if (p.tall) { gl.bindTexture(A, X.t); gl.texSubImage3D(A, 0, x, y, k, w, h, 1, gl.RED, gl.UNSIGNED_BYTE, p.tall); }
      if (k < 2) { gl.bindTexture(D, X.sh[k]); gl.texSubImage2D(D, 0, x, y, w, h, gl.RED, F, p.shade || p.heights); left -= w * h * 4; } if (k < 3) touch(k); }
    return true;
  }
  const uG = new Float32Array(16), uGC = new Float32Array(16);
  return { open, pump, get G() { return G; }, uniforms() { G.forEach((g, i) => { uG.set([g.n, 1 / g.mpp, g.half, 0], i * 4); uGC.set([g.cx, g.cz, g.ox, g.oz], i * 4); }); uG.set([1024, .5, F4.half, 0], 12); uGC.set([F4.cx, F4.cz, F4.ox, F4.oz], 12); return [uG, uGC]; }, get tex() { return X; } };
}
// Coasts with dry summers and wet winters, where the grass is green in winter and gold in summer
export const dryer = (lat, lon) => { const box = (w, s, e, n) => { const f = Math.min((lon - w), (e - lon), (lat - s), (n - lat)); return Math.max(0, Math.min(1, f / 1.5)); }; return Math.max(box(-125.5, 31, -116, 42), box(-10.5, 34, 37, 45), box(16, -36, 24, -31), box(114, -36, 124, -30), box(-73.5, -39, -69.5, -30)); };
