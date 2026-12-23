// How smoothly First Light runs on this device: a small readout, and a ten second test that turns the view once round.
//   const meter = makeMeter({ scene, look, quality, state });
//     scene     from makeScene. look(az, pitch) turns the view at once. quality: QUALITY from city-layer.js
//     state()   -> { az, pitch, scale, moving, busy }   scale: share of full sharpness now, moving: is a walk, a flight or a turn going on,
//               busy: true while a test makes no sense (the map is open, the land is loading)
//   meter.drew(t)     once for every frame that drew the land, with the time requestAnimationFrame gave
//   meter.rested()    once for every frame that drew nothing: the pause after it says nothing about speed
//   meter.show(on)    the readout, remembered on this device. meter.on says whether it shows
//   await meter.test() -> { fps, median, slow, sharp, triangles, quality, width, height, text } or null if it was stopped by a touch
// Nothing is sent anywhere. Colours and type come from ui.css.
const KEY = 'first-light-speed', KIND = ['light', 'phone', 'computer'];
const at = (L, q) => { const S = L.slice().sort((a, b) => a - b); return S.length ? S[Math.min(S.length - 1, Math.floor(S.length * q))] : 0; };

export function makeMeter({ scene, look, quality, state }) {
  let on = false, last = 0, gaps = [], told = 0, box = null, run = null; try { on = localStorage.getItem(KEY) === '1'; } catch {}
  const canvas = scene.gl.canvas, triangles = () => (scene.city.stats.tris || 0) + (scene.triangles || 0);
  function panel() {
    if (box) return box; box = document.createElement('output'); box.id = 'speed'; box.setAttribute('aria-live', 'off'); box.style.cssText = 'position:fixed;z-index:5;left:calc(12px + env(safe-area-inset-left));top:calc(112px + env(safe-area-inset-top));padding:6px 10px;border-radius:8px;background:rgba(32,21,13,.82);color:#fff1da;font:600 13px/1.35 "National Park",system-ui,sans-serif;font-variant-numeric:tabular-nums;white-space:pre;pointer-events:none';
    document.body.append(box); return box;
  }
  function write() {
    if (!on) { if (box) box.hidden = true; return; } const p = panel(); p.hidden = false; const m = gaps.reduce((a, b) => a + b, 0) / (gaps.length || 1);
    p.textContent = gaps.length < 5 ? 'Move to measure' : `${Math.round(1000 / m)} frames a second\nslowest ${Math.round(Math.max(...gaps))} ms, ${Math.round(state().scale * 100)}% sharp`;
  }
  function drew(t) {
    const gap = t - last; last = t; if (run) return run(t, gap);
    if (gap > 0 && gap < 1000 && state().moving) { gaps.push(gap); if (gaps.length > 60) gaps.shift(); }
    if (on && t - told > 500) { told = t; write(); }
  }
  const rested = () => { last = 0; };
  function show(v) { on = !!v; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch {} gaps = []; write(); }
  // Turns once round in ten seconds. The first second is left out, while sharpness settles
  function test() {
    if (run || state().busy) return Promise.resolve(null);
    return new Promise(done => {
      const { az, pitch } = state(), L = [], sharp = [], tris = []; let t0 = 0;
      const end = whole => { run = null; removeEventListener('pointerdown', stop, true); removeEventListener('keydown', stop, true); clearTimeout(guard); look(az, pitch); if (!whole || L.length < 5) return done(null);
        const mean = L.reduce((a, b) => a + b, 0) / L.length, r = { fps: Math.round(1000 / mean), median: Math.round(at(L, .5)), slow: Math.round(at(L, .95)), sharp: Math.round(sharp.reduce((a, b) => a + b, 0) / sharp.length * 100), triangles: Math.round(at(tris, .5)), quality, width: canvas.width, height: canvas.height };
        r.text = `${r.fps} frames a second on average, ${r.slow} ms for the slowest twentieth, ${r.sharp}% sharp, ${r.triangles.toLocaleString('en-US')} triangles, ${KIND[quality]} detail, ${r.width} x ${r.height}`; done(r); };
      const stop = () => end(false), guard = setTimeout(stop, 30000);
      addEventListener('pointerdown', stop, true); addEventListener('keydown', stop, true);
      run = (t, gap) => { t0 ||= t; const s = (t - t0) / 1000; if (s >= 10) return end(true); if (s > 1 && gap > 0) { L.push(gap); sharp.push(state().scale); tris.push(triangles()); } look(az + s * 36, pitch); };
      look(az + .01, pitch);   // sets the first frame going
    });
  }
  write(); return { drew, rested, show, test, get on() { return on; }, get testing() { return !!run; } };
}
