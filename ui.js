// Everything over the picture: the top row, the compass, the dock with the day's sun, the light sheet, and app.ui for the other parts.
// The pages (Today, Places, a place, You) are in pages.js, the posters in poster.js. Works through `app` only (app/PLUG-IN-UI.md, INTERFACE.md).
import { startPages } from './pages.js';

export const $ = id => document.getElementById(id), RAD = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const LENSES = [14, 20, 28, 35, 50, 85, 135, 200];
export const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'], WORDS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const wordOf = az => WORDS[Math.round((((az % 360) + 360) % 360) / 45) % 8];
export const svg = (d, more = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${more}>${d.startsWith('<') ? d : `<path d="${d}"/>`}</svg>`;
export const ICON = Object.fromEntries(Object.entries({
  today: '<path d="M7.500 17a4.500 4.500 0 1 1 9 0M3 17h18M6 21h12M12 5.500v3M4.900 9.900l1.800 1.500M19.100 9.900l-1.800 1.500"/>', places: 'M12 21s7-6.200 7-11.500a7 7 0 1 0-14 0C5 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  map: 'M9 4 3 6.500v13L9 17l6 3 6-2.500v-13L15 7zM9 4v13M15 7v13', you: 'M12 11.500a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500c.8-4 3.700-6 7.500-6s6.700 2 7.500 6', land: '<path d="M2.500 19.500 9 8l4.500 7.500L16 12l5.500 7.500z"/><circle cx="17.500" cy="5.500" r="2"/>',
  close: 'M6 6l12 12M18 6 6 18', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', search: 'M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.500 15.500 20.500 20.500', up: 'M5 15l7-7 7 7', here: 'M20.500 3.500 3.500 10.500l7 3 3 7z', keep: 'M6.500 3.500h11v17L12 16.200 6.500 20.500z',
  fly: 'M2.500 11.500c3.500-3.500 7-3 9.500 1 2.500-4 6-4.500 9.500-1M12 21v-4M9.500 19 12 16.500l2.500 2.500', down: 'M2.500 7.500c3.500-3.500 7-3 9.500 1 2.500-4 6-4.500 9.500-1M12 13v7M8.500 17l3.500 3.500 3.500-3.500', look: 'M3 12h18M6.500 8.500 3 12l3.500 3.500M17.500 8.500 21 12l-3.500 3.500', walk: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="8.500" r="2.500" fill="currentColor"/>', tap: 'M12 13v7M8.500 16.500 12 13l3.500 3.500M5 9a7 7 0 0 1 14 0', sun: '<circle cx="12" cy="12" r="4.200"/><path d="M12 2.500v2.200M12 19.300v2.200M2.500 12h2.200M19.300 12h2.200M5.300 5.300l1.500 1.500M17.200 17.200l1.500 1.500M5.300 18.700l1.500-1.500M17.200 6.800l1.500-1.500"/>', photo: 'M4 7.500h3.500L9 5h6l1.500 2.500H20v11H4zM12 16a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400z', help: 'M9 9a3 3 0 1 1 4.500 2.600c-1 .6-1.500 1.200-1.500 2.400M12 17.500v.1', info: 'M12 11v6M12 7.200v.1M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
}).map(([k, d]) => [k, svg(d)]));
const PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 4.500v15l12-7.500z"/></svg>', PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4.500h4.200v15H6zM13.800 4.500H18v15h-4.200z"/></svg>';
export const clock = m => { m = (Math.round(m) + 2880) % 1440; const h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
export const span = m => m < 60 ? `${Math.max(1, Math.round(m))} min` : m < 600 && Math.round(m) % 60 ? `${Math.floor(Math.round(m) / 60)} hr ${Math.round(m) % 60} min` : `${Math.round(m / 60)} hr`;
export const make = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (tag === 'button') e.type = 'button'; return e; };
export const text = (tag, cls, t) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = t; return e; };
// Colours of the sky by the height of the sun
const SKY = [[-14, 24, 34, 58], [-6, 66, 66, 116], [-3, 134, 84, 122], [-.8, 222, 104, 80], [2, 250, 160, 84], [6, 251, 206, 134], [14, 190, 215, 214], [30, 132, 185, 206], [80, 112, 168, 196]];
export const skyColor = a => { let j = 0; while (j < SKY.length - 2 && a > SKY[j + 1][0]) j++; const f = clamp((a - SKY[j][0]) / (SKY[j + 1][0] - SKY[j][0]), 0, 1); return `rgb(${[1, 2, 3].map(q => Math.round(SKY[j][q] + (SKY[j + 1][q] - SKY[j][q]) * f))})`; };

export async function start(app) {
const S = app.s, wide = matchMedia('(min-width:760px)'), units = app.store('units'); let day = null;
const metric = () => units.get('ft') === 'm', far = m => metric() ? (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 1e4 ? 1 : 0)} km`) : m < 300 ? `${Math.round(m * 3.281 / 10) * 10} ft` : `${(m / 1609).toFixed(m < 16000 ? 1 : 0)} mi`, tall = m => metric() ? `${Math.round(m).toLocaleString('en-US')} m` : `${(Math.round(m * 3.281 / 10) * 10).toLocaleString('en-US')} ft`;
for (const [id, i] of [['prev', 'back'], ['next', 'next'], ['above', 'fly']]) $(id).innerHTML = ICON[i]; for (const b of document.querySelectorAll('[data-shut]')) b.innerHTML = ICON.close;

// ---- The day and the hour ----
app.on('day', d => { day = d; const r = $('time'); r.min = day.a; r.max = day.b; $('date').value = S.day;
  const close = (a, b) => a !== null && b !== null && Math.abs(a - b) < 4, L = [['First light', day.dawn], ['Sunrise', day.rise], ['Sun clears the hills', close(day.seen, day.rise) ? null : day.seen], ['Golden light ends', day.goldEnd], ['Golden light starts', day.gold], ['Behind the hills', close(day.gone, day.set) ? null : day.gone], ['Sunset', day.set], ['Last light', day.dusk]].filter(x => x[1] !== null && Number.isFinite(x[1])).sort((a, b) => a[1] - b[1]);
  const am = L.filter(x => x[1] < day.noon), pm = L.filter(x => x[1] >= day.noon);
  $('marks').innerHTML = [am, pm].map((l, c) => l.map(([n, x], i) => `<button data-m="${Math.round(x)}" style="grid-area:${i + 1}/${c + 1}"><i style="background:${skyColor(app.sun(x).altitude)}"></i><span><b>${clock(x)}</b>${n}</span></button>`).join('')).join('');
  const at = new Date(S.day + 'T12:00'); $('dlabel').textContent = at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); $('dtitle').textContent = at.toLocaleDateString('en-US', { weekday: 'short', month: 'long', day: 'numeric' });
  whereabouts();
});
app.on('time', m => {
  $('time').value = m; const s = app.sun(m), up = s.altitude, late = m > day.noon, end = day.gone ?? day.set;
  $('clock').innerHTML = clock(m) + svg('M5 15l7-7 7 7', ' stroke-width="3"'); $('time').setAttribute('aria-valuetext', clock(m));
  const hid = up > -.3 && ((day.seen !== null && m < day.seen) || (day.gone !== null && m > day.gone) || day.never);
  $('say').textContent = hid ? (late && day.set !== null ? `Behind the hills, sets ${clock(day.set)}` : 'Sun still behind the hills') : up > -.3 ? (late && end !== null && end - m < 90 ? `${day.gone !== null && day.set - day.gone > 4 ? 'Behind the hills' : 'Sun sets'} in ${span(end - m)}` : `Sun ${up < 9.95 ? Math.abs(up).toFixed(1) : Math.round(up)}° up, ${POINTS[Math.round(s.azimuth / 22.5) % 16]}`) : m < day.noon && day.rise !== null && m < day.rise ? `${span(day.rise - m)} before sunrise` : day.set !== null && m > day.set ? `${span(m - day.set)} after sunset` : 'Sun below the horizon';
  for (const b of $('marks').children) b.classList.toggle('on', Math.abs(b.dataset.m - m) < 1);
  arc(); showSky();
});
// The dock's edge is the land itself: the hills along the sun's bearings, with the colours of the day's sky standing behind them. The sun is the handle
let ink = null;
function arc() {
  if (!day) return; const P = app.path(), c = $('arc'), k = Math.min(devicePixelRatio || 1, 3), w = c.clientWidth, h = c.clientHeight; if (!w) return; ink ??= getComputedStyle(document.documentElement).getPropertyValue('--surface').trim();
  if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k); }
  const x = c.getContext('2d'), N = P.length - 1, X = i => i / N * w, base = h - 24, room = base - 15, top = Math.max(20, ...P.map(p => p.altitude)), lift = a => Math.sqrt(a / top) * room, Y = a => a >= 0 ? base - 6 - lift(a) * .92 : base - 6 + Math.max(a, -14) * -.36;   // low angles are drawn tall, since that is where the light is
  const H = a => base + 1 - (a > 0 ? lift(a) * .92 : 0);
  x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, w, h); const g = x.createLinearGradient(0, 0, w, 0); P.forEach((p, i) => g.addColorStop(i / N, skyColor(p.altitude)));
  const dome = () => { x.beginPath(); x.moveTo(0, h); P.forEach((p, i) => x.lineTo(X(i), Y(p.altitude))); x.lineTo(w, h); x.closePath(); };
  dome(); x.fillStyle = g; x.globalAlpha = .94; x.fill(); x.globalAlpha = 1;
  x.beginPath(); P.forEach((p, i) => x.lineTo(X(i), Y(p.altitude))); x.lineWidth = 2; x.lineJoin = 'round'; x.strokeStyle = 'rgba(255,244,222,.75)'; x.stroke();
  const u = clamp((S.min - day.a) / (day.b - day.a), 0, 1), i = Math.min(N - 1, Math.floor(u * N)), f = u * N - i, alt = P[i].altitude + (P[i + 1].altitude - P[i].altitude) * f, hill = P[i].hills + (P[i + 1].hills - P[i].hills) * f, sx = clamp(u * w, 14, w - 14), sy = Y(alt), night = alt < -.8, behind = !night && alt < hill;
  const disc = () => { x.beginPath(); x.arc(sx, sy, 11, 0, 7); x.fillStyle = night ? '#c9d6cf' : '#ffa03c'; x.fill(); x.lineWidth = 3; x.strokeStyle = '#fff4de'; x.stroke(); };
  if (!night) disc();
  x.beginPath(); x.moveTo(0, h); P.forEach((p, i) => x.lineTo(X(i), H(Math.max(p.hills, 0)))); x.lineTo(w, h); x.closePath(); x.fillStyle = ink; x.fill();
  if (night) disc(); else if (behind) { x.beginPath(); x.arc(sx, sy, 11, 0, 7); x.setLineDash([3, 4]); x.lineWidth = 2; x.strokeStyle = '#fff4de'; x.stroke(); x.setLineDash([]); }
  // The hour's place on the ground, and when the sun comes and goes
  x.fillStyle = '#fff4de'; x.fillRect(sx - 1, Math.max(sy + 13, H(Math.max(hill, 0))), 2, h);
  x.font = "600 13px 'National Park',system-ui,sans-serif"; x.fillStyle = '#b7cabb';
  for (const m of [day.rise, day.set]) if (m !== null) { const t = clock(m), q = x.measureText(t).width, p = clamp((m - day.a) / (day.b - day.a) * w - q / 2, 14, w - q - 14); x.fillText(t, sx < p - 6 || sx > p + q + 6 ? p : sx < w / 2 ? sx + 8 : sx - q - 8, h - 7); }
}

// ---- The top row ----
let busy = false; const calmly = () => { busy = false; document.body.classList.remove('busy'); };
function whereabouts() { if (busy || !day) return; const a = app.at(), up = a.high > 12, off = a.away > 25; $('name').textContent = a.name;
  $('where').textContent = [up ? `${tall(a.high)} up` : '', off ? `${far(a.away)} ${POINTS[Math.round(a.toward / 45) % 8 * 2]}${up ? '' : ' of this spot'}` : ''].filter(Boolean).join(', ') || a.place.sub || app.coordName(a.place.lat, a.place.lon); }
app.on('move', whereabouts); app.on('rest', whereabouts); app.on('place', calmly);
app.on('travel', p => { busy = true; document.body.classList.add('busy'); $('name').textContent = p.name; $('where').textContent = 'Loading the land here'; });
app.on('coming', f => { $('where').textContent = `Loading the land, ${Math.round(f * 100)}%`; });
app.on('error', m => { calmly(); whereabouts(); app.ui.toast(m, { icon: ICON.info, ms: 5000 }); });
$('home').onclick = () => app.ui.open('today'); $('place').onclick = () => app.ui.open('places');
$('flip').onclick = () => app.view(S.view === 'map' ? 'land' : 'map');
const flip = v => { const m = v === 'map', l = m ? 'Back to the land' : 'Sunset map'; $('flip').innerHTML = m ? ICON.land : ICON.map; $('flip').title = l; $('flip').setAttribute('aria-label', l); }; app.on('view', flip); flip(S.view);
// The level, as a ring round the home button
let level = null; const ring = (r, box, u) => `<svg class="ring" viewBox="0 0 ${box} ${box}" aria-hidden="true"><circle cx="${box / 2}" cy="${box / 2}" r="${r}" stroke-dasharray="${(2 * Math.PI * r * clamp(u, 0, 1)).toFixed(1)} 999"${u <= .005 ? ' stroke="none"' : ''}/></svg>`;
function badge() { $('home').innerHTML = (level ? ring(22.2, 48, level.progress) : '') + ICON.today; const l = level ? `Today. Level ${level.level}, ${level.name}` : 'Today'; $('home').setAttribute('aria-label', l); $('home').title = l; } badge();

// ---- The buttons at the right ----
$('lens').onclick = () => app.lens(LENSES.find(x => x > S.mm + .5) || LENSES[0]); $('above').onclick = () => app.fly();
app.on('lens', mm => { $('lens').innerHTML = `${Math.round(mm)}<small>mm</small>`; $('lens').setAttribute('aria-label', `Lens, ${Math.round(mm)} millimetres`); });
app.on('fly', on => { const l = on ? 'Come down to the ground' : 'Fly'; $('above').innerHTML = on ? ICON.down : ICON.fly; $('above').setAttribute('aria-pressed', on); $('above').setAttribute('aria-label', l); $('above').title = l; });
// While you look round or walk, the top row steps back
let hush = 0, down = false; const quiet = ms => { document.body.classList.add('quiet'); clearTimeout(hush); hush = setTimeout(() => { if (down) quiet(400); else document.body.classList.remove('quiet'); }, ms); };
$('c').addEventListener('pointerdown', () => { down = true; }); for (const n of ['pointerup', 'pointercancel']) $('c').addEventListener(n, () => { down = false; }); $('c').addEventListener('pointermove', e => { if (down && (e.movementX || e.movementY)) quiet(500); }); app.on('move', () => quiet(900));

// ---- The sky ----
const PICS = { day: ['#e0a878', '<circle cx="45" cy="34" r="9" fill="#ffd481"/><g stroke="#fff4de" stroke-width="3" stroke-linecap="round"><path d="M8 12h30M50 9h30M22 20h22M56 18h16"/></g>'], forecast: ['#8fc3cf', '<path d="M10 34h40a9 9 0 0 0 0-18 14 14 0 0 0-26-3 11 11 0 0 0-14 21z" fill="#fff4de"/><circle cx="66" cy="17" r="8" fill="#ffd481"/>'], clear: ['#8fc3cf', '<circle cx="45" cy="24" r="10" fill="#ffd481"/>'], fair: ['#8fc3cf', '<circle cx="62" cy="18" r="8" fill="#ffd481"/><path d="M14 34h26a6 6 0 0 0 0-12 9 9 0 0 0-17-2 7 7 0 0 0-9 14z" fill="#fff4de"/>'], high: ['#7fb4c4', '<g stroke="#fff4de" stroke-width="3" stroke-linecap="round" fill="none"><path d="M10 16q16-8 34 0M34 26q20-9 44-2M14 34q12-5 26-1"/></g>'], broken: ['#6d9aa8', '<path d="M8 22h26a6 6 0 0 0 0-11 9 9 0 0 0-17-2 7 7 0 0 0-9 13zM44 37h30a7 7 0 0 0 0-13 10 10 0 0 0-19-2 8 8 0 0 0-11 15z" fill="#fff4de"/>'], gray: ['#7d8f8e', '<path d="M-4 8q14 10 26 2t26 2 24-2 22 2V-4H-4zM-4 22q12 8 24 2t28 2 24-3 22 3V10l-94-2z" fill="#a9b7b1"/>'], fog: ['#e0a878', '<path d="M30 30 45 14l15 16z" fill="#53406f"/><path d="M-4 28q14-6 26 0t26 0 24 0 22 0v20H-4z" fill="#fff4de"/>'] };
function showSky() {
  if (!day) return; const f = app.forecast(), ok = !!f && f.score !== null, real = !!f?.real, made = `${app.air().name || 'Sky'}. A made-up sky that changes with the day and place, not a forecast.`;
  $('guess').hidden = !ok; if (ok) { const [b, t] = $('guess').children; b.textContent = `${f.label} ${f.when}, estimate`; t.textContent = `${f.why}${f.confidence && f.confidence !== 'fair' ? ` Confidence is ${f.confidence} this far ahead.` : ''}`; }
  if ($('day').hidden) return;
  $('skies').replaceChildren(...[...(f ? [['forecast', 'Forecast']] : []), ...Object.entries(app.skies)].map(([k, n]) => { const [c, d] = PICS[k] || PICS.fair, b = make('button', '', `<svg viewBox="0 0 90 44" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path fill="${c}" d="M0 0h90v44H0z"/>${d}</svg>`); b.append(n); b.setAttribute('aria-pressed', k === S.sky || (k === 'day' && !f && S.sky === 'forecast')); b.onclick = () => app.sky(k); return b; }));
  $('note').textContent = S.sky === 'forecast' && f ? (real ? 'Cloud shapes are invented. The amounts come from the forecast.' : `No forecast this far ahead. ${made}`) : S.sky === 'day' || S.sky === 'forecast' ? made : 'A sky to try out. This is not a forecast.'; $('haze').value = app.air().haze;
}
app.on('sky', showSky);

// ---- Sheets: one at a time ----
const SHEETS = { day: 'now' }, opened = {};
function sheet(name) { for (const [k, b] of Object.entries(SHEETS)) { $(k).hidden = k !== name; $(k).style.transform = ''; if (b) $(b)?.setAttribute('aria-expanded', k === name); }
  if (name) app.map?.closeSheet?.(); if (name === 'day') showSky(); name ??= document.body.classList.contains('paged') ? 'page' : null; if (app.sheetName !== name) { app.sheetName = name; if (name) opened[name]?.(); app.emit('sheet', name); } }
const shutAll = () => { sheet(null); app.ui.close(); };
app.on('press', () => { sheet(null); app.ui.close(); });
$('now').onclick = () => sheet($('day').hidden ? 'day' : null);
const shuts = root => {
  for (const b of root.querySelectorAll('[data-shut]')) b.onclick = () => sheet(null);
  for (const g of root.querySelectorAll('.ui-grip')) { let y = null; const s = g.parentElement;   // pull a sheet down to put it away
  g.addEventListener('pointerdown', e => { if (!e.target.closest('button')) { y = e.clientY; g.setPointerCapture(e.pointerId); } }); g.addEventListener('pointermove', e => { if (y !== null) s.style.transform = `translateY(${Math.max(0, e.clientY - y)}px)`; });
  for (const n of ['pointerup', 'pointercancel']) g.addEventListener(n, e => { if (y === null) return; const d = e.clientY - y; y = null; d > 70 ? sheet(null) : s.style.transform = ''; }); }
};
shuts(document);
const step = n => { const d = new Date(S.day + 'T12:00Z'); d.setUTCDate(d.getUTCDate() + n); app.day(d.toISOString().slice(0, 10)); };
$('prev').onclick = () => step(-1); $('next').onclick = () => step(1); $('credit').textContent = app.credit.text; $('credit').href = app.credit.url;
$('haze').oninput = e => app.haze(+e.target.value); $('haze').value = S.haze;
app.on('play', on => { $('play').innerHTML = on ? PAUSE : PLAY; $('play').setAttribute('aria-label', on ? 'Pause' : 'Play the day'); }); $('play').innerHTML = PLAY; $('play').onclick = () => app.play();
$('time').oninput = e => app.time(+e.target.value); $('marks').onclick = e => { const b = e.target.closest('button'); if (b) { app.time(+b.dataset.m); if (!wide.matches) sheet(null); } };
$('date').onchange = e => { if (e.target.value) app.day(e.target.value); else e.target.value = S.day; };

// ---- The compass, under the top row: bearings, the sun, and wherever the game sends you ----
let compassed = ''; const marks = new Map();
function compass() {
  if (S.view === 'map' || !day) return; const l = app.angles(), key = [S.az, S.min, S.day, l.tx, innerWidth, marks.size, [...marks.values()].map(m => m.az + (m.label || '')), document.fonts?.status].join(); if (key === compassed) return; compassed = key; const sun = app.sun();
  const c = $('compass'), k = Math.min(devicePixelRatio || 1, 3), w = c.clientWidth, h = 48; if (c.width !== Math.round(w * k)) { c.width = Math.round(w * k); c.height = h * k; }
  const x = c.getContext('2d'), at = a => { const d = ((a - S.az + 540) % 360) - 180; return Math.abs(d) > 85 ? null : w / 2 + Math.tan(d * RAD) / l.tx * w / 2; }, fade = p => clamp(Math.min(p, w - p) / 60, 0, 1);
  x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, w, h); x.textAlign = 'center'; x.fillStyle = '#fff4de'; x.shadowColor = 'rgba(8,24,22,.95)'; x.shadowBlur = 6; x.font = "700 14px 'National Park',system-ui,sans-serif";
  const st = S.mm > 70 ? 5 : 15; for (let a = 0; a < 360; a += st) { const p = at(a); if (p === null || p < 0 || p > w) continue; x.globalAlpha = fade(p); const big = a % 45 === 0; x.fillRect(p - .75, big ? 19 : 22, 1.5, big ? 10 : 7); if (big || a % (st === 5 ? 10 : 30) === 0) x.fillText(big ? ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][a / 45] : a + '°', p, 14); }
  x.globalAlpha = 1; const put = a => { const p = at(a), off = p === null || p < 22 || p > w - 22, right = ((a - S.az + 540) % 360) - 180 > 0; return [off ? (right ? w - 22 : 22) : p, off ? (right ? 1 : -1) : 0]; };
  for (const m of marks.values()) { const [q, s] = put(m.az); x.fillStyle = '#ffd481'; x.beginPath(); if (s) { x.moveTo(q + 13 * s, 26); x.lineTo(q + 3 * s, 19); x.lineTo(q + 3 * s, 33); } else { x.moveTo(q, 34); x.lineTo(q - 7, 26); x.lineTo(q, 18); x.lineTo(q + 7, 26); } x.fill(); if (m.label && !s) { x.font = "600 13px 'National Park',system-ui,sans-serif"; x.fillText(m.label, clamp(q, 50, w - 50), 44); x.font = "700 14px 'National Park',system-ui,sans-serif"; } }
  const [q, s] = put(sun.azimuth), lit = sun.altitude > -.3; x.fillStyle = lit ? '#ffa03c' : '#c9d6cf'; x.beginPath(); x.arc(q, 26, 7.5, 0, 7); x.fill(); x.shadowBlur = 0; x.lineWidth = 2; x.strokeStyle = '#fff4de'; x.stroke(); if (s) { x.beginPath(); x.moveTo(q + 11 * s, 21); x.lineTo(q + 16 * s, 26); x.lineTo(q + 11 * s, 31); x.stroke(); }
  $('face').style.transform = `translateX(${q.toFixed(1)}px)`;
}
app.on('frame', compass); $('face').onclick = () => { sheet(null); app.face(); };

// ---- What the interface covers, so that the view is centred in the rest ----
const line = $('line');
function size() { const bare = document.body.classList.contains('bare'), over = app.ui.over?.() || {}, h = bare ? 0 : S.view === 'map' ? $('dock').offsetHeight - 6 : line.offsetHeight + 24; document.documentElement.style.setProperty('--ph', (bare ? 0 : $('dock').offsetHeight) + 'px'); app.inset({ top: 0, right: 0, bottom: h, left: 0, ...over }); arc(); compassed = ''; }
app.on('size', size); app.on('view', size); const watch = new ResizeObserver(size); watch.observe($('dock')); document.fonts?.ready.then(size);

// ---- For the other parts ----
let toastT = 0, stamped = 0;
app.css = href => { const l = make('link'); l.rel = 'stylesheet'; l.href = href; document.head.append(l); return new Promise(r => { l.onload = l.onerror = r; }); };
app.ui = { hud: $('hud'), closeSheet: () => sheet(null), refresh() {},
  button({ id, label, icon = '', onClick, where = 'rail' }) {
    if (where === 'menu') { const b = make('button', 'ui-row', `${icon}<span class="grow"></span>`); b.id = id; b.lastChild.textContent = label; b.onclick = onClick; app.ui.menu.push(b); app.ui.refresh(); return b; }
    const b = make('button', where === 'shutter' ? 'ui-shutter' : 'ui-round', where === 'shutter' ? '' : icon); b.id = id; b.title = label; b.setAttribute('aria-label', label); b.onclick = onClick; const last = $('rail').querySelector('.ui-shutter'); if (where !== 'shutter' && last) last.before(b); else $('rail').append(b); return b; },
  menu: [],
  sheet({ id, title, body, onOpen }) { const s = make('div', 'ui-sheet', `<div class="ui-grip"><h2 class="ui-title"></h2><button class="ui-icon" data-shut aria-label="Close">${ICON.close}</button></div><div class="ui-body"></div>`);
    s.id = id; s.hidden = true; s.setAttribute('role', 'dialog'); s.setAttribute('aria-label', title); s.querySelector('h2').textContent = title; s.lastChild.append(body); document.body.append(s); SHEETS[id] = null; opened[id] = onOpen; shuts(s); return { el: s, open: () => sheet(id), close: () => { if (app.sheetName === id) sheet(null); }, title: t => { s.querySelector('h2').textContent = t; } }; },
  toast(words, { icon = '', ms = 3200 } = {}) { let t = $('toast'); if (!t) { t = make('div', 'ui-toast'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); } t.innerHTML = icon; t.append(text('span', '', words)); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms); },
  result(el) { const o = make('div', 'ui-result'), box = make('div'); o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); box.append(el); o.append(box); document.body.append(o); app.lock(true); let on = true; const close = () => { if (!on) return; on = false; o.remove(); app.lock(false); removeEventListener('keydown', esc, true); }, esc = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }; o.onclick = e => { if (e.target === o) close(); }; addEventListener('keydown', esc, true); box.querySelector('.ui-go')?.focus({ preventScroll: true }); return { el: o, close }; },
  hide(on) { document.body.classList.toggle('bare', !!on); if (on) shutAll(); size(); },
  level(v) { level = v; badge(); app.ui.refresh(); }, get levelNow() { return level; }, ring,
  chip(v) { const c = $('chip'); c.hidden = !v; if (!v) return; c.innerHTML = v.icon || ICON.sun; c.append(text('span', '', v.text)); if (v.of > 1) c.append(text('b', '', `${v.done || 0} of ${v.of}`)); c.onclick = v.onClick || null; },
  mark(id, v) { if (v) marks.set(id, v); else marks.delete(id); compassed = ''; },
  // A ranger station's stamp: words round the rim, a picture in the middle
  stamp({ icon = ICON.sun, top = '', foot = '', todo = false }) { const n = 'st' + ++stamped, e = make('span', 'ui-stamp' + (todo ? ' todo' : '')), esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`); let rim = ''; for (let i = 0; i < 40; i++) { const a = i / 40 * 6.2832, r = i % 2 ? 57 : 59.5; rim += `${i ? 'L' : 'M'}${(60 + Math.cos(a) * r).toFixed(1)} ${(60 + Math.sin(a) * r).toFixed(1)}`; } const fit = s => s.length > (foot === s ? 13 : 12) ? ` textLength="${foot === s ? 96 : 118}" lengthAdjust="spacingAndGlyphs"` : '';
    e.innerHTML = `<svg viewBox="0 0 120 120" role="img" aria-label="${esc(top)}${foot ? ', ' + esc(foot) : ''}"><path id="${n}a" d="M19 60a41 41 0 0 1 82 0" fill="none"/><path id="${n}b" d="M7.500 60a52.500 52.500 0 0 0 105 0" fill="none"/><path d="${rim}z" fill="none" stroke="currentColor" stroke-width="2.500" stroke-linejoin="round"/><circle cx="60" cy="60" r="33" fill="currentColor" ${todo ? 'fill-opacity=".14"' : ''}/><g font-family="'National Park',system-ui,sans-serif" font-size="15" font-weight="700" fill="currentColor" text-anchor="middle"><text${fit(top)}><textPath href="#${n}a" startOffset="50%">${esc(top)}</textPath></text><text${fit(foot)}><textPath href="#${n}b" startOffset="50%">${esc(foot)}</textPath></text></g><g transform="translate(38 38) scale(1.833)" style="color:${todo ? 'currentColor' : 'var(--deep)'}">${icon}</g></svg>`; const inner = e.querySelector('g svg'); if (inner) { inner.setAttribute('width', 24); inner.setAttribute('height', 24); } return e; } };
addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey || document.body.classList.contains('bare') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.key !== 'Escape' || document.querySelector('.ui-result')) return;
  if (e.key === 'Escape') shutAll(); else if (e.key === '/') { e.preventDefault(); app.ui.open('places', true); } else if (e.key === 'm') $('flip').click(); else if (e.key === 'f' && S.view !== 'map') $('face').click(); else if (e.key === 'p') app.play(); });
await startPages(app, { sheet, size, wide, units, tall, far });
app.mapExtras.onDetails = s => app.ui.place(s);

// ---- Opening ----
app.on('load', p => { $('bar').firstChild.style.width = p * 100 + '%'; });
app.on('ready', () => { whereabouts(); $('load').classList.add('gone'); setTimeout(() => { $('load').hidden = true; }, 520); });
app.on('fail', m => { $('load').hidden = false; $('load').classList.remove('gone'); $('bar').hidden = true; $('lmsg').textContent = m; });
}
