// The game: scores each picture, keeps the album and the challenges, and puts them where interface/INTERFACE.md says.
// Rules are in content.js, judging in score.js, adding up in progress.js, keeping in store.js.
import { SUBJECTS, SUBJECT, REGION, MOMENTS, MOMENT, ASSIGNMENTS, BADGES, PRINTS, daily, gradeOf, titleOf, xpFor } from './content.js';
import { PAIRS } from './pairs.js';
import { read, judge, momentsOf, missing, toward, clock } from './score.js';
import { tally, run, spotKey, POINTS } from './progress.js';
import { createStore } from './store.js';
import { print } from './prints.js';

const RAD = Math.PI / 180, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = { check: icon('<path d="M5 12.5l4.500 4.500L19 7.500"/>'), open: icon('<circle cx="12" cy="12" r="8"/>'), go: icon('<path d="M9 5l7 7-7 7"/>'), camera: icon('<path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.500"/>'), frame: icon('<path d="M4 5h16v14H4z"/><path d="M4 16l5-5 4 4 2.500-2.500L20 17"/>'), star: icon('<path d="M12 4l2.400 5.200 5.600.700-4.100 3.900 1.100 5.700-5-2.900-5 2.900 1.100-5.700L4 9.900l5.600-.700z"/>'), rise: icon('<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 10V4M9 6.500L12 4l3 2.500"/>'), set: icon('<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 4v6M9 7.500L12 10l3-2.500"/>'), night: icon('<path d="M19 14.500A7.500 7.500 0 1 1 10 5a6 6 0 0 0 9 9.500z"/>'), line: icon('<path d="M12 3v18M7 21V11h10v10"/><circle cx="12" cy="7" r="2.500"/>'), hills: icon('<path d="M3 18l6-9 4 5.500 2.500-3L21 18z"/>'), city: icon('<path d="M4 20V11h4v9M8 20V5h5v15M13 20V9h6v11M3 20h18"/>'), dome: icon('<path d="M3 19h18M6 19c0-9 3-13 7-13 1 4 1 9 1 13M14 19c0-4 2-5 5-5v5"/>'), canyon: icon('<path d="M3 7h5v4h3v5h3v-5h3V7h4M3 20h18"/>'), pin: icon('<path d="M12 21c4-5 6-8 6-11a6 6 0 1 0-12 0c0 3 2 6 6 11z"/><circle cx="12" cy="10" r="2"/>'), book: icon('<path d="M12 6c-2-1.500-5-2-8-1.500V18c3-.500 6 0 8 1.500 2-1.500 5-2 8-1.500V4.500c-3-.500-6 0-8 1.500zM12 6v13.500"/>'), album: icon('<path d="M4 7h13v13H4zM8 4h12v12"/>'), trash: icon('<path d="M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13"/>') };
// Elements without markup: every word goes in as text
function h(tag, o = {}, ...kids) { const [t, ...cls] = tag.split('.'), e = document.createElement(t || 'div'); if (cls.length) e.className = cls.join(' '); if (t === 'button') e.type = 'button';
  for (const [k, v] of Object.entries(o)) if (k === 'svg') e.innerHTML = v; else if (k === 'click') e.onclick = v; else if (k === 'label') e.setAttribute('aria-label', v); else if (v === true) e.setAttribute(k, ''); else if (v != null && v !== false) e.setAttribute(k, v);
  e.append(...kids.flat().filter(k => k != null && k !== false)); return e; }
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const date = d => new Date(d + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), short = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const WAYS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'], way = az => WAYS[Math.round(az / 45) % 8], many = (n, one, more = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;

export async function start(app) {
  const styled = app.css('game/game.css'), store = createStore(app.store('game')), ui = app.ui; let P = tally(store.shots()), D = [], Dday = '';
  const savePicture = (b, name) => app.photo.savePicture(b, name), canSave = () => !!app.photo?.savePicture;
  const dailies = () => { const d = today(); if (d !== Dday || !D.length) { Dday = d; D = daily(d, app.places); } return D; };
  const steps = ASSIGNMENTS.flatMap(a => a.steps.map(s => ({ ...s, id: `${a.id}.${s.id}`, of: a, kind: 'step' }))), all = () => [...dailies(), ...steps], done = id => P.done.has(id);
  // Some assignments go one picture at a time: a step waits for the one before it
  const open = c => !c.of?.inOrder || c.of.steps.slice(0, c.of.steps.findIndex(s => `${c.of.id}.${s.id}` === c.id)).every(s => done(`${c.of.id}.${s.id}`));

  // ---- What the camera sees, in the form score.js reads ----
  const world = { ground: app.ground, water: app.water, lit: app.lit, sun: app.sun, get times() { return app.times; }, project: (la, lo, up) => app.project(la, lo, up) };
  const view = (o = {}) => { const a = app.at(), l = app.angles(), c = app.air(); return { lat: a.lat, lon: a.lon, high: a.high, az: app.s.az, pitch: app.s.pitch, roll: 0, mm: app.s.mm, tx: l.tx, ty: l.ty, day: app.s.day, min: app.s.min, region: a.region, haze: c.haze, clouds: c.clouds, ...o }; };

  // ---- The challenge being followed ----
  const next = () => { const t = all().find(c => c.id === store.extra.track); if (t && !done(t.id)) return t; const first = steps.find(s => s.of.id === 'first' && !done(s.id)); if (first) return first; const here = app.at(), left = dailies().filter(c => !done(c.id)); return left.find(c => c.place && c.place.id === here.place?.id) || left.find(c => c.kind === 'craft') || left[0] || null; };
  const follow = c => { store.extra.track = c.id; store.save(); chip(); };
  // The same few words for the chip and for the viewfinder
  function hint(s = view()) {
    const c = next(); s = { region: app.at().region, day: app.s.day, min: app.s.min, ...s }; const f = read(s, world, true);
    if (!c) return { text: f.left !== null && f.left > 0 && f.left < 90 ? `The sun ${f.am ? 'came' : 'goes'} at ${clock(f.edge)}.` : "Today's challenges are done.", ready: false, c: null };
    const lack = missing(c.want, f, s, { away: app.at().away, fresh: !P.spots.has(spotKey({ la: s.lat, lo: s.lon })) }) || (c.want.moment ? toward(c.want.moment, f, s) : null);
    return { text: lack || (c.want.score ? `Looks right. It takes ${c.want.score} points.` : 'Looks right. Take it.'), ready: !lack, c };
  }
  let said = '', at = 0, due = 0;
  function chip() {
    clearTimeout(due); const w = 500 - (performance.now() - at); if (w > 0) { due = setTimeout(chip, w); return; } at = performance.now(); if (app.s.view === 'map' || !app.times) return;
    const H = hint(), c = H.c, key = c ? c.id + H.text + H.ready : ''; if (key === said) return; said = key;
    ui.chip?.(c ? { text: H.ready ? 'Looks right. Take it' : c.name, icon: H.ready ? I.check : I.camera, onClick: () => showChallenge(c) } : null);
    const a = app.at(), to = c && (c.want.near ? { lat: c.want.near[0], lon: c.want.near[1], r: c.want.near[2], name: c.place?.name || c.name } : c.want.subject ? { ...SUBJECT[c.want.subject], r: 0 } : null), k = Math.cos(a.lat * RAD), dx = to && (to.lon - a.lon) * k, dy = to && to.lat - a.lat, far = to && Math.hypot(dx, dy) * 111;
    ui.mark?.('goal', to && far < 90 && far * 1000 > to.r ? { az: (Math.atan2(dx, dy) / RAD + 360) % 360, label: to.name } : null);
  }
  for (const e of ['move', 'rest', 'time', 'look', 'lens', 'day', 'sky', 'arrived', 'view']) app.on(e, chip);

  // Goes to where a challenge can be done, at a good time, looking the right way
  const PLACE = id => app.places.find(p => p.id === id);
  function target(c) { const w = c.want; if (w.near) return c.place || app.places.find(p => Math.hypot(p.lat - w.near[0], p.lon - w.near[1]) < .003) || { lat: w.near[0], lon: w.near[1], name: c.name }; if (w.subject) return c.from || PLACE(PAIRS.find(p => p[0] === w.subject)?.[1]); const r = w.region || c.of?.region; return r ? app.places.find(p => app.region(p)?.id === r) : null; }
  async function take(c) {
    follow(c); const p = target(c), w = c.want; if (!p) return; const a = app.at(); if (Math.hypot((p.lat - a.lat) * 111, (p.lon - a.lon) * 88) > .3 && await app.go(p) === false) return; app.view('land');
    const T = app.times, am = w.half === 'am', e = am ? T.seen ?? T.rise : T.gone ?? T.set; let m = e;
    if (w.sun && e !== null) { const mid = clamp((w.sun[0] + w.sun[1]) / 2, -5.5, 5); let best = 1e9; for (let t = am ? T.a : T.noon; t <= (am ? T.noon : T.b); t += 2) { const d = Math.abs(app.sun(t).altitude - mid); if (d < best) { best = d; m = t; } } } else if (e !== null) m = e + (am ? 1 : -1) * (w.moment ? 3 : 5);
    if (m !== null) app.time(Math.round(m)); const s = w.subject && SUBJECT[w.subject], h = app.at();
    if (s) { const x = (s.lon - h.lon) * 111320 * Math.cos(h.lat * RAD), y = (s.lat - h.lat) * 110990, d = Math.hypot(x, y), top = s.top ?? (app.ground(s.lat, s.lon) ?? 0) + s.up; app.lens(clamp(Math.round(18 * d * .4 / Math.max(20, Math.min(s.tall, s.wide))), w.mm ? w.mm[0] : 24, 200)); app.turn((Math.atan2(x, y) / RAD + 360) % 360, Math.atan((top - s.tall * .4 - h.asl - h.high) / d - d / 14640000) / RAD); }
    else if (w.gone || w.moment === 'sun-edge') app.face();
  }

  // ---- A picture has been taken ----
  let busy = false;
  function weigh(s) { const f = read(s, world), j = judge(f, s, world), mo = momentsOf(f, s), o = { score: j.all, moments: mo, away: app.at().away, fresh: !P.spots.has(spotKey({ la: s.lat, lo: s.lon })) }; return { f, j, mo, meets: c => missing(c.want, f, s, o) === null }; }
  async function shot(s) {
    if (busy) return { next: 'more' }; busy = true;
    try {
      const a = app.at(); s = { ...s, region: s.region?.id || s.region || a.region }; const { f, j, mo, meets } = weigh(s), old = P, ch = all().filter(c => !P.done.has(c.id) && open(c) && meets(c)).map(c => c.id);
      const near = p => Math.hypot((p.lat - s.lat) * 110990, (p.lon - s.lon) * 111320 * Math.cos(s.lat * RAD)), R = app.regions.find(r => r.id === s.region), known = R ? [...app.places, ...await Promise.race([app.spots(R), new Promise(r => setTimeout(r, 1500, []))])] : app.places, spot = known.map(p => [near(p), p]).filter(q => q[0] < 250).sort((p, q) => p[0] - q[0])[0]?.[1], n = (v, d) => +v.toFixed(d);
      const rec = { i: Date.now().toString(36) + store.device.slice(0, 5), t: Date.now(), d: today(), la: n(s.lat, 5), lo: n(s.lon, 5), hi: Math.round(s.high || 0), az: n(s.az, 1), pi: n(s.pitch, 1), mm: Math.round(s.mm), day: s.day, m: Math.round(s.min), p: spot?.name || a.name, r: s.region || '', v: spot?.name || 0, sc: [j.all, j.light, j.timing, j.framing], al: n(f.alt, 1), am: f.am ? 1 : 0, su: f.subjects.map(q => q.id), mo, li: f.lined, ch, sky: app.s.sky, ar: s.picture ? n(s.tx / s.ty, 2) : 1.5 };
      await store.add(rec, { th: s.thumb instanceof Blob ? s.thumb : null, pic: s.picture || null }); P = tally(store.shots()); await styled; return await result(rec, j, old, s);
    } finally { busy = false; }
  }
  const GAIN = { shot: () => 'Score', better: () => 'Better than your last one here', again: () => 'You have this view already', subject: id => `First picture of ${SUBJECT[id].name.replace(/^Painted/, 'the painted')}`, moment: id => `First time: ${MOMENT[id].name.toLowerCase()}`, spot: id => `New viewpoint: ${id}`, daily: id => `Daily challenge: ${all().find(c => c.id === id)?.name || 'done'}`, sweep: () => 'All three of today', step: id => `Assignment: ${steps.find(c => c.id === id).name}`, assignment: id => `Assignment finished: ${ASSIGNMENTS.find(a => a.id === id).name}`, badge: id => `Badge: ${BADGES.find(b => b.id === id).name}` };
  const bar = (name, n, of, why) => h('.g-part', {}, h('.g-line', {}, h('span', {}, name), h('b', {}, `${n}`, h('span', {}, ` of ${of}`))), h('i.ui-meter', {}, h('b', { style: `width:${n / of * 100}%` })), h('p.ui-sub', {}, why));
  function result(rec, j, old, s) {
    return new Promise(resolve => {
      const gains = P.gains.get(rec.i) || [], sum = gains.reduce((a, g) => a + g.n, 0), firsts = gains.filter(g => !['shot', 'better', 'again'].includes(g.kind)), pic = h('.ui-print.g-photo', { style: `--ar:${rec.ar}` }), save = h('button.ui-go.quiet', {}, 'Save picture'); let R = null, over = false; app.lock(true);
      const finish = n => { if (over) return; over = true; watch.disconnect(); app.lock(false); R?.close(); refresh(); resolve({ next: n }); };
      if (s.thumb || s.picture) store.url(rec.i, 'pic').then(u => u && pic.append(h('img', { src: u, alt: 'The picture you took' }))); else pic.hidden = true;
      save.onclick = async () => { save.disabled = true; const r = await (s.save ? s.save() : savePicture(s.picture, `${rec.p} ${rec.day}.jpg`)).catch(() => 'unavailable'); save.textContent = r === 'unavailable' ? "Can't save here" : r === 'declined' ? 'Save picture' : 'Saved'; save.disabled = r === 'unavailable'; };
      const tip = j.tip && h('.g-tip', {}, h('p', {}, j.tip.text), j.tip.min != null && h('button.ui-choice', { click: () => { app.time(j.tip.min); finish('more'); } }, 'Go to that time'));
      const card = h('.g-result', {}, h('.g-head', {}, pic, h('.g-score', {}, h('span.g-big', {}, `${rec.sc[0]}`), h('div', {}, h('.ui-title', {}, gradeOf(rec.sc[0])), h('.g-gold', {}, `+${many(sum, 'point')}`)))),
        ...news(old).map(([t, i]) => h('.g-news', {}, h('span.g-ic', { svg: i }), t)),
        bar('Light', rec.sc[1], 40, j.why.light), bar('Timing', rec.sc[2], 30, j.why.timing), bar('Framing', rec.sc[3], 30, j.why.framing), tip,
        firsts.length ? h('ul.g-new', {}, firsts.slice(0, 3).map(g => h('li', {}, h('span', {}, GAIN[g.kind](g.id)), h('b', {}, `+${g.n}`))), firsts.length > 3 && h('li', {}, h('span', {}, `and ${firsts.length - 3} more`), h('b', {}, `+${firsts.slice(3).reduce((a, g) => a + g.n, 0)}`))) : gains[0]?.kind !== 'shot' && h('p.ui-sub', {}, GAIN[gains[0].kind]() + '.'),
        h('.g-acts', {}, h('button.ui-go', { click: () => finish('more') }, 'Keep shooting'), s.picture && (s.save || canSave()) && save));
      const watch = new MutationObserver(() => { if (!card.isConnected) finish('more'); }); R = ui.result(card); watch.observe(document.body, { childList: true, subtree: true });
    });
  }
  // A new level and new badges, for the card itself
  function news(old) { const L = []; if (P.level > old.level) { const p = PRINTS.find(p => p.level > old.level && p.level <= P.level); L.push([`Level ${P.level}: ${titleOf(P.level)}${p ? ', new print' : ''}`, I.star]); } for (const b of BADGES) if (P.badges.has(b.id) && !old.badges.has(b.id)) L.push([`Badge earned: ${b.name}`, I[b.art]]); return L.length > 2 ? [...L.slice(0, 1), [`${L.length - 1} badges earned`, I.star]] : L; }

  // ---- Challenges ----
  const tick = on => h('i.g-tick' + (on ? '.on' : ''), { svg: on ? I.check : '' });
  const row = (c, extra) => h('button.ui-row', { click: () => showChallenge(c) }, tick(done(c.id)), h('span.grow', {}, h('span.ui-name', {}, c.name), h('span.ui-sub', {}, done(c.id) ? 'Done' : c.line)), h('span.g-gold', {}, extra ?? `+${c.kind === 'step' ? POINTS.step : POINTS.daily}`));
  const sheets = {}; const sheet = (id, title, body, onOpen) => { const box = sheets[id]; if (box) { box.body.replaceChildren(body); box.api.title?.(title); box.api.open(); return; } const el = h('.g-sheet', {}, body), api = ui.sheet({ id: 'g-' + id, title, body: el, onOpen }); sheets[id] = { body: el, api }; api.open(); }, shut = id => sheets[id]?.api.close();
  function showChallenge(c) {
    const got = P.done.get(c.id), p = target(c), H = !got && next()?.id === c.id ? hint() : null;
    sheet('challenge', c.name, h('div', {}, h('p', {}, c.line), c.of && h('p.ui-sub', {}, `Part of ${c.of.name}.`), H && h('p.ui-sub', {}, `Right now: ${H.text}`),
      got ? h('div', {}, h('p.g-gold', {}, `Done ${short(got.t)}, with a score of ${got.sc[0]}.`), !store.gone.has(got.i) && prints([got], 'one')) : h('.g-acts', {}, p && h('button.ui-go', { click: () => { shut('challenge'); ui.close?.(); take(c); } }, `Go to ${p.name}`), h(p ? 'button.ui-go.quiet' : 'button.ui-go', { click: () => { follow(c); shut('challenge'); ui.close?.(); } }, 'Follow this one'))));
  }
  function showAssignment(a) { const S = steps.filter(s => s.of === a); sheet('assignment', a.name, h('div', {}, h('p', {}, a.line), h('.g-list', {}, S.map(s => row(s))), h('p.ui-sub', {}, `Finishing all ${S.length} brings ${POINTS.assignment} more points.`))); }
  const assignmentRow = a => { const S = steps.filter(s => s.of === a), n = S.filter(s => done(s.id)).length; return h('button.ui-row', { click: () => showAssignment(a) }, tick(n === S.length), h('span.grow', {}, h('span.ui-name', {}, a.name), h('span.ui-sub', {}, a.line)), h('span.ui-sub', {}, `${n} of ${S.length}`)); };

  // ---- The album ----
  // A picture that is on another device only, or was deleted: the sky as it was, from the sun's height
  const blank = s => { const a = s.al, c = a > 12 ? ['#8ab8dc', '#c4d6de'] : a > -.9 ? ['#8fc3cf', '#ffa03c'] : a > -4 ? ['#53406f', '#ef6a47'] : ['#0b211f', '#53406f']; return h('i.g-blank', { style: `background:linear-gradient(${c[0]},${c[1]})` }); };
  function thumb(s) { const b = h('button.ui-print.g-thumb', { label: `${s.p}, ${date(s.day)}, scored ${s.sc[0]}`, click: () => showShot(s) }, blank(s), h('b', {}, `${s.sc[0]}`)); store.url(s.i).then(u => { if (!u) return; const im = h('img', { alt: '', loading: 'lazy', src: u }); im.onerror = () => im.remove(); b.prepend(im); }); return b; }
  const prints = (L, cls = '') => h('.g-prints' + (cls ? '.' + cls : ''), {}, L.map(thumb));
  const kept = () => store.shots().filter(s => !store.gone.has(s.i)).sort((a, b) => b.t - a.t);
  let order = 'new', more = 60; const albumBody = h('.g-album');
  function album() {
    const L = kept(), S = store.state, name = { new: 'Newest', best: 'Best', places: 'By place' };
    if (!L.length) { albumBody.replaceChildren(h('p', {}, 'No pictures yet. Every one you take is kept here, with its score and all it takes to stand in the same light again.')); return; }
    const seg = h('.ui-seg', { role: 'group', label: 'Order' }, Object.entries(name).map(([k, n]) => h('button', { 'aria-pressed': `${order === k}`, click: () => { order = k; more = 60; album(); } }, n)));
    let body; if (order === 'places') { const g = new Map(); for (const s of L) { if (!g.has(s.p)) g.set(s.p, []); g.get(s.p).push(s); } body = [...g].slice(0, 30).map(([p, q]) => h('div', {}, h('.ui-head', {}, h('h3.ui-name', {}, p), h('span.ui-sub', {}, many(q.length, 'picture'))), prints(q.sort((a, b) => b.sc[0] - a.sc[0]).slice(0, 6)))); }
    else { const Q = order === 'best' ? [...L].sort((a, b) => b.sc[0] - a.sc[0]) : L; body = [prints(Q.slice(0, more)), Q.length > more && h('button.ui-go.quiet', { click: () => { more += 60; album(); } }, 'Show more')]; }
    const note = S.problem === 'full' ? 'The space for pictures is full. New ones stay on this device until you delete some.' : S.where === 'account' && !S.copies ? 'Scores and progress are kept with your Claude account. The pictures stay on this device.' : S.where === 'account' ? (S.waiting ? `${many(S.waiting, 'picture')} still to copy to your account.` : 'Kept with your Claude account, so they show on your other devices too.') : S.where === 'waiting' ? (S.stale ? "Can't reach your account right now. Pictures are safe on this device and will be copied later." : 'Checking your account for pictures from other devices.') : 'Kept on this device only.';
    albumBody.replaceChildren(h('.g-gap', {}, seg, body, h('p.ui-sub', {}, note)));
  }
  function showShot(s) {
    const pic = h('.ui-print.g-photo', { style: `--ar:${s.ar || 1.5}` }, blank(s)), img = h('img', { alt: `${s.p}, ${date(s.day)}` }); let src = null, style = store.extra.print || 'plain', ready = null, asked = 0; const R = REGION[s.r], save = h('button.ui-go.quiet', { hidden: true }, 'Save picture');
    const words = { place: s.p, when: `${date(s.day)}, ${clock(s.m)}`, how: `${s.mm} mm, facing ${way(s.az)}` };
    const make = async () => { const me = ++asked; ready = null; save.disabled = true; try { const b = await print(src, style, words); if (me !== asked) return; ready = b; const u = URL.createObjectURL(b); img.onload = () => { URL.revokeObjectURL(u); pic.style.setProperty('--ar', img.naturalWidth / img.naturalHeight); }; img.src = u; save.disabled = false; save.textContent = 'Save picture'; } catch { /* the plain picture stays */ } };
    const styles = h('.ui-strip', {}, PRINTS.map(p => { const on = P.level >= p.level; return h('button.ui-choice', { 'aria-pressed': `${p.id === style}`, disabled: !on, click: e => { style = store.extra.print = p.id; store.save(); for (const b of styles.children) b.setAttribute('aria-pressed', `${b === e.currentTarget}`); make(); } }, on ? p.name : `${p.name}, level ${p.level}`); }));
    const choose = h('div', { hidden: true }, h('h3.ui-name', {}, 'Print'), styles); store.url(s.i, 'pic').then(u => { if (!u) return; src = u; img.onerror = () => img.remove(); img.src = u; pic.append(img); choose.hidden = false; save.hidden = !canSave(); make(); });
    save.onclick = async () => { if (!ready) return; const r = await savePicture(ready, `${s.p} ${s.day}.jpg`).catch(() => 'unavailable'); save.textContent = r === 'saved' ? 'Saved' : r === 'unavailable' ? "Can't save here" : 'Save picture'; };
    let sure = false; const del = h('button.ui-choice', { click: () => { if (!sure) { sure = true; del.lastChild.textContent = 'Delete for good?'; return; } store.remove(s.i); shut('picture'); } }, h('i.g-ic', { svg: I.trash }), h('span', {}, 'Delete'));
    const fact = (a, b) => h('.g-fact', {}, h('span.ui-sub', {}, a), h('b', {}, b)), sun = s.al >= -.9 ? `${Math.abs(s.al).toFixed(1)}° up` : `${Math.abs(s.al).toFixed(1)}° down`;
    sheet('picture', s.p, h('.g-gap', {}, pic, h('.g-score', {}, h('span.g-big', {}, `${s.sc[0]}`), h('div', {}, h('.ui-name', {}, gradeOf(s.sc[0])), h('.ui-sub', {}, `Light ${s.sc[1]}, timing ${s.sc[2]}, framing ${s.sc[3]}`))),
      h('.g-facts', {}, fact('Date', date(s.day)), fact('Time there', clock(s.m)), fact('Facing', `${way(s.az)}, ${Math.round(s.az)}°`), fact('Lens', `${s.mm} mm`), fact('Sun', sun), fact('Region', R || 'Elsewhere')),
      (s.su?.length || s.mo?.length) ? h('p.ui-sub', {}, [...(s.su || []).map(i => SUBJECT[i]?.name), ...(s.mo || []).map(i => MOMENT[i]?.name.toLowerCase())].filter(Boolean).join(', ').replace(/^./, x => x.toUpperCase())) : null,
      h('.g-acts', {}, h('button.ui-go', { click: () => { shut('picture'); ui.close?.(); back(s); } }, 'Stand here again'), save), choose, del));
  }
  async function back(s) { if (await app.go({ lat: s.la, lon: s.lo, name: s.p, sub: s.v ? '' : `Your picture from ${date(s.day)}`, az: s.az, pitch: s.pi }) === false) return; app.day(s.day); if (app.skies[s.sky] || s.sky === 'forecast') app.sky(s.sky); app.time(s.m); app.lens(s.mm); app.look(s.az, s.pi); if (s.hi > 8) ui.toast(`This one was taken from ${many(Math.round(s.hi * 3.281 / 10) * 10, 'foot', 'feet')} up.`); }

  // ---- Field guide and badges ----
  const guideRow = (name, sub, found) => h(found ? 'button.ui-row' : '.ui-row.g-todo', found ? { click: () => showShot(found.best) } : {}, tick(!!found), h('span.grow', {}, h('span.ui-name', {}, name), h('span.ui-sub', {}, sub)), found && h('b.g-gold', {}, `${found.best.sc[0]}`));
  let guideTab = 'things'; function showGuide() {
    const seg = h('.ui-seg', {}, [['things', 'Things'], ['light', 'Light']].map(([k, n]) => h('button', { 'aria-pressed': `${guideTab === k}`, click: () => { guideTab = k; showGuide(); } }, n)));
    const list = guideTab === 'light' ? MOMENTS.map(m => guideRow(m.name, m.how, P.moments.get(m.id))) : Object.entries(REGION).map(([r, n]) => { const L = SUBJECTS.filter(s => s.region === r); return h('div', {}, h('.ui-head', {}, h('h3.ui-name', {}, n), h('span.ui-sub', {}, `${L.filter(s => P.subjects.has(s.id)).length} of ${L.length}`)), L.map(s => { const p = P.subjects.get(s.id), q = PAIRS.find(x => x[0] === s.id); return guideRow(s.name, p ? many(p.n, 'picture') : q ? `Seen from ${PLACE(q[1])?.name || 'nearby'}` : 'Find your own view of it', p); })); });
    sheet('guide', 'Field guide', h('.g-gap', {}, seg, h('p.ui-sub', {}, guideTab === 'light' ? 'Each counts once you have caught it in a picture.' : 'Each counts once it is in your picture, in clear view and not too small.'), list));
  }
  const stamp = b => { const on = P.badges.get(b.id), n = Math.min(b.goal, b.count(P)), art = ui.stamp?.({ icon: I[b.art], top: b.name, foot: on ? short(on.t) : `${n} of ${b.goal}`, todo: !on }); const e = h('button.g-stamp', { label: `${b.name}. ${b.line} ${on ? 'Earned' : `${n} of ${b.goal}`}`, click: () => sheet('badge', b.name, h('.g-gap', {}, h('p', {}, b.line), on ? h('p.g-gold', {}, `Earned ${short(on.t)}`) : h('div', {}, h('i.ui-meter', {}, h('b', { style: `width:${n / b.goal * 100}%` })), h('p.ui-sub', {}, `${n} of ${b.goal}`)))) }); e.append(...art ? [art] : [h('span', { svg: I[b.art] }), h('span', {}, b.name)]); return e; };
  const badges = () => [...BADGES].sort((a, b) => P.badges.has(b.id) - P.badges.has(a.id) || b.count(P) / b.goal - a.count(P) / a.goal);
  function showBadges() { sheet('badges', 'Badges', h('.g-stamps', {}, badges().map(stamp))); }

  // ---- What stands on the pages ----
  const parts = {}; const part = (where, id, title, order, fill) => { const e = h('.g-gap'); parts[id] = () => e.replaceChildren(...[fill()].flat().filter(Boolean)); ui.section?.(where, e, { title, order }); };
  const now = () => { const lo = xpFor(P.level), hi = xpFor(P.level + 1); return { lo, hi, f: (P.xp - lo) / (hi - lo), left: hi - P.xp }; };
  const moreButton = (t, f) => h('button.ui-go.quiet', { click: f }, t);
  part('today', 'daily', "Today's challenges", 20, () => { const L = dailies(), n = L.filter(c => done(c.id)).length, r = run(P.days, today()); return [h('.g-list', {}, L.map(c => row(c))), h('p.ui-sub', {}, n === 3 ? 'All three done. New ones come at midnight.' : `Do all three for ${POINTS.sweep} more points.${r > 1 ? ` You have been out ${r} days in a row.` : ''}`)]; });
  part('today', 'jobs', 'Assignments', 40, () => { const open = ASSIGNMENTS.filter(a => !steps.filter(s => s.of === a).every(s => done(s.id))), begun = a => steps.some(s => s.of === a && done(s.id)), L = [...open.filter(begun), ...open.filter(a => !begun(a))].slice(0, 2); return [L.length ? h('.g-list', {}, L.map(assignmentRow)) : h('p', {}, 'Every assignment is finished.'), moreButton('All assignments', () => sheet('jobs', 'Assignments', h('.g-list', {}, ASSIGNMENTS.map(assignmentRow))))]; });
  part('you', 'level', null, 10, () => { return [h('.g-facts', {}, [['Points in all', P.xp.toLocaleString('en-US')], ['Pictures', P.shots], ['Best score', P.best ? P.best.sc[0] : 0], ['Viewpoints', P.visited.size], ['Days out', P.days.size], ['Challenges done', P.dailies]].map(([a, b]) => h('.g-fact', {}, h('span.ui-sub', {}, a), h('b', {}, `${b}`))))]; });
  part('you', 'badges', 'Badges', 20, () => [h('.g-stamps', {}, badges().slice(0, 6).map(stamp)), moreButton(`All badges, ${P.badges.size} of ${BADGES.length}`, showBadges)]);
  part('you', 'guide', 'Field guide', 30, () => [h('.g-facts', {}, h('.g-fact', {}, h('span.ui-sub', {}, 'Things photographed'), h('b', {}, `${P.subjects.size} of ${SUBJECTS.length}`)), h('.g-fact', {}, h('span.ui-sub', {}, 'Moments of light'), h('b', {}, `${P.moments.size} of ${MOMENTS.length}`))), moreButton('Open the field guide', showGuide)]);
  ui.section?.('place', p => { const L = kept().filter(s => Math.hypot((s.la - p.lat) * 111, (s.lo - p.lon) * 88) < .3).sort((a, b) => b.sc[0] - a.sc[0]).slice(0, 6); return L.length ? h('.g-gap', {}, prints(L)) : null; }, { title: 'Your pictures here', order: 30 });
  ui.page?.({ id: 'album', label: 'Album', icon: I.album, body: albumBody, onOpen: album });

  // ---- The map ----
  const progress = () => { const c = dailies().find(c => c.place); return { visited: [...P.visited.values()].map(v => ({ lat: v.lat, lon: v.lon, at: v.at })), shots: kept().slice(0, 400).map(s => ({ id: s.i, lat: s.la, lon: s.lo, az: s.az, score: s.sc[0], thumb: marks.get(s.i) || null, at: s.t })), challenge: c ? { title: c.name, line: c.line, lat: c.place.lat, lon: c.place.lon, radius: c.want.near[2], done: done(c.id) } : null }; }, marks = new Map();
  async function forMap() { await Promise.all(kept().slice(0, 150).map(async s => { if (!marks.has(s.i)) { const u = await store.url(s.i); if (u) marks.set(s.i, u); } })); app.map?.setProgress?.(progress()); }
  const openShot = id => { const s = store.find(id); if (s) showShot(s); }, openChallenge = () => { const c = dailies().find(c => c.place); if (c) showChallenge(c); };
  Object.defineProperties(app.mapExtras, Object.getOwnPropertyDescriptors({ get progress() { return progress(); }, onShot: openShot, onChallenge: openChallenge }));   // Object.assign would read progress once and keep that

  // ---- Keeping it all up to date ----
  function refresh() { P = tally(store.shots()); const n = now(); ui.level?.({ level: P.level, name: titleOf(P.level), progress: n.f, text: `${many(n.left, 'point')} to level ${P.level + 1}` }); for (const f of Object.values(parts)) f(); if (albumBody.isConnected) album(); said = ''; chip(); app.emit('progress', progress()); if (app.s.view === 'map') forMap(); }
  let soon = 0; store.on(() => { clearTimeout(soon); soon = setTimeout(() => { if (!busy) refresh(); }, 60); }); app.on('ready', refresh); app.on('view', v => { if (v === 'map') forMap(); });
  addEventListener('visibilitychange', () => { if (document.hidden) store.flush(); else if (today() !== Dday) refresh(); });
  if (app.places?.length && app.times) refresh();
  app.game = { shot, hint: v => { const { text, ready } = hint(v); return { text, ready }; }, progress, openShot, openChallenge, take, weigh, view, steps, store, get tally() { return P; } };
  return app.game;
}
