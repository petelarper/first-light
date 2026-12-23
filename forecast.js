// First Light: cloud forecast and an estimate of how good each sunrise and sunset will be. Needs light.js. No key.
// Weather data by Open-Meteo.com (CC BY 4.0), free for non-commercial use: show FORECAST_CREDIT wherever a score or cloud
// from here is shown.

import { sunPosition, sunTimes, dayOf, zoneFor } from './light.js';

export const FORECAST_CREDIT = { text: 'Weather data by Open-Meteo.com', url: 'https://open-meteo.com/' };

const RAD = Math.PI / 180, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

// The light of a low sun crosses a lot of country before it reaches the clouds overhead, so look that way too (km)
const PATH = [60, 150, 280, 430];
export function pointToward(lat, lon, azimuth, km) {
  const d = km / 6371, a = azimuth * RAD, p = lat * RAD, q = Math.asin(clamp(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(a), -1, 1));
  const l = lon * RAD + Math.atan2(Math.sin(a) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(q));
  return [q / RAD, ((l / RAD + 540) % 360) - 180];
}

// ---------------------------------------------------------------------------------------------
// The score. Pure, so it can be tested and used with weather from anywhere
// ---------------------------------------------------------------------------------------------

export function labelFor(score) { return score >= 75 ? 'Great' : score >= 55 ? 'Good' : score >= 35 ? 'Fair' : 'Poor'; }

// here: { low, mid, high (0..1), humidity (0..1), haze (0..1), rain (mm in the hour) }. path: { low, mid } at 60, 150, 280 and
// 430 km toward the sun (a ray that lights high cloud overhead at sunset skims the ground some 300 km away). Colour needs something to paint (middle and high cloud), light getting under it from
// beyond the horizon, and a view not shut in by low cloud. Weights are judgement, not fitted to photographs.
export function scoreSky(here, path) {
  const some = c => smooth(0.04, 0.4, c) * (1 - 0.55 * smooth(0.75, 1, c));
  const canvas = 1 - (1 - some(here.high)) * (1 - 0.9 * some(here.mid));
  const P = path.length ? path : [here, here, here, here], w = [0.3, 0.3, 0.25, 0.15], W = P.reduce((a, _, i) => a + w[i], 0);
  // Near cloud blocks if it is low; far off, where the ray that will reach the sky here is still climbing, middle cloud does too
  const blocked = P.reduce((s, p, i) => s + w[i] / W * (1 - (1 - 0.95 * p.low) * (1 - [0.2, 0.4, 0.6, 0.5][i] * smooth(0.4, 1, p.mid))), 0);
  const light = 1 - smooth(0.15, 0.95, blocked), view = 1 - 0.95 * smooth(0.3, 0.95, here.low);
  const air = 1 - 0.18 * smooth(0.7, 1, here.humidity ?? 0.6) - 0.3 * smooth(0.45, 1, here.haze ?? 0.3), wet = 1 - 0.5 * smooth(0.1, 1.5, here.rain || 0);
  const score = Math.round(clamp((40 + 54 * canvas) * (0.12 + 0.88 * light) * view * air * wet, 0, 100));
  let why;
  if (view < 0.45) why = 'Low cloud overhead is likely to hide the sky.';
  else if (light < 0.4) why = canvas > 0.4 ? 'There are clouds to color, but cloud toward the sun is likely to block the light.' : 'Cloud toward the sun is likely to block the light.';
  else if (wet < 0.75) why = 'Rain is likely around that time.';
  else if (Math.max(here.high, here.mid) > 0.88) why = 'A nearly solid sheet of cloud, so color is hit or miss.';
  else if (canvas > 0.6) why = (here.high >= here.mid ? 'High cloud to catch the color' : 'Mid-level cloud to catch the color') + (light > 0.8 ? ', with a clear path for the light.' : ', though some cloud is in the way.');
  else if (canvas > 0.25) why = 'A few clouds to catch some color.';
  else why = here.low > 0.25 ? 'Some low cloud, and little higher up to catch the color.' : 'Mostly clear: a clean glow, with few clouds to color.';
  if (air < 0.8 && score >= 35) why = why.replace(/\.$/, '') + '. Haze may mute it.';
  return { score, label: labelFor(score), why, canvas, light };
}

// Haze 0..1 for lightState, from the haze column over the place if known, else guessed from humidity; fog shows in visibility
export function hazeFrom({ aerosol, humidity, visibility, elevation = 0 }) {
  const from = v => clamp(Math.log(v / 170) / Math.log(12 / 170));
  let h = aerosol != null ? from(3.912 / (aerosol / (1.2 * Math.exp(clamp(elevation / 1200))) + 0.0136 * Math.exp(-elevation / 8000))) : 0.22 + 0.3 * smooth(0.55, 1, humidity ?? 0.6);
  if (visibility != null && visibility < 12000) h = Math.max(h, from(Math.max(visibility / 1000, 8)));
  return Math.round(h * 50) / 50;
}

// ---------------------------------------------------------------------------------------------
// Getting the weather
// ---------------------------------------------------------------------------------------------

const cache = new Map(), KEEP = 30 * 60000;
async function getJson(url, signal) {
  const r = await fetch(url, { signal }); let j = null;
  try { j = await r.json(); } catch { /* not JSON: reported below */ }
  if (!r.ok || !j || j.error) throw new Error('Forecast unavailable: ' + (j?.reason || 'status ' + r.status));
  return j;
}

// Resolves { timeZone, days: [{ day, sunrise, sunset }], hours: [...], at(date), credit }.
//   sunrise, sunset: { score, label, why, confidence, time }; score is null when the sun does not rise or set, or past the forecast.
//   hours: { time (Date), low, mid, high, visibility (m or null), haze }, all cloud 0..1.
//   at(date): the same between hours, plus clouds ready for lightState, or null outside the forecast.
// Rejects when the service cannot be reached: carry on with a clear sky.
export async function getForecast(lat, lon, { signal, days = 7, getJson: get = getJson } = {}) {
  const key = lat.toFixed(2) + ',' + lon.toFixed(2) + ',' + days, old = cache.get(key);
  if (old && Date.now() - old.time < KEEP) return old.value;
  // Which way the sun rises and sets this week (it swings only a few degrees)
  const now = new Date(Date.now() + 3 * 864e5), guess = zoneFor(lon), t = sunTimes(dayOf(now, guess), lat, lon, guess), dir = d => d ? sunPosition(d, lat, lon).azimuth : null;
  const places = [[lat, lon]], first = {};
  for (const [name, az] of [['sunset', dir(t.sunset)], ['sunrise', dir(t.sunrise)]]) if (az != null) { first[name] = places.length; for (const km of PATH) places.push(pointToward(lat, lon, az, km)); }
  const at = i => places.map(p => p[i].toFixed(3)).join(',');
  const base = '&timezone=auto&timeformat=unixtime';
  const [w, air] = await Promise.all([
    get(`https://api.open-meteo.com/v1/forecast?latitude=${at(0)}&longitude=${at(1)}&hourly=cloud_cover_low,cloud_cover_mid,cloud_cover_high,relative_humidity_2m,visibility,precipitation&forecast_days=${days}${base}`, signal),
    get(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&hourly=aerosol_optical_depth&forecast_days=${Math.min(days, 5)}${base}`, signal).catch(e => { if (signal?.aborted) throw e; return null; }),
  ]);
  const value = readForecast(lat, lon, Array.isArray(w) ? w : [w], air, first);
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  cache.set(key, { time: Date.now(), value });
  return value;
}

export function readForecast(lat, lon, all, air, first) {
  const H = all[0]?.hourly; if (!H?.time?.length) throw new Error('Forecast unavailable: empty answer');
  let timeZone = all[0].timezone || zoneFor(lon); try { new Intl.DateTimeFormat('en', { timeZone }); } catch { timeZone = zoneFor(lon); }
  const T = H.time, aod = new Map((air?.hourly?.time || []).map((x, i) => [x, air.hourly.aerosol_optical_depth?.[i]]));
  const num = v => typeof v === 'number' && isFinite(v) ? v : null, part = v => num(v) == null ? null : clamp(v / 100);
  const row = (h, i) => ({ low: part(h.cloud_cover_low?.[i]), mid: part(h.cloud_cover_mid?.[i]), high: part(h.cloud_cover_high?.[i]) });
  const hours = T.map((x, i) => {
    const humidity = part(H.relative_humidity_2m?.[i]), visibility = num(H.visibility?.[i]);
    return { time: new Date(x * 1000), ...row(H, i), humidity, visibility, rain: num(H.precipitation?.[i]) || 0, haze: hazeFrom({ aerosol: num(aod.get(x)), humidity, visibility, elevation: num(all[0].elevation) || 0 }) };
  });
  // Each place's hours start at its own midnight, so look them up by time
  const between = (times, list, date) => {
    const x = date.getTime() / 1000, u = (x - times[0]) / 3600; if (!(u >= 0) || x > times[times.length - 1]) return null;
    const i = Math.min(Math.floor(u), list.length - 1), a = list[i], b = list[Math.min(i + 1, list.length - 1)], f = u - i, o = {};
    for (const k of ['low', 'mid', 'high']) if (a[k] == null || b[k] == null) return null;
    for (const k of Object.keys(a)) if (k !== 'time') o[k] = a[k] == null || b[k] == null ? a[k] ?? b[k] : a[k] + (b[k] - a[k]) * f;
    return o;
  };
  const local = date => between(T, hours, date);
  const around = all.map(p => ({ times: p.hourly?.time || [], list: (p.hourly?.time || []).map((_, i) => row(p.hourly, i)) }));
  const path = (name, date) => first[name] == null ? [] : PATH.map((_, i) => { const p = around[first[name] + i]; return p && between(p.times, p.list, date); }).filter(Boolean);
  const today = T[0] * 1000, names = [...new Set(hours.map(h => dayOf(h.time, timeZone)))], days = names.map(day => {
    const s = sunTimes(day, lat, lon, timeZone), one = name => {
      const time = s[name]; if (!time) return { score: null, label: name === 'sunset' ? 'No sunset' : 'No sunrise', why: s.polar === 'down' ? 'The sun stays below the horizon all day.' : 'The sun stays up all day.', time: null };
      const here = local(time); if (!here) return { score: null, label: 'No forecast', why: 'There is no cloud forecast for this time.', time };
      const { score, label, why } = scoreSky(here, path(name, time)), ahead = (time - Date.now()) / 864e5;
      return { score, label, why, time, confidence: ahead < 1.5 ? 'fair' : ahead < 4 ? 'low' : 'very low' };
    };
    return { day, sunrise: one('sunrise'), sunset: one('sunset') };
  });
  return {
    timeZone, days, hours, credit: FORECAST_CREDIT,
    at(date) {
      const h = local(date); if (!h) return null;
      const name = sunPosition(date, lat, lon).azimuth > 180 ? 'sunset' : 'sunrise', p = path(name, date);
      return { ...h, clouds: { low: h.low, mid: h.mid, high: h.high, light: p.length === PATH.length ? 0.1 + 0.9 * scoreSky(h, p).light : 1, seed: Math.floor(today / 864e5) % 97 + Math.round((lat + lon) * 10) % 13, time: (date.getTime() - today) / 1000 } };
    },
  };
}
