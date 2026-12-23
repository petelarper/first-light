// The engine: land, light, movement, time and places. It knows the picture canvas and nothing else of the screen.
// Everything on the screen is a part (ui.js, game/, photo/) and works through `app`. See app/PLUG-IN-UI.md.
import { landOf, giveWay, blockAt, builtAt, dryer } from './terrain.js';
import { QUALITY } from './city-layer.js';
import { makeScene, program } from './scene.js';
import { HEAD } from './land-gl.js';
import * as Sun from './light.js';
import { getForecast, FORECAST_CREDIT } from './forecast.js';
import { makeMover } from './move.js';
import { daySky } from './evening.js';
import { makeMeter } from './speed.js';
import { canReachWorld, search, locate, recent, remember, zoneAt, coordName } from './places.js';

const $ = id => document.getElementById(id), RAD = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), tz = () => T?.zone || 'America/New_York';
const cv = $('c'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let PLACES = [];   // from places.json: everything about a place lives there and in its terrain folder
const S = { place: null, view: 'land', day: null, min: null, az: null, pitch: 1, mm: 24, haze: .3, sky: 'forecast' };
let T, scene, day, light, dirty = true, lightDirty = true, playing = false, W = 1, H = 1, scale = 1, moving = 0, slow = 0, last = 0, spin = null, glide = null;

// ---- What the parts see ----
const ears = new Map();
const emit = (name, v, more) => { for (const f of [...(ears.get(name) || [])]) try { f(v, more); } catch (x) { console.error(name, x); } };
const app = { s: S, sheetName: null, lensing: null, mapExtras: {},   // more options for createMap: progress, onShot, onChallenge, onDetails
   quality: QUALITY, calm, emit, on(name, f) { if (!ears.has(name)) ears.set(name, new Set()); ears.get(name).add(f); return () => ears.get(name).delete(f); } };
let meter = null, locked = 0, holding = false, finder = null;   // finder: photo mode's rectangle of the screen { x, y, width, height, film }
// What the interface covers at each side, in CSS pixels. The view is centred in what is left
const cover = { top: 0, right: 0, bottom: 0, left: 0 };
const aim = l => finder ? [S.az * RAD, S.pitch * RAD] : [S.az * RAD - Math.atan((cover.left - cover.right) / W * l.tx), S.pitch * RAD - Math.atan((cover.bottom - cover.top) / H * l.ty)];

// ---- State that outlives a visit ----
const KEY = 'first-light-2';
// Skies to try out: cover of low, middle and high cloud
const SKIES = { day: ['Daily'], clear: ['Clear', 0, 0, 0], fair: ['Fair', .16, .14, .4], high: ['High cloud', 0, .12, .6], broken: ['Broken', .25, .5, .3], gray: ['Overcast', .85, .6, .3], fog: ['Low fog', 0, .15, .45, 1] };
// Skies as the parts show them
app.skies = Object.fromEntries(Object.entries(SKIES).map(([k, [n]]) => [k, n]));
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...stood(), az: S.az, pitch: S.pitch, mm: S.mm, haze: S.haze, sky: S.sky })); } catch {} };
// A walk away from a named place is kept as a spot of its own
const stood = () => { if (!moved) return { place: S.place, spot: S.spot }; const e = here(), p = where(), id = `${e.lat.toFixed(5)},${e.lon.toFixed(5)}`; return { place: id, spot: { id, ...e, name: /^Near /.test(p.name) ? p.name : `Near ${p.name}`, sub: coordName(e.lat, e.lon) } }; };
const adopt = o => { if (!o) return; for (const k of ['az', 'pitch', 'mm', 'haze', 'min']) if (Number.isFinite(o[k])) S[k] = o[k]; if (/^\d{4}-\d\d-\d\d$/.test(o.day || '')) S.day = o.day; if (typeof o.place === 'string') S.place = o.place; if (SKIES[o.sky] || o.sky === 'forecast') S.sky = o.sky; if (o.spot && Number.isFinite(o.spot.lat) && Number.isFinite(o.spot.lon)) S.spot = o.spot; };
// Small things the parts keep between visits. Also carried through an update of the page
const kept = {}; app.store = key => ({ get(or = null) { if (key in kept) return kept[key]; try { const v = localStorage.getItem('first-light:' + key); return v === null ? or : kept[key] = JSON.parse(v); } catch { return or; } }, set(v) { kept[key] = v; try { localStorage.setItem('first-light:' + key, JSON.stringify(v)); } catch {} } });

// ---- The day ----
function setDay(d) {
  S.day = d; const t = Sun.sunTimes(d, ...Object.values(here()), tz()), m = x => x ? Sun.minutesOf(x, tz(), d) : null, v = Sun.visibleSun(d, T.lat, T.lon, T.sky, eye(), tz());
  day = { never: !!v.never, dawn: m(t.dawn), rise: m(t.sunrise), seen: m(v.appears), goldEnd: m(t.goldenMorning.end), noon: m(t.solarNoon), gold: m(t.goldenEvening.start), gone: m(v.disappears), set: m(t.sunset), dusk: m(t.dusk) };
  // Near the poles some of these never happen: then the slider runs on to midnight by the sun
  day.a = Math.floor(day.dawn !== null ? day.dawn - 25 : day.noon - 720); day.b = Math.ceil(day.dusk !== null ? day.dusk + 25 : day.noon + 720);
  if (S.min === null) S.min = bestTime();
  S.min = clamp(S.min, day.a, day.b); path = null;
  map?.setDay?.(d); emit('day', day); setTime(S.min); link();
}
const bestTime = best => Math.round(best === 'morning' ? (day.seen ?? day.rise ?? day.noon) + 14 : (day.gone ?? day.set ?? day.noon + 22) - 22);
const sunAt = m => Sun.sunPosition(Sun.dateAt(S.day, m, tz()), ...Object.values(here()));
function setTime(m) { S.min = m; map?.setMinute?.(m); lightDirty = dirty = true; emit('time', m); }
let path = null;
// How high the hills stand at a bearing, in degrees, with the earth's curve
function hills(az) { const s = Math.sin(az * RAD), c = Math.cos(az * RAD), [ex, e, ez] = eye(); let best = -9; for (let d = 40; d < 110000; d *= 1.045) { const h = T.sky(ex + s * d, ez - c * d); if (h === null) break; best = Math.max(best, (h - e) / d); } return Math.atan(best) / RAD; }
// The sun's way through the day, in degrees, with the height of the hills under it, at even steps from day.a to day.b
app.path = () => { if (path) return path; const N = 96, P = []; for (let i = 0; i <= N; i++) { const p = sunAt(day.a + (day.b - day.a) * i / N); P.push({ min: day.a + (day.b - day.a) * i / N, altitude: p.altitude, azimuth: p.azimuth, hills: p.altitude > -14 ? hills(p.azimuth) : 0 }); } return path = P; };

// ---- Looking ----
// The eye, and the spot on the earth it stands on
const eye = () => [mover.me.x, mover.me.y, mover.me.z], here = () => T.W.toLatLon(mover.me.x, mover.me.z);
function lens(of) { const w = of?.width || W, h = of?.height || H, t = (finder?.film || 36) / 2 / S.mm, long = Math.max(w, h); return { tx: t * w / long, ty: t * h / long }; }
function look(az, p) { S.az = ((az % 360) + 360) % 360; S.pitch = clamp(p, -80, 80); dirty = true; emit('look'); }
function turn(az, p) { const d = ((az - S.az + 540) % 360) - 180, a0 = S.az, p0 = S.pitch, t0 = performance.now(); spin = null;
  glide = calm ? (look(az, p), null) : t => { const u = clamp((t - t0) / 700, 0, 1), e = 1 - (1 - u) ** 3; look(a0 + d * e, p0 + (p - p0) * e); return u < 1; }; }
function setLens(mm) { S.mm = clamp(mm, 14, finder ? 400 : 200); dirty = true; emit('lens', S.mm); }
const fingers = new Map(); let pinch = 0, tap = null, tapped = null;
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); spin = glide = null; pinch = 0; tap = !app.sheetName && !locked ? [e.clientX, e.clientY, performance.now()] : null; emit('press'); });
cv.addEventListener('pointermove', e => {
  const o = fingers.get(e.pointerId); if (!o || locked) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) setLens(S.mm * d / pinch); pinch = d; }
  const l = lens(), k = 2 * l.ty / cv.clientHeight / RAD / fingers.size, c = Math.max(.25, Math.cos(S.pitch * RAD)); look(S.az - dx * k / c, S.pitch + dy * k);
  spin = [-dx * k / c, dy * k, performance.now()];
});
for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, e => { fingers.delete(e.pointerId); pinch = 0;
  if (n === 'pointerup' && tap && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) < 8 && performance.now() - tap[2] < 300) { if (tapped && !finder && performance.now() - tapped[2] < 380 && Math.hypot(tapped[0] - tap[0], tapped[1] - tap[1]) < 30) { tapped = null; goThere(e.clientX, e.clientY); } else { tapped = tap; emit('tap', { x: e.clientX, y: e.clientY, ...hit(e.clientX, e.clientY)?.at }); } } if (fingers.size || !spin || performance.now() - spin[2] > 60 || calm) spin = null; save(); link(); });
// Where a point of the screen meets the land
function hit(px, py) {
  if (finder) { px -= finder.x; py -= finder.y; } const l = lens(), [a, p] = aim(l), X = (px / W * 2 - 1) * l.tx, Y = (1 - py / H * 2) * l.ty, f = Math.cos(p) - Y * Math.sin(p), d = [Math.sin(a) * f + Math.cos(a) * X, Math.sin(p) + Y * Math.cos(p), -Math.cos(a) * f + Math.sin(a) * X], e = eye();
  for (let t = 1, o = 0; t < 30000; o = t, t *= 1.03) if (e[1] + d[1] * t < T.ground(e[0] + d[0] * t, e[2] + d[2] * t)) { let a = o, b = t; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (e[1] + d[1] * m < T.ground(e[0] + d[0] * m, e[2] + d[2] * m)) b = m; else a = m; } const x = e[0] + d[0] * a, z = e[2] + d[2] * a; return { x, z, dist: a, at: T.W.toLatLon(x, z) }; } return null;
}
// Two taps on the ground go there
function goThere(px, py) { const h = hit(px, py); if (h && h.dist < 4000) mover.to(h.x, h.z); }
cv.addEventListener('wheel', e => { e.preventDefault(); if (locked) return; setLens(S.mm * Math.exp(-e.deltaY * .0015)); save(); }, { passive: false });
cv.addEventListener('keydown', e => { if (locked) return; if (e.key === '+' || e.key === '=') setLens(S.mm * 1.15); else if (e.key === '-') setLens(S.mm / 1.15); else return; save(); });
const face = () => { const s = sunAt(S.min); turn(s.azimuth, clamp(s.altitude * .6, mover.me.fly ? -12 : 1, 50)); };
const fly = (up = !mover.me.fly) => { if (up === mover.me.fly) return; mover.climb(up ? (T.lat > 37.6 && T.lat < 38 && T.lon < -122 ? 160 : 300) : 0); if (up && S.pitch > -12) turn(S.az, -14); };
// ---- Moving about ----
const wet = (x, z) => T.W.coverAt(x, z)[2] > .78, edge = (x, z) => { const q = T.W.clamp(x, z); return q.x !== x || q.z !== z; };
// The plain blocks of a town are solid too
const block = (x, z, foot) => { const h = blockAt(T, x, z); return h > 2 && foot < T.ground(x, z) + h - .5; };
const mover = makeMover({ canvas: cv, stick: $('stick'), calm, look: d => look(S.az + d, S.pitch), land: (x, z) => T.ground(x, z), blocked: (x, z, foot, fly) => edge(x, z) || (!fly && wet(x, z) && !(mover.over(x, z, foot))) || block(x, z, foot),
  onMode: on => { dirty = true; emit('fly', on); } });
const anchor = [0, 0]; let bald = 1, still = 0, noted = 0, told = [0, 0, 0], moved = false;
const high = () => mover.me.y - T.ground(mover.me.x, mover.me.z) - 1.7;
// Tells the parts, and works out the times of day afresh, once you stand somewhere new
function whereabouts(final) {
  const p = where(), e = here(), h = high(); moved = Math.hypot((e.lon - p.lon) * 111320 * Math.cos(e.lat * RAD), (p.lat - e.lat) * 110990) > 25;
  if (Math.hypot(mover.me.x - told[0], mover.me.z - told[1], h - told[2]) > (final ? 8 : 150)) { told = [mover.me.x, mover.me.z, h]; setDay(S.day); }
  emit(final ? 'rest' : 'move');
}
// ---- Land and city that keep up ----
const CITY = new URL('./city/', import.meta.url).href;
let town = null, meadow = null, asl = 0;   // town: null, or what is known of the city here: { of: its land, ready }
// San Francisco has real buildings, trees and streets of its own. They come after the land; the plain blocks stay if they can't be loaded
async function downtown() {
  const N = T, e = here(); if (town || Math.abs(e.lat - 37.795) > .155 || Math.abs(e.lon + 122.41) > .21) return; const mine = town = { of: N }, still = () => T === N && town === mine;
  try { const m = await import('./city/city.js'); if (!still()) return; if (!m.covers(e.lat, e.lon)) { town = null; return; } leaveWild();
    const a = N.W.fromLatLon(37.86, -122.53), b = N.W.fromLatLon(37.70, -122.35);
    // Until the city is here its woods would stand as green spikes on the ground, so the ground near the eye is left low from the start
    scene.city.area = { box: [a.x, a.z, b.x, b.z], wood: m.WOOD || 1500, early: true }; dirty = true; const arrive = wood => { if (mine.ready) return; mine.ready = true; giveWay(N, (x, z) => m.replaces(N, x, z)); scene.city.area = { box: [a.x, a.z, b.x, b.z], wood }; scene.flush(); dirty = true;
      meadow = P.open(N, { quality: QUALITY, views: [[0, 0, N.ground(0, 0) + 1.7]], town: wildAt, onSwap: q => { if (still()) { scene.city.swap(q); dirty = true; } } }); };
    // The headlands and steep parks between the streets are wild: scrub, stones and grass of plants.js grow there, told from the city's own picture of the ground
    const P = await import('./plants.js'), yards = new Map(), side = 512, wildAt = (x, z) => { if (x < a.x || x > b.x || z < a.z || z > b.z) return 1; const y = yards.get(Math.floor(x / side) + ',' + Math.floor(z / side)); if (!y) return null; const k = (Math.floor((z - y.z) / 2) * y.n + Math.floor((x - y.x) / 2)) * 4; if (y.rgba[k] > 12 || y.rgba[k + 1] > 40) return 0; if (N.lat - z / 110990 > 37.814) return 1; return y.rgba[k + 2] > 60 && Math.hypot(N.ground(x + 9, z) - N.ground(x - 9, z), N.ground(x, z + 9) - N.ground(x, z - 9)) > 5 || y.rgba[k + 2] > 60 && N.ground(x, z) + N.elevation > 180 ? 1 : 0; };
    if (!still()) return; scene.city.look(m.SURFACE, P.among(m.LEAF), m.BAYS); scene.city.keep(); const enter = () => { if (still()) scene.city.show(() => arrive(m.WOOD || 1500)); }; setTimeout(enter, 9000);
    const live = await m.open(N, { base: CITY, ground: N.ground, cover: (x, z) => N.W.coverAt(x, z)[0], quality: QUALITY, onSwap: q => { if (still()) { scene.city.swap(q); dirty = true; } }, onStreets: q => { if (still()) { if (q.level === 0) yards.set(Math.round(q.x / side) + ',' + Math.round(q.z / side), q); scene.city.patch(q); dirty = true; } }, onRest: enter });
    if (!still()) return live.close(); mover.setWalls(live);
  } catch (x) { console.warn('city', x); if (still()) { if (scene.city.area?.early) scene.city.area = null; dirty = true; } }
}
// Everywhere else: trees, bushes, grass and boulders of our own, round the eye. The land leaves its made-up woods out there
let wild = null;
async function garden() {
  if (town || wild || !T.W.fine) return; const N = T, mine = wild = { of: N }, m = await import('./plants.js'), still = () => T === N && wild === mine && !town; if (!still()) { if (wild === mine) wild = null; return; }
  const p = where(), v = p && N.W.fromLatLon(p.lat, p.lon), near = v && Math.hypot(v.x, v.z) < 40000;
  scene.city.look(m.SURFACE, m.LEAF); scene.city.area = { box: [-1e6, -1e6, 1e6, 1e6], wood: m.woodOf(QUALITY) };
  mine.live = m.open(N, { quality: QUALITY, views: near ? [[v.x, v.z, N.ground(v.x, v.z) + 1.7]] : [], onSwap: q => { if (still()) { scene.city.swap(q); dirty = true; } } });
}
function leaveWild() { if (!wild) return; wild.live?.close(); wild = null; scene.city.clear(); scene.city.area = null; }
const leaveTown = () => { leaveWild(); meadow?.close(); meadow = null; town = null; mover.setWalls(null); scene.city.clear(); scene.city.area = null; };
// Far from where the land was opened, numbers grow coarse and the earth's curve tilts: then the origin comes along, by whole steps of the widest grid
function follow() {
  const { me } = mover; T.W.move(me.x, me.z, mover.v[0], mover.v[2]);
  if (Math.hypot(me.x, me.z) > 20000) { const sx = Math.round(me.x / 256) * 256, sz = Math.round(me.z / 256) * 256, high = me.y - T.ground(me.x, me.z); scene.flush(); leaveTown(); T.W.shift(-sx, 0, -sz); scene.flush(); Object.assign(T, T.W.toLatLon(0, 0)); scene.shift(T, -sx, -sz);
    anchor[0] += sx; anchor[1] += sz; told[0] -= sx; told[1] -= sz; mover.shift(-sx, 0, -sz); me.y = T.ground(me.x, me.z) + high; lightDirty = dirty = true; }
  const h = T.elevation + me.y; if (Math.abs(h - asl) > Math.max(30, Math.abs(h) * .03)) lightDirty = true;
}
const where = () => PLACES.find(p => p.id === S.place) || S.spot;
// ---- The sky: the forecast where there is one, or a sky to try out ----
let cast = null, castOf = '';
function air() {
  const at = S.sky === 'forecast' && cast?.at(Sun.dateAt(S.day, S.min, tz())); if (at) return { haze: S.ownHaze ? S.haze : at.haze ?? S.haze, clouds: at.clouds && { ...at.clouds, time: S.min * 60 }, real: true };
  const k = SKIES[S.sky]; if (!k || S.sky === 'day') { const d = daySky(S.day, ...Object.values(here()).slice(0, 2), T.elevation); return { haze: S.ownHaze ? S.haze : d.haze, name: d.name, clouds: { ...d.clouds, time: S.min * 60 } }; }
  const [, low, mid, high, fog = 0] = k; return { haze: S.haze, clouds: low + mid + high ? { low, mid, high, fog, fogTop: T.elevation > 400 ? T.elevation - 330 : 130, seed: 3, time: S.min * 60, light: 1 } : null };
}
async function forecast() {
  const key = `${T.lat.toFixed(3)},${T.lon.toFixed(3)}`; if (key === castOf) return; castOf = key; cast = null; if (!world) return emit('sky');
  try { const f = await getForecast(T.lat, T.lon, {}); if (key === castOf) { cast = f; lightDirty = dirty = true; emit('sky'); } } catch (x) { console.warn('No forecast', x.message); }
}

// ---- The day running by itself ----
const stop = () => { if (!playing) return; playing = false; emit('play', false); };
const play = (on = !playing) => { if (!on) return stop(); if (S.min >= day.b - 1) setTime(day.a); playing = dirty = true; emit('play', true); };

// ---- Drawing ----
function size() { W = cv.clientWidth; H = cv.clientHeight; dirty = true; emit('size'); }
const STILL = new URLSearchParams(location.search).has('still'), calmly = matchMedia('(prefers-reduced-motion: reduce)');
const LATE = QUALITY > 1 ? 23 : 30, FINER = [0, 8, 16][QUALITY];   // ms a picture may take in motion; how many drawings are averaged at rest
let finer = 0, drawn = 0, waves = false, looked = 0, waved = 0, heavy = 0, late = 0;
// Is there water in the picture, near enough to see it move?
function waterAhead() { const e = eye(), l = lens(), reach = Math.min(4000, 400 + e[1] * 12); let n = 0;
  for (let i = -3; i <= 3; i++) for (let r = 12; r < reach; r *= 1.7) { const a = S.az * RAD + Math.atan(l.tx * i / 3.2), x = e[0] + Math.sin(a) * r, z = e[2] - Math.cos(a) * r; if (wet(x, z)) n++; } return n > 3; }
// shot: a picture for keeping, at a size of its own
function draw(refine, shot) {
  if (S.view === 'map' && !shot) return;
  const k = Math.min(devicePixelRatio || 1, 2) * (moving > 0 ? scale : 1), w = shot ? shot.width : Math.round(W * k), h = shot ? shot.height : Math.round(H * k);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } scene.resize(w, h);
  if (lightDirty) { light = Sun.lightAt(Sun.dateAt(S.day, S.min, tz()), ...Object.values(here()), air().haze, T.elevation, air().clouds, asl = T.elevation + mover.me.y); light.fresh = true; lightDirty = false; }
  // The panel covers the foot of the screen, so the horizon is kept in the middle of what is left
  const l = lens(shot), y = new Date(S.day + 'T12:00'), doy = (y - new Date(y.getFullYear(), 0, 0)) / 864e5, [az, pitch] = aim(l);
  const at = performance.now() / 1000, dt = STILL ? undefined : at - drawn; drawn = at;
  const waiting = scene.draw({ eye: eye(), now: at % 3600, dt, anchor, bald, az, pitch, tx: l.tx, ty: l.ty, doy, photo: shot?.photo ?? app.lensing, hurry: !shot && (playing || moving > 0), refine: refine === true }, light); light.fresh = false; return waiting;
}
function frame(t) {
  requestAnimationFrame(frame); const dt = Math.min(t - last, 100); last = t; emit('frame', t, dt); if (holding) return;
  if (playing) { const m = S.min + dt * .001 * (day.b - day.a) / 24; if (m >= day.b) { setTime(day.b); stop(); } else setTime(m); }
  if (glide && !glide(t)) glide = null;
  if (spin && !fingers.size) { look(S.az + spin[0], S.pitch + spin[1]); const f = Math.exp(-dt / 180); spin[0] *= f; spin[1] *= f; if (Math.hypot(spin[0], spin[1]) < .004) { spin = null; save(); } }
  if (S.view !== 'map' && T && day) {
    const went = !locked && mover.step(dt, S.az, S.pitch); follow(); if (!town) garden(); wild?.live?.move(eye()); meadow?.move(eye());
    if (went) { dirty = true; still = 0; if (t - noted > 250) { noted = t; whereabouts(); downtown(); } }
    else if (still >= 0 && (still += dt) > 350) { still = -1; whereabouts(true); save(); }
    // Trees stand back from a viewpoint, less so on a walk, and not at all from the air
    const p = where(), e = here(), away = p ? Math.hypot((e.lon - p.lon) * 88000, (e.lat - p.lat) * 110990) : 0, want = Math.max(0, Math.max(1 - away / 180, .22) * (1 - high() / 35)); if (Math.abs(want - bald) > .003) { bald += (want - bald) * Math.min(1, dt / 400); dirty = true; }
  }
  if (T && scene.pump()) dirty = true; if (scene?.city.pump(t)) dirty = true;
  if (dirty && T) { // While things move, fall back to fewer pixels if the phone can't keep up, then draw once more in full
    if (moving > 0) { slow = slow * .9 + dt * .1; if (slow > LATE && scale > .5) { scale = Math.max(.5, scale - .08); slow = LATE * .7; } else if (slow < 18 && scale < 1) scale = Math.min(1, scale + .01); 
      if (scale <= .5 && slow > 34 && !STILL) { if (late < 4000 && (late += dt) >= 4000 && QUALITY > 0) { scene.mesh(QUALITY > 1 ? 760 : 400); try { localStorage.setItem('first-light-ease', JSON.stringify({ q: QUALITY - 1, at: Date.now() })); } catch {} } } else if (late < 4000) late = 0; } else slow = 18;
    moving = 14; dirty = false; scene.city.stir(t); if (draw()) dirty = true; meter.drew(t);
  } else if (meter.rested(), moving > 0) { if (--moving === 0) { if (scale < 1) draw(); heavy = 0; looked = 0; finer = 0; } }
  // At rest, water and the streets go on moving, about 25 pictures a second at full sharpness, unless the device finds that hard
  else if (T && S.view !== 'map' && !STILL && !calmly.matches && !document.hidden) {
    if (t - looked > 700) { looked = t; waves = scale > .75 && (waterAhead() || heavy < 12 && scene.city.stir(t)); }
    if (waves && heavy < 12 && t - waved > 38) { if (waved && t - waved > 75) heavy++; else heavy = Math.max(0, heavy - .2); waved = t; scene.city.stir(t); draw(); finer = 0; }
    else if (finer < FINER && (!waves || heavy >= 12)) { finer++; draw(true); }
  }
}
// Goes to a place: loads its land, works out its day, and turns to the sun (or to its best view if the sun is out of sight there)
// The loader for places that don't come with the page. A page that can't reach other sites uses the packed Blue Ridge area.
let loader = null;
const SHORT = { virginia: 'Virginia', 'san-francisco': 'San Francisco Bay', 'great-smokies': 'Smokies' };
const PACKS = ['virginia', 'san-francisco', 'yosemite', 'grand-canyon', 'great-smokies'].map(r => `regions/${r}/`);
const ground = () => loader ??= Promise.all([import('./anywhere.js'), canReachWorld()]).then(([m, ok]) => { m.configure(ok ? { pack: PACKS } : { pack: PACKS, offline: true, cover: null }); return m; });
// How steep the ground is within a stone's throw: steep places are usually rocky
const steepAt = N => Math.hypot(N.ground(16, 0) - N.ground(-16, 0), N.ground(0, 16) - N.ground(0, -16)) / 32;
// What a new land needs to know before it can be drawn
function ready(N, p) { N.med = dryer(N.lat, N.lon); N.rock = p.rock ?? clamp((steepAt(N) - .12) * 2.2, 0, 1); N.zone = p.zone || zoneAt(N.lat, N.lon); S.day ??= Sun.dayOf(new Date(), N.zone); N.place = p; }
let trip = 0, leaving = null;
async function go(p, progress = () => {}, face) {
  const n = ++trip; leaving?.abort(); const ac = leaving = new AbortController(), { openWorld } = await ground(), W = await openWorld(p.lat, p.lon, { onProgress: progress, signal: ac.signal, fine: QUALITY > 0 }); if (n !== trip) return W.close();
    T?.W.close(); leaveTown(); const N = landOf(W); ready(N, p); T = N; scene.load(T); anchor.fill(0); bald = 1; mover.place(0, 0); told = [0, 0, 0]; moved = false; S.place = p.id; S.spot = PLACES.includes(p) ? null : { id: p.id, lat: p.lat, lon: p.lon, name: p.name, sub: p.sub, az: p.az, best: p.best };
    document.title = p.name === 'First Light' ? p.name : `${p.name} · First Light`; emit('place', p);
    setDay(S.day);
    if (face) {   // hold: a view worth facing wherever the sun is
      glide = spin = null; stop(); setTime(p.hold && p.best !== 'morning' && day.set !== null ? day.set - (p.lead || 32) : bestTime(p.best)); const s = sunAt(S.min).azimuth + 8, d = ((s - (p.az ?? s) + 540) % 360) - 180; S.az = p.hold ? p.az : Math.abs(d) < 80 ? (p.az ?? s) + d * .75 : p.az; S.pitch = p.pitch ?? 1; }
    lightDirty = dirty = true; areas?.then(() => map?.setRegion?.(regionOf(T), { lat: T.lat, lon: T.lon, zoom: 11 })); map?.setPlace?.({ lat: T.lat, lon: T.lon, name: p.name, sub: p.sub }); save(); link(); forecast(); if (!PLACES.includes(p)) remember(p); downtown();
}
// The same with something to look at while it loads, and the old place kept if the new one fails. Resolves to whether it worked
async function travel(p) {
  p = { id: p.id || `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`, ...p, name: p.name || coordName(p.lat, p.lon) }; emit('press'); emit('travel', p); const mine = trip + 1;
  try { await go(p, f => { if (trip === mine) emit('coming', f); }, true); if (trip !== mine) return false; setView('land'); emit('arrived', p); return true; }
  catch (x) { if (x.name === 'AbortError' || trip !== mine) return false; console.error(x); emit('error', /packed area/.test(x.message) ? `${p.name} is outside the area this private page carries.` : `Could not load ${p.name}. Try again.`); return false; }
}

// ---- The places there are ----
let world = false, SPOTS = [], REGIONS = [];
const inside = (R, p) => p.lon >= R.bounds[0] && p.lat >= R.bounds[1] && p.lon <= R.bounds[2] && p.lat <= R.bounds[3], regionOf = p => REGIONS.find(R => inside(R, p));
// The named spots of a region, read when they are first wanted
const spotsOf = R => R.spots ??= fetch(`map/data/${R.id}-search.json`).then(r => r.ok ? r.json() : [], () => []).then(L => { const has = new Set(PLACES.map(p => p.name.toLowerCase())); SPOTS.push(...L.filter(p => !has.has(p.name.toLowerCase())).map(p => ({ ...p, id: `${p.lat.toFixed(5)},${p.lon.toFixed(5)}` }))); });

// ---- The map and the land ----
let map = null, areas = null;
// The ready-made place at this spot, if there is one
const shipped = p => PLACES.find(q => Math.abs(q.lat - p.lat) < 2e-4 && Math.abs(q.lon - p.lon) < 2e-4);
async function setView(v) {
  S.view = v; document.body.dataset.view = v; emit('press'); emit('view', v);
  if (v !== 'map') { map?.closeSheet?.(); dirty = true; return; }
  await areas; const at = { ...here(), name: where().name, sub: where().sub }, pad = { top: Math.max(70, cover.top), bottom: cover.bottom, left: cover.left, right: cover.right };
  if (map) { map.setPlace?.(at); map.setPadding?.(pad); map.resize?.(); return; }
  try { const { createMap } = await import('./map/map.js'); map = await createMap($('map'), { ...at, sun: Sun, zone: zoneAt, zoom: 10.5, day: S.day, minute: S.min, padding: pad, offline: !world, region: regionOf(T), onSheet: open => { if (open) emit('press', 'map'); }, getTile: (await ground()).heightTile, onOpen: p => travel(shipped(p) || p), ...app.mapExtras }); map.setPlace?.(at); map.setMinute?.(S.min); }
  catch (x) { console.error(x); setView('land'); emit('error', 'The map did not load. Try again.'); map = null; $('map').replaceChildren(); }
}

// ---- A link to exactly this view (only on an ordinary website: inside Claude the address is not ours) ----
let linkT = 0;
function link() { if (!world || !T) return; clearTimeout(linkT); linkT = setTimeout(() => { try { history.replaceState(null, '', `#${here().lat.toFixed(5)},${here().lon.toFixed(5)},${S.day},${Math.round(S.min)},${Math.round(S.az ?? 0)},${encodeURIComponent(where().name)}`); } catch {} }, 400); }
function readLink() { const m = location.hash.match(/^#(-?[\d.]+),(-?[\d.]+)(?:,(\d{4}-\d\d-\d\d))?(?:,(-?\d+))?(?:,(\d+))?(?:,(.+))?$/); if (!m || Math.abs(m[1]) > 84 || Math.abs(m[2]) > 180) return null;
  let name; try { name = decodeURIComponent(m[6] || '').slice(0, 80); } catch {} const lat = +m[1], lon = +m[2]; return { place: { id: `${lat.toFixed(5)},${lon.toFixed(5)}`, lat, lon, name: name || coordName(lat, lon), sub: name ? coordName(lat, lon) : '' }, day: m[3], min: m[4] && +m[4], az: m[5] && +m[5] }; }

// ---- What the parts can do and ask ----
const xz = (lat, lon) => { const q = T.W.fromLatLon(lat, lon); return T.W.clamp && (() => { const c = T.W.clamp(q.x, q.z); return c.x !== q.x || c.z !== q.z; })() ? null : q; };
// Whether nothing stands between the eye and a point: the land, buildings by their outlines close by, and by their packed heights further off
function seen(q, y, dist) { const e = eye(), d = [q.x - e[0], y - e[1], q.z - e[2]]; for (let t = Math.max(4, dist * .002); t < dist * .985 - 4; t += Math.max(3, t * .012)) { const x = e[0] + d[0] * t / dist, z = e[2] + d[2] * t / dist, h = e[1] + d[1] * t / dist, g = T.ground(x, z); if (h < g - .5) return false; if (h > g + 330 || dist - t < 45) continue; const r = t < 160 ? mover.roof(x, z) : g + builtAt(T, x, z); if (r !== null && r > g + 3 && h < r - 1) return false; } return true; }
const sunIs = (m = S.min) => { const p = sunAt(m), h = hills(p.azimuth); return { azimuth: p.azimuth, altitude: p.altitude, hills: h, up: p.altitude > -.3 && p.altitude > h }; };
const horizons = {};
Object.assign(app, {
  go: travel, time: m => { stop(); setTime(clamp(m, day.a, day.b)); }, day: setDay, play, lens: mm => { setLens(mm); save(); }, fly, face, turn: (a, p = S.pitch) => turn(a, p), look: (a, p = S.pitch) => { glide = spin = null; look(a, p); }, view: setView, bestTime,
  walkTo(lat, lon) { const q = xz(lat, lon); if (q && Math.hypot(q.x - mover.me.x, q.z - mover.me.z) < 3000) mover.to(q.x, q.z); },
  sky(k) { if (!SKIES[k] && k !== 'forecast') return; S.sky = k; S.ownHaze = false; lightDirty = dirty = true; emit('sky'); save(); },
  haze(v) { S.haze = v; S.ownHaze = true; lightDirty = dirty = true; emit('sky'); save(); },
  lock(on) { locked = Math.max(0, locked + (on ? 1 : -1)); if (locked) { spin = glide = null; mover.halt(); } }, redraw() { dirty = true; },
  at() { const e = here(), p = where(), g = T.ground(mover.me.x, mover.me.z); return { ...e, asl: Math.round(T.elevation + g + (mover.me.x ** 2 + mover.me.z ** 2) / 14640000), high: Math.max(0, high()), fly: mover.me.fly, speed: mover.me.speed, place: p, name: p.name, region: regionOf(e)?.id ?? null, zone: tz(), away: Math.hypot((e.lon - p.lon) * 111320 * Math.cos(e.lat * RAD), (p.lat - e.lat) * 110990), toward: (Math.atan2((e.lon - p.lon) * Math.cos(e.lat * RAD), e.lat - p.lat) / RAD + 360) % 360 }; },
  sun: sunIs, region: regionOf, inside, shipped, angles: () => lens(), spots: async R => { await areas; await Promise.all((R ? [R] : REGIONS).map(spotsOf)); return SPOTS; },
  inset(v) { Object.assign(cover, v); dirty = true; map?.setPadding?.({ top: Math.max(70, cover.top), bottom: cover.bottom, left: cover.left, right: cover.right }); }, tan: () => lens().tx, Sun, coordName, recent, locate, credit: FORECAST_CREDIT,
  // Where a place's horizon stands, every 5 degrees from north, in degrees. Works for places that are not open
  skyline: async (lat, lon) => { const k = `${lat.toFixed(4)},${lon.toFixed(4)}`; return horizons[k] ??= (await ground()).horizon({ lat, lon }).catch(x => { delete horizons[k]; throw x; }); },
  async search(text, signal) { if (!world) await app.spots(); return search(text, T, signal, world ? null : [...PLACES, ...SPOTS]); },
  // Without a day: the picture's own hour. With one: { sunrise, sunset } of that day, or null
  forecast: d => { if (d) return cast?.days?.find(x => x.day === d) ?? null; const f = cast?.days?.find(d => d.day === S.day), when = S.min < day.noon ? 'sunrise' : 'sunset', e = f?.[when]; return cast ? { real: !!air().real, when, ...(e && e.score !== null ? e : { score: null }) } : null; }, air,
  ground(lat, lon) { const q = xz(lat, lon); return q ? T.elevation + T.ground(q.x, q.z) + (q.x * q.x + q.z * q.z) / 14640000 : null; },
  // The top of what is built there, in metres above the sea, or null where nothing is
  roof(lat, lon) { const q = xz(lat, lon); if (!q) return null; const g = T.ground(q.x, q.z), near = Math.hypot(q.x - mover.me.x, q.z - mover.me.z) < 160 ? mover.roof(q.x, q.z) : null, r = near ?? g + builtAt(T, q.x, q.z); return r > g + 2 ? T.elevation + r + (q.x * q.x + q.z * q.z) / 14640000 : null; },
  water(lat, lon) { const q = xz(lat, lon); return !!q && wet(q.x, q.z); },
  lit(lat, lon, m = S.min) { const q = xz(lat, lon), p = sunAt(m); if (!q || p.altitude < 0) return false; const s = Math.sin(p.azimuth * RAD), c = Math.cos(p.azimuth * RAD), y = T.ground(q.x, q.z) + 2, t = Math.tan(p.altitude * RAD); for (let d = 30; d < 60000; d *= 1.06) { const h = T.sky(q.x + s * d, q.z - c * d); if (h === null) return true; if (h > y + d * t) return false; } return true; },
  light() { const s = sunIs(), a = s.altitude, c = air(); return { gold: clamp((12 - a) / 8, 0, 1) * clamp((a + 1.5) / 2.5, 0, 1) * (s.up || a < 0 ? 1 : .25), altitude: a, up: s.up, facing: Math.abs(((s.azimuth - S.az + 540) % 360) - 180), clouds: c.clouds, haze: c.haze }; },
  project(lat, lon, up = 0) {
    const q = T.W.fromLatLon(lat, lon), e = eye(), l = lens(), [a, p] = aim(l), y = T.ground(q.x, q.z) + up, d = [q.x - e[0], y - e[1], q.z - e[2]], sa = Math.sin(a), ca = Math.cos(a), sp = Math.sin(p), cp = Math.cos(p);
    const f = d[0] * sa * cp + d[1] * sp - d[2] * ca * cp, r = d[0] * ca + d[2] * sa, u = -d[0] * sa * sp + d[1] * cp + d[2] * ca * sp, dist = Math.hypot(...d), x = (r / f / l.tx + 1) / 2 * W, v = (1 - u / f / l.ty) / 2 * H, ahead = f > .1;
    if (finder) { return { x: x + finder.x, y: v + finder.y, ahead, inside: ahead && x >= 0 && x <= W && v >= 0 && v <= H, dist, get clear() { return seen(q, y, dist); } }; } return { x, y: v, ahead, inside: ahead && x >= 0 && x <= W && v >= 0 && v <= H, dist, get clear() { return seen(q, y, dist); } }; },
  // For photo mode. viewfinder: the picture takes this rectangle of the screen, null gives it all back
  viewfinder(v) { finder = v; Object.assign(cv.style, v ? { left: v.x + 'px', top: v.y + 'px', right: 'auto', bottom: 'auto', width: v.width + 'px', height: v.height + 'px' } : { left: '', top: '', right: '', bottom: '', width: '', height: '' }); if (!v && S.mm > 200) setLens(200); size(); },
  hold(on) { holding = !!on; if (!on) { size(); finer = 0; lightDirty = dirty = true; } },
  expose: (width, height, photo) => draw(photo?.refine === true, { width, height, photo }), state: () => light,
  // The present view as a canvas of its own. Several drawings are averaged, as at rest
  async picture({ width = Math.round(W * 2), height = Math.round(width * H / W), drawings = 8 } = {}) {
    await new Promise(r => setTimeout(r)); const big = Math.min(1, Math.sqrt(8.4e6 / (width * height)), scene.gl.getParameter(scene.gl.MAX_RENDERBUFFER_SIZE) / Math.max(width, height)), size = { width: Math.round(width * big), height: Math.round(height * big) }, out = document.createElement('canvas'); Object.assign(out, size);
    try { draw(false, size); for (let i = 0; i < drawings; i++) draw(true, size); out.getContext('2d').drawImage(cv, 0, 0); } finally { draw(); finer = 0; dirty = true; } return out; },
});
for (const [k, f] of Object.entries({ places: () => PLACES, regions: () => REGIONS, times: () => day, world: () => world, map: () => map, playing: () => playing, zone: tz, gl: () => ({ gl: scene.gl, program, head: HEAD, glsl: scene.L.glsl, quality: QUALITY }) })) Object.defineProperty(app, k, { get: f });

// ---- Opening ----
// ui.js comes first; the others are left out if they fail. ?with=game/game.js,photo/photo.js adds parts to try out
const PARTS = ['game/game.js', 'photo/photo.js', 'speed-page.js'];
async function start() {
  const q = new URLSearchParams(location.search);
  if (!document.createElement('canvas').getContext('webgl2')) throw new Error('no-webgl');
  PLACES = await (await fetch('places.json')).json(); const reach = canReachWorld();
  scene = makeScene(cv); const bar = p => emit('load', p), asked = readLink(); let p = PLACES.find(p => p.id === S.place) || S.spot;
  if (asked && await reach) { world = true; p = shipped(asked.place) || asked.place; if (asked.day) S.day = asked.day; if (asked.min) S.min = asked.min; S.az = asked.az ?? null; }
  areas = ground().then(m => m.packedAreas()).then(L => { REGIONS = L.map(({ id, name, area }) => ({ id, name: SHORT[id] || name, bounds: area })); }, () => {});
  size(); if (!p) { p = PLACES[0]; S.az = null; }
  const fresh = S.az === null; try { await go(p, bar, fresh); } catch (e) { if (p === PLACES[0]) throw e; await go(PLACES[0], bar, true); }
  reach.then(ok => { world = ok; emit('world', ok); link(); if (ok) { castOf = ''; forecast(); } });
  setLens(S.mm); size(); new ResizeObserver(size).observe(document.body);
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); fail('The view stopped. Reload the page to bring it back.'); });
  app.meter = meter = makeMeter({ scene, look, quality: QUALITY, state: () => ({ az: S.az, pitch: S.pitch, scale, moving: moving > 0, busy: S.view === 'map' }) });
  window.FL = { S, garden, get wild() { return wild; }, eye, travel, setView, get map() { return map; }, lift: v => mover.place(mover.me.x, mover.me.z, v * 610), mover, get T() { return T; }, goThere, follow, downtown, here,  setDay, setTime, setLens, look: (a, p) => { glide = null; look(a, p); }, draw, get day() { return day; }, scene, app };
  if (q.has('still')) draw(); else requestAnimationFrame(frame);
  emit('ready');
  for (const f of [...PARTS, ...(q.get('with') || '').split(',').filter(f => /^[\w-]+(\/[\w-]+)*\.js$/.test(f))]) try { await (await import('./' + f)).start(app); } catch (x) { console.error('Left out', f, x); }
}
const fail = m => emit('fail', m);
try { adopt(JSON.parse(localStorage.getItem(KEY))); } catch {}
const hot = window.claude?.hot, boot = d => { adopt(d); Object.assign(kept, d?.kept); import('./ui.js').then(m => m.start(app)).then(start).catch(e => { console.error(e); fail(e.message === 'no-webgl' ? 'This browser cannot draw 3D here. Try another browser, or update this one.' : 'The mountains did not load. Reload the page to try again.'); }); };
hot?.snapshot?.(() => ({ ...S, kept, ...(T ? stood() : {}) })); hot?.ready ? hot.ready(boot) : boot(hot?.data);