// Trees, bushes, grass and boulders round the viewer, wherever the city doesn't grow its own. All of it is made here, no pictures.
// Drawn by city-layer.js as leaf tiles. Where things stand depends on the place alone, so they are the same on every visit.
//
//   look(SURFACE, LEAF) once, then  const p = open(T, { quality, views, onSwap });  p.move(eye) every frame;  p.close()
//   T        the land: ground(x, z), W (openWorld with fine: true), lat, elevation, med
//   views    [[x, z]]: viewpoints whose view must stay open
//   woodOf(quality)  metres round the eye within which the land leaves out its made-up woods, because these trees stand there
//   seasonOf(lat, metres above the sea, day of the year, med)    for the uniform uSeason in LEAF: leaves on the trees, autumn, spring, green grass, all 0 to 1
const step01 = (a, b, v) => { v = v < a ? 0 : v > b ? 1 : (v - a) / (b - a); return v * v * (3 - 2 * v); };
export function seasonOf(lat, alt, doy, med = 0) { // the same year as in land-gl.js
  const hi = Math.max(0, Math.min(1, alt / 1100)), tropic = 1 - step01(24, 32, lat), mix = (a, b, t) => a + (b - a) * t;
  const leaf = mix(step01(104 + 16 * hi, 132 + 14 * hi, doy) * (1 - step01(300 - 12 * hi, 318 - 10 * hi, doy)), 1, tropic), fall = step01(272 - 8 * hi, 292 - 8 * hi, doy) * (1 - tropic), fresh = (1 - step01(125, 165, doy)) * (1 - tropic);
  const grow = mix(mix(.26 + .74 * step01(85, 125, doy) * (1 - step01(295, 335, doy)), 1, tropic), doy > 200 ? step01(325, 395, doy) : step01(325, 395, doy + 365) * (1 - step01(105, 150, doy)), med); /* pasture keeps some green all winter */ return [leaf, fall, fresh, grow];
}
// floor(uv.x/2)*2 says what a face is, and the middle half of that step runs across it (so that no rounding at an edge reads as another kind): 0 a spray of leaves that fall, 2 one that stays green, 4 a branch of needles, 6 bark, 8 a blade of grass, 10 a tuft seen from further off, 12 stone, 14 dry scrub, 16 tall dead stalks with feathery heads
export const LEAF = `
uniform vec4 uSeason;
float plH(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
float plN(vec2 p){ vec2 i = floor(p), f = p - i; f = f*f*(3. - 2.*f); return mix(mix(plH(i), plH(i + vec2(1., 0.)), f.x), mix(plH(i + vec2(0., 1.)), plH(i + 1.), f.x), f.y); }
// How far inside a leaf, and which: leaves of a loose grid, each turned its own way
vec2 plLeaf(vec2 p, float s){ vec2 i = floor(p), f = p - i - .5; float h = plH(i + s), a = h*6.283, c = cos(a), d = sin(a); f += (vec2(plH(i + s + 7.), h) - .5)*.4; f = vec2(c*f.x - d*f.y, d*f.x + c*f.y); return vec2(.27*(1. - f.x*f.x*4.4) - abs(f.y), h); }
// Twigs fanning out from the foot of the card, forking as they go. w: half a pixel, in card units
float plTwig(vec2 q, float s, float w, out float seen){
  seen = 1.;
  vec2 d = q - vec2(.5, -.12); float r = length(d), a = atan(d.x, d.y) + (plN(q*5. + s) - .5)*.35, best = 1.;
  for(int i = 0; i < 3; i++){ float k = i == 0 ? 5. : i == 1 ? 11. : 23., on = i == 0 ? 0. : i == 1 ? .28 : .55, g = fract(a*k/1.6 + s + float(i)*.37) - .5; if(i > 0 && r*1.6/k < w*5.){ seen = float(i)/3.; break; } if(r > on) best = min(best, abs(g)*1.6/k*r - (.009 - .0025*float(i))*(1.15 - r)); }
  return smoothstep(w, -w, best);
}
void cityLeaf(vec3 p, inout vec3 n, vec4 col, vec2 uv, float px, vec3 eye, out vec3 albedo, out float cut){
  float kind = floor(uv.x*.5)*2., id = col.a, near = distance(p, eye); vec2 q = vec2(uv.x - kind - .5, uv.y); albedo = col.rgb*(.75 + .5*id); cut = 1.;
  if(kind < 6. && near < 1.2){ cut = 0.; return; }   // never a leaf in the face
  vec2 fw = fwidth(q); float dot_ = min(length(fw), .5);   // a pixel, in card units
  float grain = plH(floor(gl_FragCoord.xy) + id*17.);
  if(kind < 3.){
    float tex = dot_, on = kind < 1. ? step(plH(vec2(id*91., 3.)), uSeason.x*1.25 - .12) : 1.; vec2 c = q - .5; float r = length(c)*2.;
    if(on > .5){
      r += (plN(q*5. + id*31. + col.g*90.) - .5)*.9; float far = smoothstep(.05, .22, tex); vec2 k = mat2(.8, .6, -.6, .8)*(q + .12*plN(q*4.3 + id*29.)), a = plLeaf(k*8. + id*17., 0.), b = plLeaf(mat2(.35, .937, -.937, .35)*k*9. + 3.3, 40.); a = a.x > 0. ? a : b;
      float solid = .5 + (.9 - r)*2.2 + (plN(q*13. + id*53.) - .5)*.8, leaf = step(.0, a.x)*step(r, 1.05); cut = mix(leaf, solid, far);
      vec3 g = mix(mix(vec3(.030,.056,.014), vec3(.058,.088,.021), id), vec3(.10,.145,.030), uSeason.z*.7);
      if(kind < 1.){ float w = plH(vec2(id*37., 9.)); vec3 au = w < .4 ? vec3(.21,.085,.030) : w < .7 ? vec3(.24,.15,.038) : vec3(.15,.045,.026); g = mix(g, au, uSeason.y); } else g = mix(vec3(.028,.044,.017), vec3(.046,.060,.024), id);
      albedo = g*mix(.6 + .8*a.y, .95, far)*(.75 + .4*q.y);
    } else { albedo = mix(vec3(.060,.047,.037), vec3(.098,.078,.062), id)*(.75 + .3*q.y); float seen, t = plTwig(q, id*13. + col.g*40., max(tex*.55, .002), seen); cut = max(t, (1. - seen)*(.5 + (plN(vec2(atan(q.x - .5, q.y + .12)*11., r*2.5) + id*30.)*.7 + plN(vec2(atan(q.x - .5, q.y + .12)*19., r*3.5) + id*30.)*.3 - .58)*2.0 - .35*smoothstep(.6, 1.2, r))); }
  } else if(kind < 5.){   // a branch of needles: a stem with fingers sweeping forward
    float tex = dot_, far = smoothstep(.06, .25, tex), e = abs(q.x - .5)*2., wide = (1. - q.y)*.95 + .1, s = fract(q.y*13. - e*2.2 + id*5.), f = step(e, wide*(.72 + .28*plH(vec2(floor(q.y*13. - e*2.2 + id*5.), id*40.))))*step(s, .74 - .3*e) + step(e, .05);
    cut = mix(min(f, 1.), .5 + (wide - e)*2. + (plN(q*vec2(6., 11.) + id*30.) - .5)*1.3 - .15, far); albedo = mix(vec3(.018,.032,.016), vec3(.040,.056,.024), id*.6 + .4*e)*(.7 + .5*q.y);
  } else if(kind < 7.) albedo = col.rgb*(.62 + .6*mix(.5, plN(vec2(q.x*30., p.y*6.))*.7 + .3*plN(vec2(q.x*70., p.y*19.)), 1. - smoothstep(.01, .06, px)));
  else if(kind < 11.){   // grass: dead and tan, or green, darker at the foot
    float t = clamp(uSeason.w*1.2 - .12 + (id - .5)*.8*(1. - abs(uSeason.w*2. - 1.)*.6) + (plN(p.xz*.35) - .5)*.5, 0., 1.); vec3 dead = mix(vec3(.225,.193,.122), vec3(.160,.138,.088), plH(vec2(id*50., 2.))), live = mix(vec3(.062,.085,.026), vec3(.112,.128,.046), id); albedo = mix(dead, live, t)*(.52 + .62*q.y);
    if(kind > 9.){   // two rows of blades, bowed by the same wind; from further off a ragged edge of the same height
      if(plH(vec2(id*33., 5.)) < smoothstep(.010, .035, px)){ cut = step(q.y, .22 + .62*plN(vec2(q.x*11., id*40.))); albedo *= .92; }
      else { float bow = (plN(vec2(q.x*5., q.y*2.) + id*20.) - .5)*2.2*q.y*q.y, k = q.x*31. + id*7. + bow*1.3, l = q.x*47. + id*17. - bow*2.4, h = plH(vec2(floor(k), id*60.)), g = plH(vec2(floor(l), id*80. + 3.)), a = (1. - q.y/(.40 + .60*h))*.62 - abs(fract(k) - .5)*2., b = (1. - q.y/(.30 + .55*g))*.70 - abs(fract(l) - .5)*2.; albedo *= a > b ? .82 + .4*h : .68 + .35*g; cut = step(0., max(a, b)); } }
  } else if(kind < 13.){ float a = plN(p.xz*2.3 + p.y), b = plN(p.xy*9. + p.z*7.), c = plN(p.zy*31. + p.x*23.), f = 1. - smoothstep(.02, .1, px); albedo = col.rgb*(.6 + .4*a + .35*(b - .3) + .3*(c - .5)*f); albedo = mix(albedo, vec3(.055,.07,.025), smoothstep(.55, .75, a)*smoothstep(.3, .9, n.y)*.6*step(col.r, .3)); n = normalize(n + (vec3(a, b, c) - .5)*.8*f); }
  else if(kind > 15.){   // tall dead grass: fine stalks, tawny, with pale feathers at the top
    float far = smoothstep(.010, .040, px), k = q.x*31. + id*9. + (q.x - .5)*q.y*q.y*9. + (plN(vec2(q.x*6., q.y*2.) + id*20.) - .5)*4.*q.y, h = (.42 + .58*plH(vec2(floor(k), id*60.)))*(1. - 1.1*abs(q.x - .5)*abs(q.x - .5)), a = abs(fract(k) - .5)*2., plume = smoothstep(h - .40, h - .2, q.y)*smoothstep(h, h - .1, q.y)*step(.35, plH(vec2(floor(k), id*77.)))*(.18 + .55*plN(vec2(k*9., q.y*36.)));
    cut = mix(step(a, max(.17*(1. - .6*q.y)*step(q.y, h), plume)), step(q.y + abs(q.x - .5)*.5, .30 + .75*plN(vec2(q.x*13., id*40.))), step(plH(vec2(id*33., 5.)), far)); albedo = mix(mix(vec3(.170,.128,.078), vec3(.222,.176,.112), id), vec3(.270,.235,.170), plume*.8)*(.55 + .55*q.y); }
  else { float r = length(q - .5)*2. + (plN(q*6. + id*31.) - .5)*.9; vec2 a = plLeaf(q*13. + id*17., 0.); cut = mix(step(-.04, a.x)*step(r, 1.), .5 + (.8 - r)*2., smoothstep(.03, .12, dot_)); albedo = mix(vec3(.10,.105,.065), vec3(.16,.145,.095), id)*(.6 + .6*a.y); }
}`;
export const SURFACE = `void citySurface(vec3 p, vec3 n, vec4 col, vec2 uv, float px, out vec3 albedo, out vec3 lamp, out float shine){ albedo = col.rgb; lamp = vec3(0.); shine = 0.; }`;

const TAU = Math.PI * 2, hash = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
// How far things are drawn, metres, for a weak phone, a phone and a computer. fine: trees with every branch, wood: any tree, tuft: single blades, sward: tufts as cards
const REACH = [{ fine: 0, wood: 140, tuft: 0, sward: 24, rock: 60 }, { fine: 15, wood: 180, tuft: 6, sward: 40, rock: 90 }, { fine: 90, wood: 440, tuft: 12, sward: 95, rock: 220 }];
export const woodOf = quality => REACH[quality].wood;

// ---- Shapes, one metre tall, foot at 0 ----
function builder(lift = 0) {
  const V = [], I = []; let n = 0;
  const put = (p, q, c, u, v) => { V.push([...p, ...q, ...c, u + lift, v]); return n++; };
  const card = (o, r, u, nor, kind, c) => { const a = put(o.map((x, i) => x - r[i]), nor, c, kind + .5, 0), b = put(o.map((x, i) => x + r[i]), nor, c, kind + 1.5, 0), d = put(o.map((x, i) => x + r[i] + u[i]), nor, c, kind + 1.5, 1), e = put(o.map((x, i) => x - r[i] + u[i]), nor, c, kind + .5, 1); I.push(a, b, d, a, d, e); };
  // A tapering limb from a to b
  const limb = (a, b, ra, rb, sides, c) => { const d = unit(sub(b, a)), x = unit(cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), y = cross(d, x), f = n; for (let k = 0; k <= sides; k++) { const t = k / sides * TAU, q = x.map((v, i) => v * Math.cos(t) + y[i] * Math.sin(t)); put(a.map((v, i) => v + q[i] * ra), q, c, 6.5 + k / sides, 0); put(b.map((v, i) => v + q[i] * rb), q, c, 6.5 + k / sides, 1); } for (let k = 0; k < sides; k++) { const s = f + k * 2; I.push(s, s + 2, s + 1, s + 1, s + 2, s + 3); } };
  return { put, card, limb, tri: (...t) => I.push(...t), done() { const vert = new ArrayBuffer(n * 28), F = new Float32Array(vert), S = new Int8Array(vert), U = new Uint8Array(vert); V.forEach((v, i) => { F.set(v.slice(0, 3), i * 7); for (let k = 0; k < 3; k++) { S[i * 28 + 12 + k] = Math.round(Math.max(-1, Math.min(1, v[3 + k])) * 127); U[i * 28 + 16 + k] = Math.round(Math.min(1, v[6 + k]) * 255); } U[i * 28 + 19] = 255; F[i * 7 + 5] = v[9]; F[i * 7 + 6] = v[10]; }); return { vert, index: new Uint16Array(I) }; } };
}
const sub = (a, b) => a.map((v, i) => v - b[i]), add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const dice = seed => { let k = seed; return () => hash(k++, seed * 31 + 7); };
// Broad trees: a trunk that forks, limbs that fork again, and sprays of leaves or bare twigs at the ends. kind 0 sheds its leaves, 2 keeps them (live oak: low and wide)
function broad(seed, fine, kind) {
  const B = builder(), r = dice(seed), bark = kind ? [.13, .11, .09] : [.155, .135, .115], low = kind ? .18 : .30, wide = kind ? .52 : .34, mid = [0, kind ? .55 : .62, 0], ends = [];
  const top = [(r() - .5) * .06, kind ? .5 : .66, (r() - .5) * .06], fork = [top[0] * .4, low, top[2] * .4]; B.limb([0, -.03, 0], fork, .0165, .012, fine ? 7 : 4, bark); B.limb(fork, top, .012, .005, fine ? 5 : 3, bark);
  const limbs = fine ? 8 : 5, turn = r() * TAU;
  for (let i = 0; i < limbs; i++) {
    const t = i / limbs, a = turn + i * 2.4, y = low + (top[1] - low) * t * .9, from = add(fork, sub(top, fork), t * .9), out = wide * (.75 + .4 * r()) * (1 - t * .45), to = [from[0] + Math.cos(a) * out, y + (kind ? .16 : .24) + r() * .1, from[2] + Math.sin(a) * out], elbow = add(from, sub(to, from), .5); elbow[1] -= .03;
    if (fine) { B.limb(from, elbow, .0085, .006, 4, bark); B.limb(elbow, to, .006, .0025, 3, bark); } else B.limb(from, to, .008, .002, 3, bark);
    ends.push(to, add(elbow, [0, .06, 0])); if (fine) for (let k = 0; k < 3; k++) { const b = a + (r() - .5) * 2.4, s = add(from, sub(to, from), .45 + .2 * k), e = [s[0] + Math.cos(b) * .13, s[1] + .05 + r() * .12, s[2] + Math.sin(b) * .13]; B.limb(s, e, .004, .0015, 3, bark); ends.push(e); }
  }
  ends.push(top); const per = fine ? 3 : 2, size = fine ? .115 : .19;
  for (const e of ends) for (let k = 0; k < per; k++) { const a = r() * TAU, lean = r() * .9 - .2, out = unit(sub(e, mid)), u = unit(add(out, [Math.cos(a) * .7, .35 + lean * .4, Math.sin(a) * .7])), x = unit(cross(u, [Math.cos(a), .2, Math.sin(a)])), s = size * (.8 + .5 * r()), o = add(e, u, -s * .45); B.card(o, x.map(v => v * s), u.map(v => v * s * 2), unit(add(out, [0, .5, 0])), kind, [.1, r(), .1]); }
  return B.done();
}
// Firs, spruces and pines: rings of drooping branches round a straight trunk
function needles(seed, fine) {
  const B = builder(), r = dice(seed), rings = fine ? 18 : 9; B.limb([0, -.03, 0], [0, .97, 0], .016, .002, fine ? 6 : 3, [.12, .088, .065]);
  for (let i = 0; i < rings; i++) { const t = i / (rings - 1), y = .10 + .84 * t, n = fine ? 7 : 4, long = (.21 * (1 - t) ** .8 + .03) * (.85 + .3 * r()), turn = r() * TAU;
    for (let k = 0; k < n; k++) { const a = turn + k / n * TAU + (r() - .5) * .5, up = (r() - .5) * 1.1 / rings, d = [Math.cos(a), -.42 + .55 * t, Math.sin(a)], side = [-Math.sin(a), (r() - .5) * .4, Math.cos(a)], w = long * (fine ? .5 : .75); B.card([0, y + .02 + up, 0], side.map(v => v * w), d.map(v => v * long * (.85 + .3 * r())), unit([d[0], .75, d[2]]), 4, [.1, r(), .1]); } }
  for (let k = 0; k < 2; k++) B.card([0, .9, 0], [k ? .02 : 0, 0, k ? 0 : .02], [0, .11, 0], [0, 1, 0], 4, [.1, .5, .1]); return B.done();
}
function bush(seed, kind, lift) { const B = builder(lift), r = dice(seed); for (let k = 0; k < 13; k++) { const a = k * 2.4, d = r() * .42, u = unit([Math.cos(a) * d * 1.6, .8, Math.sin(a) * d * 1.6]), s = .34 + r() * .12, x = unit(cross(u, [Math.cos(a + 1), .1, Math.sin(a + 1)])); B.card([Math.cos(a) * d, r() * .18 - .05, Math.sin(a) * d], x.map(v => v * s), u.map(v => v * s * 1.9), unit([Math.cos(a) * d * 2, .8, Math.sin(a) * d * 2]), kind, [.1, r(), .1]); }
  for (let k = 0; k < 4; k++) { const a = k * 1.57 + r(), c = Math.cos(a), s = Math.sin(a), w = .34 + .1 * r(); B.card([-c * .18, .42 + .1 * r(), -s * .18], [-s * w, 0, c * w], [c * w * 1.7, .16, s * w * 1.7], [c * .3, 1, s * .3], kind, [.1, r(), .1]); } return B.done(); }   // the last four lie flat, for a crown when seen from above
function tuft(seed, lift) { const B = builder(lift), r = dice(seed); for (let k = 0; k < 7; k++) { const a = r() * TAU, d = Math.sqrt(r()) * 1.2, x = Math.cos(a) * d, z = Math.sin(a) * d, h = .55 + .45 * r(), b = r() * TAU, lx = Math.cos(b) * (.12 + .4 * r()), lz = Math.sin(b) * (.12 + .4 * r()), w = .017, c = Math.cos(b + 1.57) * w, s = Math.sin(b + 1.57) * w, n = [lx * .5, .85, lz * .5], g = [.1, r(), .1];
  const p = [B.put([x - c, 0, z - s], n, g, 9, 0), B.put([x + c, 0, z + s], n, g, 9, 0), B.put([x + lx * .35 - c * .8, h * .6, z + lz * .35 - s * .8], n, g, 9, .6), B.put([x + lx * .35 + c * .8, h * .6, z + lz * .35 + s * .8], n, g, 9, .6), B.put([x + lx, h, z + lz], n, g, 9, 1)]; B.tri(p[0], p[1], p[2], p[2], p[1], p[3], p[2], p[3], p[4]); } return B.done(); }
// Short grass by the feet, seen from above: single blades, bent every way, thinning out from the middle
function mat(seed, lift, blades) { const B = builder(lift), r = dice(seed); for (let k = 0; k < blades; k++) { const a = r() * TAU, d = r() ** .7 * 3.4, x = Math.cos(a) * d, z = Math.sin(a) * d, b = r() * TAU, lean = .2 + 1.1 * r(), lx = Math.cos(b) * lean, lz = Math.sin(b) * lean, h = .45 + .55 * r(), c = Math.cos(b + 1.57) * .055, s = Math.sin(b + 1.57) * .055, n = [lx * .4, .9, lz * .4], g = [.1, r(), .1]; B.tri(B.put([x - c, -.05, z - s], n, g, 9, .15), B.put([x + c, -.05, z + s], n, g, 9, .15), B.put([x + lx, h, z + lz], n, g, 9, 1)); } return B.done(); }
function sward(seed, lift, lite) { const B = builder(lift), r = dice(seed); for (let k = 0; k < (lite ? 3 : 4); k++) { const a = k * (lite ? 1.05 : .785) + r() * .4; B.card([(r() - .5) * 1.6, -.06, (r() - .5) * 1.6], [Math.cos(a) * 1.9, 0, Math.sin(a) * 1.9], [(r() - .5) * .5, 1, (r() - .5) * .5], [0, 1, 0], 10, [.1, r(), .1]); } return B.done(); }
function clump(seed, lift) { const B = builder(lift), r = dice(seed); for (let k = 0; k < 4; k++) { const a = k * .785 + r() * .4, x = Math.cos(a), z = Math.sin(a); B.card([z * (r() - .5) * .5, -.15, x * (r() - .5) * .5], [x * .75, 0, z * .75], [z * (r() - .5) * .9, 1, x * (r() - .5) * .9], [0, 1, 0], 10, [.1, r(), .1]); } return B.done(); }   // for steep ground, where a wide card would stand half in the slope
function stalks(seed, lift) { const B = builder(lift), r = dice(seed); for (let k = 0; k < 3; k++) { const a = k * 1.05 + r() * .4; B.card([(r() - .5) * .15, -.04, (r() - .5) * .15], [Math.cos(a) * .6, 0, Math.sin(a) * .6], [(r() - .5) * .25, 1, (r() - .5) * .25], [0, 1, 0], 16, [.1, r(), .1]); } return B.done(); }
function boulder(seed, c, lift) { const B = builder(lift), r = dice(seed), N = 9, M = 5, P = [], bump = [...Array(6)].map(() => [unit([r() - .5, r() - .3, r() - .5]), .55 + .3 * r()]); // a ball with six faces cut off
  for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const a = i % N / N * TAU, e = j / M * Math.PI * .62, d = [Math.cos(a) * Math.sin(e), Math.cos(e), Math.sin(a) * Math.sin(e)]; let l = 1; for (const [n, k] of bump) { const q = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; if (q > .01) l = Math.min(l, k / q); } P.push([d[0] * l * .95, d[1] * l * .8 - (j === M ? .3 : 0) + .1, d[2] * l * .75]); }
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const q = [P[j * (N + 1) + i], P[j * (N + 1) + i + 1], P[(j + 1) * (N + 1) + i + 1], P[(j + 1) * (N + 1) + i]], n = unit(cross(sub(q[2], q[0]), sub(q[1], q[3]))), m = n[1] < -.2 ? n.map(v => -v) : n, s = q.map(p => B.put(p, unit(add(m, unit(p), .35)), c, 13, .5)); B.tri(s[0], s[1], s[2], s[0], s[2], s[3]); }
  return B.done(); }

const KIT = new Map();
// Smooth noise over the land, for patches some `size` metres across
const drift = (x, z, size, salt) => { x /= size; z /= size; const i = Math.floor(x), j = Math.floor(z), s = t => t * t * (3 - 2 * t), f = s(x - i), g = s(z - j), h = (a, b) => hash(a + salt, b); return (h(i, j) * (1 - f) + h(i + 1, j) * f) * (1 - g) + (h(i, j + 1) * (1 - f) + h(i + 1, j + 1) * f) * g; };
// Among a city's own trees both looks share one shader: the kinds here are lifted by 64 then (open's town)
export const LIFT = 64, among = city => LEAF.replace('void cityLeaf(', 'void plLeafy(') + city.replace('void cityLeaf(', 'void ctLeafy(') + `
void cityLeaf(vec3 p, inout vec3 n, vec4 col, vec2 uv, float px, vec3 eye, out vec3 albedo, out float cut){ if(uv.x > 60.) plLeafy(p, n, col, vec2(uv.x - 64., uv.y), px, eye, albedo, cut); else ctLeafy(p, n, col, uv, px, eye, albedo, cut); }`;

// town: inside a city that grows its own trees, town(x, z) says whether a spot is wild ground: 1, 0, or null while the city's map of it hasn't come. Only bushes, stones and grass grow then
export function open(T, { quality = 1, views = [], onSwap, town = null }) {
  const lift = town ? LIFT : 0, tag = lift + ',' + quality, shape = (name, f) => KIT.get(name + tag) || KIT.set(name + tag, f()).get(name + tag);
  const { W } = T, R = REACH[quality], X0 = W.fine ? W.fine.ox * W.fine.mpp : 0, Z0 = W.fine ? W.fine.oz * W.fine.mpp : 0, cells = new Map(); let serial = 0, shut = false;
  const lat = Math.abs(T.lat), med = T.med || 0, granite = med * step01(700, 1100, T.elevation), desert = step01(.08, .2, W.dry || 0), sea = T.elevation;
  // What the ground is made of: rock, stones, turf, forest floor
  const made = (x, z) => { const g = W.fine; if (!g || Math.max(Math.abs(x - g.cx), Math.abs(z - g.cz)) > g.half) return null; const m = g.n - 1, q = ((Math.floor(z / g.mpp + g.oz) & m) * g.n + (Math.floor(x / g.mpp + g.ox) & m)) * 4; return [g.ground[q] / 255, g.ground[q + 1] / 255, g.ground[q + 2] / 255, g.ground[q + 3] / 255]; };
  const clear = (x, z) => { let r = 1e9; for (const v of views) r = Math.min(r, Math.hypot(x - v[0], z - v[1])); return r; };
  // The tallest something may be without closing the view from a named viewpoint
  const room = (x, z, y) => { let h = 99; for (const v of views) { const r = Math.hypot(x - v[0], z - v[1]); if (r < 900) h = Math.min(h, r < 55 ? 0 : r > 110 && y > v[2] - 2 - .115 * r ? 99 : v[2] - 2 - .115 * r - y + 60 * step01(350, 1300, r)); } return h; };
  const grid = (i, j, size, gap, salt, f) => { const n = Math.round(size / gap); gap = size / n; for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const I = i * n + a, J = j * n + b; f((I + .1 + .8 * hash(I + salt, J)) * gap - X0, (J + .1 + .8 * hash(I, J + salt)) * gap - Z0, hash(I + salt * 3, J + 5), hash(I + 9, J + salt * 5), I, J); } };
  const tile = (list, mesh, near, far, shadow) => { if (!list.length) return null; const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], inst = new Float32Array(list.length * 6); list.forEach((t, i) => { inst.set(t, i * 6); const h = t[3], w = h * .6; b[0] = Math.min(b[0], t[0] - w); b[1] = Math.min(b[1], t[1]); b[2] = Math.min(b[2], t[2] - w); b[3] = Math.max(b[3], t[0] + w); b[4] = Math.max(b[4], t[1] + h); b[5] = Math.max(b[5], t[2] + w); }); return { id: `plant#${++serial}`, box: b, near, far, shadow, ...mesh, inst }; };
  const LAYERS = [
    // Trees and bushes
    { size: 64, reach: R.wood, make(i, j) {
      const L = [[], [], [], [], [], []]; // two broad shapes, live oak, fir, bush, dry scrub
      grid(i, j, 64, 7.1, 11, (x, z, a, b, I, J) => {
        const c = W.coverAt(x, z), t = c[0], y = T.ground(x, z); if (c[2] > .4 || c[1] > .55 || town && !town(x, z)) return; const alt = y + sea, turn = hash(I, J + 3) * TAU, fir = Math.max(.12 + .75 * step01(46, 58, lat) + .6 * step01(1300, 2400, alt) * step01(28, 36, lat), med * step01(700, 1300, alt) * .93);
        if (!town && a < step01(.18, .7, t) * .93) { const g = desert > .5 ? .5 : 1, k = hash(I + 70, J) < Math.min(desert > .5 ? .22 : .97, fir) ? 3 : med > .5 || desert > .5 ? 2 : quality > 1 ? I + J & 1 : 0, h = Math.min(room(x, z, y), (k === 3 ? 13 + 13 * b : k === 2 ? 6 + 5 * b : 11 + 9 * b) * (.6 + .4 * t) * g) * (.74 + .26 * hash(I + 21, J + 6)); if (h > 2.4) { L[k].push([x, y - .15, z, h, turn, hash(I, J)]); return; } }
        // Bushes at the edge of woods, on hillsides by a dry coast, and all over a desert
        if (clear(x, z) < 14) return; const want = .9 * step01(.06, .3, t) * (1 - step01(.75, 1, t)) * .6 + med * (town ? 1.5 : 1) * step01(.38, .62, drift(x, z, 17, 5)) * .62 + desert * .42, m = made(x, z); if (hash(I + 31, J + 8) < want * (m ? 1 - .8 * m[0] : 1)) { const h = Math.min(room(x, z, y) + 1.6, desert > .5 ? .5 + .8 * b : med > .5 ? .5 + 1.5 * b * b + .5 * drift(x, z, 9, 31) : .8 + 1.5 * b); if (h > .4) L[desert > .5 || med > .5 && hash(I + 3, J + 44) < .45 ? 5 : 4].push([x, y - .08, z, h, turn, hash(I, J)]); }
      });
      const two = (l, name, f) => [tile(l, shape(name + 1, () => f(true)), 0, R.fine, true), tile(l, shape(name + 0, () => f(false)), R.fine, R.wood * 1.1, true)];
      return [...two(L[0], 'broadA', q => broad(5, q, 0)), ...two(L[1], 'broadB', q => broad(23, q, 0)), ...two(L[2], 'oak', q => broad(41, q, 2)), ...two(L[3], 'fir', q => needles(8, q)), tile(L[4], shape('bush' + (med > .5), () => bush(3, med > .5 ? 2 : 0, lift)), 0, R.wood * .6, true), tile(L[5], shape('scrub', () => bush(4, 14, lift)), 0, R.wood * .8, true)]; } },
    // Boulders where rock and stones come through
    { size: 32, reach: R.rock, make(i, j) { const L = [[], []]; grid(i, j, 32, 4, 23, (x, z, a, b, I, J) => { const m = made(x, z); if (!m || a > m[0] * .10 + m[1] * .30 || clear(x, z) < 7 || town && !town(x, z)) return; const c = W.coverAt(x, z); if (c[1] > .3 || c[2] > .3) return; const h = .18 + 1.3 * b ** 4 + .25 * m[1] * b; L[I & 1].push([x, T.ground(x, z) - h * .1, z, h, hash(I, J + 40) * TAU, hash(I, J)]); });
      const c = desert > .5 ? [.36, .27, .19] : med > .5 && sea > 900 ? [.36, .35, .33] : [.20, .195, .175], n = desert > .5 ? 'd' : med > .5 && sea > 900 ? 'g' : 's'; return L.map((l, k) => tile(l, shape('rock' + n + k, () => boulder(60 + k * 7, c, lift)), 0, R.rock, true)); } },
    // Grass as cards, thinning out with distance, then as blades close by
    { size: 16, reach: R.sward, make(i, j) { const L = [], S = []; grid(i, j, 16, .5, 37, (x, z, a, b, I, J) => { const g = turf(x, z), k = trodden(x, z); if (a > g * 1.3 * step01(.12, .75, k)) return; const y = T.ground(x, z), tall = .45 + .55 * k, steep = Math.hypot(T.ground(x + 1, z) - y, T.ground(x, z + 1) - y) > .42; if (steep) S.push([x, y, z, tall * (.20 + .28 * b) * (.6 + .6 * drift(x, z, 7, 9)), hash(I, J + 2) * TAU, hash(I, J)]); else if (a < g * 1.15) (k < .95 ? S : L).push([x, y, z, tall * (.13 + .15 * b) * (.55 + .4 * g + .7 * drift(x, z, 7, 9)), hash(I, J + 2) * TAU, hash(I, J)]); }); return [[L, 'sward', sward], [S, 'clump', clump]].map(([l, name, f]) => { l.sort((a, b) => a[5] - b[5]); const n = l.length, t = tile(l, shape(name, () => f(2, lift, quality < 2)), 0, R.sward, false); if (t) t.few = [[quality > 1 ? 15 : 7, n * .62 | 0], [R.sward * .32, n * .34 | 0], [R.sward * .52, n * .17 | 0], [R.sward * .75, n * .08 | 0]]; return t; }); } },
    // Patches of taller dead grass
    { size: 32, reach: R.sward * 1.3, make(i, j) { if (desert > .5) return []; const L = []; grid(i, j, 32, .8, 71, (x, z, a, b, I, J) => { if (a > .75 * step01(.52, .8, drift(x, z, 11, 21)) * step01(.5, 1, trodden(x, z))) return; const g = turf(x, z); if (g > .45) L.push([x, T.ground(x, z), z, .26 + .46 * b * b, hash(I, J + 2) * TAU, hash(I, J)]); }); L.sort((a, b) => a[5] - b[5]); const n = L.length, t = tile(L, shape('stalks', () => stalks(4, lift)), 0, R.sward * 1.3, false); if (t) t.few = [[R.sward * .6, n * .5 | 0], [R.sward, n * .25 | 0]]; return [t]; } },
    { size: 8, reach: R.tuft, make(i, j) { if (!R.tuft) return []; const L = []; grid(i, j, 8, .36, 53, (x, z, a, b, I, J) => { const g = turf(x, z); if (a < g) L.push([x, T.ground(x, z) - .01, z, (.13 + .24 * b * b) * (.7 + .5 * g) * (.4 + .6 * trodden(x, z)), hash(I, J + 2) * TAU, hash(I, J)]); }); const N = []; if (clear(i * 8 + 4, j * 8 + 4) < 14) grid(i, j, 8, .32, 87, (x, z, a, b, I, J) => { const k = trodden(x, z); if (k < .9 && a < turf(x, z) * 1.2 * (.55 + .45 * drift(x, z, .9, 77))) N.push([x, T.ground(x, z), z, (.06 + .07 * b) * (1 + .8 * k), hash(I, J + 2) * TAU, hash(I, J)]); });
        return [tile(L, shape('tuft', () => tuft(9, lift)), 0, R.tuft, false), tile(N, shape('mat', () => mat(5, lift, quality > 1 ? 24 : 14)), 0, R.tuft + 2, false)]; } }];
  const bare = T.rock || 0;   // a rocky overlook keeps its slabs in sight
  // Grass is short and thin at a viewpoint and full some seven metres out, with an uneven edge: big blades at the feet fill the picture
  function trodden(x, z) { const d = clear(x, z); return d > 10 ? 1 : step01(.5, 7, d + 3 * (drift(x, z, 1.7, 63) - .5)); }
  function turf(x, z) { return grassAt(x, z) * (1 - .15 * bare * (1 - step01(35, 80, clear(x, z)))); }
  function grassAt(x, z) { const m = made(x, z); if (!m || town && !town(x, z)) return 0; const c = W.coverAt(x, z); if (c[2] > .2) return 0; return (m[2] * (1 - .8 * desert) + m[3] * Math.max(.12, (1 - (T.rock || 0) * .6) * (1 - step01(45, 75, clear(x, z)))) + med * m[3] * .6 + med * (1 - granite) * (m[1] * .8 + m[0] * .8)) * (clear(x, z) < 70 ? 1 : 1 - step01(.2, .5, c[1])); }   // the map takes some viewpoints for buildings
  const order = (c, eye) => Math.hypot(Math.max(c.x - eye[0], 0, eye[0] - c.x - c.s), Math.max(c.z - eye[2], 0, eye[2] - c.z - c.s));
  let todo = [], at = null;
  return {
    // Every frame. Works for some 3 ms at most, nearest cells first. Returns true while there is more to come
    move(eye) {
      if (shut) return false; const above = eye[1] - T.ground(eye[0], eye[2]);
      if (!at || Math.hypot(eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]) > 3) {
        at = eye.slice(); const drop = []; todo = [];
        LAYERS.forEach((l, k) => { const far = l.reach, s = l.size; if (above > far || !far) return; for (let i = Math.floor((eye[0] + X0 - far) / s); i <= (eye[0] + X0 + far) / s; i++) for (let j = Math.floor((eye[2] + Z0 - far) / s); j <= (eye[2] + Z0 + far) / s; j++) { const key = k + ',' + i + ',' + j; if (cells.has(key)) continue; const c = { key, l, i, j, s, x: i * s - X0, z: j * s - Z0, ids: [] }, d = order(c, eye); if (d < far) { c.d = d; todo.push(c); } } });
        for (const [key, c] of cells) if (order(c, eye) > c.l.reach * 1.15 + 8 || above > c.l.reach * 1.2 + 8) { drop.push(...c.ids); cells.delete(key); }
        todo.sort((a, b) => b.d - a.d); if (drop.length) onSwap({ add: [], drop });
      }
      const end = performance.now() + 3, all = [];
      while (todo.length && performance.now() < end) { const c = todo.pop(), g = W.fine; if (g && Math.max(Math.abs(c.x + c.s / 2 - g.cx), Math.abs(c.z + c.s / 2 - g.cz)) > g.half) { at = null; continue; } if (town && town(c.x + c.s / 2, c.z + c.s / 2) === null) { at = null; continue; } const L = c.l.make(c.i, c.j).filter(Boolean); c.ids = L.map(t => t.id); cells.set(c.key, c); all.push(...L); }
      if (all.length) onSwap({ add: all, drop: [] }); return todo.length > 0;
    },
    close() { shut = true; cells.clear(); todo = []; }
  };
}
