// Walking and flying. Holds where the eye is, reads keys, the thumb stick and double taps, follows the ground and keeps out of walls.
// Positions are metres from the origin of the loaded land: x east, y up, z south.
const RAD = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), TALL = 1.7, BODY = .7;

export function makeMover({ canvas, stick, look, onMode, blocked, land, aim, calm }) {
  const me = { x: 0, y: 0, z: 0, up: 0, fly: false, speed: 0 }, held = new Set(), v = [0, 0, 0]; let push = [0, 0], walls = null, hop = null, set = false, goal = null;
  const KEYS = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', KeyD: 'r', ArrowLeft: 'tl', ArrowRight: 'tr', Space: 'u', KeyE: 'u', KeyC: 'd', KeyQ: 'd', ShiftLeft: 'run', ShiftRight: 'run' };
  const typing = e => e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.closest?.('.ui-sheet, .ui-float button, #dock');
  addEventListener('keydown', e => { const k = KEYS[e.code]; if (!k || typing(e) || document.body.dataset.view === 'map') return; e.preventDefault(); hop = null; held.add(k); if (k === 'u' && !me.fly && !e.repeat) fly(true); });
  addEventListener('keyup', e => held.delete(KEYS[e.code])); addEventListener('blur', () => { held.clear(); push = [0, 0]; });
  // The thumb stick
  const knob = stick.firstElementChild; let hand = null; const drop = () => { hand = null; push = [0, 0]; knob.style.transform = ''; };
  const drag = e => { const b = stick.getBoundingClientRect(), R = b.width / 2, dx = e.clientX - b.left - R, dy = e.clientY - b.top - R, d = Math.hypot(dx, dy), k = d > R * .8 ? R * .8 / d : 1; push = [dx * k / (R * .8), -dy * k / (R * .8)]; knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; };
  stick.addEventListener('pointerdown', e => { e.preventDefault(); hand = e.pointerId; stick.setPointerCapture(hand); hop = null; drag(e); });
  stick.addEventListener('pointermove', e => { if (e.pointerId === hand) drag(e); }); for (const n of ['pointerup', 'pointercancel']) stick.addEventListener(n, drop);
  function fly(on) { goal = null; if (me.fly === on) return; me.fly = on; hop = null; onMode(on); }

  // What there is to stand on: the land, or a pier or roof within a step of the feet. From the air, whatever is highest
  const floorAt = foot => { const g = land(me.x, me.z), r = walls ? me.fly ? walls.roof(me.x, me.z) : walls.roof(me.x, me.z, foot) : null; return r !== null && r > g ? r : g; };
  function go(dx, dz) {   // in short steps, so that a wall is never jumped over; sliding along whatever is in the way
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .5)), foot = me.y - TALL; if (n > 80 || foot - land(me.x, me.z) > 330) { if (!blocked(me.x + dx, me.z + dz, foot, me.fly)) { me.x += dx; me.z += dz; } return; }
    for (let i = 0; i < n; i++) for (const [x, z] of [[me.x + dx / n, me.z + dz / n], [me.x + dx / n, me.z], [me.x, me.z + dz / n]]) { const [X, Z] = walls ? walls.push(x, z, BODY, foot) : [x, z]; if (blocked(X, Z, foot, me.fly) && !blocked(me.x, me.z, foot, me.fly)) continue; me.x = X; me.z = Z; break; }
  }
  // One frame. Returns whether anything moved
  function step(dt, az, pitch) {
    const s = dt / 1000, f = clamp((held.has('f') ? 1 : 0) - (held.has('b') ? 1 : 0) + push[1], -1, 1), r = clamp((held.has('r') ? 1 : 0) - (held.has('l') ? 1 : 0) + push[0], -1, 1), u = (held.has('u') ? 1 : 0) - (held.has('d') ? 1 : 0), spin = (held.has('tr') ? 1 : 0) - (held.has('tl') ? 1 : 0);
    if (spin) look(spin * s * 70);
    const X0 = me.x, Y0 = me.y, Z0 = me.z, sa = Math.sin(az * RAD), ca = Math.cos(az * RAD);
    if (hop) { hop.t += s / hop.T; const e = hop.t >= 1 ? 1 : 1 - (1 - hop.t) ** 3, k = e - hop.e; hop.e = e; go(hop.dx * k, hop.dz * k); if (hop.t >= 1) hop = null; }
    const high = Math.max(0, me.y - floorAt(me.y - TALL) - TALL), run = held.has('run'), top = me.fly ? clamp(9 + high * .55, 9, 420) * (run ? 3 : 1) : run ? 14 : 4.2;
    const cp = me.fly ? Math.cos(pitch * RAD) : 1, w = [(sa * f * cp + ca * r) * top, me.fly ? (Math.sin(pitch * RAD) * f + u) * top * (u ? .6 : 1) : 0, (-ca * f * cp + sa * r) * top], ease = 1 - Math.exp(-s * (me.fly ? 4 : 9));
    for (let i = 0; i < 3; i++) { v[i] += (w[i] - v[i]) * ease; if (Math.abs(v[i]) < .01 && !w[i]) v[i] = 0; }
    if (v[0] || v[2]) go(v[0] * s, v[2] * s);
    walls?.move?.([me.x, me.y, me.z]); const floor = floorAt(me.y - TALL) + TALL;
    if (u || (f && me.fly)) goal = null;
    if (goal !== null) { const d = floor + goal - me.y; me.y += calm ? d : d * (1 - Math.exp(-s * 2.2)); if (Math.abs(d) < .3) { me.y = floor + goal; if (!goal) fly(false); goal = null; } }
    else if (me.fly) { me.y = Math.min(Math.max(me.y + v[1] * s, floor), 6000); if (me.y === floor && u < 0) fly(false); }
    else { v[1] = 0; const d = floor - me.y; me.y = !set ? floor : me.y + d * (1 - Math.exp(-s * (Math.abs(d) > 4 ? 5 : 12))); if (Math.abs(floor - me.y) < .004) me.y = floor; }
    set = true; me.speed = Math.hypot(...v); return Math.abs(me.x - X0) + Math.abs(me.y - Y0) + Math.abs(me.z - Z0) > 1e-4;
  }
  return { me, v, step, halt() { held.clear(); drop(); hop = goal = null; v.fill(0); me.speed = 0; }, roof: (x, z) => walls?.roof(x, z) ?? null, over: (x, z, foot) => (walls?.roof(x, z, foot) ?? null) !== null, fly, setWalls: w => { walls?.close?.(); walls = w; w?.move?.([me.x, me.y, me.z]); }, get busy() { return !!(hop || goal !== null || held.size || push[0] || push[1] || me.speed > .02); },
    // Glides to a spot on the ground
    to(x, z) { const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz); if (d < .5) return; hop = { dx, dz, t: 0, e: 0, T: calm ? .01 : clamp(.5 + d / 90, .6, 3) }; },
    place(x, z, up = 0) { hop = goal = null; v.fill(0); me.x = x; me.z = z; me.y = land(x, z) + TALL + up; set = true; if (me.fly !== up > 0) { me.fly = up > 0; onMode(me.fly); } },
    shift(dx, dy, dz) { me.x += dx; me.y += dy; me.z += dz; }, climb(h) { if (h) fly(true); goal = h; } };
}
