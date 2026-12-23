// Photo mode: the camera's screen. camera.js makes the picture, save.js hands it over.
import { makeCamera, LOOKS } from './camera.js';
import { withExif } from './exif.js';
import { savePicture, prepare, SAID } from './save.js';
export { savePicture };

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), log = Math.log;
const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const CLOSE = icon('<path d="M6 6l12 12M18 6 6 18"/>'), TURN = icon('<rect x="3" y="9" width="12" height="12" rx="2"/><path d="M12 3h4a5 5 0 0 1 5 5v3M18.500 8.500 21 11l2-2.500"/>'), CAMERA = icon('<path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.500"/>');
// The part of the film each shape uses, long side first, in mm
const SHAPES = { '3:2': [36, 24], '4:3': [32, 24], '4:5': [30, 24], '1:1': [24, 24], '16:9': [36, 20.25], Wide: [65, 24] };
const TIMES = [0, 1 / 1000, 1 / 250, 1 / 60, 1 / 15, 1 / 4, 1, 4, 15, 30];   // 0: the camera chooses
const time = t => t >= .3 ? `${t < 10 ? Math.round(t * 10) / 10 : Math.round(t)} s` : `1/${[4000, 3200, 2500, 2000, 1600, 1250, 1000, 800, 640, 500, 400, 320, 250, 200, 160, 125, 100, 80, 60, 50, 40, 30, 25, 20, 15, 13, 10, 8, 6, 5, 4].reduce((a, b) => Math.abs(log(b * t)) < Math.abs(log(a * t)) ? b : a)}`;
const feet = m => m > 3000 ? 'the horizon' : m * 3.281 < 1000 ? `${m * 3.281 < 10 ? (m * 3.281).toFixed(1) : Math.round(m * 3.281)} ft` : `${(m / 1609).toFixed(1)} miles`;
const widest = mm => mm < 18 ? 2.8 : mm < 23 ? 2 : mm <= 90 ? 1.4 : mm <= 140 ? 2 : mm <= 210 ? 2.8 : 4;
const stops = v => { const n = Math.round(Math.abs(v) * 3), w = Math.floor(n / 3), p = ['', '⅓', '⅔'][n % 3]; return n ? `${v < 0 ? '−' : '+'}${w || ''}${p}` : '0'; };
const FS = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16], fname = f => `f/${[...FS, 1.8, 2.2, 2.5, 3.2, 3.5, 4.5, 5, 6.3, 7.1, 9, 10, 13, 14].reduce((a, b) => Math.abs(log(b / f)) < Math.abs(log(a / f)) ? b : a)}`;

export async function start(app) {
  app.css?.('photo/photo.css'); prepare();
  const keep = app.store('photo'), S = { f: 5.6, ev: 0, warm: 0, look: 'natural', shape: '3:2', time: 0, mini: false, turned: false, ...keep.get({}) };
  const { gl, program, head, glsl, quality } = app.gl; if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('this device cannot add up light');
  const cam = makeCamera({ gl, program, head, glsl, quality });
  let on = false, busy = false, tab = 'lens', point = null, rect = null, last = null, landMm = 24, unlisten = [], sound = null, exposure = {}, told = 0;

  const root = document.createElement('div'); root.id = 'camera'; root.hidden = true; root.innerHTML = `
    <div class="ph-frame"><i style="left:33.33%;top:0;bottom:0;width:1px"></i><i style="left:66.66%;top:0;bottom:0;width:1px"></i><i style="top:33.33%;left:0;right:0;height:1px"></i><i style="top:66.66%;left:0;right:0;height:1px"></i><div class="ph-aim"></div><div class="ph-blink"></div></div>
    <div class="ph-top"><button class="ui-round" data-a="close" aria-label="Put the camera away">${CLOSE}</button><p role="status"></p><button class="ui-round" data-a="turn" aria-label="Turn the camera on its side">${TURN}</button></div>
    <div class="ph-panel"><div class="ph-row" role="group" aria-label="Camera settings"></div><div class="ph-dial"><canvas aria-hidden="true"></canvas><input type="range"><div class="ph-pick" role="group"></div><p class="ph-say"></p></div>
      <div class="ph-foot"><button class="ui-print ph-last" aria-label="Your last photo"></button><div class="ph-shut"><button class="ui-shutter" aria-label="Take the photo"></button></div><button class="ui-round" data-a="lens" aria-label="Next lens"></button></div></div>`;
  app.ui.hud.append(root); const $ = q => root.querySelector(q), frame = $('.ph-frame'), dial = $('.ph-dial'), line = $('.ph-dial canvas'), range = $('.ph-dial input'), pick = $('.ph-pick'), row = $('.ph-row'), shutter = $('.ui-shutter'), aim = $('.ph-aim');

  // ---- What can be set. lo, hi and marks lie on the ruler as numbers; to and from turn them into the setting ----
  const mm = () => app.s.mm, f = () => Math.max(S.f, widest(mm()));
  const TABS = {
    lens: { name: 'Lens', value: () => `${Math.round(mm())} mm`, lo: log(14), hi: log(400), step: .01, marks: [14, 24, 35, 50, 85, 135, 200, 400].map(v => [log(v), v]), get: () => log(mm()), set: v => app.lens(Math.exp(v)), say: () => mm() < 20 ? 'Very wide, for big skies and near ground' : mm() < 40 ? 'Wide, for land and streets' : mm() < 75 ? 'Close to what the eye sees' : mm() < 150 ? 'Long, for one hill or tower' : 'Very long, makes the sun and far hills big' },
    blur: { name: 'Blur', value: () => S.mini ? 'Toy' : fname(f()), lo: 0, hi: 7, step: .3333, marks: FS.map((v, i) => [i, v]), get: () => 2 * Math.log2(f() / 1.4), set: v => { S.mini = false; S.f = v > 6.9 ? 16 : 1.4 * 2 ** (v / 2); }, say: () => { const [a, b] = cam.sharp(), at = cam.seen().focus; return S.mini ? 'A made-up lens that turns the place into a model' : a > at * .93 && b < at * 1.07 ? `Sharp only close to ${feet(at)}` : `Sharp from ${feet(a)} to ${feet(b)}`; } },
    light: { name: 'Light', value: () => stops(S.ev), lo: -3, hi: 3, step: .33333, marks: [-3, -2, -1, 0, 1, 2, 3].map(v => [v, v > 0 ? `+${v}` : String(v).replace('-', '−')]), get: () => S.ev, set: v => { S.ev = Math.abs(v) < .1 ? 0 : v; }, say: () => S.ev < -.1 ? 'Darker than the camera would choose' : S.ev > .1 ? 'Brighter than the camera would choose' : 'As the camera measures it. Tap the picture to measure there' },
    time: { name: 'Shutter', value: () => S.time ? time(S.time) : 'Auto', lo: 0, hi: TIMES.length - 1, step: 1, marks: TIMES.map((t, i) => [i, t ? (t < 1 ? `1/${Math.round(1 / t)}` : `${t}s`) : 'Auto']), get: () => Math.max(0, TIMES.findIndex(t => Math.abs(t - S.time) < 1e-6)), set: v => { S.time = TIMES[Math.round(v)]; }, say: () => `${time(exposure.shutter)} at ISO ${exposure.iso}${exposure.dark > .7 ? `, with a ${Math.round(exposure.dark)} stop dark filter` : ''}${S.time >= .9 ? '. Water turns to silk' : ''}` },
    warm: { name: 'Color', value: () => Math.abs(S.warm) < .03 ? 'True' : S.warm > 0 ? `+${Math.round(S.warm * 10)}` : `−${Math.round(-S.warm * 10)}`, lo: -1, hi: 1, step: .1, marks: [[-1, 'Cool'], [0, 'True'], [1, 'Warm']], get: () => S.warm, set: v => { S.warm = Math.abs(v) < .05 ? 0 : v; }, say: () => 'How warm or cool the light looks' },
    look: { name: 'Look', value: () => LOOKS[S.look].name, list: () => Object.entries(LOOKS).map(([k, l]) => [k, l.name]), get: () => S.look, set: k => { S.look = k; }, say: () => '' },
    shape: { name: 'Shape', value: () => S.shape, list: () => Object.keys(SHAPES).map(k => [k, k]), get: () => S.shape, set: k => { S.shape = k; place(); }, say: () => '' },
  };
  if (!LOOKS[S.look]) S.look = 'natural'; if (!SHAPES[S.shape]) S.shape = '3:2';
  for (const [k, t] of Object.entries(TABS)) { const b = document.createElement('button'); b.className = 'ui-choice'; b.dataset.k = k; b.innerHTML = '<span></span><small></small>'; b.lastChild.textContent = t.name; b.onclick = () => { tab = k; show(); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }; row.append(b); }

  // Toy town: a switch at the end of the row
  const toy = document.createElement('button'); toy.className = 'ui-choice'; toy.innerHTML = '<span>Toy</span><small>Model</small>'; toy.setAttribute('aria-label', 'Toy lens: makes the place look like a model'); toy.onclick = () => { S.mini = !S.mini; tab = 'blur'; changed(); }; row.append(toy);

  function show() {
    const t = TABS[tab]; toy.setAttribute('aria-pressed', S.mini); for (const b of row.children) { if (!b.dataset.k) continue; const v = TABS[b.dataset.k].value(); if (b.firstChild.textContent !== v) b.firstChild.textContent = v; b.setAttribute('aria-pressed', b.dataset.k === tab); }
    $('[data-a=lens]').textContent = Math.round(mm()); dial.classList.toggle('pick', !!t.list); line.hidden = range.hidden = !!t.list; $('.ph-say').textContent = t.say(); $('.ph-say').hidden = !t.say();
    const list = t.list ? t.list() : []; if (pick.dataset.of !== tab) { pick.dataset.of = tab; pick.replaceChildren(...list.map(([k, n]) => { const b = document.createElement('button'); b.className = 'ui-choice'; b.textContent = n; b.dataset.v = k; b.onclick = () => { t.set(k); changed(); }; return b; })); } for (const b of pick.children) b.setAttribute('aria-pressed', b.dataset.v === t.get());
    if (!t.list) { range.min = t.lo; range.max = t.hi; range.step = t.step === 1 ? 1 : 'any'; range.value = t.get(); range.setAttribute('aria-label', t.name); range.setAttribute('aria-valuetext', t.value()); draw(t); }
  }
  // The ruler: ticks, their numbers and a marker
  function draw(t) {
    const k = Math.min(devicePixelRatio || 1, 3), w = line.clientWidth, h = 40; if (!w) return; if (line.width !== Math.round(w * k)) { line.width = Math.round(w * k); line.height = h * k; }
    const x = line.getContext('2d'), css = getComputedStyle(root), ink = css.getPropertyValue('--ink').trim() || '#fff', dim = css.getPropertyValue('--dim').trim() || '#bbb', at = v => 14 + (v - t.lo) / (t.hi - t.lo) * (w - 28), v = t.get(), p = at(v);
    x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, w, h); x.textAlign = 'center'; x.font = `600 13px ${css.getPropertyValue('--font') || 'system-ui'}`; let end = -99;
    t.marks.forEach(([m, name], i) => { const q = at(m), n = t.marks[i + 1]; x.fillStyle = dim; x.fillRect(q - .75, 22, 1.5, 11); if (n && t.step !== 1) for (let j = 1; j < 3; j++) x.fillRect(at(m + (n[0] - m) * j / 3) - .5, 26, 1, 7); const s = String(name), l = x.measureText(s).width, c = clamp(q, l / 2, w - l / 2); if (c - l / 2 < end + 5) return; end = c + l / 2; x.fillStyle = Math.abs(m - v) < (t.hi - t.lo) * .012 ? ink : dim; x.fillText(s, c, 14); });
    x.fillStyle = ink; x.beginPath(); x.roundRect(p - 2, 18, 4, 20, 2); x.fill();
  }
  range.addEventListener('input', () => { const t = TABS[tab]; let v = +range.value; if (t.step >= .3 && t.step < 1) v = Math.round(v * 3) / 3; if (tab === 'lens') { const n = t.marks.find(m => Math.abs(m[0] - v) < .03); if (n) v = n[0]; } if (tab === 'blur') v = Math.max(v, 2 * Math.log2(widest(mm()) / 1.4)); t.set(v); changed(); });

  // ---- The frame ----
  const shape = () => { const [a, b] = SHAPES[S.shape], up = innerHeight > innerWidth !== S.turned; return { film: a, w: up ? b : a, h: up ? a : b, up }; };
  function place() {
    if (!on) return; const side = innerWidth >= 760 || innerHeight <= 500, wide = innerWidth - (side ? 300 : 0), top = side ? 0 : $('.ph-top').offsetTop + 54, room = innerHeight - (side ? 0 : $('.ph-panel').offsetHeight), s = shape(), gap = side ? 16 : 0;
    let W = wide - gap * 2, H = W * s.h / s.w, full = room - top - gap; if (!side && H > full && H <= room) full = room;   // an upright picture may run up under the buttons
    if (H > full) { H = full; W = H * s.w / s.h; } W = Math.round(W); H = Math.round(H); const y = Math.round(full === room ? room - H : top + (room - top - H) / 2);
    const old = JSON.stringify(rect); rect = { x: Math.round((wide - W) / 2), y, width: W, height: H, film: s.film }; Object.assign(frame.style, { left: rect.x + 'px', top: y + 'px', width: W + 'px', height: H + 'px' }); cam.set({ film: s.film }); aimAt(); if (JSON.stringify(rect) !== old) { app.viewfinder(rect); again(); }   // (it answers with another 'size')
  }
  const aimAt = () => { aim.classList.toggle('held', !!point); if (point) { aim.style.left = point[0] * 100 + '%'; aim.style.top = point[1] * 100 + '%'; } };
  const again = () => app.redraw ? app.redraw() : app.look(app.s.az, app.s.pitch);

  // Shutter time and ISO that go with the light, the f-number and what was asked for
  function expose() {
    const e = cam.seen(), hand = 1 / Math.max(60, mm()); let t = f() ** 2 / 2 ** e.ev100 * 2 ** S.ev, iso = 100, dark = 0;
    if (S.time) { iso = 100 * t / S.time; dark = Math.max(0, Math.log2(100 / iso)); t = S.time; } else if (t > hand) { iso = Math.min(3200, 100 * t / hand); t = t * 100 / iso; } else t = Math.max(t, 1 / 8000);
    iso = [100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6400, 8000, 10000, 12800, 25600].reduce((a, b) => Math.abs(log(b / iso)) < Math.abs(log(a / iso)) ? b : a);
    exposure = { shutter: t, iso, dark }; cam.light(app.state()); cam.set({ mm: mm(), f: f(), mini: S.mini, ev: S.ev, warm: S.warm, look: S.look, iso, shutter: t, point });
  }
  function changed() { expose(); show(); again(); keep.set(S); }

  // ---- In and out ----
  function open() {
    if (on) return; on = true; landMm = app.s.mm; root.hidden = false; document.body.classList.add('shooting'); app.ui.hide(true); app.play?.(false); expose(); app.lensing = cam.live; place(); show();
    unlisten = [app.on('tap', q => { if (busy || !rect) return; const x = (q.x - rect.x) / rect.width, y = (q.y - rect.y) / rect.height; if (x < 0 || x > 1 || y < 0 || y > 1) return; const same = point && Math.hypot((x - point[0]) * rect.width, (y - point[1]) * rect.height) < 30; point = same ? null : [x, y]; if (point) { aimAt(); aim.classList.add('on'); setTimeout(() => aim.classList.remove('on'), 60); } aimAt(); expose(); again(); settle = 20; }),
      app.on('lens', () => { expose(); show(); }), app.on('look', () => { if (point) { point = null; aimAt(); } settle = 8; }), app.on('move', () => { settle = 8; }), app.on('time', () => { expose(); settle = 8; }), app.on('frame', tick), app.on('size', () => requestAnimationFrame(place))];
  }
  function close() { if (!on || busy) return; on = false; unlisten.forEach(q => q?.()); unlisten = []; root.hidden = true; document.body.classList.remove('shooting'); app.lensing = null; app.viewfinder(rect = null); cam.free(); app.ui.hide(false); app.lens(clamp(landMm, 14, 200)); again(); }
  // While the focus and the exposure glide to a new place the picture has to be drawn again
  let settle = 10, blink = 0;
  function tick(t) { if (busy) return; if (settle > 0 && t - blink > 60) { blink = t; settle--; if (cam.moving) settle = Math.max(settle, 4); again(); } if (t - told > 330) { told = t; const e = exposure.iso, s = exposure.shutter; expose(); if (e !== exposure.iso || s !== exposure.shutter || tab === 'blur') show(); hint(); } }
  function hint() { let h = null; try { h = app.game?.hint?.(facts()); } catch {} const p = $('.ph-top p'); p.textContent = h?.text || ''; p.classList.toggle('ready', !!h?.ready); }

  const facts = () => { const a = app.at(), s = shape(), t = s.film / 2 / mm(), sun = app.sun(), l = app.light?.() || {}, st = app.state(), tx = t * (s.up ? s.w / s.h : 1), ty = t * (s.up ? 1 : s.h / s.w);
    return { lat: a.lat, lon: a.lon, asl: a.asl, high: a.high, eye: a.eye, place: { id: app.s.place, name: a.name || a.place?.name }, region: a.region?.id || a.region, zone: a.zone, day: app.s.day, min: app.s.min, az: app.s.az, pitch: app.s.pitch, roll: 0, facing: l.facing ?? app.s.az, gold: l.gold, sun, mm: mm(), tx, ty, aspect: s.w / s.h, format: S.shape, f: f(), shutter: exposure.shutter, iso: exposure.iso, ev: S.ev, focus: cam.seen().focus, mini: S.mini, look: S.look === 'natural' ? null : S.look, haze: app.s.haze, clouds: st?.clouds ? { low: st.clouds.low, mid: st.clouds.mid, high: st.clouds.high, fog: st.clouds.fog || 0 } : null, sky: app.s.sky, real: app.s.sky === 'forecast' && !!l.real }; };

  // ---- Taking it ----
  // A shutter is two short clicks of noise
  function click() { try { sound ??= new (window.AudioContext || window.webkitAudioContext)(); sound.resume?.(); const n = sound.sampleRate * .09 | 0, b = sound.createBuffer(1, n, sound.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) { const t = i / sound.sampleRate; d[i] = (Math.random() * 2 - 1) * (Math.exp(-t * 260) + (t > .045 ? .7 * Math.exp(-(t - .045) * 200) : 0)) * .22; } const s = sound.createBufferSource(), l = sound.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = 3200; s.buffer = b; s.connect(l).connect(sound.destination); s.start(); } catch {} }
  const jpeg = (c, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('no jpeg')), 'image/jpeg', q));
  const smaller = (c, long) => { let k = long / Math.max(c.width, c.height); while (k < .5) { const d = document.createElement('canvas'); d.width = c.width >> 1; d.height = c.height >> 1; d.getContext('2d').drawImage(c, 0, 0, d.width, d.height); c = d; k *= 2; } const d = document.createElement('canvas'); d.width = Math.round(c.width * Math.min(k, 1)); d.height = Math.round(c.height * Math.min(k, 1)); const x = d.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, d.width, d.height); return d; };
  async function take(long = [2100, 3000, 4500][quality]) {
    if (busy || !on) return; busy = true; root.classList.add('busy'); shutter.disabled = true; click(); const bl = $('.ph-blink'); bl.classList.remove('on'); void bl.offsetWidth; bl.classList.add('on'); app.lock?.(true); expose(); app.hold(true); let shot = null;
    try {
      const s = shape(), info = facts(), wide = S.shape === 'Wide' ? 1.25 : 1, w = Math.round(long * wide * (s.up ? s.w / s.h : 1)), h = Math.round(long * wide * (s.up ? 1 : s.h / s.w));
      const made = await cam.take({ expose: app.expose, width: w, height: h, onProgress: v => root.style.setProperty('--done', v) }); if (!made) return;
      const c = made.canvas, clock = `${Math.floor((info.min + 1440) % 1440 / 60) % 12 || 12}.${String(Math.round(info.min) % 60).padStart(2, '0')} ${(info.min + 1440) % 1440 < 720 ? 'AM' : 'PM'}`, name = `${info.place.name || 'First Light'} ${info.day} ${clock}.jpg`;
      const [full, picture, thumb] = await Promise.all([jpeg(c, .93), jpeg(smaller(c, 1600), .86), jpeg(smaller(c, 480), .8)]), tags = b => withExif(b, { ...info, mm: info.mm, text: `${info.place.name || 'A place'}, ${info.day}, ${clock.replace('.', ':')} at the place. Made in First Light from real terrain; not a photograph.` });
      const big = await tags(full), url = smaller(c, 240).toDataURL('image/jpeg', .7); shot = { ...info, focus: cam.seen().focus, pixels: made.small, picture, thumb, name, size: [made.width, made.height], drawings: made.drawings, save: () => savePicture(big, name), preview: url }; c.width = c.height = 0; last = shot;
      $('.ph-last').innerHTML = '<img alt="">'; $('.ph-last img').src = url;
    } catch (x) { console.error('photo', x); app.ui.toast?.('That picture did not come out. Try again.'); }
    finally { busy = false; root.classList.remove('busy'); shutter.disabled = false; root.style.setProperty('--done', 0); app.lock?.(false); app.hold(false); settle = 4; again(); }
    if (!shot) return null; app.emit?.('shot', { ...shot, pixels: undefined, thumb: shot.preview });
    if (app.game?.shot) { try { const r = await app.game.shot(shot); if (r?.next === 'close') close(); return shot; } catch (x) { console.error('game', x); } } review(shot); return shot;
  }
  // Shown when there is no game to do it
  function review(s) {
    const d = document.createElement('div'); d.className = 'ph-review'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Your photo'); d.innerHTML = '<div class="pic"><img alt=""></div><p><span class="ui-name"></span><br><span class="ui-sub"></span></p><div class="go"><button class="ui-go quiet">Take another</button><button class="ui-go">Save picture</button></div>';
    const u = URL.createObjectURL(s.picture); d.querySelector('img').src = u; d.querySelector('.ui-name').textContent = s.place.name || 'Your photo'; d.querySelector('.ui-sub').textContent = `${Math.round(s.mm)} mm, ${fname(s.f)}, ${time(s.shutter)}, ISO ${s.iso}. ${s.size.join(' × ')}`;
    const [more, sv] = d.querySelectorAll('.go button'), out = () => { d.remove(); URL.revokeObjectURL(u); app.lock?.(false); }; more.onclick = out; sv.onclick = async () => { sv.disabled = true; const r = await s.save(); sv.disabled = false; if (r !== 'declined') app.ui.toast?.(SAID[r]); }; app.lock?.(true); document.body.append(d); sv.focus({ preventScroll: true });
  }
  $('.ph-last').onclick = () => { if (last && !busy) review(last); };
  shutter.onclick = () => take(); $('[data-a=close]').onclick = close; $('[data-a=turn]').onclick = () => { S.turned = !S.turned; changed(); place(); };
  $('[data-a=lens]').onclick = () => { const L = [14, 24, 35, 50, 85, 135, 200, 400]; app.lens(L.find(v => v > mm() + .5) || L[0]); changed(); };
  addEventListener('keydown', e => { if (!on || busy || document.querySelector('.ph-review,.ui-result')) return; if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); } else if (e.key === 'Enter' && !e.target.closest?.('button')) { e.preventDefault(); take(); } }, true);
  app.ui.button({ id: 'shoot', label: 'Take a photo', icon: CAMERA, where: 'shutter', onClick: open });
  app.photo = { open, close, take, savePicture, get on() { return on; }, camera: cam, settings: S, set(v) { Object.assign(S, v); if (v.mm) app.lens(v.mm); if (v.point !== undefined) point = v.point; changed(); place(); } };
}
