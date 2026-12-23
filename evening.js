// A made-up sky for every day and place, for when there is no forecast. The same day at the same place always gives the same sky, on
// every device. Amounts and how often each kind comes are a judgement, not climate data.
//   daySky('2026-12-22', lat, lon, elevation) -> { name, haze, clouds: { low, mid, high, fog, seed, wind, tall } | null }
// wind: the way the high cloud is drawn out, in radians. tall: how high low clouds pile up, 0 flat .. 1 towering
const mix = (a, b, t) => a + (b - a) * t;
function dice(text) {
  let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9 | 0; h ^= h >>> 13; return (Math.imul(h, 3266489909) >>> 0) / 4294967296; };
}
// name, how often, then the least and most of low, middle and high cloud, haze, and tall
const KINDS = [
  ['Clear and clean', 8, [0, 0], [0, 0], [.04, .2], [.05, .2], 0],
  ['Fair-weather clouds', 16, [.14, .3], [0, .1], [.05, .4], [.15, .4], .35],
  ['Feathery high clouds', 14, [0, .05], [0, .1], [.42, .64], [.1, .3], .2],
  ['Mackerel sky', 14, [0, .06], [.48, .68], [.1, .4], [.1, .3], .2],
  ['Towering clouds', 9, [.26, .4], [.05, .25], [.2, .5], [.1, .3], 1],
  ['Clouds at every height', 13, [.12, .3], [.25, .5], [.3, .6], [.15, .35], .6],
  ['Breaking clouds', 8, [.45, .62], [.15, .45], [.1, .4], [.15, .35], .4],
  ['Hazy', 7, [0, .12], [0, .12], [.1, .4], [.6, .8], .2],
  ['Overcast', 5, [.78, .92], [.4, .7], [.2, .5], [.25, .5], .1],
  ['Low fog', 6, [0, .04], [.05, .3], [.15, .5], [.15, .35], .2],
];
export function daySky(day, lat, lon, elevation = 0) {
  const r = dice(`${day}/${Math.round(lat * 4)}/${Math.round(lon * 4)}`); r(); r();   // (about 25 km: near neighbours share a sky)
  let n = r() * KINDS.reduce((s, k) => s + k[1], 0), k = KINDS[0]; for (k of KINDS) if ((n -= k[1]) < 0) break;
  const pick = ([a, b]) => mix(a, b, r()), low = pick(k[2]), mid = pick(k[3]), high = pick(k[4]), haze = pick(k[5]), fog = k[0] === 'Low fog' ? pick([.6, 1]) : 0;
  return { name: k[0], haze, clouds: { low, mid, high, fog, fogTop: elevation > 400 ? elevation - 330 : 130, seed: 1 + Math.floor(r() * 9000) / 10, wind: mix(-.9, .9, r()), tall: k[6], light: 1 } };
}
