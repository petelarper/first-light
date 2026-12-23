// First Light sunset map: where the setting sun can be seen on a chosen day, and the best places to stand. See README.md.
import * as ML from './vendor/maplibre-gl.mjs';
import tzOf from './vendor/tz.mjs';
import { plan, gather, lonX, latY, xLon, yLat, metresPerWorld, lostAt, RAD } from './horizon.js';
import { sunPath, minutesLost, rate, about, access } from './spots.js';
import { style, marks } from './style.js';

const HERE = new URL('./', import.meta.url), PLANET = 'https://tiles.openfreemap.org/planet';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
ML.setWorkerUrl(new URL('vendor/maplibre-gl-worker.mjs', HERE).href);

// ---- The land, drawn from the same heights the sums use ----
let heights = null;
async function landTile(z, x, y) {
  const n = 256, d = await heights(z, x, y).catch(() => null), out = new ImageData(n, n), p = out.data;
  if (!d) { for (let i = 0; i < p.length; i += 4) { p[i] = 34; p[i + 1] = 66; p[i + 2] = 58; p[i + 3] = 255; } return createImageBitmap(out); }
  const m = metresPerWorld(yLat((y + .5) / 2 ** z)) / 2 ** z / n, k = Math.min(3, 1 + Math.max(0, 12 - z) * .2) / m, L = [Math.sin(300 * RAD) * .7, Math.cos(300 * RAD) * .7, .714];
  for (let j = 0, i = 0; j < n; j++) for (let q = 0; q < n; q++, i++) {
    const a = Math.max(q, 1), b = Math.min(q, n - 2), c = Math.max(j, 1), e = Math.min(j, n - 2);
    const sx = (d[j * n + b + 1] - d[j * n + a - 1]) / (b - a + 2) * k, sy = (d[(e + 1) * n + q] - d[(c - 1) * n + q]) / (e - c + 2) * k;
    const s = clamp((-sx * L[0] + sy * L[1] + L[2]) / Math.hypot(sx, sy, 1), 0, 1.1), u = clamp(d[i] / 1500, 0, 1), f = .34 + .92 * s;
    const sea = d[i] <= 0; p[i * 4] = sea ? 20 : (40 + 40 * u) * f; p[i * 4 + 1] = sea ? 44 : (76 + 20 * u) * f; p[i * 4 + 2] = sea ? 58 : (66 + 10 * u) * f; p[i * 4 + 3] = 255;
  }
  return createImageBitmap(out);
}

// ---- The road maps that come with the page, one pair of files per region, for when the web one can't be reached ----
// The large ones are text packed as the pixels of a grey picture, one row after another without filters: a page may only hold so much, and serves pictures as they are
async function packedText(f) {
  const r = await fetch(new URL('data/' + f, HERE)); if (!r.ok) throw new Error(f + ' ' + r.status);
  const b = new Uint8Array(await r.arrayBuffer()), v = new DataView(b.buffer), parts = []; let w = 0;
  for (let p = 8; p < b.length; p += v.getUint32(p) + 12) { const tag = v.getUint32(p + 4); if (tag === 0x49484452) w = v.getUint32(p + 8); if (tag === 0x49444154) parts.push(b.subarray(p + 8, p + 8 + v.getUint32(p))); }
  const raw = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()), rows = raw.length / (w + 1), out = new Uint8Array(rows * w);
  for (let y = 0; y < rows; y++) out.set(raw.subarray(y * (w + 1) + 1, (y + 1) * (w + 1)), y * w);
  return new TextDecoder().decode(out);
}
const plain = f => fetch(new URL('data/' + f, HERE)).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.json(); });   // the same file as the tools write it
const files = new Map(), json = f => { if (!files.has(f)) files.set(f, (/-(map|roads|spots)\.json$/.test(f) ? packedText(f.replace('.json', '.png')).then(JSON.parse).catch(() => plain(f)) : plain(f)).catch(e => { files.delete(f); throw e; })); return files.get(f); };
const zxy = u => u.split('/').slice(-3).map(Number);
let ready = false;
function protocols() {
  if (ready) return; ready = true;
  ML.addProtocol('firstlight-land', async q => ({ data: await landTile(...zxy(q.url)) }));
  ML.addProtocol('firstlight-base', async q => {   // firstlight-base://REGION/z/x/y
    const [z, x, y] = zxy(q.url), id = q.url.split('://')[1].split('/')[0], t = (await json(`${id}-${z < 10 ? 'map' : 'roads'}.json`).catch(() => ({})))[`${z}/${x}/${y}`];
    if (!t) return { data: new ArrayBuffer(0) };
    return { data: await new Response(new Blob([Uint8Array.from(atob(t), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() };
  });
}
const packed = id => ({ tiles: [`firstlight-base://${id}/{z}/{x}/{y}`], minzoom: 6, maxzoom: 11, attribution: '<a href="https://overturemaps.org" target="_blank" rel="noopener">Overture Maps</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>' });
const online = async () => { try { return (await fetch(PLANET, { signal: AbortSignal.timeout(6000) })).ok; } catch { return false; } };

// ---- The worker ----
function helper() {
  const wait = new Map(); let n = 0, w = null, own = null;
  const local = () => own ||= import('./horizon.js').then(H => { let g = null; return m => { if (m.grids) g = m.grids; return m.do === 'sunset' ? H.sunsetGrid(g, m.box, m.w, m.h, m.path, m.lat) : m.do === 'shade' ? H.shadeGrid(g, m.box, m.w, m.h, m.sun, m.lat) : H.profile(m.near, lonX(m.lon), latY(m.lat), m.lat); }; });
  const fall = () => { w = null; for (const [, j] of wait) local().then(f => j.ok(f(j.m)), j.no); wait.clear(); };
  try { w = new Worker(new URL('worker.js', HERE), { type: 'module' }); w.onmessage = e => { const j = wait.get(e.data.id); wait.delete(e.data.id); j?.ok(e.data.r); }; w.onerror = fall; } catch {}
  return { ask: m => new Promise((ok, no) => { m.id = ++n; if (!w) return local().then(f => ok(f(m)), no); wait.set(m.id, { ok, no, m }); w.postMessage(m); }), end: () => w?.terminate() };
}

// Colour for the minutes of sun lost: glowing where it stays to the end, dark where the hills take it early
const RAMP = [[-6, 255, 206, 120, 200], [0, 255, 172, 76, 190], [8, 242, 138, 68, 142], [18, 178, 88, 66, 92], [32, 52, 46, 62, 108], [50, 10, 26, 32, 150], [120, 6, 18, 24, 168]];
function shade(m) { let i = 0; while (i < RAMP.length - 2 && m > RAMP[i + 1][0]) i++; const a = RAMP[i], b = RAMP[i + 1], u = clamp((m - a[0]) / (b[0] - a[0]), 0, 1); return [1, 2, 3, 4].map(k => a[k] + (b[k] - a[k]) * u); }
const css = c => `rgba(${c.slice(0, 3).map(Math.round)},${(c[3] / 255).toFixed(2)})`;

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p); return s; };
const ICON = { list: 'M12 21s7-6.200 7-11.500a7 7 0 1 0-14 0C5 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z', layers: 'M12 3 3 8l9 5 9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5', close: 'M6 6l12 12M18 6 6 18', check: 'M5 12.500l4.500 4.500L19 7.500', flag: 'M6 21V4h12l-3 4 3 4H6' };
const button = (cls, label, d) => { const b = el('button', cls); b.type = 'button'; if (d) { b.append(icon(d)); b.setAttribute('aria-label', label); b.title = label; } else b.textContent = label; return b; };
const COMPASS = ['north', 'north-northeast', 'northeast', 'east-northeast', 'east', 'east-southeast', 'southeast', 'south-southeast', 'south', 'south-southwest', 'southwest', 'west-southwest', 'west', 'west-northwest', 'northwest', 'north-northwest'];
// The three small pictures the game puts on the map: a check inside a visited dot, today's challenge, and the wedge of a photo's view
const PICTURES = {
  check: [22, g => { g.strokeStyle = '#0b211f'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(6.5, 11.5); g.lineTo(9.8, 14.8); g.lineTo(15.8, 7.8); g.stroke(); }],
  challenge: [40, g => { g.fillStyle = '#0b211f'; g.beginPath(); g.roundRect(2, 2, 36, 36, 12); g.fill(); g.fillStyle = '#fff4de'; g.beginPath(); g.roundRect(5, 5, 30, 30, 9); g.fill(); g.strokeStyle = g.fillStyle = '#0b211f'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(14, 29); g.lineTo(14, 11.5); g.lineTo(27, 11.5); g.lineTo(23.5, 16); g.lineTo(27, 20.5); g.lineTo(14, 20.5); g.stroke(); g.fill(); }],
  shot: [76, g => { g.fillStyle = 'rgba(255,244,222,.62)'; g.beginPath(); g.moveTo(38, 38); g.arc(38, 38, 36, -2.02, -1.12); g.fill(); g.fillStyle = '#fff4de'; g.strokeStyle = '#0b211f'; g.lineWidth = 2; g.beginPath(); g.arc(38, 38, 5, 0, 7); g.fill(); g.stroke(); }],
};
function pictures(map) { for (const [id, [n, draw]] of Object.entries(PICTURES)) { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = n * 3; g.scale(3, 3); g.lineCap = g.lineJoin = 'round'; draw(g); map.addImage('fl-' + id, g.getImageData(0, 0, n * 3, n * 3), { pixelRatio: 3 }); } }
const apart = (a, b) => Math.hypot((a.lon - b.lon) * Math.cos(a.lat * RAD), a.lat - b.lat) * 111320, HERE_M = 150;   // a visit or photo this near a spot counts as that spot
const NONE = { type: 'FeatureCollection', features: [] };

export function createMap(element, { sun, getTile, offline = false, region = null, lat, lon, zoom = 10, day, minute = null, padding = {}, zone = tzOf, progress = {}, onOpen = () => {}, onMove = () => {}, onSheet = () => {}, onShot = () => {}, onChallenge = () => {}, onDetails = null }) {
  heights = getTile; protocols();
  const pad = { top: 0, bottom: 0, ...padding }, S = { day, minute, mode: 'sunset', pick: null, pin: null, region }, calc = helper(), floor = offline ? 9 : 5;   // the packs hold zooms 13, 11 and 9, and enlarge 9 to stand in for 8 and 10
  if (lat == null) { const b = region?.bounds || [-79.2, 37.75, -78.3, 38.35]; lat = (b[1] + b[3]) / 2; lon = (b[0] + b[2]) / 2; }
  let map, live = false, spots = [], top = [], clear = () => true, dead = false, turn = 0, view = 0, pinMark = null, sheet = null;

  // ---- Page: the map, a rail of two buttons, and one card once something is chosen ----
  for (const [id, f] of [['flm-gl', 'vendor/maplibre-gl.css'], ['flm-css', 'map.css']]) if (!document.getElementById(id)) { const l = el('link'); l.id = id; l.rel = 'stylesheet'; l.href = new URL(f, HERE); document.head.append(l); }
  const root = el('div', 'flm'), box = el('div', 'flm-map'), note = el('p', 'flm-note ui-float'), rail = el('div', 'flm-rail'), card = el('div', 'flm-card ui-float'), bList = button('ui-round', 'Best sunset spots', ICON.list), bLayers = button('ui-round', 'Map layers', ICON.layers);

  // ---- The game: what the player has done. The map only shows it, and never closes a place because of it ----
  let G = {}, goal = null; const G2 = { fresh: false, photos: false };
  const been = s => G.visited.some(v => apart(v, s) < HERE_M) || shotsAt(s).length > 0, shotsAt = s => G.shots.filter(v => apart(v, s) < HERE_M).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const isGoal = s => !!goal && s === goal;
  function take(p) { G = { visited: p?.visited || [], shots: p?.shots || [], challenge: p?.challenge || null }; }
  take(progress);
  // Today's challenge stands on the mapped spot nearest to it, or on its own where there is none
  function aim() {
    const c = G.challenge; if (c?.lat == null) return goal = null;
    const s = spots.filter(q => apart(q, c) < HERE_M).sort((a, b) => apart(a, c) - apart(b, c))[0]; if (s) return goal = s;
    if (goal?.kind !== 'goal' || goal.lat !== c.lat || goal.lon !== c.lon) goal = { kind: 'goal', name: c.place || c.title, lat: c.lat, lon: c.lon };
    return goal;
  }
  function tell() {   // what the game adds, sent to the map
    if (!map) return; aim();
    map.getSource('goal').setData(goal && !G.challenge.done ? { type: 'Feature', properties: { name: goal.name }, geometry: { type: 'Point', coordinates: [goal.lon, goal.lat] } } : NONE);
    map.getSource('shots').setData({ type: 'FeatureCollection', features: G.shots.map((v, i) => ({ type: 'Feature', properties: { i, az: v.az ?? 0 }, geometry: { type: 'Point', coordinates: [v.lon, v.lat] } })) });
    map.setLayerZoomRange('shots', G2.photos ? 0 : 13.5, 24);
  }
  const inset = () => { root.style.setProperty('--top', pad.top + 'px'); root.style.setProperty('--bottom', pad.bottom + 'px'); }; inset();
  note.setAttribute('role', 'status'); note.hidden = card.hidden = true; rail.append(bList, bLayers); root.append(box, note, rail, card); element.append(root);
  const say = t => { note.textContent = t || ''; note.hidden = !t; };
  const tz = (la, lo) => { try { return zone(la, lo); } catch { return 'UTC'; } };
  const clock = (d, z) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: z }).format(d).replace(/\s/g, '\u00a0');
  const mins = m => `${Math.floor(m / 60) % 12 || 12}:${String(Math.floor(m) % 60).padStart(2, '0')}\u00a0${m % 1440 < 720 ? 'AM' : 'PM'}`;

  // ---- Sheets, one at a time ----
  function closeSheet() { if (!sheet) return; const { from } = sheet; sheet.node.remove(); sheet = null; from?.isConnected && from.focus({ preventScroll: true }); onSheet(false); }
  function openSheet(title, ...body) {
    const from = sheet ? sheet.from : document.activeElement, was = !!sheet; sheet?.node.remove();
    const node = el('section', 'ui-sheet flm-sheet'), grip = el('div', 'ui-grip'), h = el('h2', 'ui-title', title), x = button('ui-icon', 'Close', ICON.close), b = el('div', 'ui-body');
    node.setAttribute('role', 'dialog'); node.setAttribute('aria-label', title); node.tabIndex = -1; x.onclick = closeSheet; node.onkeydown = e => { if (e.key === 'Escape') closeSheet(); };
    let y0 = null; grip.onpointerdown = e => { if (e.target.closest('button')) return; y0 = e.clientY; grip.setPointerCapture(e.pointerId); }; grip.onpointermove = e => { if (y0 != null) node.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; };
    grip.onpointerup = grip.onpointercancel = e => { if (y0 == null) return; const d = e.clientY - y0; y0 = null; if (d > 70) closeSheet(); else node.style.transform = ''; };
    grip.append(h, x); b.append(...body); node.append(grip, b); document.body.append(node); sheet = { node, from }; node.focus({ preventScroll: true }); if (!was) onSheet(true);
  }
  function scale(colours, words) { const d = el('div', 'flm-scale'), t = el('div', 'flm-ticks ui-sub'), w = el('div'); d.style.backgroundImage = `linear-gradient(90deg,${colours})`; t.append(...words.map(x => el('span', '', x))); w.append(d, t); return w; }
  const photosRow = () => { if (!G.shots.length) return []; const b = el('button', 'flm-layer flm-photos'); b.type = 'button'; b.setAttribute('aria-pressed', G2.photos); b.append(el('span', 'ui-name', 'Your photos' + (G2.photos ? ' are shown' : '')), el('span', 'ui-sub', `Where you took ${G.shots.length === 1 ? 'your photo' : 'all ' + G.shots.length + ' photos'}, and which way you faced.`)); b.onclick = () => { G2.photos = !G2.photos; tell(); layers(); }; return [b]; };
  function layers() {
    const rows = [['sunset', 'Sunset view', 'Bright ground keeps the sun until it sets. Dark ground loses it early behind the hills. Trees and buildings are not counted.', () => scale([0, 8, 18, 32, 50].map(m => css(shade(m)) + ' ' + m * 2 + '%'), ['Until sunset', '25 min early', '50 min early'])],
      ...(S.minute == null ? [] : [['now', 'Sun and shade at ' + mins(S.minute), 'Where the sun reaches the ground at the time on the slider.', () => scale([css([255, 166, 72, 150]), css([255, 166, 72, 150]) + ' 50%', css([8, 22, 28, 165]) + ' 50%'], ['In the sun', 'In shade'])]]), ['off', 'Plain map', 'Hills, roads and towns only.', null]];
    openSheet('Map layers', ...rows.map(([id, name, words, key]) => { const on = S.mode === id, b = el('button', 'flm-layer'); b.type = 'button'; b.setAttribute('aria-pressed', on); b.append(el('span', 'ui-name', name), el('span', 'ui-sub', words)); if (on && key) b.append(key()); b.onclick = () => { S.mode = id; paint(); layers(); }; return b; }), ...photosRow());
  }
  bLayers.onclick = layers;
  const go_ = s => { closeSheet(); unpin(); S.keep = s; choose(s); show(spots); };
  const reachable = s => { const b = offline && S.region?.bounds; return !b || within(s, b); };
  function challengeRow() {
    const c = G.challenge; if (!c) return [];
    const b = el('button', 'ui-row flm-goal'), t = el('span', 'flm-grow'), i = el('span', 'flm-mark'); b.type = 'button'; i.append(icon(c.done ? ICON.check : ICON.flag));
    t.append(el('span', 'ui-name', c.title), el('span', 'ui-sub', c.done ? 'Today\u2019s challenge, done' : c.line || 'Today\u2019s challenge')); b.append(i, t);
    b.onclick = async () => { if (!aim() || !reachable(goal)) { closeSheet(); return onChallenge(); } go_(goal); await survey(goal); };
    return [b];
  }
  // A place that is not in the lists has its skyline worked out when it is asked for
  async function survey(s) { if (s.sky) return; await profileOf(s).catch(() => {}); if (S.pick === s && !dead) choose(s, true); }
  function list() {
    const all = ranked(20, G2.fresh ? s => !been(s) : null), any = rated.some(o => been(o.s)), pick = el('div', 'flm-pick');
    if (any || G2.fresh) for (const [v, name] of [[false, 'All'], [true, 'New to you']]) { const b = button('ui-choice', name); b.setAttribute('aria-pressed', G2.fresh === v); b.onclick = () => { G2.fresh = v; list(); }; pick.append(b); }
    const rows = all.map(o => {
      const b = el('button', 'ui-row'), t = el('span', 'flm-grow'), n = el('span', 'ui-name', o.s.name), shot = shotsAt(o.s)[0]; b.type = 'button';
      if (been(o.s)) { const c = icon(ICON.check); c.removeAttribute('aria-hidden'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'visited'); c.setAttribute('class', 'flm-been'); n.append(c); }
      t.append(n, el('span', 'ui-sub', shot?.score != null ? `Your best photo here: ${Math.round(shot.score)}` : about(o.s))); b.append(t, el('span', 'flm-when', o.r.lost < 2 ? 'Full sunset' : o.r.lost + ' min early')); b.onclick = () => go_(o.s); return b;
    });
    const empty = G2.fresh && any ? 'You have been to every good spot in this view. Move the map to find more.' : map && map.getZoom() < 8 ? 'Zoom in to an area to see its best spots.' : 'No good spots are mapped in this view. Move the map, or tap anywhere to check a place.';
    openSheet('Best sunset spots', ...challengeRow(), ...(pick.childElementCount ? [pick] : []), ...(rows.length ? rows : [el('p', 'ui-sub flm-about', empty)]));
  }
  bList.onclick = list;

  // ---- The overlay ----
  const canvas = el('canvas'); canvas.width = canvas.height = 2;
  const veil = on => map.setPaintProperty('sun', 'raster-opacity', on ? 1 : 0);
  async function paint() {
    if (!map || dead) return; const me = ++turn, b = map.getBounds(), zm = map.getZoom();
    if (S.mode === 'off') { veil(false); say(null); root.dataset.painted = me; return; }
    if (zm < 6.5) { veil(false); say('Zoom in to see where the sun reaches'); return; }
    const px = .1 * (b.getEast() - b.getWest()) / 360, B = { x0: lonX(b.getWest()) - px, x1: lonX(b.getEast()) + px, y0: latY(b.getNorth()) - px, y1: latY(b.getSouth()) + px };
    const c = map.getCenter(), la = c.lat, lo = c.wrap().lng, zn = tz(la, lo), now = S.mode === 'now', z = clamp(Math.floor(zm + .3), offline ? 8 : 6, 13);
    let path = null, s = null;
    if (now) {
      const t = sun.dateAt(S.day, S.minute, zn), at = (y, x) => sun.sunPosition(t, yLat(y), xLon(x)), my = (B.y0 + B.y1) / 2, mx = (B.x0 + B.x1) / 2, m = at(my, mx);
      s = { alt: m.altitude, az: m.azimuth, dx: at(my, B.x1).altitude - at(my, B.x0).altitude, dy: at(B.y1, mx).altitude - at(B.y0, mx).altitude };
      if (s.alt < -1.5) { veil(false); say('The sun is down at ' + mins(S.minute)); root.dataset.painted = me; return; }
    } else { path = sunPath(sun, S.day, la, lo, zn); if (!path) { veil(false); say('The sun does not set here on this day'); return; } }
    say(null);
    const got = await gather(plan(B, z, now ? [s.az] : path.map(p => p.az), la, floor), heights); if (me !== turn || dead) return;
    if (got.missing > got.all * .9) { veil(false); say(offline ? 'This is outside the area that comes with the app' : 'No elevation data could be loaded here'); return; }
    let w = Math.round((B.x1 - B.x0) * 2 ** z * 256), h = Math.round((B.y1 - B.y0) * 2 ** z * 256); const f = Math.min(1, Math.sqrt(15e4 / (w * h))); w = Math.max(2, Math.round(w * f)); h = Math.max(2, Math.round(h * f));
    const v = await calc.ask({ do: now ? 'shade' : 'sunset', grids: got.grids, box: B, w, h, path: path && path.map(p => ({ ...p })), sun: s, lat: la }); if (me !== turn || dead) return;
    if (!now) for (let n = 0; n < 2; n++) for (const st of [1, w]) for (let i = v.length - 1 - st, last = v[i + st]; i >= st; i--) { const o = v[i]; v[i] = (v[i - st] + 2 * o + last) / 4; last = o; }   // take the grain off
    const im = new ImageData(w, h), d = im.data;
    if (now) for (let i = 0; i < v.length; i++) { const u = v[i]; d[i * 4] = 8 + 247 * u; d[i * 4 + 1] = 22 + 144 * u; d[i * 4 + 2] = 28 + 44 * u; d[i * 4 + 3] = 165 - 45 * u; }
    else {
      const end = path[path.length - 1].alt, T = []; for (let i = 0; i <= 400; i++) { const a = -2 + i * .1; T.push(shade(a <= end ? Math.max(-6, (a - end) * 6) : minutesLost(path, a))); }
      for (let i = 0; i < v.length; i++) { const c = T[clamp(Math.round((v[i] + 2) * 10), 0, 400)]; d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = c[3]; }
    }
    canvas.width = w; canvas.height = h; canvas.getContext('2d').putImageData(im, 0, 0);
    const src = map.getSource('sun'), W = xLon(B.x0), E = xLon(B.x1), N = yLat(B.y0), Z = yLat(B.y1);
    src.setCoordinates([[W, N], [E, N], [E, Z], [W, Z]]); src.play(); src.pause(); veil(true); root.dataset.painted = me;
  }

  // ---- Spots ----
  const near = new Map(), CELL = 5;   // places round the world, in files of one zoom-5 tile each
  const meets = (b, v) => b[0] < v[2] && b[2] > v[0] && b[1] < v[3] && b[3] > v[1], within = (s, b) => s.lon > b[0] && s.lon < b[2] && s.lat > b[1] && s.lat < b[3];
  async function profileOf(s) {
    const x = lonX(s.lon), y = latY(s.lat), g = await gather(plan({ x0: x, x1: x, y0: y, y1: y }, 12, [0, 90, 180, 270], s.lat, floor), heights);
    if (g.missing) throw new Error('no land'); return Object.assign(s, await calc.ask({ do: 'profile', near: g.grids, lat: s.lat, lon: s.lon }));
  }
  // The part of the map that nothing covers, as [west, south, east, north]
  function open() { const a = map.unproject([20, box.clientHeight - pad.bottom - 24]), b = map.unproject([box.clientWidth - 20, pad.top + 24]); return [a.lng, a.lat, b.lng, b.lat]; }
  async function find() {
    if (!map || dead) return; const me = ++view, V = open(), zm = map.getZoom(), boxes = offline && S.region ? { [S.region.id]: V } : await json('regions.json').catch(() => ({}));
    const mine = Object.keys(boxes).filter(id => meets(boxes[id], V)), packs = await Promise.all(mine.map(id => json(id + '-spots.json').catch(() => ({ box: [0, 0, 0, 0], spots: [] })))); if (me !== view || dead) return;
    let all = packs.flatMap(p => p.spots); clear = s => within(s, V); show(all);
    if (offline || zm < 8 || packs.some(p => p.box[0] < V[0] && p.box[2] > V[2] && p.box[1] < V[1] && p.box[3] > V[3])) return;
    const n = 2 ** CELL, jobs = [];
    for (let x = Math.floor(lonX(V[0]) * n); x <= Math.floor(lonX(V[2]) * n); x++) for (let y = Math.floor(latY(V[3]) * n); y <= Math.floor(latY(V[1]) * n); y++) {
      const k = `${(x % n + n) % n}-${y}`; if (!near.has(k)) near.set(k, json(`world/${k}.json`).then(a => a.map(([la, lo, name, dir]) => ({ lat: la, lon: lo, name: name || 'Unnamed viewpoint', dir: dir || undefined, kind: 'view', unnamed: name ? 0 : 1 }))).catch(() => [])); jobs.push(near.get(k));
    }
    const far = (await Promise.all(jobs)).flat().filter(s => clear(s) && !packs.some(p => within(s, p.box))); if (me !== view || dead) return;
    // Only so many can be worked out at once: named ones first, spread over the view
    const seen = new Set(), pick = []; for (const s of far.sort((a, b) => !!b.sky - !!a.sky || a.unnamed - b.unnamed)) { const k = Math.floor((s.lon - V[0]) / (V[2] - V[0]) * 5) + '/' + Math.floor((s.lat - V[1]) / (V[3] - V[1]) * 7); if (pick.length < 28 && !seen.has(k)) { seen.add(k); pick.push(s); } }
    const todo = pick.filter(s => !s.sky); for (let i = 0; i < todo.length; i += 4) { await Promise.all(todo.slice(i, i + 4).map(s => profileOf(s).catch(() => {}))); if (me !== view || dead) return; }
    show(all.concat(pick.filter(s => s.sky)));
  }
  const pathAt = s => sunPath(sun, S.day, s.lat, s.lon, tz(s.lat, s.lon)), score = s => { const p = s.sky && pathAt(s); return p ? rate(s, p) : null; };
  // The best in view, no two of them crowding each other
  let rated = [];
  function ranked(n, only) {
    const [W, , E] = open(), gap = (E - W) * 111320 * (n > 8 ? .02 : .13), out = [], flag = n <= 8 && goal && !G.challenge.done ? goal : null;   // nothing named right under the challenge's flag
    for (const o of rated) { if (out.length >= n || o.r.score < 25) break; if (only && !only(o.s) || flag && o.s !== flag && apart(o.s, flag) < gap) continue; if (!out.some(q => q.s.name === o.s.name || Math.hypot((q.s.lon - o.s.lon) * Math.cos(o.s.lat * RAD), q.s.lat - o.s.lat) * 111320 < gap)) out.push(o); }
    return out;
  }
  function show(all) {
    spots = all; aim(); const c = map.getCenter(), p = pathAt({ lat: c.lat, lon: c.wrap().lng });
    rated = p ? all.filter(s => clear(s)).map(s => ({ s, r: rate(s, p) })).filter(o => o.r).sort((a, b) => b.r.score - a.r.score) : []; top = ranked(8);
    if (S.keep && !top.some(o => o.s === S.keep) && spots.includes(S.keep)) top.push({ s: S.keep, r: null });
    tell(); const best = new Map(top.map((o, i) => [o.s, i]));
    map.getSource('spots').setData({ type: 'FeatureCollection', features: spots.map((s, i) => ({ type: 'Feature', properties: { i, name: s.name, rank: best.has(s) ? best.get(s) : 99, best: best.has(s), been: been(s), goal: isGoal(s) && !G.challenge.done }, geometry: { type: 'Point', coordinates: [s.lon, s.lat] } })) });
    root.dataset.spots = top.length; choose(S.pick, true);
  }

  // ---- The chosen spot: a ring, a line to the sunset, and one card ----
  const lines = (s, r) => !s.sky ? 'Working out the view' : !r ? (s.dir ? 'Faces away from this sunset' : 'No sunset here on this day') : r.lost < 2 ? `Sun in view until it sets, ${clock(r.gone, tz(s.lat, s.lon))}` : `Sun gone at ${clock(r.gone, tz(s.lat, s.lon))}, ${r.lost} min early`;
  const visit = s => { const r = score(s), p = pathAt(s); closeSheet(); onOpen({ lat: s.lat, lon: s.lon, name: s.name, sub: about(s), az: Math.round(p ? p[p.length - 1].az : 270), best: 'evening' }); };
  const go = s => { const b = button('ui-go', 'See it in 3D'); b.onclick = () => visit(s); return b; };
  function choose(s, still) {
    S.pick = s || null; const r = s && score(s); map.getSource('picked').setData(s && s !== S.pin ? { type: 'Feature', properties: { name: s.name }, geometry: { type: 'Point', coordinates: [s.lon, s.lat] } } : NONE); map.setFilter('best-name', ['all', ['get', 'best'], ['!=', ['get', 'i'], s ? spots.indexOf(s) : -1]]); ray(s, r);
    card.hidden = !s; if (s) { const b = el('button', 'flm-open'); b.type = 'button'; b.append(el('span', 'ui-name', s.name), el('span', 'ui-sub', isGoal(s) && !G.challenge.done ? 'Today\u2019s challenge: ' + (s.kind === 'goal' && !G.challenge.place ? G.challenge.line || G.challenge.title : G.challenge.title) : lines(s, r))); b.setAttribute('aria-label', s.name + ', details'); b.onclick = () => details(s); card.replaceChildren(b, go(s)); }
    root.style.setProperty('--card', s ? card.offsetHeight + 12 + 'px' : '0px');
    if (s && !still) { const q = map.project([s.lon, s.lat]), low = box.clientHeight - pad.bottom - card.offsetHeight - 40; if (q.x < 30 || q.x > box.clientWidth - 76 || q.y < pad.top + 40 || q.y > low) map.easeTo({ center: [s.lon, s.lat] }); }
  }
  function details(s) {
    if (onDetails) { const p = pathAt(s), r = score(s); return onDetails({ ...s, sub: about(s), access: s.kind === 'pin' || s.kind === 'goal' ? '' : access(s), line: lines(s, r), az: p ? Math.round(p[p.length - 1].az) : 270, best: 'evening', challenge: isGoal(s) }); }
    const r = score(s), p = pathAt(s), dl = el('dl', 'flm-facts'), row = (k, v) => { if (v) dl.append(el('dt', 'ui-sub', k), el('dd', '', v)); };
    row('Sunset', lines(s, r)); if (p) { const az = p[p.length - 1].az; row('Look', `${COMPASS[Math.round(az / 22.5) % 16]}, ${Math.round(az)}°`); }
    if (r) row('View', (r.sea ? 'Out to the sea horizon' : r.depth >= 1.5 ? `${Math.round(r.depth / 1.609)} miles toward the sun` : 'Short, toward the sun') + (r.open ? '' : s.kind === 'view' ? '. Trees may narrow it' : '. Trees or buildings may block it'));
    row('Getting there', s.kind === 'pin' || s.kind === 'goal' ? 'Not checked' : access(s) + (s.kind === 'winery' ? '. Check opening hours' : /Parkway|Skyline Drive/.test(s.way || '') ? '. The road can close in winter' : ''));
    const mine = shotsAt(s), strip = el('div', 'flm-strip'); if (been(s)) row('You', mine.length ? `Been here, ${mine.length} photo${mine.length > 1 ? 's' : ''}` + (mine[0].score != null ? `, best ${Math.round(mine[0].score)}` : '') : 'Been here');
    for (const v of mine.filter(v => v.thumb).slice(0, 12)) { const b = el('button', 'flm-shot'), im = el('img'); b.type = 'button'; im.src = v.thumb; im.alt = 'Your photo' + (v.score != null ? ', score ' + Math.round(v.score) : ''); b.append(im, ...(v.score != null ? [el('span', '', Math.round(v.score))] : [])); b.onclick = () => { closeSheet(); onShot(v.id); }; strip.append(b); }
    const c = G.challenge, task = []; if (isGoal(s)) { const b = el('button', 'flm-task'); b.type = 'button'; b.append(el('span', 'ui-sub', c.done ? 'Today\u2019s challenge, done' : 'Today\u2019s challenge'), el('span', 'ui-name', c.title), ...(c.line ? [el('span', 'ui-sub', c.line)] : [])); b.onclick = () => { closeSheet(); onChallenge(); }; task.push(b); }
    openSheet(s.name, el('p', 'ui-sub flm-about', about(s)), ...task, ...(s.sky && p ? [horizon(s, p)] : []), dl, ...(strip.childElementCount ? [strip] : []), go(s));
  }
  // The skyline toward the sunset with the sun coming down to it, 30 degrees to each side
  function horizon(s, path) {
    const NS = 'http://www.w3.org/2000/svg', mk = (t, o) => { const e = document.createElementNS(NS, t); for (const k in o) e.setAttribute(k, o[k]); return e; }, az = path[path.length - 1].az, HI = 14, X = a => (a - az + 30) * 6, Y = a => 100 - (a + 2) * 100 / (HI + 2), svg = mk('svg', { viewBox: '0 0 360 118', class: 'flm-horizon', role: 'img', 'aria-label': 'The skyline toward the sunset, with the path of the sun' });
    const sky = b => { const u = ((b % 360) + 360) % 360 / 5, i = u | 0; return (s.sky[i % 72] + (s.sky[(i + 1) % 72] - s.sky[i % 72]) * (u - i)) / 10; }, land = []; for (let d = -30; d <= 30; d += 1) land.push(`${X(az + d).toFixed(1)} ${Y(Math.min(HI, sky(az + d))).toFixed(1)}`);
    const down = path.filter(q => q.alt < HI + 1 && Math.abs(q.az - az) < 30), end = lostAt(path, q => sky(q.az)), m = minutesLost(path, end), i = Math.max(1, path.findIndex(q => q.min <= m)), a = path[i - 1], b = path[i], u = a.min === b.min ? 1 : (a.min - m) / (a.min - b.min), at = { az: a.az + (b.az - a.az) * u, alt: a.alt + (b.alt - a.alt) * u };
    svg.append(mk('rect', { width: 360, height: 100, fill: '#53406f' }), mk('path', { d: 'M' + down.map(q => `${X(q.az).toFixed(1)} ${Y(q.alt).toFixed(1)}`).join('L'), stroke: '#ffa03c', 'stroke-width': 2, 'stroke-dasharray': '1 6', 'stroke-linecap': 'round', fill: 'none' }), mk('circle', { cx: X(at.az), cy: Y(at.alt), r: 7, fill: '#ffa03c' }), mk('path', { d: `M0 100L${land.join('L')}L360 100Z`, fill: '#0b211f' }));
    for (let c = Math.ceil((az - 26) / 15) * 15; c <= az + 26; c += 15) { const t = mk('text', { x: X(c), y: 115, 'text-anchor': 'middle', fill: '#b7cabb', 'font-size': 13 }); t.textContent = ({ 180: 'S', 225: 'SW', 270: 'W', 315: 'NW', 360: 'N' })[c] || c % 360 + '°'; svg.append(t); }
    return svg;
  }
  function ray(s, r) {
    const src = map.getSource('ray'), p = s && pathAt(s); if (!p) return src.setData(NONE);
    const len = .2 / 2 ** (map.getZoom() - 1), a = p[p.length - 1].az * RAD, x = lonX(s.lon), y = latY(s.lat); src.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[s.lon, s.lat], [xLon(x + Math.sin(a) * len), yLat(y - Math.cos(a) * len)]] } });
  }
  async function pin(p, move) {
    const s = S.pin = { kind: 'pin', lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5), name: p.name || 'Dropped pin', sub: p.sub }; S.keep = null;
    pinMark?.remove(); pinMark = new ML.Marker({ element: el('div', 'flm-pin'), anchor: 'bottom', draggable: true }).setLngLat([s.lon, s.lat]).addTo(map);
    pinMark.on('dragend', () => { const q = pinMark.getLngLat(); pin({ lat: q.lat, lon: q.lng }); });
    if (move) map.jumpTo({ center: [s.lon, s.lat], zoom: Math.max(map.getZoom(), 10.5) }); choose(s, move);
    try { await profileOf(s); } catch { s.name += ' (no elevation here)'; } if (S.pin === s && S.pick === s && !dead) choose(s, true);
  }
  const unpin = () => { pinMark?.remove(); pinMark = S.pin = null; };

  // ---- Start ----
  const fence = () => { const b = offline && S.region?.bounds; return b ? [[b[0], b[1]], [b[2], b[3]]] : null; };
  let ok; const started = new Promise(r => ok = r); say('Loading the map');
  (offline ? Promise.resolve(false) : online()).then(yes => {
    if (dead) return; live = yes;
    map = new ML.Map({ container: box, style: style(live ? { url: PLANET } : packed(S.region?.id || 'virginia')), center: [lon, lat], zoom, minZoom: offline ? 7 : 3, maxZoom: 16, pitchWithRotate: false, dragRotate: false, touchPitch: false, attributionControl: false, fadeDuration: calm ? 0 : 200, maxBounds: fence() });
    map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation(); map.setPadding(pad); map.addControl(new ML.AttributionControl({ compact: true }), 'bottom-left');
    const fold = () => root.querySelector('.maplibregl-compact-show')?.classList.remove('maplibregl-compact-show'); setTimeout(fold, 5000); map.once('dragstart', fold);
    map.on('load', () => {
      map.addSource('sun', { type: 'canvas', canvas, animate: false, coordinates: [[-1, 1], [1, 1], [1, -1], [-1, -1]] }); map.addLayer({ id: 'sun', type: 'raster', source: 'sun', paint: { 'raster-opacity': 0, 'raster-fade-duration': 0 } }, 'water');
      for (const id of ['ray', 'spots', 'picked', 'goal', 'shots']) map.addSource(id, { type: 'geojson', data: NONE }); pictures(map); for (const l of marks) map.addLayer(l);
      const settle = () => { paint(); find(); const c = map.getCenter().wrap(); onMove({ lat: c.lat, lon: c.lng, zoom: map.getZoom() }); };
      map.on('moveend', settle); map.on('click', e => {
        const q = e.point, hit = map.queryRenderedFeatures([[q.x - 20, q.y - 20], [q.x + 20, q.y + 20]], { layers: ['dots', 'best', 'best-name'] }).sort((a, b) => a.properties.rank - b.properties.rank)[0], s = hit && spots[hit.properties.i];
        if (sheet) return closeSheet();
        const on = id => map.queryRenderedFeatures([[q.x - 20, q.y - 20], [q.x + 20, q.y + 20]], { layers: [id] })[0];
        if (goal && on('goal')) { unpin(); choose(goal); return survey(goal); }
        const shot = !hit && on('shots'); if (shot) return onShot(G.shots[shot.properties.i].id);
        if (s) { unpin(); choose(s); } else if (S.pick) { unpin(); S.keep = null; choose(null); } else { const c = e.lngLat.wrap(); pin({ lat: c.lat, lon: c.lng }); }
      });
      say(null); settle(); ok(); root.dataset.ready = '';
    });
  }).catch(e => { console.error(e); say('The map could not start on this device'); });

  return {
    ready: started, closeSheet,
    setPlace: p => started.then(() => pin(p, true)),
    setDay: d => { S.day = d; started.then(() => { if (S.mode === 'sunset') paint(); show(spots); }); },
    setMinute: m => { S.minute = m; if (S.mode === 'now') { clearTimeout(root.t); root.t = setTimeout(paint, 60); } },
    setProgress: p => { take(p); if (map?.getSource('goal')) show(spots); },
    setPadding: p => { Object.assign(pad, p); inset(); map?.setPadding(pad); },
    // Moves to another region: its own files, its own edges. view: { lat, lon, zoom } to start from, otherwise the whole region
    setRegion: (g, view) => started.then(() => {
      if (g?.id === S.region?.id) return; S.region = g; unpin(); S.pick = S.keep = null; closeSheet(); choose(null); spots = [];
      map.setMaxBounds(null); if (!live) map.getSource('base').setTiles(packed(g.id).tiles);
      if (view) map.jumpTo({ center: [view.lon, view.lat], zoom: view.zoom ?? 10 }); else if (g.bounds) map.fitBounds([[g.bounds[0], g.bounds[1]], [g.bounds[2], g.bounds[3]]], { animate: false });
      map.setMaxBounds(fence());
    }),
    resize: () => map?.resize(),
    destroy: () => { dead = true; closeSheet(); calc.end(); map?.remove(); root.remove(); },
  };
}
