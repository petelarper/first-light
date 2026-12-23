// The Golden Gate Bridge, from its published measurements: 1,280 m between the towers, 343 m side spans, towers 227 m high, roadway about 75 m above the water.
// Returns triangles in the frame of a place (metres from it, x east, y up from its ground, z south), or null when the bridge is too far away to matter.
// Whether a spot lies on the bridge, where the building data has the bridge itself as a building
export function onBridge(T) {
  const k = 111320 * Math.cos(T.lat * Math.PI / 180), [S, N] = TOWERS.map(([la, lo]) => [(lo - T.lon) * k, (T.lat - la) * 110990]), L = Math.hypot(N[0] - S[0], N[1] - S[1]), u = [(N[0] - S[0]) / L, (N[1] - S[1]) / L];
  return (x, z) => { const a = (x - S[0]) * u[0] + (z - S[1]) * u[1], c = (z - S[1]) * u[0] - (x - S[0]) * u[1]; return Math.abs(c) < 80 && a > -SIDE - 60 && a < L + SIDE + 60; };
}
// The Bay Bridge comes with the city, but its water is cleared here in the same way
const BAY = [[[37.7879, -122.3889], [37.8082, -122.3671]], [[37.8124, -122.3634], [37.8168, -122.3546], [37.8224, -122.3290]]];
export function onBay(T) {
  const k = 111320 * Math.cos(T.lat * Math.PI / 180), legs = BAY.flatMap(l => l.slice(1).map((b, i) => [l[i], b].flatMap(([la, lo]) => [(lo - T.lon) * k, (T.lat - la) * 110990])));
  return (x, z) => legs.some(([a, b, c, d]) => { const u = c - a, v = d - b, t = Math.max(0, Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v))); return Math.hypot(x - a - t * u, z - b - t * v) < 80; });
}
const TOWERS = [[37.81449, -122.47765], [37.8259, -122.4792]], SIDE = 343, TOP = 227, DECK = 74, HALF = 13.7;
// Kinds of surface, told to the shader in scene.js: painted steel, concrete, roadway, open truss, railing, lamp
const STEEL = 0, STONE = 1, ROAD = 2, TRUSS = 3, RAIL = 4, LAMP = 5, ROPE = 6, GLASS = 7, CAR = 8;
// mat holds, for every corner, where it is on the bridge (along, up, across) and its surface. The last `fine` corners are only worth drawing from close by
export function bridge(T) {
  const k = 111320 * Math.cos(T.lat * Math.PI / 180), at = ([la, lo]) => [(lo - T.lon) * k, (T.lat - la) * 110990], [S, N] = TOWERS.map(at);
  if (Math.hypot(S[0], S[1]) > 45000) return null;
  const L = Math.hypot(N[0] - S[0], N[1] - S[1]), u = [(N[0] - S[0]) / L, (N[1] - S[1]) / L], w = [-u[1], u[0]]; let P = [], M = [], A = [], kind = STEEL;   // u along the bridge, w across it
  const world = ([a, y, c]) => { const x = S[0] + u[0] * a + w[0] * c, z = S[1] + u[1] * a + w[1] * c; return [x, y - T.elevation - (x * x + z * z) / 14640000, z]; };
  const quad = (a, b, c, d, n) => { const l = Math.hypot(...n), m = [(u[0] * n[0] + w[0] * n[2]) / l, n[1] / l, (u[1] * n[0] + w[1] * n[2]) / l]; for (const q of [a, b, c, a, c, d]) { P.push(...world(q)); M.push(...m); A.push(...q, kind); } };
  const box = (a0, a1, y0, y1, c0, c1) => { quad([a0, y0, c0], [a0, y1, c0], [a0, y1, c1], [a0, y0, c1], [-1, 0, 0]); quad([a1, y0, c0], [a1, y1, c0], [a1, y1, c1], [a1, y0, c1], [1, 0, 0]); quad([a0, y0, c0], [a1, y0, c0], [a1, y1, c0], [a0, y1, c0], [0, 0, -1]); quad([a0, y0, c1], [a1, y0, c1], [a1, y1, c1], [a0, y1, c1], [0, 0, 1]); quad([a0, y1, c0], [a1, y1, c0], [a1, y1, c1], [a0, y1, c1], [0, 1, 0]); quad([a0, y0, c0], [a1, y0, c0], [a1, y0, c1], [a0, y0, c1], [0, -1, 0]); };
  // A round bar between two points: n sides
  const rod = (p, q, r, n = 4) => { const d = q.map((v, i) => v - p[i]), l = Math.hypot(...d) || 1, f = d.map(v => v / l), g = Math.abs(f[2]) > .8 ? [0, 1, 0] : [0, 0, 1]; let a = [f[1] * g[2] - f[2] * g[1], f[2] * g[0] - f[0] * g[2], f[0] * g[1] - f[1] * g[0]]; const m = Math.hypot(...a); a = a.map(v => v / m); const b = [f[1] * a[2] - f[2] * a[1], f[2] * a[0] - f[0] * a[2], f[0] * a[1] - f[1] * a[0]];
    const dir = t => a.map((v, i) => v * Math.cos(t) + b[i] * Math.sin(t)), o = (c, e) => c.map((v, i) => v + e[i] * r); for (let i = 0; i < n; i++) { const t = (i + .5) / n * 6.28319, t2 = (i + 1.5) / n * 6.28319, e = dir(t), e2 = dir(t2); quad(o(p, e), o(q, e), o(q, e2), o(p, e2), e.map((v, i) => v + e2[i])); } };
  // An upright rope of three sides. Its normals point out from its middle through each corner, so that the shader can make it wider without parting its sides.
  // In place of its place on the bridge each point carries the way to the middle of its pair, m along the bridge: far off, the shader draws the two as one
  const rope = (x, c, y0, y1, r, m) => { for (let i = 0; i < 3; i++) { const [s, t] = [i, i + 1].map(k => [Math.cos(k * 2.0944), Math.sin(k * 2.0944)]); for (const [e, y] of [[s, y0], [s, y1], [t, y1], [s, y0], [t, y1], [t, y0]]) { const q = [x + e[0] * r, y, c + e[1] * r]; P.push(...world(q)); M.push(u[0] * e[0] + w[0] * e[1], 0, u[1] * e[0] + w[1] * e[1]); A.push(u[0] * m, q[1], u[1] * m, kind); } } };
  // The road rises gently to the middle
  const deck = a => DECK - 4 + 6 * (1 - ((a - L / 2) / (L / 2 + SIDE)) ** 2), ends = [-SIDE - 330, L + SIDE + 260], far = [], step = L / 84;
  const cable = a => a < 0 ? TOP + 1 + (a / SIDE) * (TOP - DECK - 3) + 9 * 4 * (a / SIDE) * (1 + a / SIDE) : a > L ? cable(L - a) : deck(L / 2) + 3 + (TOP - DECK - 4) * (2 * a / L - 1) ** 2;
  const LEG = [[13, DECK - 6, 8.1, 4.9], [DECK - 6, 116, 7.2, 4.5], [116, 157, 6.3, 4.1], [157, 193, 5.4, 3.7], [193, TOP - 3, 4.6, 3.3]], STRUT = [[116, 12.5], [157, 11], [193, 9.6], [TOP - 5, 8.4]];
  for (const a of [0, L]) {
    // Each leg is a bundle of upright cells that steps in as it climbs: a core, with ribs standing out from every face
    kind = STEEL; for (const s of [-1, 1]) { for (const [y0, y1, d, c] of LEG) { const m = s * HALF; box(a - d + .55, a + d - .55, y0, y1, m - c + .4, m + c - .4); for (const e of [-1, 1]) { for (const f of [-.62, .62]) box(...[a + e * (d - .55), a + e * d].sort((p, q) => p - q), y0, y1 - 2.4, m + f * c - c * .27, m + f * c + c * .27); for (const f of [-.7, 0, .7]) box(a + f * d - d * .22, a + f * d + d * .22, y0, y1 - (f ? 2.4 : 0), ...[m + e * (c - .4), m + e * c].sort((p, q) => p - q)); } }
      box(a - 3.4, a + 3.4, TOP - 3, TOP - .4, s * HALF - 2.6, s * HALF + 2.6); box(a - 2.4, a + 2.4, TOP - .4, TOP + 1.8, s * HALF - 1.3, s * HALF + 1.3); }
    // The cross struts over the road: a deep panel with upright ribs, a ledge along its top and foot, and stepped corners below
    const I = HALF - 3; for (const [y, h] of STRUT) { box(a - 2.5, a + 2.5, y - h / 2, y + h / 2, -I, I); for (const [q, t] of [[y + h / 2 - .5, 1.1], [y - h / 2 + .4, .8]]) box(a - 3.3, a + 3.3, q - t / 2, q + t / 2, -I, I); for (const e of [-1, 1]) { for (const [d, t] of [[2.6, 1.6], [1.5, 3.2], [.7, 5]]) box(a - 2.3, a + 2.3, y - h / 2 - t, y - h / 2, ...[e * (I - .2), e * (I - .2 - d)].sort((p, q) => p - q)); } far.push(() => { for (const e of [-1, 1]) for (let i = 0; i < 9; i++) { const c = (i - 4) * 2.1; box(...[a + e * 2.5, a + e * 3.05].sort((p, q) => p - q), y - h / 2 + .8, y + h / 2 - 1, c - .42, c + .42); } }); }
    // Under the road two great crosses hold the legs together
    for (const [y0, y1] of [[15, 40], [42, DECK - 10]]) for (const e of [-1, 1]) for (const f of [-4.5, 4.5]) rod([a + f, y0, -e * (HALF - 3)], [a + f, y1, e * (HALF - 3)], 1.15); for (const y of [14.5, 41, DECK - 9.4]) box(a - 5.6, a + 5.6, y - 1.5, y + 1.5, -I, I);
    kind = LAMP; for (const s of [-1, 1]) box(a - .5, a + .5, TOP + 1.8, TOP + 3, s * HALF - .5, s * HALF + .5);
    // The piers; the southern one stands inside a wide oval ring of concrete
    kind = STONE; for (const s of [-1, 1]) { box(a - 11, a + 11, -8, 10, s * HALF - 7.6, s * HALF + 7.6); box(a - 9.6, a + 9.6, 10, 13, s * HALF - 6.2, s * HALF + 6.2); } box(a - 8, a + 8, -8, 9, -HALF, HALF);
    if (!a) for (let i = 0; i < 28; i++) { const p = (t, r) => [Math.cos(t) * 27 * r, Math.sin(t) * 47 * r], [t, t2] = [i, i + 1].map(v => v / 28 * 6.28319), [q, q2, o, o2] = [p(t, 1), p(t2, 1), p(t, .84), p(t2, .84)]; quad([q[0], -8, q[1]], [q[0], 5, q[1]], [q2[0], 5, q2[1]], [q2[0], -8, q2[1]], [Math.cos(t) * 47, 0, Math.sin(t) * 27]); quad([q[0], 5, q[1]], [o[0], 5, o[1]], [o2[0], 5, o2[1]], [q2[0], 5, q2[1]], [0, 1, 0]); quad([o[0], -8, o[1]], [o[0], 5, o[1]], [o2[0], 5, o2[1]], [o2[0], -8, o2[1]], [-Math.cos(t), 0, -Math.sin(t)]); }
  }
  // Roadway, walks, the open stiffening truss on each side, its bracing below, and the railings
  for (let a = ends[0]; a < ends[1] - 1; a += step * 2) { const b = Math.min(a + step * 2, ends[1]), p = deck(a), q = deck(b), H = 13.7, D = 7.6; const flat = (y, c0, c1, n) => quad([a, p + y, c0], [b, q + y, c0], [b, q + y, c1], [a, p + y, c1], [0, n, 0]), side = (y0, y1, c, n) => quad([a, p + y0, c], [b, q + y0, c], [b, q + y1, c], [a, p + y1, c], [0, 0, n]);
    kind = ROAD; flat(0, -9.4, 9.4, 1); kind = STONE; for (const e of [-1, 1]) { flat(.3, ...(e < 0 ? [-H + .3, -9.4] : [9.4, H - .3]), 1); side(0, .3, e * 9.4, -e); }
    kind = STEEL; flat(-1.1, -H, H, -1); for (const e of [-1, 1]) { side(-1.2, .35, e * H, e); side(-D - .5, -D + .4, e * H, e); flat(-D + .4, e * H - .5, e * H + .5, 1); flat(-D - .5, e * H - .5, e * H + .5, -1); kind = TRUSS; side(-D + .4, -1.2, e * H, e); side(-D + .4, -1.2, e * (H - .7), -e); kind = RAIL; side(.35, 1.65, e * (H - .1), e); side(.3, 1.3, e * 9.5, -e); kind = STEEL; }
    far.push(() => { kind = STEEL; for (let i = 0; i < 4; i++) { const c = a + (b - a) * i / 4, y = deck(c) - D, d = a + (b - a) * (i + 1) / 4; rod([c, y, -H], [c, y, H], .32); rod([c, y, i & 1 ? -H : H], [d, y, i & 1 ? H : -H], .26); } }); }
  // Cables, the ropes that hang from them in fours, and the bands that grip them
  for (const s of [-1, 1]) for (let i = -23; i < 107; i++) { const a = Math.max(-SIDE, i * step), b = Math.min(a + step, L + SIDE); if (b <= a + .5) continue; const c = s * HALF; kind = STEEL; rod([a, cable(a), c], [b, cable(b), c], .52, 5);
    const y = cable(a), d = deck(a); if (y < d + 2 || i % 84 === 0) continue; kind = ROPE; for (const e of [-.32, .32]) rope(a + e, c, d - .5, y, .075, -e); far.push(() => { kind = STEEL; rod([a - .5, cable(a - .5), c], [a + .5, cable(a + .5), c], .72, 6); }); }
  // Lamp posts, an arm over the road and a warm lamp
  for (const s of [-1, 1]) for (let a = ends[0] + 20; a < ends[1]; a += step * 3) { const y = deck(a), c = s * 10.2; kind = LAMP; box(a - .35, a + .35, y + 8.2, y + 8.7, ...[c - s * 2.4, c - s * 1.5].sort((p, q) => p - q)); far.push(() => { kind = STEEL; rod([a, y, c], [a, y + 8.6, c], .16); rod([a, y + 8.6, c], [a, y + 9, c - s * 2.2], .12); }); }
  // Concrete pylons at both ends of the hanging part, and the steel arch over Fort Point
  kind = STONE; for (const a of [-SIDE - 6, -SIDE - 108, L + SIDE + 6]) for (const e of [-1, 1]) { const c = e * 16.5, y = deck(a); box(a - 7, a + 7, -5, y - 8, c - 4.6, c + 4.6); box(a - 6, a + 6, y - 8, y + 5, c - 3.2, c + 3.2); box(a - 4.6, a + 4.6, y + 5, y + 8, c - 2.4, c + 2.4); for (const f of [-3.4, 0, 3.4]) for (const g of [-1, 1]) box(a + f - .8, a + f + .8, 0, y - 10, ...[c + g * 4.6, c + g * 5.1].sort((p, q) => p - q)); }
  { const a0 = -SIDE - 101, a1 = -SIDE - 13, y = f => 24 + (deck(a0) - 12 - 24) * (1 - (2 * f - 1) ** 2); kind = STEEL; for (const e of [-1, 1]) for (let i = 0; i < 12; i++) { const f = i / 12, g = (i + 1) / 12, p = a0 + (a1 - a0) * f, q = a0 + (a1 - a0) * g, c = e * 12; rod([p, y(f), c], [q, y(g), c], .8); rod([p, y(f) - 4.5, c], [q, y(g) - 4.5, c], .7); rod([p, i & 1 ? y(f) : y(f) - 4.5, c], [q, i & 1 ? y(g) - 4.5 : y(g), c], .35); rod([p, y(f), c], [p, deck(p) - 7.6, c], .45); if (e > 0) rod([p, y(f), -c], [p, y(f), c], .4); } }
  // Steel legs under the approaches
  for (const [a0, a1] of [[ends[0] + 15, -SIDE - 118], [L + SIDE + 40, ends[1] - 5]]) for (let a = a0; a < a1; a += 38) { for (const e of [-1, 1]) rod([a, 0, e * 11.5], [a, deck(a) - 7.6, e * 10.5], .9); rod([a, deck(a) - 26, -11], [a, deck(a) - 9, 11], .4); rod([a, deck(a) - 26, 11], [a, deck(a) - 9, -11], .4); }
  // Traffic: six lanes, thicker on one side as at evening. Only drawn from close by
  far.push(() => { for (let i = 0; i < 6; i++) { const c = -7.75 + i * 3.1, dir = c < 0 ? 1 : -1; for (let a = ends[0] + (i * 37) % 60, n = i * 11; a < ends[1]; n++) { const v = n * 2654435761 % 997 / 997, big = v > .93, l = big ? 10 : 4.5, h = big ? 3.3 : .95, y = deck(a); kind = CAR + (big ? 0 : n * 7 % 5); box(a - l / 2, a + l / 2, y + .28, y + h, c - .92, c + .92); if (!big) { kind = GLASS; box(a - 1.3 - dir * .25, a + 1.2 - dir * .25, y + h, y + 1.45, c - .78, c + .78); } a += (dir > 0 ? 26 : 48) + v * 60; } } });
  const all = P.length / 3; for (const f of far) f();
  return { pos: new Float32Array(P), nor: new Float32Array(M), mat: new Float32Array(A), fine: P.length / 3 - all, ends: [world([0, 0, 0]), world([L, 0, 0])] };
}
