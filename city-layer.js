// Draws a city made of real meshes on top of the land: buildings, trees and streets, with its own sun shadows.
// What a city module must return is written down in city/PLUG-IN.md.
import { makeTraffic } from './traffic.js';
// How much this device can draw: 2 a computer, 1 a phone, 0 a weak phone. ?q= in the address tries another
const asked = typeof location !== 'undefined' && new URLSearchParams(location.search).get('q'), fine = typeof matchMedia !== 'undefined' && matchMedia('(hover:hover) and (pointer:fine)').matches;
const guess = fine && (navigator.hardwareConcurrency || 4) >= 8 ? 2 : (navigator.hardwareConcurrency || 4) < 4 ? 0 : 1;
// A device that ran late even at half sharpness gets the next lighter kind of detail for three days (main.js, ease)
const late = (() => { try { const e = JSON.parse(localStorage.getItem('first-light-ease')); return e && Date.now() - e.at < 2592e5 ? e.q : 2; } catch { return 2; } })();
export const QUALITY = asked ? Math.max(0, Math.min(2, +asked || 0)) : Math.min(guess, late);
const SIZE = QUALITY > 1 ? 4096 : 2048, FADE = 300, BUDGET = 2e6, REACH = [320, 1300, 5000];   // half width in metres of each shadow picture; all are centred near the eye

// Shared by everything the city's shadows fall on, the land included
export const CITY_SHADE = `
uniform highp sampler2DArrayShadow uSM; uniform mat4 uSMat[3]; uniform float uCityOn;
// Sun reaching p past buildings and trees. Shadows are sharp where they start and soften with the distance to what casts them
float cityShade(vec3 p, vec3 n){
  if(uCityOn < .5 || flSunDir.y <= 0.) return 1.;
  float g = fract(flTurn + fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))));
  for(int i = 0; i < 3; i++){
    float t = i == 0 ? .32 : i == 1 ? 1.3 : 4.9; vec3 q = (uSMat[i]*vec4(p + n*t*1.6 + flSunDir*t*1.2, 1.)).xyz;
    if(max(abs(q.x), abs(q.y)) > .985 - .07*g || abs(q.z) >= 1.) continue;
    q = q*.5 + .5; mat3 M = mat3(uSMat[i]);
    vec3 X = vec3(M[0].x, M[1].x, M[2].x), Y = vec3(M[0].y, M[1].y, M[2].y), Z = vec3(M[0].z, M[1].z, M[2].z); float sz = length(Z), nz = dot(n, Z)/sz;
    nz = (nz < 0. ? -1. : 1.)*max(abs(nz), .06); vec2 lean = -vec2(dot(n, X)/dot(X, X), dot(n, Y)/dot(Y, Y))*sz/nz;   // depth gained along the surface for a step across the map
    float px = 1./float(textureSize(uSM, 0).x), a = g*6.2832; vec2 c = vec2(cos(a), sin(a)); mat2 T = mat2(c, -c.y, c.x);
    // Four wide taps settle most of the picture: all sun or all shade
    float R = i == 0 ? 5. : i == 1 ? 2.6 : 1.4, s = 0.;
    for(int k = 0; k < 4; k++){ vec2 e = (k == 0 ? vec2(1.05, .4) : k == 1 ? vec2(-.4, 1.05) : k == 2 ? vec2(-1.05, -.4) : vec2(.4, -1.05))*R*px; s += texture(uSM, vec4(q.xy + e, float(i), q.z + dot(e, lean))); }
    if(s < .01 || s > 3.99) return s*.25;
#if QUALITY < 2
    if(i == 2) return s*.25;   // a mile off, four soft taps are all a phone can show
#endif
    // At an edge: how far off is the thing that casts it?
    float far = 0., m = .5*sz;                                    // m: depth in the map for a metre
    for(int k = 0; k < 4; k++){ float d = k == 0 ? 20. : k == 1 ? 60. : k == 2 ? 160. : 400.; vec2 e = vec2((k & 1) == 0 ? .5 : -.5, k < 2 ? .4 : -.4)*R*px; far += (1. - texture(uSM, vec4(q.xy + e, float(i), q.z + dot(e, lean) - d*m)))*(k == 0 ? 20. : k == 1 ? 40. : k == 2 ? 100. : 240.); }
    float r = clamp((far + 8.)*.0047/t, .8, R); s = 0.;
#if QUALITY > 1
    const int N = 16;
#else
    const int N = 6;
#endif
    for(int k = 0; k < N; k++){ float f = float(k)*2.39996; vec2 e = T*vec2(cos(f), sin(f))*sqrt((float(k) + .5)/float(N))*r*px; s += texture(uSM, vec4(q.xy + e, float(i), q.z + dot(e, lean))); }
    return s/float(N);
  }
  return 1.;
}`;
// Four kinds of thing come through the same shaders: plain meshes, trees (one mesh, many places), leaves (trees with their own look) and boxes (one unit cube, many sizes)
const KINDS = { mesh: '', tree: '#define TREE\n', leaf: '#define TREE\n#define LEAF\n', box: '#define BOX\n' };
const STAND = `layout(location = 0) in vec3 aP; layout(location = 1) in vec4 aN; layout(location = 2) in vec4 aC; layout(location = 3) in vec2 aU; layout(location = 4) in vec4 aI; layout(location = 5) in vec4 aJ; layout(location = 6) in float aT; layout(location = 7) in vec4 aK; layout(location = 8) in vec2 aR;
#ifdef BOX
float turnBy(){ return aT*3.14159265; }
#else
float turnBy(){ return aJ.x; }
#endif
vec3 turn(vec3 v){ float s = sin(turnBy()), c = cos(turnBy()); return vec3(c*v.x + s*v.z, v.y, c*v.z - s*v.x); }
#ifdef BOX
// From any side only two walls of a box can be seen, so only two are drawn, on whichever sides face the eye. Shadows use all four
#ifdef FACING
uniform vec3 uEye; vec3 facing(){ vec3 d = uEye - aI.xyz; float s = sin(turnBy()), c = cos(turnBy()); return vec3(c*d.x - s*d.z < 0. ? -1. : 1., 1., s*d.x + c*d.z < 0. ? -1. : 1.); }
vec3 side(){ return aN.y > .5 ? vec3(1.) : facing(); }
#else
vec3 side(){ return vec3(1.); }
#endif
#endif
vec3 stand(){
#if defined(BOX)
  // aP.y 2: the ridge, which runs along x. aR: 0 flat, 1 gabled, 2 hipped, then the roof's colour
  float rise = aR.x > .5 ? aJ.z*.3 : 0., in_ = aR.x > 1.5 ? min(aJ.z*.4, aJ.x*.45) : 0.; return aI.xyz + turn(aP.y > 1.5 ? vec3(aP.x*aJ.x - sign(aP.x)*in_, aJ.y + rise, 0.) : aP*side()*aJ.xyz);
#elif defined(TREE)
  return aI.xyz + turn(aP)*aI.w;
#else
  return aP;
#endif
}
`;
const VS = (head, kind, bays = '') => head + KINDS[kind] + (kind === 'box' ? '#define FACING\n' : '') + STAND + (kind === 'box' ? bays : '') + `uniform mat4 uVP; uniform float uLogFar; out vec3 vP, vN; out vec4 vC; out vec2 vU;
#ifdef BOX
out vec4 vR;
#endif
void main(){ vP = stand(); vC = aC; vU = aU; vN = aN.xyz;
#if defined(BOX)
  vR = vec4(aJ.xz, aN.y > .5 && aR.x < .5 ? 1. : 0., aJ.y - 4.);
  if(aN.y > .5){ float h = aR.x > .5 ? .6 : 0.; vN = turn(normalize(vec3(aN.x*h, 1., aN.z*h))); vC = cityRoof(aR, aK); vU = vec2((aP.x + .5)*aJ.x, (aP.z + .5)*aJ.z); }
  else { vN = turn(aN.xyz*side()); vC = aK; vU = cityBays(abs(aN.x) > .5 ? aJ.z : aJ.x, aJ.y, abs(aN.x) > .5 ? aP.z*side().z + .5 : aP.x*side().x + .5, aP.y, aK.a); }
#elif defined(TREE)
  vN = turn(aN.xyz); vC.a = aJ.y;
#ifndef LEAF
  vU.y = aP.y*aI.w;
#endif
#endif
  gl_Position = uVP*vec4(vP, 1.); float w = max(gl_Position.w, .05); gl_Position.z = (log2(1. + w)*uLogFar*2. - 1.)*gl_Position.w; }`;
// uFade: above 0, coming in; below 0, going out by the same pattern, so that a pair at two levels of detail covers every pixel once
const FS = (head, L, surface, leaf, kind, fading) => head + KINDS[kind] + (fading ? '#define FADING\n' : '') + L.glsl + CITY_SHADE + (kind === 'leaf' ? leaf : kind === 'tree' ? '' : surface) + `
in vec3 vP, vN; in vec4 vC; in vec2 vU; out vec4 o; uniform vec3 uEye; uniform float uPx, uFade;
#ifdef BOX
in vec4 vR;
#endif
float skyH(float x){ return fract(sin(x*127.1)*43758.5453); }
// How high the roofs across the street stand in a reflection, as a slope, for a pane h metres up
float acrossAt(float a, float h){ float s = 0.; for(int k = 0; k < 2; k++){ float w = a*(k == 0 ? 5. : 11.) + float(k)*3.7, i = floor(w); s = max(s, (skyH(i + float(k)*31.)*(k == 0 ? 95. : 55.) + 14. - h)/(k == 0 ? 90. : 45.)); } return s; }
void main(){
#ifdef FADING
  float th = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); if(uFade > 0. ? th > uFade : th <= -uFade) discard;
#endif
  vec3 dv = vP - uEye; float dist = length(dv); vec3 V = -dv/dist, n = normalize(vN); float px = dist*uPx, leafy = 0.;
  vec3 alb = vC.rgb, lamp = vec3(0.); float shine = 0.;
#if defined(LEAF)
  float cut = 1.; cityLeaf(vP, n, vC, vU, px, uEye, alb, cut); if(cut < .5) discard; leafy = 1.;
#elif defined(TREE)
  alb *= .75 + .5*vC.a; leafy = 1.;
#else
  citySurface(vP, ${/citySurface\s*\([^)]*\beye\b/.test(surface) ? 'n, vC, vU, px, uEye' : 'n, vC, vU, px'}, alb, lamp, shine);
#endif
#ifdef BOX
  // A far flat roof: a pale parapet with its shade inside, and a plant room or two
  if(vR.z > .5){ float seed = skyH(dot(vC.rgb, vec3(31., 57., 93.)) + floor(vR.x*3.) + floor(vR.y*5.)); vec2 e = min(vU, vR.xy - vU); float rim = min(e.x, e.y), k = 1. - smoothstep(.8, 4., px); alb *= mix(1., mix(1.35, .78 + .22*smoothstep(.5, 2.2, rim), smoothstep(.35, .5 + px, rim)), k);
    if(min(vR.x, vR.y) > 9.){ vec2 q = vU - vR.xy*vec2(.3 + .4*seed, .35 + .3*skyH(seed + 2.)), h = vec2(1.6 + 2.6*skyH(seed + 5.), 1.3 + 1.8*skyH(seed + 7.)); float in_ = step(abs(q.x), h.x)*step(abs(q.y), h.y), by = step(abs(q.x - 1.4), h.x)*step(abs(q.y - .9), h.y)*(1. - in_); alb = mix(alb, mix(vec3(.55, .54, .5), vec3(.2, .2, .21), step(.5, skyH(seed + 11.))), in_*k*.85); alb *= 1. - .5*by*k; } }
#endif
#if !defined(TREE)
  // Paint fades to the greys of the whole city with distance
  { float far = smoothstep(350., 2200., dist)*.32, y = dot(alb, vec3(.3, .55, .15)); alb = mix(alb, y*vec3(1.05, 1., .93), far); }
#endif
  if(dot(n, V) < 0.) n = normalize(n - V*dot(n, V)*1.02);
  float ao = leafy > .5 ? mix(.45, 1., clamp(n.y*.5 + .5, 0., 1.)) : mix(.42, 1., n.y > .5 ? 1. : (1. - exp2(-max(vU.y + 1.5, 0.)*.11))*.9 + .1), sh = lightShadow(vP + n*3.)*cityShade(vP, n);
  vec3 c = lightLand(alb, n, V, ao, sh, leafy*.7) + alb*flBounce(n, max(vU.y, 0.))*(1. - .6*leafy)*mix(1., ao, .5)/3.141593;
#ifdef LEAF
  // The sun through a thin leaf: yellower than what bounces off it, strongest looking towards the sun. Bark and far crowns let none through
  if(vU.x < 1.5 || vU.x > 5.5) c += mix(alb, vec3(dot(alb, vec3(.3, .6, .1))), .3)*vec3(1., 1.04, .68)*flSunColor*sh*(.05 + .21*pow(max(dot(-V, flSunDir)*.5 + .5, 0.), 6.))/3.141593;
#endif
  if(shine > .01){ float f = min(((abs(n.y) < .5 ? .09 : .05) + .91*pow(1. - max(dot(n, V), 0.), 5.))*shine, .95); c = mix(c, flGlass(vP, n, V, max(vU.y, 0.), px, sh), f); }
  c += lamp*smoothstep(.05, -.09, flSunDir.y)*(lightFill().g*9. + .012);
#if !defined(TREE)
  // Street lamps wash the foot of the walls once the sun is down
  if(n.y < .5) c += alb*vec3(1., .58, .26)*exp2(-max(vU.y, 0.)*.22)*(.55 + .45*sin(dot(vP.xz, vec2(.19, .23))))*smoothstep(.0, -.10, flSunDir.y)*(lightFill().g*3. + .01);
  // From far off the lamps themselves are the city's sparkle
  if(n.y < .5 && dist > 260.){ float gap = max(26., px*7.), a = dot(vP.xz, vec2(-n.z, n.x))/gap, i = floor(a), h = skyH(i + floor(dot(vP.xz, n.xz)/9.)*13.), r = max(.8, px*.9); vec2 q = vec2((a - i - .5)*gap, vU.y - max(5., px*1.2));
    c += mix(vec3(1., .55, .22), vec3(1., .86, .66), step(.7, fract(h*7.)))*step(.45, h)*exp2(-dot(q, q)/(r*r)*1.5)*min(1., 2.2/r)*smoothstep(260., 500., dist)*smoothstep(-.02, -.10, flSunDir.y)*(lightFill().g*26. + .06); }
#endif
  // A wall seen edge-on can ask for colours that don't exist
  if(!all(greaterThanEqual(c, vec3(0.))) || any(greaterThan(c, vec3(400.)))) c = alb*lightFill()*ao;
  c = lightHaze(c, uEye, vP); if(any(isnan(c)) || any(isinf(c))) c = lightFill()*.2; o = vec4(c, 1.); }`;
const CAST_VS = (head, kind) => head + KINDS[kind] + STAND + `uniform mat4 uM; void main(){ gl_Position = uM*vec4(stand(), 1.); gl_Position.z = max(gl_Position.z, -1.); }`;
const CAST_FS = head => head + `void main(){}`;

export function makeCityLayer(gl, { program, head, grid, L }) {
  let from = null;   // where the eye was at the last drawing
  let tiles = [], P = {}, C = {}, src = [null, null], street = null, streetK = [0, 0], wrap = 0, line = [], stale = [0, 0], cube = null, mats = new Float32Array(48), drawn = [null, null, null], on = false, hold = null, turnOf = 0;
  const stats = { tris: 0, calls: 0, trees: 0, cast: 0, bytes: 0 };
  const map = (n, layers) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT16, n, n, layers);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v); return t; };
  const none = map(1, 1), plain = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, plain); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, 1, 1, 2);
  let sm = null, fb = null;
  const buffer = (kind, d) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, d, gl.STATIC_DRAW); stats.bytes += d.byteLength; return b; };
  // Cars, cable cars and people
  const traffic = makeTraffic(gl, { program, head, grid, L, shade: CITY_SHADE, quality: QUALITY, buffer });
  const free = t => { gl.deleteVertexArray(t.vao); t.buffers.forEach(b => gl.deleteBuffer(b)); };
  function clear() { traffic.clear(); tiles.forEach(free); for (const w of line) w.up.forEach(free); tiles = []; line = []; heaps.forEach(free); heaps.clear(); rev++; last = null; if (street) gl.deleteTexture(street); street = null; streetK = [0, 0]; wrap = 0; on = false; hold = null; stats.bytes = 0; drawn = [null, null, null]; }
  const layout = L => L.forEach(([i, n, k, u, stride, at, each]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, k, u, stride, at); if (each) gl.vertexAttribDivisor(i, 1); });
  // A house one metre wide standing on the ground, without its underside: two walls that are drawn for shadows only, a flat roof, two walls, then four roof slopes. A tile marked flat stops before the slopes
  function unit() { const V = [], I = [], add = (n, ...P) => { const b = V.length / 6; for (const p of P) V.push(...p, ...n); for (let i = 2; i < P.length; i++) I.push(b, b + i - 1, b + i); }, a = .5; add([-1, 0, 0], [-a, 0, -a], [-a, 0, a], [-a, 1, a], [-a, 1, -a]); add([0, 0, -1], [a, 0, -a], [-a, 0, -a], [-a, 1, -a], [a, 1, -a]); add([0, 1, 0], [-a, 1, a], [a, 1, a], [a, 1, -a], [-a, 1, -a]); add([1, 0, 0], [a, 0, a], [a, 0, -a], [a, 1, -a], [a, 1, a]); add([0, 0, 1], [-a, 0, a], [a, 0, a], [a, 1, a], [-a, 1, a]);
    add([0, 1, 1], [-a, 1, a], [a, 1, a], [a, 2, 0], [-a, 2, 0]); add([0, 1, -1], [a, 1, -a], [-a, 1, -a], [-a, 2, 0], [a, 2, 0]); add([1, 1, 0], [a, 1, a], [a, 1, -a], [a, 2, 0]); add([-1, 1, 0], [-a, 1, -a], [-a, 1, a], [-a, 2, 0]); return [new Float32Array(V), new Uint16Array(I)]; }
  function make(t) {
    const vao = gl.createVertexArray(), buffers = [], F = gl.FLOAT; gl.bindVertexArray(vao); let n, k, at = 0, inst = 0, kind = 'mesh';
    if (t.boxes) { kind = 'box'; if (!cube) { const [v, i] = unit(); cube = [buffer(gl.ARRAY_BUFFER, v), i]; } gl.bindBuffer(gl.ARRAY_BUFFER, cube[0]); layout([[0, 3, F, false, 24, 0], [1, 3, F, false, 24, 12]]);
      buffers.push(buffer(gl.ARRAY_BUFFER, t.boxes)); layout([[4, 3, F, false, 32, 0, 1], [5, 3, F, false, 32, 12, 1], [6, 1, gl.SHORT, true, 32, 24, 1], [7, 4, gl.UNSIGNED_BYTE, true, 32, 28, 1], [8, 2, gl.UNSIGNED_BYTE, false, 32, 26, 1]]); buffers.push(buffer(gl.ELEMENT_ARRAY_BUFFER, cube[1])); n = t.flat ? 18 : 30; at = t.flat ? 24 : 36; k = gl.UNSIGNED_SHORT; inst = t.boxes.byteLength / 32; }
    else { buffers.push(buffer(gl.ARRAY_BUFFER, t.vert)); layout([[0, 3, F, false, 28, 0], [1, 4, gl.BYTE, true, 28, 12], [2, 4, gl.UNSIGNED_BYTE, true, 28, 16], [3, 2, F, false, 28, 20]]);
      if (t.inst) { kind = src[1] ? 'leaf' : 'tree'; buffers.push(buffer(gl.ARRAY_BUFFER, t.inst)); layout([[4, 4, F, false, 24, 0, 1], [5, 2, F, false, 24, 16, 1]]); inst = t.inst.length / 6; }
      buffers.push(buffer(gl.ELEMENT_ARRAY_BUFFER, t.index)); n = t.index.length; k = t.index instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT; }
    gl.bindVertexArray(null); return { id: t.id, vao, buffers, n, k, at, kind, box: t.box, near: t.near || 0, far: t.far ?? 1e9, shadow: t.shadow !== false, inst, few: t.few, fade: 1, end: 0, groups: t.groups, src: t.groups && new Uint8Array(t.boxes || t.inst.buffer, t.boxes ? 0 : t.inst.byteOffset), step: t.step, keys: t.groups && (t.boxes ? [(heap(t.flat ? 'flat' : 'pitched'), t.flat ? 'flat' : 'pitched')] : [bulk(t), ...(t.less || []).map(q => q && bulk(q))]) };
  }
  // ---- One drawing for many tiles. Things that come many at a time are sorted by squares of ground; the squares in sight are copied behind each other, near ones first, and drawn at once ----
  const heaps = new Map(); let rev = 0, last = null;
  function heap(key, m) { let h = heaps.get(key); if (h) return h; const F = gl.FLOAT, vao = gl.createVertexArray(), dyn = gl.createBuffer(), buffers = [dyn], box = !m; gl.bindVertexArray(vao); let n, k = gl.UNSIGNED_SHORT, at = 0;
    if (box) { if (!cube) { const [v, i] = unit(); cube = [buffer(gl.ARRAY_BUFFER, v), i]; } gl.bindBuffer(gl.ARRAY_BUFFER, cube[0]); layout([[0, 3, F, false, 24, 0], [1, 3, F, false, 24, 12]]); gl.bindBuffer(gl.ARRAY_BUFFER, dyn); layout([[4, 3, F, false, 32, 0, 1], [5, 3, F, false, 32, 12, 1], [6, 1, gl.SHORT, true, 32, 24, 1], [7, 4, gl.UNSIGNED_BYTE, true, 32, 28, 1], [8, 2, gl.UNSIGNED_BYTE, false, 32, 26, 1]]); buffers.push(buffer(gl.ELEMENT_ARRAY_BUFFER, cube[1])); n = key === 'flat' ? 18 : 30; at = key === 'flat' ? 24 : 36; }
    else { buffers.push(buffer(gl.ARRAY_BUFFER, m.vert)); layout([[0, 3, F, false, 28, 0], [1, 4, gl.BYTE, true, 28, 12], [2, 4, gl.UNSIGNED_BYTE, true, 28, 16], [3, 2, F, false, 28, 20]]); gl.bindBuffer(gl.ARRAY_BUFFER, dyn); layout([[4, 4, F, false, 24, 0, 1], [5, 2, F, false, 24, 16, 1]]); buffers.push(buffer(gl.ELEMENT_ARRAY_BUFFER, m.index)); n = m.index.length; k = m.index instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT; }
    gl.bindVertexArray(null); heaps.set(key, h = { id: 'heap-' + key + '#', vao, buffers, dyn, n, k, at, kind: box ? 'box' : src[1] ? 'leaf' : 'tree', size: box ? 32 : 24, data: new Uint8Array(65536), parts: [], inst: 0, fade: 1, d: 0 }); return h; }
  const bulk = m => (heap(m.mesh, m), m.mesh);
  function gather(vp, eye) {
    const row = r => [vp[r], vp[r + 4], vp[r + 8], vp[r + 12]], w = row(3), f = Math.hypot(w[0], w[1], w[2]), look = [w[0] / f, w[1] / f, w[2] / f], wide = [Math.hypot(vp[0], vp[4], vp[8]) / f, Math.hypot(vp[1], vp[5], vp[9]) / f];
    // Until the eye has gone 6 m or turned 3 degrees the same squares will do: a margin was left for that
    if (last && last.rev === rev && Math.hypot(eye[0] - last.eye[0], eye[1] - last.eye[1], eye[2] - last.eye[2]) < 6 && look[0] * last.look[0] + look[1] * last.look[1] + look[2] * last.look[2] > .9986 && Math.abs(wide[0] / last.wide[0] - 1) + Math.abs(wide[1] / last.wide[1] - 1) < .01) return; last = { rev, eye: [...eye], look, wide };
    const sides = [[0, 1], [0, -1], [1, 1], [1, -1]].map(([r, s]) => { const q = row(r), p = w.map((v, i) => v + s * q[i]), l = Math.hypot(p[0], p[1], p[2]); return p.map(v => v / l); }); for (const h of heaps.values()) h.parts = [];
    for (const t of tiles) { if (!t.groups || t.fade !== 1) continue; const d = away(t.box, eye); if (d < t.near || d >= t.far || !insight(t.box, sides, d)) continue; const G = t.groups, two = t.step && t.keys.length > 2;
      for (let o = 0; o < G.length; o += 10) { const e = away([G[o], G[o + 1], G[o + 2], G[o + 3], G[o + 4], G[o + 5]], eye), b = G.subarray(o, o + 6); if (!insight(b, sides, e)) continue; const up = 1 + Math.min(2, Math.max(0, (eye[1] - b[1] - 40) / 60)); let n = G[o + 9], key = t.keys[0];
        if (t.few) n = e > t.few[1] * up ? G[o + 7] : e > t.few[0] * up ? G[o + 8] : n; if (t.step) { if (e > t.step[1] * up) key = t.keys[two ? 2 : 1]; else if (two && e > t.step[0]) key = t.keys[1]; }
        if (n && key) heaps.get(key).parts.push([e, t.src, G[o + 6], n]); } }
    for (const h of heaps.values()) { h.parts.sort((a, b) => a[0] - b[0]); let n = 0; for (const p of h.parts) n += p[3]; h.inst = n; h.d = h.parts[0]?.[0] ?? 0; if (!n) continue; if (h.data.length < n * h.size) h.data = new Uint8Array(Math.ceil(n * h.size * 1.4)); let at = 0; for (const [, s, from, k] of h.parts) { h.data.set(s.subarray(from * h.size, (from + k) * h.size), at); at += k * h.size; } h.parts = []; gl.bindBuffer(gl.ARRAY_BUFFER, h.dyn); gl.bufferData(gl.ARRAY_BUFFER, h.data.subarray(0, at), gl.DYNAMIC_DRAW); }
  }
  // Is any of a box within the four sides of the view, with a margin that grows with the distance?
  const insight = (b, sides, d) => { const m = 7 + d * .06; for (const p of sides) if (p[0] * (p[0] > 0 ? b[3] : b[0]) + p[1] * (p[1] > 0 ? b[4] : b[1]) + p[2] * (p[2] > 0 ? b[5] : b[2]) + p[3] < -m) return false; return true; };
  const whole = t => { if (t.kind !== 'box') return paint(t); gl.bindVertexArray(t.vao); gl.drawElementsInstanced(gl.TRIANGLES, t.n === 18 ? 30 : 48, t.k, 0, t.inst); };   // for shadows
  const weigh = t => (t.boxes || t.vert).byteLength + (t.inst?.byteLength || 0) + (t.index?.byteLength || 0);
  // The look of walls and leaves. Changing it drops the programs made with the old one
  function look(surface, leaf = null, bays = '') { if (src[0] === surface && src[1] === leaf) return; for (const p of Object.values(P)) gl.deleteProgram(p.p); P = {}; src = [surface, leaf, bays]; if (!sm) { sm = map(SIZE, 3); fb = gl.createFramebuffer(); }
    for (const k of ['mesh', 'box', leaf ? 'leaf' : 'tree']) { drawer(k, false); drawer(k, true); caster(k); } traffic.order(); }   // all are ordered now and built in the background, so that none is built in the middle of a walk
  const drawer = (kind, fading) => P[kind + fading] ??= program(gl, VS(head, kind, src[2]), FS(head, L, src[0], src[1], kind, fading)), caster = kind => C[kind] ??= program(gl, CAST_VS(head, kind === 'leaf' ? 'tree' : kind), CAST_FS(head));
  // Everything at once, for a city that comes in one piece
  function load(city, surface, leaf) {
    clear(); if (!city) return; look(surface, leaf);
    for (const t of city.tiles || []) tiles.push(make(t)); for (const t of city.trees || []) tiles.push(make(t));
    const S = [city.streets, city.streetsNear], n = (S[0] || S[1])?.n; if (n && (!S[1] || S[1].n === n)) { roads(n); S.forEach((s, i) => { streetK[i] = s ? 1 / (s.n * s.mpp) : 0; if (s) gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, n, n, 1, gl.RGBA, gl.UNSIGNED_BYTE, s.rgba); }); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
    on = tiles.length > 0;
  }
  // Two pictures of the streets in one texture, a wide one and a fine one, with the same number of pixels
  function roads(n, turnRound) { street = gl.createTexture(); wrap = turnRound ? 1 : 0; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, street); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, turnRound ? 7 : Math.floor(Math.log2(n)) + 1, gl.RGBA8, n, n, 2); const edge = turnRound ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_WRAP_S, edge], [gl.TEXTURE_WRAP_T, edge]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
  // ---- A city that comes in pieces ----
  const swap = ({ add = [], drop = [], ground }) => { if (ground) traffic.ground(ground); add.forEach(traffic.add); drop.forEach(traffic.drop); if (add.length || drop.length) line.push({ add: add.filter(t => t.vert || t.boxes), up: [], drop }); };
  const MPP = [2, .25], N = 2048; let patches = [];
  const patch = q => patches.push(q);
  // A little of the waiting work, once a frame. Returns whether the picture has changed or will
  function pump(now) { if (hold?.then && !line.length && [...Object.values(P), ...Object.values(C)].every(p => p.ready)) { const then = hold.then; hold = null; drawn = [null, null, null]; for (const t of tiles) if (!t.end) t.fade = 1; rev++; then(); return true; }
    let left = BUDGET, busy = false;
    while (patches.length && left > 0) { const q = patches.shift(), m = v => ((Math.round(v / MPP[q.level]) % N) + N) % N; if (!street) roads(N, true); streetK[q.level] = 1 / (N * MPP[q.level]); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, street); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, m(q.x), m(q.z), q.level, q.n, q.n, 1, gl.RGBA, gl.UNSIGNED_BYTE, q.rgba); left -= q.rgba.byteLength; stale[0] ||= now; busy = true; }
    if (stale[0] && (now - stale[0] > 200 || !patches.length)) { stale[0] = 0; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, street); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); busy = true; }
    while (line.length && left > 0) { const w = line[0]; while (w.add.length && left > 0) { const t = w.add.shift(); left -= weigh(t); w.up.push(make(t)); } if (w.add.length) break;
      line.shift(); const gone = new Set(w.drop), first = !on; for (const t of tiles) if (gone.has(t.id)) { t.end = now; t.fade = -1; } for (const t of w.up) { t.start = now; t.fade = first ? 1 : .001; tiles.push(t); } on = true; rev++; drawn = [null, null, null]; }
    if (line.length) busy = true; let any = false;
    for (const t of tiles) { if (t.end) { const f = (now - t.end) / FADE; t.fade = -Math.min(f, 1) || -.001; busy = true; if (f >= 1) { free(t); t.dead = any = true; } } else if (t.fade < 1) { t.fade = Math.min(1, Math.max(.001, (now - t.start) / FADE)); busy = true; if (t.fade === 1) rev++; } }
    if (any) tiles = tiles.filter(t => !t.dead); return busy;
  }
  function shift(dx, dy, dz) { clear(); }   // a move of the origin: the city sends its pieces again
  const paint = t => { gl.bindVertexArray(t.vao); if (t.inst) gl.drawElementsInstanced(gl.TRIANGLES, t.n, t.k, t.at, t.show ?? t.inst); else gl.drawElements(gl.TRIANGLES, t.n, t.k, 0); };
  const away = (b, e) => Math.hypot(Math.max(b[0] - e[0], 0, e[0] - b[3]), Math.max(b[1] - e[1], 0, e[1] - b[4]), Math.max(b[2] - e[2], 0, e[2] - b[5]));

  // The sun's own pictures of the city, each centred near the eye: they change with the sun, and when the eye has gone a tenth of their width. While time runs, the two wide ones take turns and follow a few frames behind
  function shadows(sun, hurry, eye) {
    if (!on || hold || sun.altitude <= -.3) return; const hour = sun.azimuth.toFixed(3) + sun.altitude.toFixed(3); stats.cast = 0; turnOf = (turnOf + 1) % 8;
    const a = sun.azimuth * Math.PI / 180, h = Math.max(sun.altitude, .4) * Math.PI / 180, D = [Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)], X = [Math.cos(a), 0, Math.sin(a)], Y = [-D[1] * X[2], D[0] * -X[2] + D[2] * X[0], D[1] * X[0]];
    Y[0] = D[1] * X[2] - D[2] * X[1]; Y[1] = D[2] * X[0] - D[0] * X[2]; Y[2] = D[0] * X[1] - D[1] * X[0]; if (Y[1] < 0) for (let i = 0; i < 3; i++) Y[i] *= -1;
    let ready = false;
    for (let i = 0; i < 3; i++) {
      const g = REACH[i] / 5, O = [Math.round(eye[0] / g) * g, i ? 0 : Math.round(eye[1] / 100) * 100, Math.round(eye[2] / g) * g], key = hour + O;
      if (drawn[i] === key || (hurry && drawn[i] && i && turnOf !== i * 4 - 4)) continue; drawn[i] = key;
      const R = REACH[i], z = R * 1.5 + 2500, m = new Float32Array([X[0] / R, Y[0] / R, -D[0] / z, 0, X[1] / R, Y[1] / R, -D[1] / z, 0, X[2] / R, Y[2] / R, -D[2] / z, 0, -(X[0] * O[0] + X[2] * O[2]) / R, -(Y[0] * O[0] + Y[1] * O[1] + Y[2] * O[2]) / R, (D[0] * O[0] + D[1] * O[1] + D[2] * O[2]) / z, 1]); mats.set(m, i * 16);
      if (!ready) { ready = true; gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.colorMask(false, false, false, false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, SIZE, SIZE); }
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, sm, 0, i); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.clear(gl.DEPTH_BUFFER_BIT); let kind = null;
      for (const t of tiles) { if (!t.shadow || t.end || (i === 2 && (t.kind === 'tree' || t.kind === 'leaf'))) continue; const b = t.box, c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], r = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2, d = away(b, eye); for (let k = 0; k < 3; k++) c[k] -= O[k];
        if (d < t.near || d >= t.far || Math.abs(X[0] * c[0] + X[2] * c[2]) > R + r || Math.abs(Y[0] * c[0] + Y[1] * c[1] + Y[2] * c[2]) > R + r || Math.abs(D[0] * c[0] + D[1] * c[1] + D[2] * c[2]) > z + r) continue;
        if (kind !== t.kind) { const c = caster(kind = t.kind); gl.useProgram(c.p); gl.uniformMatrix4fv(c.u.uM, false, m); } whole(t); stats.cast += t.n / 3 * (t.inst || 1); }
      if (!i && traffic.ready) stats.cast += traffic.cast(m, eye, R * 1.5);
    }
    if (ready) { gl.colorMask(true, true, true, true); gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(null); }
  }
  // Units 14 and 15: the shadow pictures and the street picture. Bound even without a city, since the land's shader names them
  function use(p) {
    const seen = on && !hold; gl.uniform1f(p.u.uCityOn, seen ? 1 : 0); gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_2D_ARRAY, seen ? sm : none); gl.uniform1i(p.u.uSM, 14); gl.uniformMatrix4fv(p.u.uSMat, false, mats);
    if (p.u.uStreet) { gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D_ARRAY, street || plain); gl.uniform1i(p.u.uStreet, 15); gl.uniform2f(p.u.uStreetK, street ? streetK[0] : 0, street ? streetK[1] : 0); gl.uniform1f(p.u.uStreetWrap, wrap); }
  }
  function draw(vp, eye, logFar, px, grids, season = [1, 0, 0, 1]) {
    stats.tris = stats.calls = stats.trees = 0; if (!on || hold) return;
    const seen = {}; gather(vp, eye); for (const h of heaps.values()) if (h.inst) { h.show = h.inst; (seen[h.kind] ??= []).push(h); }
    for (const t of tiles) { if (t.groups && t.fade === 1) continue; const b = t.box, d = away(b, eye); if (d < t.near || d >= t.far) continue;
      let out = false; for (const [k, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) { let all = true; for (let c = 0; c < 8 && all; c++) { const x = b[c & 1 ? 3 : 0], y = b[c & 2 ? 4 : 1], z = b[c & 4 ? 5 : 2], q = r => vp[r] * x + vp[r + 4] * y + vp[r + 8] * z + vp[r + 12]; if (s * q(k) <= q(3)) all = false; } if (all) { out = true; break; } } if (out) continue;
      t.d = d; t.show = t.few?.[0]?.length ? t.few.reduce((n, [r, k]) => d > r * (1 + Math.min(2, Math.max(0, (eye[1] - b[1] - 40) / 60))) ? Math.min(n, k) : n, t.inst) : t.inst; if (t.inst && !t.show) continue; (seen[t.kind + (t.fade === 1 ? '' : '~')] ??= []).push(t); }
    // Near things first within each kind, so that what they hide costs little
    const rank = k => ['mesh', 'box', 'tree', 'leaf'].indexOf(k.replace('~', ''));   // solid things first: leaves are cut out pixel by pixel, so what stands in front of them should be there already
    for (const [key, list] of Object.entries(seen).sort((a, b) => rank(a[0]) - rank(b[0]))) { const fading = key.endsWith('~'), kind = fading ? key.slice(0, -1) : key, p = drawer(kind, fading); list.sort((a, b) => a.d - b.d);
      gl.useProgram(p.p); grids(p); L.use(p.p); use(p); gl.uniformMatrix4fv(p.u.uVP, false, vp); gl.uniform3fv(p.u.uEye, eye); gl.uniform1f(p.u.uLogFar, logFar); gl.uniform1f(p.u.uPx, px); if (p.u.uSeason) gl.uniform4fv(p.u.uSeason, season);
      for (const t of list) { if (fading) gl.uniform1f(p.u.uFade, t.fade); paint(t); stats.calls++; stats.tris += t.n / 3 * (t.show || 1); if (kind === 'tree' || kind === 'leaf') stats.trees += t.inst; } }
    gl.bindVertexArray(null); from = [eye[0], eye[1], eye[2]]; if (traffic.ready) { traffic.draw(vp, eye, logFar, px, grids, use); stats.tris += traffic.stats.tris; stats.calls += traffic.stats.calls; }
  }
  // Moves the streets on. The app calls it just before a drawing, so that nothing moves between drawings that are averaged. True: there is something in sight that moves
  const stir = now => on && !hold && traffic.step(now, from);
  // What lies on the ground, once the ground is there: the dark under cars, their shadows, the light of their lamps
  const under = (vp, eye, logFar, grids, sun) => { if (on && !hold && traffic.ready) traffic.under(vp, eye, logFar, grids, use, sun); };
  // A city that has only just begun to arrive stays out of sight until the first of it is complete. keep() hides it; show(then) shows it once all sent so far is uploaded
  const keep = () => { hold = { then: null }; }, show = then => { if (hold) hold.then = then; };
  return { area: null, keep, show, load, clear, look, swap, patch, pump, shift, shadows, use, draw, under, stir, traffic, stats, get on() { return on; } };
}
