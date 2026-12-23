// Adds up progress. Everything (points, levels, badges, finds) follows from the list of shots alone, so two devices agree as soon as they hold the
// same shots, in whatever order these arrived. A shot, once taken, never changes what it was worth.
// A shot's record: { i id, t taken (ms), d the day it was played, la, lo, as, hi, az, pi, mm, day, m minutes, p place name, r region, v viewpoint name or 0,
//   sc [all, light, timing, framing], al the sun's altitude, am, su subjects, mo moments, li subjects the sun was lined up with, ch challenges and steps done, sky, pic, th }
import { ASSIGNMENTS, BADGES, levelAt } from './content.js';

export const POINTS = { subject: 50, moment: 40, spot: 30, daily: 80, sweep: 100, step: 40, assignment: 200, badge: 30, base: 5 };
// The same view again: within about 300 m, the same way (an eighth of the circle) and the same half of the day
export const viewKey = s => `${Math.round(s.la / .003)},${Math.round(s.lo / .0037)},${Math.round(s.az / 45) % 8},${s.am ? 1 : 0}`;
export const spotKey = s => `${Math.round(s.la / .002)},${Math.round(s.lo / .0025)}`;

export function tally(shots) {
  const p = { shots: 0, xp: 0, best: null, subjects: new Map(), moments: new Map(), visited: new Map(), regions: new Set(), done: new Map(), days: new Set(), spots: new Set(), badges: new Map(), dailies: 0, sweeps: 0, finished: 0, dawns: 0, dusks: 0, lined: 0, gains: new Map(), count: {}, scores: [] };
  const views = new Map(), behind = new Set(), daily = {}; p.moment = id => p.count[id] || 0; p.over = n => p.scores.reduce((a, s) => a + (s >= n), 0);
  p.subjectsIn = r => { let n = 0; for (const s of p.subjects.values()) if (s.region === r) n++; return n; };
  for (const s of [...shots].sort((a, b) => a.t - b.t || (a.i < b.i ? -1 : 1))) {
    const got = [], add = (kind, id, n) => { p.xp += n; got.push({ kind, id, n }); }, all = s.sc[0], k = viewKey(s), old = views.get(k);
    p.shots++; p.scores.push(all); p.days.add(s.d); p.spots.add(spotKey(s)); if (s.r) p.regions.add(s.r);
    if (old === undefined) { views.set(k, all); add('shot', '', all); } else { views.set(k, Math.max(old, all)); add(all > old ? 'better' : 'again', '', Math.max(POINTS.base, all - old)); }
    if (!p.best || all > p.best.sc[0]) p.best = s;
    if (all >= 65 && s.al < 12) s.am ? p.dawns++ : p.dusks++;
    for (const id of s.su || []) { const q = p.subjects.get(id); if (!q) { p.subjects.set(id, { best: s, n: 1, region: s.sr?.[id] || s.r }); add('subject', id, POINTS.subject); } else { q.n++; if (all > q.best.sc[0]) q.best = s; } }
    for (const id of s.mo || []) { p.count[id] = (p.count[id] || 0) + 1; const q = p.moments.get(id); if (!q) { p.moments.set(id, { best: s }); add('moment', id, POINTS.moment); } else if (all > q.best.sc[0]) q.best = s; }
    for (const id of s.li || []) behind.add(id); p.lined = behind.size;
    if (s.v) { const v = p.visited.get(s.v); if (!v) { p.visited.set(s.v, { name: s.v, lat: s.la, lon: s.lo, at: s.t }); add('spot', s.v, POINTS.spot); } }
    for (const id of s.ch || []) { if (p.done.has(id)) continue; p.done.set(id, s);
      if (/^\d{4}-/.test(id)) { p.dailies++; add('daily', id, POINTS.daily); const d = id.slice(0, 10); daily[d] = (daily[d] || 0) + 1; if (daily[d] === 3) { p.sweeps++; add('sweep', d, POINTS.sweep); } }
      else { const A = ASSIGNMENTS.find(a => id.startsWith(a.id + '.')); if (!A) continue; add('step', id, POINTS.step); if (A.steps.every(q => p.done.has(`${A.id}.${q.id}`))) { p.finished++; add('assignment', A.id, POINTS.assignment); } } }
    for (const b of BADGES) if (!p.badges.has(b.id) && b.count(p) >= b.goal) { p.badges.set(b.id, s); add('badge', b.id, POINTS.badge); }
    p.gains.set(s.i, got);
  }
  p.level = levelAt(p.xp); return p;
}
// Days in a row up to today (or up to yesterday, while today is still open)
export function run(days, today) { const back = d => new Date(Date.parse(d + 'T00:00Z') - 864e5).toISOString().slice(0, 10); let d = days.has(today) ? today : back(today), n = 0; while (days.has(d)) { n++; d = back(d); } return n; }
