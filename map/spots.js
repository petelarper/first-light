// How good a spot is for one sunset, from its skyline (see profile in horizon.js)
import { lostAt } from './horizon.js';

// The sun's last two hours at a place: [{ alt, az, min }], high to low, min = minutes before sunset. null where the sun does not set that day.
export function sunPath(sun, day, lat, lon, zone) {
  const t = sun.sunTimes(day, lat, lon, zone), set = t && t.sunset; if (!set) return null;
  const p = [120, 80, 50, 30, 18, 8, 0].map(min => { const s = sun.sunPosition(new Date(set - min * 6e4), lat, lon); return { alt: s.altitude, az: s.azimuth, min }; });
  p.set = set; return p;
}
// Minutes of sun lost to the hills, given the altitude at which the sun goes
export function minutesLost(path, alt) {
  const end = path[path.length - 1]; if (alt <= end.alt) return 0;
  for (let i = path.length - 2; i >= 0; i--) if (path[i].alt >= alt) { const a = path[i + 1], b = path[i]; return a.min + (b.min - a.min) * (alt - a.alt) / (b.alt - a.alt); }
  return path[0].min;
}
const KIND = { view: 'Overlook', tower: 'Fire tower', peak: 'Summit', park: 'Park', beach: 'Beach', pier: 'Pier', winery: 'Winery or brewery' };
const miles = m => { const v = m / 1609.34; return v < .1 ? Math.round(m * 3.28 / 50) * 50 + ' ft' : v.toFixed(v < 10 ? 1 : 0) + ' mi'; };
// The small line under a spot's name: what it is and where
export function about(s) {
  if (s.kind === 'goal') return 'Where today\u2019s challenge is';
  if (s.kind === 'pin') return s.sub || 'Check that you can get there';
  const road = (s.kind === 'view' || s.kind === 'peak') && s.by === 'road' && /Parkway|Skyline Drive|Highway|Road$/.test(s.way || '') && !s.name.includes(s.way) && s.way;
  return KIND[s.kind] + (road ? ' on ' + road : s.in && !s.name.includes(s.in) ? (/(Parkway|Trail|Drive)$/.test(s.in) ? ' on ' : ' in ') + s.in : '');
}
export const access = s => s.by === 'walk' ? `About ${miles(s.walk)} on foot from the nearest road` : s.by === 'road' ? 'Beside a public road' : '';
const NAMES = { N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5, S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5 };
const bearing = s => { s = s.trim().toUpperCase(); return s in NAMES ? NAMES[s] : s !== '' && isFinite(s) ? +s : null; };
// Does a mapped viewpoint's direction tag ("235", "SW-SE", "250-340") take in the bearing? Unknown counts as yes.
export function faces(dir, az) {
  if (!dir) return true;
  return dir.split(';').some(p => {
    const [a, b] = p.split('-').map(bearing); if (a == null) return true;
    if (b == null) return Math.abs(((az - a + 540) % 360) - 180) <= 65;
    return (az - a + 380) % 360 <= (b - a + 360) % 360 + 40;   // 20 degrees of grace on each side
  });
}
export function rate(spot, path) {
  const end = path[path.length - 1], az = end.az; if (!faces(spot.dir, az)) return null;
  const sky = b => { const u = ((b % 360) + 360) % 360 / 5, i = u | 0; return (spot.sky[i % 72] + (spot.sky[(i + 1) % 72] - spot.sky[i % 72]) * (u - i)) / 10; };
  const lost = minutesLost(path, lostAt(path, p => sky(p.az))), near = [], clear = [], wide = [];
  for (let d = -40; d <= 40; d += 5) { const i = Math.round((az + d + 360) / 5) % 72; wide.push(spot.sky[i] <= 15 ? 1 : 0); if (Math.abs(d) <= 20) near.push(spot.far[i]); if (Math.abs(d) <= 15) clear.push(spot.clear[i]); }
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length, depth = near.sort((a, b) => a - b)[near.length >> 1];
  const open = mean(clear) >= .5, mapped = spot.kind === 'view' || spot.kind === 'tower';
  const reach = spot.by === 'road' ? 1 : spot.by === 'walk' ? Math.max(.1, 1 - spot.walk / 5000) : .5;
  let score = 40 * Math.max(0, 1 - lost / 18) + 15 * mean(wide) + 25 * Math.min(1, Math.max(0, Math.log(depth) / Math.log(35))) + 15 * reach + (mapped ? 5 : 0) + (spot.known ? 6 : 0) - (spot.unnamed ? 25 : 0);
  if (!open) score *= mapped ? .75 : .45;
  const mid = Math.round((az + 360) / 5) % 72;
  return { sea: !!spot.sea && spot.sea[mid] === 1, score: Math.round(score), lost: Math.round(lost), gone: new Date(path.set - lost * 6e4), az, depth, open };
}
