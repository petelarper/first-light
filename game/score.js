// Judges a picture from what was really there: where the sun stood, whether the hills let it through, what the lens took in.
// No page and no drawing in here, so it can be tested alone. The weights are taste, written down; nobody's photographs were measured for them.
// world: { ground(lat, lon) metres above the sea or null, lit(lat, lon, min), sun(min) { azimuth, altitude, hills, up }, times, water(lat, lon), project?(lat, lon, up) }
import { SUBJECTS, SUBJECT } from './content.js';

const RAD = Math.PI / 180, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, apart = (a, b) => ((a - b + 540) % 360) - 180, bell = (x, w) => Math.exp(-x * x / (2 * w * w));
const CURVE = 1 / 14640000, KY = 110990;
export const clock = m => { m = (Math.round(m) + 2880) % 1440; const h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

// Where a direction or a spot falls in the finished picture: u and v run from -1 to 1, left to right and bottom to top
function camera(s, eye) {
  const a = s.az * RAD, p = s.pitch * RAD, r = (s.roll || 0) * RAD, kx = 111320 * Math.cos(s.lat * RAD), F = [Math.sin(a) * Math.cos(p), Math.sin(p), Math.cos(a) * Math.cos(p)], R = [Math.cos(a), 0, -Math.sin(a)], U = [-Math.sin(a) * Math.sin(p), Math.cos(p), -Math.cos(a) * Math.sin(p)], dot = (q, d) => q[0] * d[0] + q[1] * d[1] + q[2] * d[2];
  const put = d => { const f = dot(F, d); if (f <= 1e-6) return null; const x = dot(R, d) / f, y = dot(U, d) / f; return { u: (x * Math.cos(r) + y * Math.sin(r)) / s.tx, v: (-x * Math.sin(r) + y * Math.cos(r)) / s.ty }; };
  return { put, kx,
    dir: (az, alt) => put([Math.sin(az * RAD) * Math.cos(alt * RAD), Math.sin(alt * RAD), Math.cos(az * RAD) * Math.cos(alt * RAD)]),
    spot(lat, lon, top) { const x = (lon - s.lon) * kx, n = (lat - s.lat) * KY, d = Math.hypot(x, n), q = put([x, top - eye - d * d * CURVE, n]); return q && { ...q, d }; },
    ray(u, v) { const x = u * s.tx, y = v * s.ty, X = x * Math.cos(r) - y * Math.sin(r), Y = x * Math.sin(r) + y * Math.cos(r), d = [0, 1, 2].map(i => F[i] + R[i] * X + U[i] * Y), l = Math.hypot(...d); return d.map(q => q / l); } };
}
const inside = (q, m = .96) => q && Math.abs(q.u) < m && Math.abs(q.v) < m;

// Is there nothing but air between the eye and the top of a thing? Its own slopes don't count
function clearTo(s, eye, w, q, top, own) {
  const x = (q.lon - s.lon), n = (q.lat - s.lat), d = Math.hypot(x * 111320 * Math.cos(s.lat * RAD), n * KY), end = d - own; let step = 6;
  for (let t = 12; t < end; t += step) { const h = w.ground(s.lat + n * t / d, s.lon + x * t / d); if (h === null) return true; if (h > eye + (top - eye) * t / d + CURVE * t * (t - d) + 1) return false; step = Math.max(6, t * .02); }
  return true;
}
// The facts of a picture. light: only what a hint three times a second can afford
export function read(s, w, light = false) {
  const g = w.ground(s.lat, s.lon) ?? 0, eye = Math.max(Number.isFinite(s.asl) ? s.asl : -1e9, g + 1.7 + (s.high || 0)), C = camera(s, eye), sun = w.sun(s.min), T = w.times || {}, noon = T.noon ?? 720, am = s.min < noon;
  const f = { sun, alt: sun.altitude, am, facing: Math.abs(apart(s.az, sun.azimuth)), eye, high: s.high || 0, mm: s.mm, roll: s.roll || 0, clouds: s.clouds || { low: 0, mid: 0, high: 0, fog: 0 }, T };
  f.up = sun.up ?? sun.altitude > (sun.hills ?? -.8); f.over = sun.altitude - (sun.hills ?? 0);   // degrees between the sun and the hills under it
  f.sunAt = C.dir(sun.azimuth, sun.altitude); f.sunIn = !!inside(f.sunAt) && f.up; f.level = C.dir(s.az, 0)?.v ?? null;
  // Minutes to when the sun goes (evening) or since it came (morning), counting the hills
  // Under a steep wall the sun can be gone before noon, or not come until after it: then that half of the day has no such minute
  const edge = am ? (T.seen != null && T.seen < noon ? T.seen : null) : T.gone != null && T.gone > noon ? T.gone : null; f.edge = edge; f.end = am ? T.rise ?? null : T.set ?? null; f.left = edge == null ? null : am ? s.min - edge : edge - s.min;
  const flat = am ? T.rise : T.set; f.after = flat == null ? null : am ? flat - s.min : s.min - flat;   // minutes the sun has been, or will be, under the true horizon
  f.subjects = [];
  for (const q of SUBJECTS) { if (s.region && q.region !== s.region) continue; const far = Math.hypot((q.lon - s.lon) * C.kx, (q.lat - s.lat) * KY); if (far > 90000 || far < 20) continue;
    const top = q.top ?? (w.ground(q.lat, q.lon) ?? 0) + q.up, at = C.spot(q.lat, q.lon, top); let seen = inside(at) ? at : null;
    if (q.near) for (const [a, b] of q.near) { const t = C.spot(a, b, 200); if (inside(t) && !seen) seen = t; }
    if (!seen) continue; const share = Math.max(q.tall / far / (2 * s.ty), Math.min(q.wide, q.tall * 2) / far / (2 * s.tx)); if (share < .035) continue;
    const pr = q.city && w.project?.(q.lat, q.lon, q.up ?? 150); if (pr && pr.clear === false && !q.near) continue; if (!clearTo(s, eye, w, q, top, Math.min(far * .3, q.city ? 80 : q.wide * .35))) continue;
    f.subjects.push({ id: q.id, name: q.name, u: seen.u, v: seen.v, d: far, share, top, off: apart(Math.atan2((q.lon - s.lon) * C.kx, (q.lat - s.lat) * KY) / RAD, sun.azimuth), el: Math.atan((top - eye) / far - far * CURVE) / RAD }); }
  f.subjects.sort((a, b) => b.share - a.share);
  if (light) return f;
  // What the lens takes in: a net of lines of sight, each followed until it meets the land
  const NU = 11, NV = 9, hits = []; let sky = 0; f.net = [];
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const u = (i + .5) / NU * 2 - 1, v = (j + .5) / NV * 2 - 1, d = C.ray(u, v), flat = Math.hypot(d[0], d[2]); let hit = null;
    for (let t = 2; t < 90000; t *= t < 60 ? 1.18 : 1.045) { const k = t * flat, la = s.lat + d[2] * t / KY, lo = s.lon + d[0] * t / C.kx, y = eye + d[1] * t + k * k * CURVE; if (d[1] > 0 && y > 4500) break; const h = w.ground(la, lo); if (h === null) break; if (y < h) { hit = { u, v, d: t, lat: la, lon: lo }; break; } }
    if (hit) hits.push(hit); else sky++; }
  const n = NU * NV; f.sky = sky / n; f.land = hits; f.blocked = hits.filter(h => h.d < 9).length / n; f.near = hits.filter(h => h.d < 90).length / n; f.mid = hits.filter(h => h.d >= 90 && h.d < 2500).length / n; f.far = hits.filter(h => h.d >= 2500).length / n;
  // Ridges: going up the picture, each sudden step into the distance is one more edge
  let most = 0; for (let i = 0; i < 7; i++) { let last = null, r = 0; for (let j = 0; j < 46; j++) { const d = C.ray((i + .5) / 7 * 2 - 1, j / 45 * 2 - 1), flat = Math.hypot(d[0], d[2]); let at = null; for (let t = 250; t < 90000; t *= 1.05) { const k = t * flat, y = eye + d[1] * t + k * k * CURVE; if (d[1] > 0 && y > 4500) break; const h = w.ground(s.lat + d[2] * t / KY, s.lon + d[0] * t / C.kx); if (h === null) break; if (y < h) { at = t; break; } } if (last && (at === null || at > last * 1.35)) r++; last = at; if (at === null) break; } most = Math.max(most, r); } f.ridges = most;
  const pick = hits.filter(h => h.d > 300), some = pick.length > 14 ? pick.filter((_, i) => i % Math.ceil(pick.length / 14) === 0) : pick; f.lit = some.length ? some.filter(h => w.lit(h.lat, h.lon, s.min)).length / some.length : f.up ? 1 : 0; f.farLit = (() => { const q = some.filter(h => h.d > 1200); return q.length ? q.filter(h => w.lit(h.lat, h.lon, s.min)).length / q.length : 0; })();
  for (const q of f.subjects) q.lit = q.top - 0 > 0 && w.lit(SUBJECT[q.id].lat, SUBJECT[q.id].lon, s.min);
  f.water = false; if (f.sunAt && Math.abs(f.sunAt.u) < 1) for (let t = 30; t < 12000 && !f.water; t *= 1.25) { const la = s.lat + Math.cos(sun.azimuth * RAD) * t / KY, lo = s.lon + Math.sin(sun.azimuth * RAD) * t / C.kx, q = C.spot(la, lo, w.ground(la, lo) ?? 0); if (inside(q, 1) && w.water?.(la, lo) && clearTo(s, eye, w, { lat: la, lon: lo }, (w.ground(la, lo) ?? 0) + .5, 10)) f.water = true; }
  f.tone = s.pixels ? tone(s.pixels) : null; return f;
}
// The finished picture itself: how much is burnt out or black
function tone({ data }) { let hot = 0, dark = 0, sum = 0; const n = data.length / 4; for (let i = 0; i < data.length; i += 4) { const y = (data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11); sum += y; if (y > 250) hot++; if (y < 7) dark++; } return { hot: hot / n, dark: dark / n, mean: sum / n }; }

// Which moments of light a picture caught
export function momentsOf(f, s) {
  const m = [], a = f.alt, c = f.clouds, cloudy = Math.max(c.mid || 0, c.high || 0) > .12, city = f.subjects.some(q => SUBJECT[q.id].city), low = a > -.9 && a < 8;
  if (f.sunIn && f.over < 1.3) m.push('sun-edge'); if (f.am && f.up && f.left !== null && f.left >= 0 && f.left <= 5 && a < 15) m.push('first-sun');
  if (!f.up && a > -.9 && a < 9 && f.farLit > .2) m.push('alpenglow'); if (f.sky > .15 && cloudy && (c.low || 0) < .7 && f.after !== null && f.after >= 5 && f.after <= 25) m.push('afterglow');
  if (a <= -4 && a >= -7) { m.push('blue-hour'); if (city) m.push('city-lights'); } if (f.water && f.up && a < 12) m.push('sun-path');
  if (low && f.up && f.facing > 60 && f.facing < 120 && f.lit > .4) m.push('side-light'); if (f.up && a > .3 && a < 6 && f.facing > 145 && f.lit > .3) m.push('long-shadow');
  if (f.ridges >= 4 && a > -1 && a < 12) m.push('layers'); if (c.fog && a > -1 && f.up && f.eye > 200) m.push('fog');
  if (s.mm >= 134.5 && f.subjects.some(q => q.share >= .33)) m.push('close'); if (f.high >= 91 && a > -1 && a < 8 && f.lit > .3) m.push('air');
  const line = f.sunIn && a < 9 ? f.subjects.filter(q => Math.abs(q.off) < 1 + Math.min(1.5, SUBJECT[q.id].wide / q.d / 2 / RAD * .5) && a > q.el - 2) : []; f.lined = line.map(q => q.id); if (line.length) m.push('behind');
  if (f.sunAt && a > -4 && a < 6 && f.subjects.some(q => Math.abs(q.off) < 25 && q.el > .3 && (!q.lit || Math.abs(q.off) < 12))) m.push('silhouette');
  if (/-(06-(20|21|22)|12-(20|21|22))$/.test(s.day) && Math.abs(a) < 6) m.push('turning');
  return m;
}

// The score: light 40, timing 30, framing 30. Each part says why, and the weakest one with something to be done about it gives the tip
export function judge(f, s, w) {
  const a = f.alt, c = f.clouds, T = f.T, why = {}, tips = [], city = f.subjects.some(q => SUBJECT[q.id].city), cloudy = Math.max(c.mid || 0, c.high || 0), veil = 1 - .75 * smooth(.6, 1, c.low || 0), evening = !f.am;
  // Light
  const gold = a < -.9 ? 0 : a < 4.5 ? 1 : a < 10 ? 1 - .42 * (a - 4.5) / 5.5 : a < 25 ? .58 - .33 * (a - 10) / 15 : Math.max(.12, .25 - (a - 25) / 200);
  const turn = f.facing > 55 && f.facing < 125 ? 1 : f.facing <= 55 ? .94 : .84, reach = Math.max(f.lit, f.sunIn ? .85 : 0, f.farLit * 1.05), sunlit = gold * (.3 + .7 * Math.min(1, reach)) * turn * veil;
  const dusk = a > -.9 ? 0 : a > -4 ? .58 + .28 * smooth(.08, .4, cloudy) * veil : a > -7 ? (city ? .86 : .62) : a > -11 ? (city ? .6 : .35) : city ? .42 : .18; let light = Math.max(sunlit * (a < 8 ? .9 + .1 * smooth(.08, .45, cloudy) : .92), dusk), t = f.tone;
  const burnt = t ? .16 * smooth(.12, .45, t.hot) + .22 * smooth(.35, .85, t.dark) : 0; light = clamp(light - burnt);
  const warm = a >= -.9 && a < 8;
  why.light = burnt > .1 ? (t.hot > t.dark ? 'Much of the picture is burnt out.' : 'Much of the picture is black.') : a <= -7 ? (city ? 'Night, with the city lit.' : 'Too dark for the land to show.') : a <= -4 ? (city ? 'Blue hour, with the city lights on.' : 'Even blue light after the glow.') : a < -.9 ? (cloudy > .15 ? 'Glow in the clouds, with the sun down.' : 'Soft glow in a clear sky.') : veil < .7 ? 'Low cloud holds the light back.' : warm ? (f.farLit > .25 && !f.up ? 'The far land is lit and you are in shade.' : reach < .25 ? 'Golden hour, but the hills keep the sun off this view.' : turn === 1 ? 'Golden light from the side.' : f.facing < 55 ? 'Golden light, straight at you.' : 'Golden light from behind you.') : a < 25 ? 'The sun is getting high, so the light is flatter.' : 'High sun, flat light.';
  if (burnt > .1) tips.push([burnt * 40, t.hot > t.dark ? 'Bring the exposure down a little.' : 'Bring the exposure up a little.']);
  // Timing: how near the best few minutes there are, for the way the camera points
  const best = []; const add = (min, name, wide, top = 1) => { if (min == null || !Number.isFinite(min)) return; const d = s.min - min, x = Math.max(0, Math.abs(d) - wide); best.push({ min, d, name, s: top * (.15 + .85 * bell(x, 11)) * (x > 60 ? .6 : 1) }); };
  const e = f.edge, side = evening ? -1 : 1, toward = f.facing < 65;
  // A minute counts for as much as the sun is low then
  const low = m => { const h = w.sun(m).altitude; return h < 8 ? 1 : h < 14 ? .85 : .5; };
  if (e === null || Math.abs(e - f.end) > 50) { if (f.end !== null) add(f.end + side * 24, `${evening ? 'the last' : 'the first'} golden light around you`, 14, .95); }
  if (e !== null) { if (toward) add(e + side * 3, evening ? 'the sun meeting the hills' : 'the sun clearing the hills', 3, low(e)); else add(e + side * 11, evening ? 'the last golden light' : 'the first golden light', 7, .97 * low(e)); }
  const big = f.subjects[0]; if (big && !toward) { const L = lastLight(big, s, w, T, f.am); if (L !== null) add(L + side * 5, `${evening ? 'the last' : 'the first'} sun on ${big.name.replace(/^Painted/, 'the painted')}`, 5, low(L)); }
  const flat = f.am ? T.rise : T.set, blue = f.am ? T.dawn : T.dusk; if (flat != null) add(flat - side * 14, 'the afterglow', 6, cloudy > .15 ? 1 : .8); if (blue != null) add(blue + side * 4, 'blue hour', 4, city ? .97 : .82);
  best.sort((p, q) => q.s - p.s); const b = best[0], timing = b ? b.s : .2, off = b ? Math.max(0, Math.round(Math.abs(b.d))) : 0;
  why.timing = !b ? 'The sun neither rises nor sets here on this day.' : off > 75 ? 'Far from the good light at either end of the day.' : off <= 4 || b.s > .97 ? `Right on time for ${b.name}.` : `${off} minutes ${b.d < 0 ? 'before' : 'after'} ${b.name}.`;
  if (b) { const target = best.reduce((p, q) => (q.name === 'blue hour' || q.name === 'the afterglow' ? 0 : 1) > (p.name === 'blue hour' || p.name === 'the afterglow' ? 0 : 1) ? q : p, b); if (timing < .8) tips.push([(1 - timing) * 30, `Try ${clock(target.min)}, for ${target.name}.`, { min: Math.round(target.min) }]); }
  // Framing
  const hz = f.level, tilt = Math.abs(f.roll); let level = tilt < .8 ? 1 : tilt < 2 ? .6 : tilt > 12 ? .7 : .2, place = .35, depth, note;
  const thirds = q => Math.min(1, 1.12 - 1.35 * Math.min(Math.hypot(Math.abs(q.u) - .333, Math.min(Math.abs(Math.abs(q.v) - .333), Math.abs(q.v) < .333 ? .18 : 9)), Math.abs(q.u) < .06 ? .22 : 9));
  const focus = big && big.share > .08 ? big : f.sunIn ? f.sunAt : big; if (focus) place = clamp(thirds(focus), .25, 1);
  const horizon = hz === null || Math.abs(hz) > 1 ? .7 : Math.abs(hz) < .07 ? .55 : Math.abs(hz) < .62 ? 1 : .75, bands = (f.near > .04) + (f.mid > .06) + (f.far > .04), size = big ? smooth(.03, .16, big.share) * (1 - .5 * smooth(1.1, 2, big.share)) : 0;
  depth = clamp(Math.max([.2, .5, .85, 1][bands], f.ridges >= 4 ? 1 : f.ridges === 3 ? .85 : 0)); const point = Math.min(1, Math.max(size, f.sunIn ? .5 : 0, f.ridges >= 4 ? .5 : f.ridges >= 2 ? .3 : .1) + (size > .3 && f.sunIn ? .2 : f.sunIn && f.ridges >= 4 ? .15 : 0));
  let framing = .14 * level + .2 * horizon + .26 * place + .2 * depth + .2 * point; const wall = smooth(.25, .6, f.blocked), bare = smooth(.82, .97, f.sky); framing = Math.pow(framing, 1.55) * (1 - .65 * wall) * (1 - .45 * bare);
  note = wall > .5 ? 'Something close fills the picture.' : bare > .5 ? 'Nearly all sky.' : level < .7 && tilt < 12 ? `The horizon leans ${tilt.toFixed(1)} degrees.` : big && size > .5 ? `${big.name} is ${big.u * big.u < .01 ? 'in the middle' : place > .75 ? 'well placed' : 'in the picture, but off balance'}.` : f.ridges >= 4 ? `${f.ridges} ridges, one behind another.` : depth >= .85 ? 'Something near, something far.' : f.sunIn ? 'The sun gives it a place to look.' : 'Nothing in particular to look at.'; why.framing = note;
  if (wall > .4) tips.push([30 * wall, 'Take a few steps, or tilt up. Something close is in the way.']); else if (bare > .5) tips.push([12, 'Tilt down to bring some land in.']); else if (level < .7 && tilt < 12) tips.push([.14 * 30 * (1 - level) + 2, 'Level the horizon.']);
  else if (point < .45) tips.push([6, 'Give it something to look at: a summit, the sun or a line of ridges.']); else if (focus && place < .7) tips.push([.26 * 30 * (1 - place), big && focus === big ? `Move ${big.name} a third of the way in from the side.` : 'Move the sun a third of the way in from the side.']); else if (horizon < .6) tips.push([3, 'Keep the horizon out of the middle.']); else if (big && size < .5) tips.push([4, `Zoom in. ${big.name} is small.`]);
  const L = Math.round(light * 40), Q = Math.round(clamp(timing) * 30), F = Math.round(clamp(framing) * 30); tips.sort((p, q) => q[0] - p[0]); while (tips.length && tips[0][0] < 2.4) tips.shift();
  return { all: Math.min(100, L + Q + F), light: L, timing: Q, framing: F, why, tip: tips[0] ? { text: tips[0][1], ...tips[0][2] } : null };
}
// When the sun leaves a subject in the evening (or reaches it in the morning)
function lastLight(q, s, w, T, am) {
  const S = SUBJECT[q.id], flat = am ? T.rise : T.set, noon = T.noon; if (flat == null || noon == null) return null; let lit = am ? Math.min(flat + 150, noon) : Math.max(flat - 150, noon), dark = am ? flat - 12 : flat + 12; if (!w.lit(S.lat, S.lon, lit)) return null; if (w.lit(S.lat, S.lon, dark)) return dark;
  for (let i = 0; i < 8; i++) { const m = (lit + dark) / 2; if (w.lit(S.lat, S.lon, m)) lit = m; else dark = m; } return lit;
}

// ---- Challenges ----
const metres = (a, b, c, d) => Math.hypot((b - d) * 111320 * Math.cos(a * RAD), (a - c) * KY);
// The first thing still missing, in a few words, or null when all of it is there. o: { score, moments, fresh, away } where known
export function missing(want, f, s, o = {}) {
  if (want.near && metres(s.lat, s.lon, want.near[0], want.near[1]) > want.near[2]) return 'Go to the place first.';
  if (want.region && s.region !== want.region) return 'Another region.';
  if (want.half && (want.half === 'am') !== f.am) return want.half === 'am' ? 'Turn the time to morning.' : 'Turn the time to evening.';
  if (want.walk && !(o.away >= want.walk)) return 'Walk on, 100 yards or more from the viewpoint.'; if (want.walk && f.high > 6) return 'Come down to the ground.';
  if (want.sun) { const [a, b] = want.sun, early = f.am ? 'Later' : 'Earlier', late = f.am ? 'Earlier' : 'Later'; if (f.alt > b) return `${late}: the sun is ${Math.round(f.alt)}° up, and ${b < 0 ? `${-b}° down` : b + '°'} is wanted.`; if (f.alt < a) return `${early}: the sun is ${Math.abs(Math.round(f.alt))}° ${f.alt < 0 ? 'down' : 'up'}.`; }
  if (want.gone && !(f.left !== null && Math.abs(f.left) <= want.gone)) return f.edge === null ? 'The sun is not seen here on this day.' : `The sun ${f.am ? 'comes' : 'goes'} at ${clock(f.edge)}.`;
  if (want.gone && f.facing > 80) return 'Turn toward the sun.';
  if (want.mm && (s.mm < want.mm[0] || s.mm > want.mm[1])) return want.mm[0] > 1 && s.mm < want.mm[0] ? `Zoom in to ${Math.ceil(want.mm[0])} mm.` : `Zoom out to ${Math.floor(want.mm[1])} mm.`;
  if (want.subject && !f.subjects.some(q => q.id === want.subject)) return `Get ${SUBJECT[want.subject].name} in the picture.`; if (want.any && !f.subjects.length) return 'Get something from the field guide in the picture.';
  if (want.into === false && f.facing < 120) return 'Turn your back to the sun.'; if (want.into === true && f.facing > 60) return 'Turn toward the sun.';
  if (want.fresh && !o.fresh) return 'Go somewhere you have not shot.';
  if (o.moments && want.moment && !o.moments.includes(want.moment)) return 'Not that moment yet.'; if (o.score !== undefined && want.score && o.score < want.score) return `It takes ${want.score} points.`;
  return null;
}
// What to do about a moment while the camera is still up, or null when it looks right
export function toward(id, f, s) {
  const a = f.alt, wait = f.am ? 'earlier' : 'later', back = f.am ? 'later' : 'earlier';
  switch (id) {
    case 'sun-edge': return f.edge === null ? 'The sun is not seen here on this day.' : !f.up ? `The sun is behind the hills. Try ${clock(f.edge + (f.am ? 2 : -2))}.` : f.over > 1.3 ? `The sun meets the hills at ${clock(f.edge)}.` : f.sunIn ? null : 'Get the sun in the picture.';
    case 'first-sun': return !f.am ? 'Turn the time to morning.' : f.left !== null && f.left >= 0 && f.left <= 5 ? null : f.edge === null ? 'The sun is not seen here on this day.' : `The sun reaches you at ${clock(f.edge)}.`;
    case 'alpenglow': return f.up ? 'Wait until the sun has left you.' : a < -.9 ? `The sun is down. Go a little ${back}.` : a > 9 ? 'The sun is still too high.' : null;
    case 'afterglow': return f.after === null ? 'No sunset here on this day.' : f.after < 5 || f.after > 25 ? `Go to 5 to 25 minutes ${f.am ? 'before sunrise' : 'after sunset'}.` : Math.max(f.clouds.mid || 0, f.clouds.high || 0) > .12 ? null : 'It needs high or middle cloud.';
    case 'blue-hour': case 'city-lights': return a > -4 ? `A little ${wait}: the sun is ${a > 0 ? `${Math.round(a)}° up` : `only ${Math.abs(a).toFixed(1)}° down`}.` : a < -7 ? `A little ${back}: it is too dark.` : id === 'city-lights' && !f.subjects.length ? 'Get a landmark in the picture.' : null;
    case 'side-light': return !f.up || a > 8 ? 'Wait for a low sun.' : f.facing < 60 || f.facing > 120 ? 'Turn until the sun is off to one side.' : null;
    case 'long-shadow': return !f.up || a > 6 || a < .3 ? 'Wait for a sun under 6° up.' : f.facing < 145 ? 'Turn your back to the sun.' : null;
    case 'layers': return a < -1 || a > 12 ? 'Wait for a low sun.' : 'Point it at the far ridges.';
  }
  return null;
}
