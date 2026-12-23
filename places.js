// Finding a place: by name, by coordinates, or where you are now. Remembers the last few you went to.
import tzOf from './vendor/tz.js';

export const zoneAt = (lat, lon) => { try { return tzOf(lat, lon); } catch { return 'UTC'; } };

// "38.03, -78.48", "38.03 N 78.48 W" and the like; null if it is not a pair of coordinates
export function readCoords(text) {
  const m = text.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*°?\s*([NS])?[\s,;]+([+-]?\d+(?:\.\d+)?)\s*°?\s*([EW])?$/i); if (!m) return null;
  let lat = +m[1], lon = +m[3]; if (/s/i.test(m[2] || '')) lat = -Math.abs(lat); if (/w/i.test(m[4] || '')) lon = -Math.abs(lon);
  return Math.abs(lat) <= 84 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}
export const coordName = (lat, lon) => `${Math.abs(lat).toFixed(3)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(3)}° ${lon < 0 ? 'W' : 'E'}`;
const place = (lat, lon, name, sub) => ({ id: `${(+lat).toFixed(5)},${(+lon).toFixed(5)}`, lat: +lat, lon: +lon, name, sub });

// Photon suggests as you type and prefers places near where you are; Open-Meteo's list of towns stands in when it is not answering.
// zoom=4 keeps that preference mild: without it "Matterhorn" finds only streets nearby.
// Both are free: answers are kept, and main.js waits for a pause in the typing before asking
const kept = new Map();
// known: the only places there are, for a page that can't ask anyone
export async function search(text, near, signal, known) {
  const at = readCoords(text); if (at) return [place(at.lat, at.lon, coordName(at.lat, at.lon), 'Coordinates')];
  if (known) { const w = text.toLowerCase().split(/\s+/).filter(Boolean), has = p => (p.name + ' ' + (p.sub || '')).toLowerCase(); return known.filter(p => w.every(x => has(p).includes(x))).slice(0, 12).map(p => p.id ? p : { ...p, id: `${p.lat.toFixed(5)},${p.lon.toFixed(5)}` }); }
  const key = text.trim().toLowerCase(), q = encodeURIComponent(text.trim()); if (kept.has(key)) return kept.get(key);
  const join = (...a) => [...new Set(a.filter(Boolean))].join(', '), ways = [
    [`https://photon.komoot.io/api/?limit=8&lang=en&q=${q}${near ? `&lat=${near.lat.toFixed(2)}&lon=${near.lon.toFixed(2)}&zoom=4` : ''}`, j => j.features.map(f => { const o = f.properties, [lon, lat] = f.geometry.coordinates, n = o.name || join([o.housenumber, o.street].filter(Boolean).join(' ')) || text; return place(lat, lon, n, join(o.city !== n && o.city, o.county !== n && !o.city && o.county, o.state !== n && o.state, o.country)); })],
    [`https://geocoding-api.open-meteo.com/v1/search?count=8&language=en&name=${q}`, j => (j.results || []).map(r => place(r.latitude, r.longitude, r.name, join(r.admin1, r.country)))],
  ];
  let err; for (const [url, read] of ways) try {
    const r = await fetch(url, { signal }); if (!r.ok) throw new Error(r.status); const seen = new Set();
    const L = read(await r.json()).filter(p => Math.abs(p.lat) <= 84 && !seen.has(p.name + p.sub) && seen.add(p.name + p.sub)); kept.set(key, L); return L;
  } catch (e) { if (e.name === 'AbortError') throw e; err = e; }
  throw err;
}

export function locate() {
  return new Promise((yes, no) => { if (!navigator.geolocation) return no(new Error('none'));
    navigator.geolocation.getCurrentPosition(p => yes(place(p.coords.latitude, p.coords.longitude, 'Where you are', coordName(p.coords.latitude, p.coords.longitude))), no, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }); });
}

// Can this page load the world's elevation? Pages inside Claude may not, an ordinary website can
let reach; export const canReachWorld = () => reach ??= fetch('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/0/0/0.png').then(r => r.ok, () => false);

const KEY = 'first-light-recent';
export const recent = () => { try { return JSON.parse(localStorage.getItem(KEY)).filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon) && typeof p.name === 'string').slice(0, 6); } catch { return []; } };
export const remember = p => { try { localStorage.setItem(KEY, JSON.stringify([{ id: p.id, lat: p.lat, lon: p.lon, name: p.name, sub: p.sub }, ...recent().filter(x => x.id !== p.id)].slice(0, 6))); } catch {} };
