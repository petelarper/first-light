// First Light: sun position, sun times and light colours. Plain JavaScript, no dependencies.
// Axes: metres, x = east, y = up, z = south. Directions point from the ground toward the sun.

const RAD = Math.PI / 180, DEG = 180 / Math.PI, MIN = 60000;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

// ---------------------------------------------------------------------------------------------
// Where the sun is
// ---------------------------------------------------------------------------------------------

// Bending of light by the air, in degrees, for a true altitude in degrees (Saemundsson)
function refraction(alt) {
  if (alt < -2) return 0;
  const r = 1.02 / Math.tan((alt + 10.3 / (alt + 5.11)) * RAD) / 60;
  return Math.max(0, r) * smooth(-2, -1, alt);
}

export function directionFrom(azimuth, altitude) {
  const a = azimuth * RAD, h = altitude * RAD, c = Math.cos(h);
  return [Math.sin(a) * c, Math.sin(h), -Math.cos(a) * c];
}

// date: a Date. Returns degrees: altitude (as seen, lifted by refraction), trueAltitude, azimuth
// (clockwise from north), and direction, a unit vector toward the sun. Meeus' low-precision series.
export function sunPosition(date, lat, lon) {
  const T = (date.getTime() / 86400000 + 2440587.5 - 2451545) / 36525;
  const L0 = 280.46646 + T * (36000.76983 + T * 0.0003032);
  const M = (357.52911 + T * (35999.05029 - T * 0.0001537)) * RAD;
  const C = (1.914602 - T * (0.004817 + T * 0.000014)) * Math.sin(M)
    + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  const om = (125.04 - 1934.136 * T) * RAD;
  const lam = (L0 + C - 0.00569 - 0.00478 * Math.sin(om)) * RAD;
  const eps = (23.4392911 - T * 0.0130042 + 0.00256 * Math.cos(om)) * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const gmst = 280.46061837 + 360.98564736629 * (T * 36525) + 0.000387933 * T * T;
  const H = (gmst + lon) * RAD - ra, p = lat * RAD;
  const trueAltitude = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H)) * DEG;
  const az = Math.atan2(-Math.sin(H) * Math.cos(dec), Math.cos(p) * Math.sin(dec) - Math.sin(p) * Math.cos(dec) * Math.cos(H)) * DEG;
  const azimuth = (az + 360) % 360, altitude = trueAltitude + refraction(trueAltitude);
  return { altitude, trueAltitude, azimuth, direction: directionFrom(azimuth, altitude) };
}

// ---------------------------------------------------------------------------------------------
// Time zones and the day's events
// ---------------------------------------------------------------------------------------------

const formats = new Map();
function wallClock(date, timeZone) {
  if (!formats.has(timeZone)) formats.set(timeZone, new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
  const o = {};
  for (const p of formats.get(timeZone).formatToParts(date)) o[p.type] = +p.value;
  return o;
}
// The calendar day of a Date in a time zone, as 'YYYY-MM-DD'
export function dayOf(date, timeZone = 'America/New_York') {
  const w = wallClock(date, timeZone);
  return `${w.year}-${String(w.month).padStart(2, '0')}-${String(w.day).padStart(2, '0')}`;
}
// Clock time at the place -> Date. day: 'YYYY-MM-DD'; minutes: minutes after midnight on the clock.
export function dateAt(day, minutes, timeZone = 'America/New_York') {
  const [y, m, d] = day.split('-').map(Number), want = Date.UTC(y, m - 1, d, 0, 0, 0) + minutes * MIN;
  let t = want;
  for (let i = 0; i < 2; i++) {
    const w = wallClock(new Date(t), timeZone);
    t += want - (Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) + (((t % 1000) + 1000) % 1000));
  }
  return new Date(t);
}
// The opposite: minutes after midnight on the clock at the place. Give the day too and a sunset after midnight counts on
// past 1440 (and a sunrise before it is negative) instead of wrapping round
export function minutesOf(date, timeZone = 'America/New_York', day = null) {
  const w = wallClock(date, timeZone), m = w.hour * 60 + w.minute + w.second / 60;
  return day ? m + Math.round((Date.UTC(w.year, w.month - 1, w.day) - Date.parse(day + 'T00:00Z')) / 864e5) * 1440 : m;
}
// A stand-in time zone for a place when its real one is not known: whole hours by longitude, no summer time
export function zoneFor(lon) {
  const h = Math.round((((lon + 180) % 360 + 360) % 360 - 180) / 15);
  return h === 0 ? 'Etc/GMT' : `Etc/GMT${h > 0 ? '-' : '+'}${Math.abs(h)}`;   // (these names count the other way round)
}

// First time f crosses zero in [a, b] going up (rising) or down, or null
function crossing(f, a, b, rising, step = 5 * MIN) {
  let t0 = a, f0 = f(a);
  while (t0 < b) {
    const t1 = Math.min(b, t0 + step), f1 = f(t1);
    if (rising ? f0 < 0 && f1 >= 0 : f0 >= 0 && f1 < 0) {
      let lo = t0, hi = t1;
      while (hi - lo > 500) { const m = (lo + hi) / 2; if ((f(m) >= 0) === rising) hi = m; else lo = m; }
      return new Date((lo + hi) / 2);
    }
    t0 = t1; f0 = f1;
  }
  return null;
}

// Degrees the sun is past (or short of) the meridian of a longitude, -180..180
function hourAngle(t, lon) {
  const s = sunPosition(new Date(t), 0, lon), d = s.direction;   // (on the equator, east is x and up is y)
  return Math.atan2(-d[0], d[1]) * DEG;
}
// Events of one day at the place, as Dates: the morning before that day's solar noon and the evening after it, so a midsummer
// sunset a little past midnight belongs to the evening it ends. Works at any latitude; what does not happen is null.
// Sunrise and sunset: upper edge on a level sea horizon. Golden hour: sun from 4 degrees below to 6 degrees above the
// horizon. Blue hour: 6 to 4 degrees below. Where the sun stays in a band all night (or never climbs out of it), the band
// runs to the sun's lowest (or highest) point. polar: 'up' the sun does not set, 'down' it does not rise, null otherwise.
export function sunTimes(day, lat, lon, timeZone = 'America/New_York') {
  if (day instanceof Date) day = dayOf(day, timeZone);
  const mid = dateAt(day, 720, timeZone).getTime(), alt = t => sunPosition(new Date(t), lat, lon).trueAltitude;
  let noon = mid;
  for (let i = 0; i < 3; i++) noon -= hourAngle(noon, lon) * 4 * MIN;
  const a = noon - 720 * MIN, b = noon + 720 * MIN;
  const up = h => crossing(t => alt(t) - h, a, noon, true), down = h => crossing(t => alt(t) - h, noon, b, false);
  const top = alt(noon), lowAm = alt(a), lowPm = alt(b), N = new Date(noon);
  // The part of the morning or evening the sun spends between two altitudes
  const band = (lo, hi, evening) => {
    const low = evening ? lowPm : lowAm;
    if (top < lo || low > hi) return { start: null, end: null };
    const atLo = low > lo ? new Date(evening ? b : a) : evening ? down(lo) : up(lo), atHi = top < hi ? N : evening ? down(hi) : up(hi);
    return evening ? { start: atHi, end: atLo } : { start: atLo, end: atHi };
  };
  return {
    day, sunrise: up(-0.833), sunset: down(-0.833), solarNoon: N,
    dawn: up(-6), dusk: down(-6), polar: top < -0.833 ? 'down' : Math.min(lowAm, lowPm) > -0.833 ? 'up' : null,
    blueMorning: band(-6, -4, false), goldenMorning: band(-4, 6, false),
    goldenEvening: band(-4, 6, true), blueEvening: band(-6, -4, true),
  };
}

// ---------------------------------------------------------------------------------------------
// The land's own horizon: when the sun really appears and goes at a place with hills round it
// ---------------------------------------------------------------------------------------------

export const CURVE = 1 / (2 * 7320000);   // the land drops by distance squared times this
// A grid: { data, width, height, x0, z0, dx, dz } with x0, z0 the position of the first sample and
// rows running south. Returns the height in metres, curved down with distance, or null outside.
export function heightAt(grids, x, z) {
  if (typeof grids === 'function') return grids(x, z);   // or anything that gives the height with the curve of the earth taken off, null beyond the land
  for (const g of grids) {
    const u = (x - g.x0) / g.dx, v = (z - g.z0) / g.dz;
    if (u < 0 || v < 0 || u > g.width - 1 || v > g.height - 1) continue;
    const i = Math.min(u | 0, g.width - 2), j = Math.min(v | 0, g.height - 2), a = u - i, b = v - j, k = j * g.width + i, d = g.data;
    return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + g.width] * (1 - a) + d[k + g.width + 1] * a) * b - (x * x + z * z) * CURVE;
  }
  return null;
}
// Altitude in degrees of the skyline seen from eye [x, y, z] toward an azimuth. grids: finest first.
export function skylineAltitude(grids, eye, azimuth) {
  const s = Math.sin(azimuth * RAD), c = -Math.cos(azimuth * RAD);
  let best = -Infinity;
  for (let d = 20; ; d += Math.max(8, d * 0.004)) {
    const h = heightAt(grids, eye[0] + s * d, eye[2] + c * d);
    if (h === null) break;
    best = Math.max(best, (h - eye[1]) / d);
  }
  return best === -Infinity ? 0 : Math.atan(best) * DEG;
}
// When the last (or first) of the sun's disc is seen over the skyline from eye
export function visibleSun(day, lat, lon, grids, eye, timeZone = 'America/New_York') {
  if (day instanceof Date) day = dayOf(day, timeZone);
  const cache = new Map();
  const sky = az => {   // the skyline every half degree, joined up
    const k = Math.floor(az * 2), at = n => { if (!cache.has(n)) cache.set(n, skylineAltitude(grids, eye, n / 2)); return cache.get(n); };
    return at(k) + (at(k + 1) - at(k)) * (az * 2 - k);
  };
  const f = t => { const s = sunPosition(new Date(t), lat, lon); return s.trueAltitude < -4 ? -1 : s.altitude + 0.267 - sky(s.azimuth); };
  const noon = sunTimes(day, lat, lon, timeZone).solarNoon.getTime();
  // (search back from noon in the morning, so a notch in the skyline does not count twice)
  // Under a steep slope the sun can be hidden at noon and still be seen earlier or later: then the longest time it stands clear counts
  let mid = noon; if (f(noon) <= 0) { let run = 0, most = 0; for (let t = noon - 720 * MIN; t < noon + 720 * MIN; t += 5 * MIN) { run = f(t) > 0 ? run + 1 : 0; if (run > most) { most = run; mid = t; } } if (!most) return { appears: null, disappears: null, never: true }; }
  const rise = crossing(t => f(2 * mid - t), mid, mid + 720 * MIN, false, MIN), set = crossing(f, mid, mid + 720 * MIN, false, MIN);
  return { appears: rise && new Date(2 * mid - rise.getTime()), disappears: set };
}

// ---------------------------------------------------------------------------------------------
// The air: scattering by air molecules, haze and ozone (after Hillaire 2020), in kilometres
// ---------------------------------------------------------------------------------------------

const R = 6371, TOP = 60, HR = 8, HM = 1.2, SSA = 0.93;
// (taken at 630, 550 and 450 nm, nearer the middle of what a screen's red, green and blue stand for than the usual 680/550/440,
// which turn dusk violet)
const BR = [7.9e-3, 13.558e-3, 30.2e-3], BO = [1.9e-3, 1.75e-3, 0.2e-3], AM = [0.85, 1, 1.27];
const E0 = [1, 0.98, 0.95];                    // sunlight above the air, linear sRGB
const TW = 128, TH = 32, MW = 32, MH = 12;
export const SKY_W = 32, SKY_H = 40;           // the sky table: across, half a turn from the sun; up, horizon to overhead

const distTop = (r, mu) => -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + (R + TOP) * (R + TOP)));
const muHorizon = r => -Math.sqrt(Math.max(0, 1 - (R / r) * (R / r)));

// haze: 0 crystal clear, 0.4 an ordinary day, 1 thick summer haze. altitude: metres above the sea.
function makeAir(haze, altitude) {
  const h0 = Math.max(altitude, 0) / 1000, visibility = 170 * Math.pow(12 / 170, clamp(haze, 0, 1));
  const m550 = Math.max(0.004, 3.912 / visibility - BR[1] * Math.exp(-h0 / HR)), sea = Math.exp(Math.min(h0, 1.2) / HM), BM = AM.map(a => a * m550 * sea);   // (on a high mountain most haze lies below)
  const dens = h => { h = Math.max(h, 0); return [Math.exp(-h / HR), Math.exp(-h / HM), Math.max(0, 1 - Math.abs(h - 25) / 15)]; };

  // How much sunlight gets through to height h with the sun at cosine mu from straight up
  const trans = new Float32Array(TW * TH * 3);
  for (let j = 0; j < TH; j++) {
    const h = TOP * (j / (TH - 1)) ** 2, r = R + h, m0 = muHorizon(r);
    for (let i = 0; i < TW; i++) {
      const mu = m0 + (1 - m0) * (i / (TW - 1)) ** 2, L = distTop(r, mu), N = 48;
      let a = 0, b = 0, c = 0;
      // The densest air is met where the ray is lowest: start there and take short steps near it
      for (let s = 0; s < N; s++) {
        const t0 = L * (s / N) ** 2, t1 = L * ((s + 1) / N) ** 2, t = (t0 + t1) / 2, dt = t1 - t0;
        const low = mu < 0 ? -r * mu : 0;      // distance to the lowest point
        const g = low > 0 ? null : t;
        const q = g === null ? L * (s + 0.5) / N : g, w = g === null ? L / N : dt;
        const D = dens(Math.sqrt(r * r + q * q + 2 * r * q * mu) - R);
        a += D[0] * w; b += D[1] * w; c += D[2] * w;
      }
      for (let k = 0; k < 3; k++) trans[(j * TW + i) * 3 + k] = Math.exp(-(BR[k] * a + BM[k] * b + BO[k] * c));
    }
  }
  const T = (r, mu, out) => {
    const m0 = muHorizon(r), edge = smooth(-0.0055, 0.0055, mu - m0);   // the sun's disc sinking behind the earth
    if (edge <= 0) { out[0] = out[1] = out[2] = 0; return; }
    const x = Math.sqrt(clamp((mu - m0) / (1 - m0), 0, 1)) * (TW - 1), y = Math.sqrt(clamp((r - R) / TOP, 0, 1)) * (TH - 1);
    const i = Math.min(x | 0, TW - 2), j = Math.min(y | 0, TH - 2), u = x - i, v = y - j, p = (j * TW + i) * 3, q = p + TW * 3;
    for (let k = 0; k < 3; k++) out[k] = edge * ((trans[p + k] * (1 - u) + trans[p + 3 + k] * u) * (1 - v) + (trans[q + k] * (1 - u) + trans[q + 3 + k] * u) * v);
  };

  // Light that has bounced more than once, as an even glow at each height and sun angle
  const multi = new Float32Array(MW * MH * 3), S = [0, 0, 0];
  const ND = 48;
  for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) {
    const x = i / (MW - 1) * 2 - 1, ms = x * Math.abs(x), h = Math.max(0.01, TOP * (j / (MH - 1)) ** 2), r = R + h, L2 = [0, 0, 0], F = [0, 0, 0];
    const sx = Math.sqrt(1 - ms * ms);
    for (let d = 0; d < ND; d++) {
      const mu = 1 - 2 * (d + 0.5) / ND, ph = d * 2.39996, st = Math.sqrt(1 - mu * mu), cg = mu * ms + st * Math.cos(ph) * sx;
      const disc = r * r * (mu * mu - 1) + R * R, hit = mu < 0 && disc >= 0, L = hit ? -r * mu - Math.sqrt(disc) : distTop(r, mu), N = 16;
      let tr = [1, 1, 1];
      for (let s = 0; s < N; s++) {
        const t0 = L * (s / N) ** 2, t1 = L * ((s + 1) / N) ** 2, t = (t0 + t1) / 2, dt = t1 - t0;
        const rr = Math.sqrt(r * r + t * t + 2 * r * t * mu), D = dens(rr - R); T(rr, (r * ms + t * cg) / rr, S);
        for (let k = 0; k < 3; k++) {
          const sc = BR[k] * D[0] + SSA * BM[k] * D[1], ex = BR[k] * D[0] + BM[k] * D[1] + BO[k] * D[2] + 1e-9, a = Math.exp(-ex * dt), w = tr[k] * (1 - a) / ex;
          L2[k] += w * sc * S[k] / (4 * Math.PI) / ND; F[k] += w * sc / ND; tr[k] *= a;
        }
      }
      if (hit) { const m = (r * ms + L * cg) / R; T(R + 0.001, m, S); for (let k = 0; k < 3; k++) L2[k] += tr[k] * S[k] * Math.max(m, 0) * 0.12 / Math.PI / ND; }
    }
    for (let k = 0; k < 3; k++) multi[(j * MW + i) * 3 + k] = L2[k] / (1 - Math.min(F[k], 0.95));
  }
  const M = (h, ms, out) => {
    const x = (Math.sign(ms) * Math.sqrt(Math.abs(ms)) + 1) / 2 * (MW - 1), y = Math.sqrt(clamp(h / TOP, 0, 1)) * (MH - 1);
    const i = clamp(x | 0, 0, MW - 2), j = Math.min(y | 0, MH - 2), u = x - i, v = y - j, p = (j * MW + i) * 3, q = p + MW * 3;
    for (let k = 0; k < 3; k++) out[k] = (multi[p + k] * (1 - u) + multi[p + 3 + k] * u) * (1 - v) + (multi[q + k] * (1 - u) + multi[q + 3 + k] * u) * v;
  };
  return { dens, BM, T, M, ground: R + h0, visibility, hazeExt: BM.map(b => b * Math.exp(-h0 / HM) / 1000), airExt: BR.map(b => b * Math.exp(-h0 / HR) / 1000) };
}
// The same air seen from a given height. Ray steps for each elevation row do not depend on the sun, so they are worked out once
function seenFrom(air, eye) {
  const N = 24, r0 = R + Math.max(eye, 0) / 1000, rows = [], { dens, BM } = air;
  for (let j = 0; j < SKY_H; j++) {
    const mu = Math.sin(Math.PI / 2 * (j / (SKY_H - 1)) ** 2), L = distTop(r0, mu), row = [], tr = [1, 1, 1];
    for (let s = 0; s < N; s++) {
      const t0 = L * (s / N) ** 2, t1 = L * ((s + 1) / N) ** 2, t = (t0 + t1) / 2, rr = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * mu), D = dens(rr - R);
      const wr = [], wm = [];
      for (let k = 0; k < 3; k++) {
        const a = BR[k] * D[0], b = BM[k] * D[1], ex = a + b + BO[k] * D[2] + 1e-9, e = Math.exp(-ex * (t1 - t0)), w = tr[k] * (1 - e) / ex;
        wr.push(w * a); wm.push(w * b * SSA); tr[k] *= e;
      }
      row.push({ t, rr, h: rr - R, wr, wm });
    }
    rows.push({ mu, row });
  }
  return { ...air, r0, rows };
}
const airs = new Map(), views = new Map();
function airFor(haze, altitude, eye) {
  const key = Math.round(clamp(haze, 0, 1) * 50) + '/' + Math.round(altitude);
  if (!airs.has(key)) { if (airs.size > 8) airs.delete(airs.keys().next().value); airs.set(key, makeAir(Math.round(clamp(haze, 0, 1) * 50) / 50, altitude)); }
  const seen = key + '/' + eye.toFixed(1);
  if (!views.has(seen)) { if (views.size > 8) views.delete(views.keys().next().value); views.set(seen, seenFrom(airs.get(key), eye)); }
  return views.get(seen);
}

const phaseHG = (c, g) => (1 - g * g) / (4 * Math.PI * Math.pow(1 + g * g - 2 * g * c, 1.5));
// Haze throws light mostly forward: a wide glow and a tight one round the sun (flPhase in light-gl.js is the same)
const phaseHaze = c => 0.75 * phaseHG(c, 0.62) + 0.17 * phaseHG(c, 0.9) + 0.08 * phaseHG(c, -0.2);
const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const NIGHT = [0.9e-6, 1.5e-6, 3.2e-6];        // a little light so that night is dark blue, not black

// A camera's white balance meets a red sun part of the way, and the bright air round a low sun adds its own paler light:
// what the last sun falls on turns amber and rose, not ember red. The brightness stays the same
function warm(c, ms) { const l = lum(c), k = 0.42 * (1 - smooth(0.05, 0.5, ms)); return c.map((v, i) => v + (l * [1.08, 0.98, 0.84][i] - v) * k); }

// Everything about the light for one sun direction. sunDir: from sunPosition().direction.
// haze: 0..1. altitude: the overlook's height above the sea in metres.
// All colours are linear sRGB and already multiplied by exposure, so they go straight to flToneMap.
// clouds: { low, mid, high } cover 0..1, and optionally seed (a number), time (seconds, may be changed later without a new
// lightState), light (0..1, how much of a low sun gets under the clouds from beyond the horizon). None: a clear sky.
// eye: the height of the viewer above the sea, when flying or walking somewhere else than at altitude. Changing altitude or
// haze costs about a fifth of a second, changing only eye or the sun a few thousandths.
export function lightState(sunDir, haze = 0.4, altitude = 975, clouds = null, eye = altitude) {
  const air = airFor(haze, altitude, eye), { r0 } = air, ms = clamp(sunDir[1], -1, 1), sh = Math.sqrt(1 - ms * ms);
  const n = SKY_W * SKY_H, sky = new Float32Array(n * 2 * 4), S = [0, 0, 0], M = [0, 0, 0];
  // The table holds two pictures, one above the other: light scattered by air (with its angle built in, plus all the
  // many-times-scattered light), then light scattered once by haze, which the shader shapes per pixel into the glow
  for (let j = 0; j < SKY_H; j++) {
    const { mu, row } = air.rows[j], st = Math.sqrt(1 - mu * mu);
    for (let i = 0; i < SKY_W; i++) {
      const cg = mu * ms + st * sh * Math.cos(Math.PI * i / (SKY_W - 1)), pr = 3 / (16 * Math.PI) * (1 + cg * cg), o = (j * SKY_W + i) * 4, q = o + n * 4;
      for (const s of row) {
        const m = (r0 * ms + s.t * cg) / s.rr; air.T(s.rr, m, S); air.M(s.h, m, M);
        for (let k = 0; k < 3; k++) { sky[o + k] += E0[k] * (s.wr[k] * (S[k] * pr + M[k]) + s.wm[k] * M[k]); sky[q + k] += E0[k] * s.wm[k] * S[k]; }
      }
      for (let k = 0; k < 3; k++) sky[o + k] += NIGHT[k];
    }
  }
  // Three colours stand in for the whole spectrum, which leaves twilight too violet: overhead and away from the sun,
  // take back some of the red so that it turns the blue the eye sees
  const dusk = 1 - smooth(-0.07, 0.05, ms);
  if (dusk > 0) for (let j = 0; j < SKY_H; j++) for (let i = 0; i < SKY_W; i++) {
    const e = 90 * (j / (SKY_H - 1)) ** 2, w = dusk * Math.max(smooth(1.5, 16, e), 0.7 * smooth(0.3, 0.8, i / (SKY_W - 1))), o = (j * SKY_W + i) * 4;
    for (const q of [o, o + n * 4]) { const r = sky[q], g = sky[q + 1]; sky[q] = r * (1 - 0.36 * w); sky[q + 1] = g * (1 - 0.07 * w); }
  }
  air.T(air.ground, ms, S);
  const sun = S.map((v, k) => v * E0[k]);
  // Fill light on a surface facing up, down, toward the sun's side, away from it, and across
  const up = [0, 0, 0], to = [0, 0, 0], from = [0, 0, 0], side = [0, 0, 0];
  for (let j = 0; j < SKY_H; j++) {
    const e = Math.PI / 2 * (j / (SKY_H - 1)) ** 2, de = Math.PI * (j / (SKY_H - 1)) / (SKY_H - 1), ce = Math.cos(e), se = Math.sin(e);
    for (let i = 0; i < SKY_W; i++) {
      const a = Math.PI * i / (SKY_W - 1), w = 2 * de * ce * Math.PI / (SKY_W - 1) * (i === 0 || i === SKY_W - 1 ? 0.5 : 1), ca = Math.cos(a), o = (j * SKY_W + i) * 4, q = o + n * 4;
      const p = phaseHaze(se * ms + ce * sh * ca);
      for (let k = 0; k < 3; k++) {
        const L = (sky[o + k] + sky[q + k] * p) * w;
        up[k] += L * se; to[k] += L * ce * Math.max(ca, 0); from[k] += L * ce * Math.max(-ca, 0); side[k] += L * ce * Math.sin(a) / 2;
      }
    }
  }
  const ALB = [0.07, 0.085, 0.045], down = up.map((v, k) => (v + sun[k] * Math.max(ms, 0)) * ALB[k]);
  for (const c of [to, from, side]) for (let k = 0; k < 3; k++) c[k] += down[k] * 0.5;
  // Like a camera on auto that still lets evening look like evening
  const level = lum(up) + lum(sun) * (0.12 + 0.88 * Math.max(ms, 0)) * 0.8;
  let exposure = 2.9 / Math.pow(level + 2e-5, 0.76) * (1 - 0.54 * (1 - smooth(-0.05, 0.24, ms))) * (1 - 0.2 * (1 - smooth(-0.1, 0, ms)));
  const cloud = clouds && Math.max(clouds.low || 0, clouds.mid || 0, clouds.high || 0) > 0.01 ? cloudLight(air, clouds, sunDir, exposure, sun) : null;
  if (cloud) { exposure *= cloud.brighter; for (const c of [up, to, from, side, down]) { const l = lum(c); for (let k = 0; k < 3; k++) c[k] = (c[k] + (l * [0.96, 1, 1.07][k] - c[k]) * cloud.grey) * cloud.fill; } }
  const X = c => c.map(v => v * exposure);
  for (let i = 0; i < sky.length; i++) sky[i] = (i & 3) === 3 ? 1 : sky[i] * exposure;
  const altitudeDeg = Math.asin(ms) * DEG;
  return {
    sunDir: [...sunDir], altitude: altitudeDeg, above: altitude, exposure, visibility: air.visibility,
    sunColor: X(warm(sun, ms)), skyColor: X(up).map(v => v / Math.PI), fill: { up: X(up), down: X(down), toward: X(to), away: X(from), side: X(side) },
    hazeColor: horizonColor(sky, ms, 0), hazeColorAway: horizonColor(sky, ms, 1),
    hazeExt: air.hazeExt, airExt: air.airExt, hazeHeight: HM * 1000, sky, skyWidth: SKY_W, skyHeight: SKY_H * 2, cloud, clouds: cloud ? clouds : null,
  };
}
// Heights of the three cloud layers over the place, in metres (light-gl.js draws them there)
export const CLOUD_HEIGHTS = [1400, 4200, 9000];
function cloudLight(air, c, sunDir, exposure, sun) {
  const cover = [c.low, c.mid, c.high].map(v => clamp(v || 0, 0, 1)), light = clamp(c.light ?? 1, 0, 1), ms = sunDir[1], sh = Math.sqrt(1 - ms * ms), T = [0, 0, 0];
  const through = (1 - 0.92 * cover[0]) * (1 - 0.75 * cover[1]) * (1 - 0.3 * cover[2]), heavy = 1 - (1 - cover[0]) * (1 - 0.8 * cover[1]) * (1 - 0.25 * cover[2]);
  const brighter = 1 + 0.45 * heavy;
  // Sunlight on each layer 220 km short of, over and beyond the place: high clouds, and those toward the sun, keep it longest
  const colors = [], above = [(1 - 0.8 * cover[1]) * (1 - 0.3 * cover[2]), 1 - 0.3 * cover[2], 1].map(v => v + (1 - v) * (1 - smooth(0, 0.15, ms)));   // (a low sun comes in under the higher ones)
  CLOUD_HEIGHTS.forEach((h, i) => { for (const away of [-2, 0, 2]) {
    air.T(air.ground + h / 1000, ms * Math.cos(away * RAD) - sh * Math.sin(away * RAD), T);
    const low = 1 - (1 - light) * (1 - smooth(0.05, 0.25, ms));
    for (let k = 0; k < 3; k++) colors.push(T[k] * E0[k] * exposure * brighter * low * above[i]);
  } });
  return { cover, colors, through, brighter, grey: 0.6 * heavy, fill: 1 - 0.3 * cover[0] * cover[0] };
}
function horizonColor(sky, ms, away) {
  const o = (2 * SKY_W + (away ? SKY_W - 1 : 2)) * 4, q = o + SKY_W * SKY_H * 4, p = phaseHaze(Math.sqrt(1 - ms * ms) * (away ? -1 : 0.98));
  return [0, 1, 2].map(k => sky[o + k] + sky[q + k] * p);
}

// Everything at once, for a moment at a place
export function lightAt(date, lat, lon, haze, altitude, clouds, eye) {
  const sun = sunPosition(date, lat, lon);
  return { ...lightState(sun.direction, haze, altitude, clouds, eye), sun };
}
