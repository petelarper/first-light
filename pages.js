// The pages: Today, Places, one place, You. Opened from the round button at the top left. Other parts add pages and sections through app.ui.
import { $, RAD, ICON, svg, clock, span, make, text, skyColor, wordOf } from './ui.js';
import { posterSVG, skyOf } from './poster.js';
import { zoneAt } from './places.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), RISE = '<svg class="rise" viewBox="0 0 400 46" preserveAspectRatio="none" aria-hidden="true"><path fill="currentColor" d="M0 46V26c40-14 74 2 118-8 46-10 66-18 104-12 40 6 58 20 98 14 34-5 52-12 80-6v32z"/></svg>';

export async function startPages(app, { sheet, size, wide, units, tall }) {
const { Sun } = app, S = app.s, LINES = await fetch('skylines.json').then(r => r.ok ? r.json() : {}).catch(() => ({})), pages = new Map(), parts = { today: [], you: [], place: [] };
const saved = app.store('saved'), been = app.store('visited'), keyOf = p => p.id || `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`, zones = {}, zoneOf = p => p.zone || (zones[keyOf(p)] ??= zoneAt(p.lat, p.lon));
const slim = p => ({ id: keyOf(p), lat: p.lat, lon: p.lon, name: p.name, sub: p.sub, az: p.az, best: p.best });

// ---- The light at a place, open or not ----
function facts(p, day) {
  const z = zoneOf(p), t = Sun.sunTimes(day, p.lat, p.lon, z), m = x => x ? Sun.minutesOf(x, z, day) : null, az = x => x ? Sun.sunPosition(x, p.lat, p.lon).azimuth : null;
  return { dawn: m(t.dawn), rise: m(t.sunrise), goldEnd: m(t.goldenMorning.end), noon: m(t.solarNoon), gold: m(t.goldenEvening.start), set: m(t.sunset), dusk: m(t.dusk), riseAz: az(t.sunrise), setAz: az(t.sunset) };
}
const sunAt = (p, day, m) => Sun.sunPosition(Sun.dateAt(day, m, zoneOf(p)), p.lat, p.lon);
// When the hills take the sun, or let it go, by a place's own skyline
function overHills(p, day, f, sky) { const up = m => { const s = sunAt(p, day, m); return s.altitude > sky(s.azimuth); }; let gone = f.set, seen = f.rise; if (f.set !== null) while (gone > f.noon && !up(gone - 1)) gone--; if (f.rise !== null) while (seen < f.noon && !up(seen + 1)) seen++; return { gone, seen }; }
const nextDay = d => { const x = new Date(d + 'T12:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
// What the real sky does next there, from this minute on
function coming(p) {
  const z = zoneOf(p), now = new Date(), day = Sun.dayOf(now, z), m = Sun.minutesOf(now, z, day), f = facts(p, day), a = x => x !== null && m < x;
  if (f.rise === null || f.set === null) return { day, head: 'No sunset here today', line: 'The sun stays on one side of the horizon.', min: f.noon };
  if (a(f.dawn)) return { day, min: f.rise + 12, head: `First light in ${span(f.dawn - m)}`, line: `Sunrise at ${clock(f.rise)}, in the ${wordOf(f.riseAz)}.` };
  if (a(f.rise)) return { day, min: f.rise + 12, head: `Sunrise in ${span(f.rise - m)}`, line: `At ${clock(f.rise)}, in the ${wordOf(f.riseAz)}. Golden light until ${clock(f.goldEnd)}.` };
  if (a(f.goldEnd)) return { day, min: m, now: true, head: `Golden light for ${span(f.goldEnd - m)} more`, line: `The sun came up at ${clock(f.rise)}, in the ${wordOf(f.riseAz)}.` };
  if (a(f.gold)) return { day, min: f.set - 25, head: `Sunset in ${span(f.set - m)}`, line: `At ${clock(f.set)}, in the ${wordOf(f.setAz)}. Golden light from ${clock(f.gold)}.` };
  if (a(f.set)) return { day, min: m, now: true, head: `Golden now, sunset in ${span(f.set - m)}`, line: `At ${clock(f.set)}, in the ${wordOf(f.setAz)}.` };
  if (a(f.dusk)) return { day, min: m, now: true, head: `Dusk for ${span(f.dusk - m)} more`, line: `The sun went down at ${clock(f.set)}. Last light is at ${clock(f.dusk)}.` };
  const d2 = nextDay(day), g = facts(p, d2);
  if (g.rise === null) return { day: d2, head: 'No sunrise here tomorrow', line: 'The sun stays on one side of the horizon.', min: g.noon };
  return { day: d2, min: g.rise + 12, head: `First light in ${span((g.dawn ?? g.rise) + 1440 - m)}`, line: `Sunrise tomorrow at ${clock(g.rise)}, in the ${wordOf(g.riseAz)}.` };
}
// Minutes until a place is at its best: its golden evening, or its sunrise
function wait(p) { const z = zoneOf(p), now = new Date(), day = Sun.dayOf(now, z), m = Sun.minutesOf(now, z, day), am = p.best === 'morning', at = f => am ? [f.rise, f.goldEnd] : [f.gold, f.set]; let [a, b] = at(facts(p, day)); if (a === null) return null; if (m < b) return { in: a - m, at: a }; [a] = at(facts(p, nextDay(day))); return a === null ? null : { in: a + 1440 - m, at: a }; }

// ---- Posters ----
const horizon = p => app.skyline(p.lat, p.lon).catch(() => null);   // all the way round; skylines.json holds only the finer part that a poster shows
const art = (p, o = {}) => { const f = facts(p, S.day || Sun.dayOf(new Date(), zoneOf(p))); return posterSVG(p, { heights: LINES[p.id] || null, sunAz: p.best === 'morning' ? f.riseAz : f.setAz, title: true, ...o }); };
const cache = new Map(), draw = (p, title = true) => { const k = keyOf(p) + title + S.day; if (!cache.has(k)) { if (cache.size > 160) cache.clear(); cache.set(k, art(p, { title })); } return cache.get(k); };
const ui = app.ui; ui.poster = (p, { title = true } = {}) => { const d = make('div', '', draw(p, title)), e = d.firstChild; e.style.cssText = 'display:block;width:100%;height:100%'; return e; };
function plate(p, sub) { const b = make('button', 'plate', `<span class="ui-print">${draw(p)}</span>`), t = make('span'); t.append(text('b', '', p.name), text('span', '', sub ?? (p.sub || ''))); b.append(t); b.onclick = () => ui.place(p); return b; }
function row(p, sub) { const b = make('button', 'ui-row', `<span class="mini">${draw(p, false)}</span>`), t = make('span', 'grow'); t.append(text('span', 'ui-name', p.name), text('span', 'ui-sub', sub ?? (p.sub || app.coordName(p.lat, p.lon)))); b.append(t); b.onclick = () => ui.place(p); return b; }
const part = (title, ...kids) => { const s = make('section', 'ui-part'); if (title) { const h = make('div', 'ui-head'); h.append(text('h2', 'ui-title', title)); s.append(h); } s.append(...kids); return s; };
const strip = list => { const d = make('div', 'ui-strip'); d.append(...list); return d; };
// Sections that other parts gave us
const extras = (where, ...a) => parts[where].slice().sort((x, y) => x.order - y.order).map(s => { let e = null; try { e = typeof s.body === 'function' ? s.body(...a) : s.body; } catch (x) { console.error(where, x); } return e ? part(s.title, e) : null; }).filter(Boolean);
ui.section = (where, body, { title = '', order = 50 } = {}) => { const s = { body, title, order }; parts[where].push(s); ui.refresh(); return () => { parts[where].splice(parts[where].indexOf(s), 1); ui.refresh(); }; };

// ---- Moving between pages ----
let open = null, trail = [];
ui.page = ({ id, label, icon = '', body, onOpen, order = 50, tab = true, clear = false }) => { const e = make('div', 'ui-page' + (clear ? ' clear' : '')); e.id = 'page-' + id; e.hidden = true; e.tabIndex = -1; e.style.outline = 'none'; e.setAttribute('aria-label', label); $('pages').append(e); const p = { id, label, icon, body, onOpen, order, tab, clear, el: e }; pages.set(id, p); if (body && typeof body !== 'function') { if (!body.querySelector?.('.pagetop')) e.append(top(label)); const s = make('div', 'ui-part'); s.append(body); e.append(s); } tabs(); return { open: () => ui.open(id), close: () => { if (open === p) ui.close(); }, el: e }; };
const top = label => { const d = make('div', 'pagetop'), x = make('button', 'ui-icon', ICON.close); x.setAttribute('aria-label', 'Close'); x.onclick = () => ui.close(); d.append(text('h1', 'ui-hero', label), x); return d; };
function tabs() { const L = [...pages.values()].filter(p => p.tab); L.push({ id: 'map', label: 'Map', icon: ICON.map, order: 30 }); $('tabs').replaceChildren(...L.sort((a, b) => a.order - b.order).map(p => { const b = make('button', '', p.icon); b.append(text('span', '', p.label)); if (open && (open.id === p.id || (!open.tab && trail[0] === p.id))) b.setAttribute('aria-current', 'page'); b.onclick = () => { trail = []; if (p.id === 'map') { ui.close(); app.view('map'); } else ui.open(p.id); }; return b; })); }
let held = false; const hold = on => { if (on !== held) { held = on; app.hold(on); } };
function fill(p, keep) { if (typeof p.body === 'function') { const y = p.el.scrollTop, r = p.body(p.el); if (r) p.el.replaceChildren(...[r].flat()); p.el.scrollTop = keep ? y : 0; } }
ui.open = (id, more) => { const p = pages.get(id); if (!p) return; const was = open; if (!was) { sheet(null); app.lock(true); document.body.classList.add('paged'); $('hub').hidden = false; app.map?.closeSheet?.(); } else was.el.hidden = true; open = p; p.el.hidden = false; app.sheetName = 'page'; fill(p); tabs(); p.onOpen?.(more); hold(!wide.matches && !p.clear); size(); if (!more) p.el.focus({ preventScroll: true }); app.emit('sheet', 'page:' + id); };
ui.close = () => { if (!open) return; open.el.hidden = true; open = null; trail = []; $('hub').hidden = true; document.body.classList.remove('paged'); app.lock(false); hold(false); app.sheetName = null; size(); app.emit('sheet', null); };
ui.over = () => !open ? {} : wide.matches ? { left: $('hub').offsetWidth } : open.clear ? { bottom: Math.round(innerHeight * .53) } : {};
let later = 0; ui.refresh = () => { clearTimeout(later); later = setTimeout(() => { if (open && typeof open.body === 'function' && !$('hub').contains(document.activeElement?.closest?.('input'))) fill(open, true); }, 30); };
wide.addEventListener('change', () => { if (open) { hold(!wide.matches && !open.clear); size(); } });
const enter = async (p, time) => { const here = app.at(), there = p.id && p.id === S.place && here.away < 25; if (time) app.day(time.day); if (there) { ui.close(); app.view('land'); } else { ui.close(); if (!await app.go(p)) return; } if (time) { app.day(time.day); app.time(time.min); app.face(); } };

// ---- Today ----
ui.page({ id: 'today', label: 'Today', icon: ICON.today, order: 10, clear: true, body(el) {
  el.classList.add('today'); const here = app.at(), p = here.place, spot = here.away > 25 ? { ...p, lat: here.lat, lon: here.lon } : p, c = coming(spot), sill = make('div', 'sill', '<span class="mark">First Light</span>'), x = make('button', 'ui-round', ICON.close); x.setAttribute('aria-label', 'Close'); x.onclick = () => ui.close(); sill.append(x); sill.onclick = e => { if (e.target === sill) ui.close(); };
  const go = make('button', 'ui-go', 'Explore'), see = text('button', 'ui-go quiet', c.now ? 'See it now' : 'See that light'); see.type = 'button'; go.onclick = () => { ui.close(); app.view('land'); }; see.onclick = () => enter(p, { day: c.day, min: c.min });
  const acts = make('div', 'acts'), lead = part(''); lead.classList.add('lead'); acts.append(go, see); lead.append(text('p', 'ui-sub', here.name), text('h1', 'ui-hero', c.head), text('p', '', c.line), acts);
  const next = app.places.filter(q => q.id !== p.id).map(q => [q, wait(q)]).filter(q => q[1]).sort((a, b) => Math.max(0, a[1].in) - Math.max(0, b[1].in)).slice(0, 9).map(([q, w]) => plate(q, w.in <= 0 ? 'Golden now' : `${q.best === 'morning' ? 'Sunrise' : 'Golden'} in ${span(w.in)}`));
  const keep = saved.get([]), g = make('div', 'ground'); g.append(lead, ...extras('today'), part('Next good light', strip(next)), ...(keep.length ? [part('Saved places', strip(keep.map(q => plate(q))))] : [])); return [sill, make('div', '', RISE).firstChild, g];
} });
setInterval(() => { if (open?.id === 'today' && !document.hidden) fill(open, true); }, 60000);

// ---- Places and search ----
let shown = null, spots = [], finding = null, typing = 0; const { inside } = app;
ui.page({ id: 'places', label: 'Places', icon: ICON.places, order: 20, body(el) {
  shown = shown || app.region(app.at()) || app.regions[0]; const head = make('div', 'pagetop', `<form id="find">${ICON.search}<input id="q" type="search" enterkeyhint="search" autocomplete="off" aria-label="Search for a place"></form>`), x = make('button', 'ui-icon', ICON.close); x.setAttribute('aria-label', 'Close'); x.onclick = () => ui.close(); head.append(x);
  const near = make('div', 'ui-part'), list = make('div'), tell = make('p', 'ui-sub'); tell.id = 'tell'; tell.setAttribute('role', 'status'); near.style.marginBottom = '8px'; el.replaceChildren(head, near, list); const q = $('q'); q.placeholder = app.world ? 'Search anywhere, or coordinates' : 'Overlook, park or coordinates';
  const lists = () => {
    const chips = make('div', 'ui-strip'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Region'); chips.append(...app.regions.map(r => { const b = text('button', 'ui-choice', r.name); b.type = 'button'; b.setAttribute('aria-pressed', r === shown); b.onclick = () => { shown = r; const left = chips.scrollLeft; lists(); near.querySelector('.ui-strip').scrollLeft = left; }; return b; }));
    const R = shown, at = app.at(), here = at.place, wall = make('div', 'wall'), own = app.places.filter(p => !R || inside(R, p)); tell.textContent = ''; near.replaceChildren(...(app.regions.length > 1 ? [chips] : []), tell);
    if (app.world) { const b = make('button', 'ui-row', ICON.here); b.append('Use my location'); b.onclick = findMe; near.append(b); }
    wall.append(...own.map(p => plate(p, p.id === here.id ? 'You are here' : p.sub))); const hub = !R || inside(R, at) ? at : own[0], away = p => Math.hypot((p.lon - hub.lon) * Math.cos(hub.lat * RAD), p.lat - hub.lat);
    const more = hub ? spots.filter(p => !R || inside(R, p)).sort((a, b) => away(a) - away(b)).slice(0, 30) : [], old = app.recent().filter(p => (!R || inside(R, p)) && !own.some(o => o.id === p.id)).slice(0, 4);
    list.replaceChildren(part('', wall), ...(old.length ? [part('Recent', ...old.map(p => row(p)))] : []), ...(more.length ? [part(hub === at ? 'More viewpoints near you' : 'More viewpoints', ...more.map(p => row(p)))] : []));
    if (R && !R.ready) app.spots(R).then(L => { spots = L; R.ready = true; if (shown === R && open?.id === 'places' && !q.value.trim()) lists(); }, () => {});
  };
  const findMe = async () => { tell.textContent = 'Finding you'; try { const p = await app.locate(); if (open?.id === 'places') enter(p); } catch (e) { tell.textContent = e.code === 1 ? 'Location is turned off for this page. You can allow it in your browser settings.' : 'Your location could not be found.'; } };
  const seek = async (words, sent) => {
    finding?.abort(); const ac = finding = new AbortController(); near.replaceChildren(tell); if (sent) tell.textContent = 'Searching';
    try { const L = await app.search(words, ac.signal); if (ac !== finding || !q.value.trim()) return; if (sent && L[0]?.sub === 'Coordinates') return enter(L[0]); list.replaceChildren(...(L.length ? [part('', ...L.map(p => row(p, [p.sub, app.world ? '' : app.region(p)?.name].filter(Boolean).join(', '))))] : [])); tell.textContent = L.length ? '' : app.world ? 'Nothing found. Try the nearest town, or coordinates.' : 'Nothing by that name. This private page knows places in its five regions, and coordinates there.'; }
    catch (e) { if (e.name !== 'AbortError') tell.textContent = 'Search is not answering right now. Coordinates like 38.03, -78.48 still work.'; }
  };
  q.oninput = () => { clearTimeout(typing); const w = q.value.trim(); if (w.length < (app.world ? 3 : 2)) { finding?.abort(); return lists(); } typing = setTimeout(() => seek(w), app.world ? 350 : 60); };
  $('find').onsubmit = e => { e.preventDefault(); clearTimeout(typing); const w = q.value.trim(); if (!w) return lists(); q.blur(); seek(w, true); }; lists();
}, onOpen(focus) { if (focus === true || (!trail.length && matchMedia('(pointer:fine)').matches)) $('q').focus(); } });

// ---- One place ----
let one = null; ui.place = p => { const known = app.shipped(p); one = known ? { ...p, ...known } : { ...p, id: keyOf(p) }; if (open) trail.push(open.id); else trail = []; ui.open('place'); };
const fit = (c, h) => { const k = Math.min(devicePixelRatio || 1, 3), w = c.clientWidth || 340; c.width = Math.round(w * k); c.height = Math.round(h * k); c.style.height = h + 'px'; const x = c.getContext('2d'); x.setTransform(k, 0, 0, k, 0, 0); x.lineJoin = x.lineCap = 'round'; x.font = "600 13px 'National Park',system-ui,sans-serif"; return [x, w]; };
// The view from a place, 150 degrees of it, with the sun's way across on the chosen day and at both ends of the year
function pano(c, p, day, sky, f) {
  const H = 172, [x, w] = fit(c, H), endAz = (p.best === 'morning' ? f.riseAz : f.setAz) ?? 270, turn = p.az == null ? 0 : ((p.az - endAz + 540) % 360) - 180, mid = endAz + (Math.abs(turn) < 110 ? turn / 2 : 0), base = H - 40, X = a => (((a - mid + 540) % 360) - 180 + 75) / 150 * w, Y = a => base - Math.sign(a) * Math.sqrt(Math.abs(a) / 50) * (base - 10);
  ['#c95a5a', '#ec8350', '#f6b066', '#fbd58b'].forEach((k, i) => { x.fillStyle = k; x.fillRect(0, i * 33, w, H); });
  const way = d => { const L = [], g = facts(p, d); if (g.rise === null) return L; for (let m = g.rise - 12; m <= g.set + 12; m += 6) { const s = sunAt(p, d, m); L.push([X(s.azimuth), Y(s.altitude), m, s]); } return L; }, line = (L, st, lw, dash = []) => { x.beginPath(); let on = false, px = 0; for (const [a, b] of L) { if (on && Math.abs(a - px) > w / 2) on = false; on ? x.lineTo(a, b) : x.moveTo(a, b); on = true; px = a; } x.setLineDash(dash); x.lineWidth = lw; x.strokeStyle = st; x.stroke(); x.setLineDash([]); };
  const y = day.slice(0, 4), J = way(`${y}-06-21`), D = way(`${y}-12-21`), T = way(day); x.save(); x.beginPath(); x.rect(0, 0, w, H); x.clip(); line(J, 'rgba(18,48,44,.55)', 1.5, [2, 5]); line(D, 'rgba(18,48,44,.55)', 1.5, [2, 5]); line(T, '#fff4de', 3);
  x.beginPath(); x.moveTo(-2, H); for (let i = 0; i <= 150; i++) x.lineTo(i / 150 * w, Y(sky ? clamp(sky(mid - 75 + i), -1.5, 40) : 0)); x.lineTo(w + 2, H); x.closePath(); x.fillStyle = '#12302c'; x.fill(); x.fillStyle = '#0b211f'; x.fillRect(0, H - 24, w, 24);
  // the sun where the day ends (or begins), and the hours before it
  const am = p.best === 'morning', end = am ? f.seen ?? f.rise : f.gone ?? f.set; if (end !== null) { const s = sunAt(p, day, end), sx = X(s.azimuth), sy = Y(Math.max(s.altitude, 0)) - 4; x.beginPath(); x.arc(sx, sy, 9, 0, 7); x.fillStyle = '#ffa03c'; x.fill(); x.lineWidth = 2.5; x.strokeStyle = '#fff4de'; x.stroke(); x.fillStyle = '#12302c'; x.textAlign = 'center'; for (let m = Math.ceil((f.rise ?? 0) / 60) * 60; m < (f.set ?? 0); m += 60) { const q = sunAt(p, day, m), a = X(q.azimuth), b = Y(q.altitude); if (a < 16 || a > w - 16 || Math.hypot(a - sx, b - sy) < 26 || b < 26 || (sky && q.altitude < sky(q.azimuth) + .6)) continue; x.beginPath(); x.arc(a, b, 3.5, 0, 7); x.fill(); x.fillText(clock(m).replace(':00', ''), a, b - 9); } }
  x.fillStyle = '#b7cabb'; x.textAlign = 'center'; for (let a = Math.ceil((mid - 72) / 45) * 45; a <= mid + 72; a += 45) x.fillText(wordOf(a).replace(/^./, q => q.toUpperCase()), clamp(X(a), 34, w - 34), H - 8); x.restore();
}
// The whole year at a place: night, twilight, golden light and day, a column for each week
const years = new Map(); const dayNo = (y, i) => { const d = new Date(Date.UTC(y, 0, 1 + i, 12)); return d.toISOString().slice(0, 10); }, noOf = d => Math.round((Date.parse(d + 'T12:00Z') - Date.UTC(+d.slice(0, 4), 0, 1, 12)) / 864e5);
const yearOf = (p, y) => { const k = keyOf(p) + y; if (!years.has(k)) { const L = []; for (let i = 0; i <= 52; i++) L.push({ n: Math.min(364, i * 7), ...facts(p, dayNo(y, Math.min(364, i * 7))) }); years.set(k, L); } return years.get(k); };
function yearly(c, p, day) {
  const H = 186, [x, w] = fit(c, H), L = yearOf(p, +day.slice(0, 4)), ok = L.filter(o => o.dawn !== null && o.dusk !== null), lo = Math.min(...ok.map(o => o.dawn), 420) - 30, hi = Math.max(...ok.map(o => o.dusk), 1080) + 30, foot = 24, X = n => n / 364 * w, Y = m => (m - lo) / (hi - lo) * (H - foot);
  x.fillStyle = '#0b211f'; x.fillRect(0, 0, w, H); const band = (a, b, k) => { x.beginPath(); ok.forEach((o, i) => x[i ? 'lineTo' : 'moveTo'](X(o.n), Y(o[a]))); for (const o of ok.slice().reverse()) x.lineTo(X(o.n), Y(o[b])); x.closePath(); x.fillStyle = k; x.fill(); };
  band('dawn', 'dusk', '#53406f'); band('rise', 'set', '#f6b066'); band('goldEnd', 'gold', '#8fc3cf'); x.fillStyle = '#b7cabb'; x.textAlign = 'center'; 'JFMAMJJASOND'.split('').forEach((q, i) => x.fillText(q, (i + .5) / 12 * w, H - 7));
  x.fillStyle = '#12302c'; x.textAlign = 'left'; for (const m of [540, 720, 900]) { x.globalAlpha = .75; x.fillText(clock(m).replace(':00', ''), 8, Y(m) + 4); x.globalAlpha = .22; x.fillRect(46, Y(m), w - 46, 1); } x.globalAlpha = 1;
  const f = facts(p, day), nx = clamp(X(noOf(day)), 2, w - 2); x.fillStyle = '#fff4de'; x.fillRect(nx - 1, 0, 2, H - foot + 2); for (const m of [f.rise, f.set]) if (m !== null) { x.beginPath(); x.arc(nx, Y(m), 6, 0, 7); x.fillStyle = '#ffa03c'; x.fill(); x.lineWidth = 2.5; x.strokeStyle = '#fff4de'; x.stroke(); }
}
// When the sun meets the horizon in the middle of the view
function lineup(p, y) { if (p.az == null || !app.places.some(q => q.id === p.id)) return ''; const am = p.best === 'morning', L = yearOf(p, y).map(o => [o.n, am ? o.riseAz : o.setAz]).filter(o => o[1] !== null).map(([n, a]) => [n, ((a - p.az + 540) % 360) - 180]), at = [], say = n => new Date(dayNo(y, Math.round(n)) + 'T12:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric' }), verb = am ? 'rises' : 'sets'; for (let i = 1; i < L.length; i++) { const [a, b] = [L[i - 1], L[i]]; if (Math.abs(a[1]) < 60 && a[1] * b[1] < 0) at.push(a[0] + (b[0] - a[0]) * a[1] / (a[1] - b[1])); } if (at.length) return `The sun ${verb} in the middle of the best view around ${at.map(say).join(' and ')}.`; const n = L.reduce((a, b) => Math.abs(b[1]) < Math.abs(a[1]) ? b : a); return Math.abs(n[1]) > 90 ? `The best view here faces away from the ${am ? 'sunrise' : 'sunset'}: it is lit from behind you.` : `The sun never ${verb} in the middle of the best view. It comes closest around ${say(n[0])}, ${Math.round(Math.abs(n[1]))}° to the ${n[1] < 0 ? 'left' : 'right'}.`; }

ui.page({ id: 'place', label: 'Place', tab: false, body(el) {
  const p = one; if (!p) return; let day = S.day, f, sky = null; const R = app.region(p), at = app.at(), here = p.id === S.place && at.away < 25, inky = make('div', 'banner', draw(p, false) + RISE), back = make('button', 'ui-round back', ICON.back), keep = make('button', 'ui-round keep', ICON.keep);
  back.setAttribute('aria-label', 'Back'); back.onclick = () => { const id = trail.pop(); id ? ui.open(id, 'back') : ui.close(); }; const mark = () => { const on = saved.get([]).some(q => q.id === p.id); keep.setAttribute('aria-pressed', on); keep.setAttribute('aria-label', on ? 'Saved. Tap to remove' : 'Save this place'); }; keep.onclick = () => { const L = saved.get([]), on = L.some(q => q.id === p.id); saved.set(on ? L.filter(q => q.id !== p.id) : [slim(p), ...L]); mark(); ui.toast(on ? 'Removed from saved places' : 'Saved to Today and You', { icon: ICON.keep }); }; mark(); inky.append(back, keep);
  const go = text('button', 'ui-go', here ? 'Back to the view' : 'Go there'), plan = text('button', 'ui-go quiet', 'Best light'), acts = make('div', 'acts'), lead = part(''); lead.classList.add('lead'); go.type = plan.type = 'button'; acts.append(go, plan);
  lead.append(text('h1', 'ui-hero', p.name), text('p', '', p.sub || app.coordName(p.lat, p.lon)), acts); go.onclick = () => enter(p); plan.onclick = () => enter(p, { day, min: Math.round(p.best === 'morning' ? (f.seen ?? f.rise ?? f.noon) + 14 : (f.gone ?? f.set ?? f.noon + 22) - 22) });
  const nums = make('div', 'sun3'), wide1 = make('canvas', 'draw'), hills = make('p', 'ui-sub below'), year = make('canvas', 'draw year'), when = part('Light', nums, wide1, hills), yr = part('Through the year', year), line = make('p', 'ui-sub below'), tip = text('p', 'ui-sub below', 'Purple is twilight, orange is golden light. Slide across to choose a day.'); year.tabIndex = 0; year.setAttribute('role', 'slider'); year.setAttribute('aria-label', 'Day of the year'); yr.append(tip); const L = lineup(p, +S.day.slice(0, 4)); if (L) { line.textContent = L; yr.append(line); }
  const show = () => { f = facts(p, day); if (sky) Object.assign(f, overHills(p, day, f, sky)); const at = new Date(day + 'T12:00'), long = at.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }); when.querySelector('h2').textContent = `Light on ${long}`; const cell = (a, b) => `<div><b>${a}</b><span>${b}</span></div>`; nums.innerHTML = f.rise === null || f.set === null ? cell('None', 'No sunrise or sunset this day') : cell(clock(f.rise), `Sunrise, ${wordOf(f.riseAz)}`) + cell(clock(f.gold), 'Golden light starts') + cell(clock(f.set), `Sunset, ${wordOf(f.setAz)}`);
    const early = f.gone != null ? Math.round(f.set - f.gone) : 0, late = f.seen != null ? Math.round(f.seen - f.rise) : 0; hills.textContent = !sky ? '' : `${early > 3 ? `The hills take the sun at ${clock(f.gone)}, ${span(early)} before sunset.` : 'The sun stays in view until it sets.'} ${late > 3 ? `In the morning it clears them ${span(late)} after sunrise.` : ''} Trees and buildings are not counted. The dotted lines are the sun's way on June 21 and December 21.`;
    pano(wide1, p, day, sky, f); yearly(year, p, day); year.setAttribute('aria-valuetext', long); };
  const pick = n => { day = dayNo(+S.day.slice(0, 4), clamp(n, 0, 364)); show(); }, slide = e => pick(Math.round((e.clientX - year.getBoundingClientRect().left) / year.clientWidth * 364)); year.onpointerdown = e => { year.setPointerCapture(e.pointerId); slide(e); }; year.onpointermove = e => { if (year.hasPointerCapture(e.pointerId)) slide(e); }; year.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1, PageUp: -30, PageDown: 30 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); pick(noOf(day) + d); } };
  const where = part('Getting there', text('p', '', [p.access, R?.name, app.coordName(p.lat, p.lon)].filter(Boolean).join('. ')), Object.assign(text('a', 'ui-choice', 'Directions in Maps'), { href: `https://maps.apple.com/?daddr=${p.lat},${p.lon}`, target: '_blank', rel: 'noopener' }), text('p', 'ui-sub below', 'Opening hours, fees and winter road closures are not known here. Check before you drive.')); where.querySelector('a').style.cssText = 'margin-top:12px;text-decoration:none';
  el.replaceChildren(inky, lead, when, yr, ...extras('place', p), where); show(); horizon(p).then(h => { if (h && one === p && el.isConnected) { sky = skyOf(h); show(); } });
} });

// ---- You ----
app.on('place', p => { if (!p?.name || /^Near /.test(p.name)) return; const v = been.get({}), k = keyOf(p); if (!v[k]) { v[k] = Sun.dayOf(new Date(), zoneOf(p)); been.set(v); } });
const seg = (label, list, value, on) => { const d = make('div', 'ui-seg'); d.setAttribute('role', 'group'); d.setAttribute('aria-label', label); d.append(...list.map(([v, n]) => { const b = text('button', '', n); b.type = 'button'; b.setAttribute('aria-pressed', v === value); b.onclick = () => { for (const o of d.children) o.setAttribute('aria-pressed', o === b); on(v); }; return b; })); return d; };
const link = (icon, label, on) => { const b = make('button', 'ui-row', icon); b.append(text('span', 'grow', label)); b.insertAdjacentHTML('beforeend', ICON.next); b.lastChild.style.cssText = 'width:20px;opacity:.6'; b.firstChild.style.width = '24px'; b.onclick = on; return b; };
ui.page({ id: 'you', label: 'You', icon: ICON.you, order: 60, body() {
  const lv = ui.levelNow, out = [top('You')]; if (lv) { const d = make('div', 'level', `<span class="big"><svg viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="38" stroke="var(--press)"/><circle cx="42" cy="42" r="38" stroke="var(--gold)" stroke-dasharray="${(238.8 * clamp(lv.progress, 0, 1)).toFixed(1)} 999"/></svg></span>`), t = make('div'); d.firstChild.append(String(lv.level)); t.append(text('h2', 'ui-title', lv.name), text('p', 'ui-sub', lv.text || '')); d.append(t); out.push(part('', d)); }
  out.push(...extras('you')); const v = been.get({}), box = make('div'); for (const R of app.regions) { const L = app.places.filter(p => inside(R, p)), n = L.filter(p => v[p.id]).length, d = make('div', 'been'); d.append(text('span', 'ui-name', R.name), text('span', 'ui-sub', `${n} of ${L.length}`)); d.insertAdjacentHTML('beforeend', `<i class="ui-meter"><b style="width:${n / Math.max(1, L.length) * 100}%"></b></i>`); box.append(d); } out.push(part('Places you have stood', box));
  const keep = saved.get([]); if (keep.length) out.push(part('Saved places', strip(keep.map(q => plate(q)))));
  const u = make('div', 'set'); u.append(text('span', '', 'Heights and distances'), seg('Heights and distances', [['ft', 'Feet'], ['m', 'Meters']], units.get('ft'), x => units.set(x))); out.push(part('Settings', u, link(ICON.help, 'How to move and look', help), link(ICON.info, 'Where the data comes from', () => about.open()), ...ui.menu)); return out;
} });
const words = make('div', 'fine', '<p>Heights of the land are real: USGS 3DEP and <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain Tiles by Mapzen, USGS and others</a>. Forest and fields: © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>.</p><p>Search results: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>. Buildings, streets and landmarks in San Francisco: © OpenStreetMap contributors, Microsoft, Esri Community Maps, Overture Maps Foundation.</p><p>Invented: single trees, rocks, seasonal color, and the colors, faces and windows of buildings. On the posters, the skyline is real where there is one and the foreground is a drawing.</p><p>Times are on the clock at the place you are looking from.</p>'), about = ui.sheet({ id: 'about', title: 'Where the data comes from', body: words });
const seenHelp = app.store('helped');
function help() {
  const fine = matchMedia('(pointer:fine)').matches, k = s => s.split(' ').map(x => `<kbd>${x}</kbd>`).join(' '), L = fine ? [['look', 'Look around', 'Drag the picture. Scroll to zoom.'], ['walk', 'Walk', `${k('W A S D')} or the arrows. Hold ${k('Shift')} to run.`], ['fly', 'Fly', `${k('Space')} goes up, ${k('C')} comes down.`], ['tap', 'Go somewhere', 'Double click the ground.'], ['sun', 'Move the sun', `Drag it along the foot of the screen. ${k('F')} faces it, ${k('P')} plays the day.`], ['search', 'Find a place', `${k('/')} searches, ${k('M')} opens the sunset map.`]] : [['look', 'Look around', 'Drag the picture. Pinch to zoom.'], ['walk', 'Walk', 'Push the round stick at the left.'], ['fly', 'Fly', 'The wings at the right. The stick then flies you.'], ['tap', 'Go somewhere', 'Double tap the ground.'], ['sun', 'Move the sun', 'Drag it along the foot of the screen. Tap the sun on the compass to face it.']];
  if (document.querySelector('#rail .ui-shutter')) L.push(['photo', 'Take a photo', 'The big round button at the right opens the camera.']);
  const box = make('div'), how = make('div', 'how', L.map(([i, a, b]) => `${ICON[i]}<div><b>${a}</b><span class="ui-sub">${b}</span></div>`).join('')), ok = make('button', 'ui-go', 'Got it'); ok.style.width = '100%'; box.append(text('h2', 'ui-title', 'Moving around'), how, ok); const r = ui.result(box), off = app.on('view', () => { off(); r.close(); }); ok.onclick = r.close; seenHelp.set(1);
}
ui.help = help;
// The first time you step out, how to move; and at the start, Today
app.on('sheet', n => { if (!n && ready && !seenHelp.get(0) && S.view !== 'map' && !document.body.classList.contains('busy') && !document.body.classList.contains('bare')) { seenHelp.set(1); setTimeout(() => { if (S.view !== 'map' && !open) help(); }, 500); } });
let ready = false; app.on('ready', () => { ready = true; let mid = false; try { mid = !!sessionStorage.getItem('first-light-out'); } catch {} if (!mid && !location.hash) ui.open('today'); try { sessionStorage.setItem('first-light-out', '1'); } catch {} });
}
