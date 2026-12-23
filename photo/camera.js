// The camera of First Light: turns drawings of the land into a picture the way a lens and a sensor would.
//
// One exposure is many drawings, each seen from another point of the lens opening, a part of a pixel to the side, and a little later in
// time. Added up as light they give real blur in front of and behind the focus, silky water, moving clouds and clean edges. What is left between two
// points of the opening is filled by a small blur of each drawing, so that a few dozen are enough. The sum is finer than one drawing.
//
//   const cam = makeCamera({ gl, program, head, glsl, quality });
//   cam.set({ mm, film, f, mini, ev, warm, look, iso, shutter, blades, point: [x, y] 0..1 from the top left, or null });
//   cam.live                         goes to app.lensing: { begin, to, done }, see scene.js
//   cam.seen()                       { ev100, focus (metres) } as last measured
//   await cam.take({ expose, width, height, state, onProgress, stop })  ->  { canvas, small, drawings, ... }

import * as Post from '../light-post.js';

// How far the page's own eye opens, so that a photo is as bright as the view. The second is for a light-post.js from before eyeOpen
const LUM = v => .2126 * v[0] + .7152 * v[1] + .0722 * v[2];
const eyeOpen = Post.eyeOpen ?? ((seen, s) => Math.min(1.65, Math.max(.74, ((LUM(s.fill.up) / Math.PI * .34 + LUM(s.sunColor) * Math.max(s.sunDir[1], 0) * .05 + .02) / seen) ** .42)));

const VS = `out vec2 vQ; void main(){ vQ = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(vQ*2. - 1., 0., 1.); }`;
const GRAIN = `float grain(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715)))); }\n`;

// Blur out of focus, from one drawing. uA: blur radius in pixels for each unit of 1/distance; uIn: 1/focus distance
const BLUR = `in vec2 vQ; out vec4 o; uniform sampler2D uImg; uniform float uA, uIn, uMax, uTurn, uMark; ${GRAIN}
float coc(float i){ return min(uA*abs(uIn - i), uMax); }
void main(){
  vec4 c = texelFetch(uImg, ivec2(gl_FragCoord.xy), 0); vec2 px = 1./vec2(textureSize(uImg, 0)); float rc = coc(c.a), R = rc;
  // The widest blur near here, so that a blurred thing can spill over a sharp one
  float reach = min(uMax, uA*max(uIn, abs(uIn - .8))), far = max(log2(reach*.7), 0.);
  for(int i = 0; i < 6; i++){ float a = float(i)*1.0472; for(float k = .45; k < 1.; k += .5) R = max(R, coc(textureLod(uImg, vQ + vec2(cos(a), sin(a))*reach*k*px, min(far - 1., 5.)).a)); }
  if(R < .6){ o = vec4(c.rgb, mix(1., 0., uMark)); return; }
  float a0 = (grain(gl_FragCoord.xy) + uTurn)*6.2832, n = 1., lod = max(log2(R*1.5/sqrt(float(TAPS))), 0.); vec3 s = c.rgb;
  for(int i = 0; i < TAPS; i++){
    float r = sqrt((float(i) + .5)/float(TAPS))*R, a = a0 + float(i)*2.39996; vec4 q = textureLod(uImg, vQ + vec2(cos(a), sin(a))*r*px, lod); float k = coc(q.a);
    if(q.a < c.a*.98) k = min(k, rc*1.6);                          // what lies behind can't spill over what is sharp in front of it
    s += mix(s/n, q.rgb, smoothstep(r - .7, r + .7, k)); n += 1.;
  }
  o = vec4(s/n, mix(1., R, uMark)); }   // uMark: say in alpha how blurred it is, for the pass below
`;
// Adds a drawing to the exposure. Each pixel of the finer sum takes the nearest pixel of the drawing, by how near its middle is.
// Where things are blurred every drawing counts the same, or the pixel raster would show
const ADD = `in vec2 vQ; out vec4 o; uniform sampler2D uImg; uniform vec2 uJit, uTo; uniform float uSharp, uBig;
void main(){ vec2 n = vec2(textureSize(uImg, 0)), p = gl_FragCoord.xy/uTo*n; ivec2 i = clamp(ivec2(floor(p + uJit)), ivec2(0), ivec2(n) - 1); vec2 d = vec2(i) + .5 - uJit - p;
  vec4 c4 = texelFetch(uImg, i, 0); vec3 c = c4.rgb; float w = exp(-dot(d, d)*uSharp/(1. + c4.a*c4.a*uBig)) + .01; if(any(isnan(c)) || any(isinf(c))) discard; o = vec4(min(c, vec3(200.))*w, w); }`;
const DOWN = `in vec2 vQ; out vec4 o; uniform sampler2D uImg; uniform vec2 uPix; uniform float uFirst;
vec3 g(vec2 d){ vec4 c = texture(uImg, vQ + d*uPix); return min(c.rgb/max(c.a, 1e-5), vec3(60.)); }
void main(){ vec3 a = g(vec2(-1., -1.)), b = g(vec2(1., -1.)), c = g(vec2(-1., 1.)), d = g(vec2(1., 1.)), e = g(vec2(0.));
  if(uFirst > .5){ vec4 w = 1./(1. + vec4(max(a.r, a.g), max(b.r, b.g), max(c.r, c.g), max(d.r, d.g))); float v = 1./(1. + max(e.r, e.g)); o = vec4((a*w.x + b*w.y + c*w.z + d*w.w + e*v)/(w.x + w.y + w.z + w.w + v), 1.); }
  else o = vec4((a + b + c + d + e)*.2, 1.); }`;
const UP = `in vec2 vQ; out vec4 o; uniform sampler2D uImg, uWide; uniform vec2 uPix;
void main(){ vec3 c = texture(uWide, vQ).rgb*4.; for(int i = 0; i < 9; i++) if(i != 4){ vec2 e = vec2(i % 3 - 1, i/3 - 1); c += texture(uWide, vQ + uPix*e).rgb*(e.x*e.y == 0. ? 2. : 1.); } o = vec4(mix(texture(uImg, vQ).rgb, c/16., .62), 1.); }`;
// One pixel. r: how bright the picture is (log2), g: 1/distance where the focus point is, b: how bright the sun's disc is in the picture
const METER = `in vec2 vQ; out vec4 o; uniform sampler2D uImg, uRaw; uniform vec3 uAim, uSun;
void main(){ float s = 0., w = 0.; vec3 L = vec3(.2126, .7152, .0722);
  for(int y = 0; y < 8; y++) for(int x = 0; x < 12; x++){ vec2 u = (vec2(x, y) + .5)/vec2(12., 8.), d = u - uAim.xy; float k = exp(-dot(d, d)*uAim.z); s += k*log2(max(dot(texture(uImg, u).rgb, L), 1e-4)); w += k; }
  float near = 0.; for(int i = 0; i < 9; i++) near = max(near, textureLod(uRaw, uAim.xy + vec2(i % 3 - 1, i/3 - 1)*.012, 2.).a);
  float sun = 0.; if(uSun.z > .5) for(int i = 0; i < 9; i++) sun += min(dot(textureLod(uRaw, uSun.xy + vec2(i % 3 - 1, i/3 - 1)*.0016, 0.).rgb, L), 40.)/9.;
  o = vec4(s/w, near, sun, 1.); }`;

const FINAL = `out vec4 o; uniform sampler2D uImg, uGlow; uniform vec2 uSize, uAt, uTan; uniform vec4 uSun; uniform vec3 uStar, uWarm, uLow, uHigh; uniform float uGain, uWide, uFringe, uCrisp, uSat, uCurve, uFade, uNoise, uSeed;
vec3 at(vec2 u){ vec4 c = texture(uImg, u); return c.rgb/max(c.a, 1e-5); }
float rnd(vec2 p){ vec3 q = fract(vec3(p.xyx)*vec3(.1031, .1030, .0973) + uSeed); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
void main(){
  vec2 q = gl_FragCoord.xy + uAt, u = q/uSize, v = u*2. - 1.; float r2 = dot(v*uSize, v*uSize)/dot(uSize, uSize);
  vec3 c = at(u); if(uFringe > 0.){ vec2 e = v*r2*uFringe; c.r = at(u + e).r; c.b = at(u - e).b; }
  if(uCrisp > 0.){ vec2 p = 1./uSize; vec3 n = (at(u + vec2(p.x, 0.)) + at(u - vec2(p.x, 0.)) + at(u + vec2(0., p.y)) + at(u - vec2(0., p.y)))*.25; float l = dot(n, vec3(.3, .6, .1)) + .02; c = max(c + clamp((c - n)*uCrisp, -vec3(l*.35), vec3(l*.35)), 0.); }
  c = mix(c, texture(uGlow, u).rgb, .07);
  // A small opening draws rays round the sun, two for each pair of blades
  if(uSun.z > 0.){ vec2 d = (u - uSun.xy)*uSize/uSize.y; float r = length(d) + 1e-4, a = atan(d.y, d.x) + .21, n = uStar.y, k = abs(cos(a*n*.5)), len = uStar.z*(.82 + .18*sin(floor(a*n/3.14159 + .5)*4.7));
    float ray = pow(k, 18. + 900.*r)*exp(-r/len*3.2)/(1. + r*30.)*(1. - smoothstep(len*.7, len*1.6, r)); c += vec3(1., .86, .66)*uSun.z*uStar.x*ray; }
  float t2 = dot(v*uTan, v*uTan); c *= pow(1. + t2, -.8)*(1. - uWide*r2*r2);
  c = flToneMap(max(c*uWarm*uGain, 0.));
  // The look, then the grain of the sensor, strongest in the middle greys
  float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, uSat); c = mix(c, c*c*(3. - 2.*c), uCurve); c *= mix(uLow, uHigh, smoothstep(.1, .8, l)); c = mix(c, vec3(.095, .085, .09) + c*.86, uFade);
  if(uNoise > 0.){ vec3 g = vec3(rnd(q), rnd(q + 71.), rnd(q + 139.)) + vec3(rnd(q + 211.), rnd(q + 307.), rnd(q + 401.)) - 1.; float m = (g.r + g.g + g.b)*.6; c += (m + (g - m*.55)*.45)*uNoise*(.25 + 2.2*sqrt(max(l, 0.))*(1. - clamp(l, 0., 1.))); }
  o = vec4(clamp(c, 0., 1.), 1.); }`;

// Finished looks. low and high tint the shade and the light
export const LOOKS = {
  natural: { name: 'Natural' },
  warm: { name: 'Warm', sat: 1.04, curve: .1, low: [1.02, .99, .95], high: [1.05, 1.005, .9], fade: .12, grain: .006 },
  rich: { name: 'Rich', sat: 1.24, curve: .34, low: [.97, .99, 1.03], high: [1.02, 1, .97] },
  faded: { name: 'Faded', sat: .8, curve: .05, low: [1, 1.02, 1.05], high: [1.03, 1, .94], fade: .75, grain: .01 },
  cool: { name: 'Cool', sat: .92, curve: .16, low: [.92, 1, 1.09], high: [.99, 1.01, 1.02] },
  mono: { name: 'Mono', sat: 0, curve: .42, low: [1, 1, 1], high: [1.015, 1, .975], grain: .012 },
};
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const K = 128000;   // cd/m2 for one unit of light in light.js, where full sunlight is 1

export function makeCamera({ gl, program, head, glsl, quality = 1 }) {
  const P = {}, SRC = { blur: head + `#define TAPS ${[14, 26, 44][quality]}\n` + BLUR, fine: head + '#define TAPS 14\n' + BLUR, add: head + ADD, down: head + DOWN, up: head + UP, meter: head + METER, final: head + glsl + FINAL };
  const prog = k => P[k] ??= program(gl, head + VS, SRC[k]);
  const vao = gl.createVertexArray(), fb = gl.createFramebuffer(), LIVE = [0, 8, 16][quality];
  const o = { mm: 24, film: 36, f: 8, mini: false, ev: 0, warm: 0, look: 'natural', iso: 100, shutter: 1 / 125, blades: 7, point: null };
  let raw = null, soft = null, sum = null, glow = [], wide = [], n = 0, seen = { level: null, near: 0, sun: 0 }, hold = 0, view = null, job = null, one = null, pbo = null, wait = null, state = null, drift = 0, size = [0, 0], sunAt = [0, 0, 0];

  const texture = (fmt, w, h, mips) => { const t = gl.createTexture(), k = mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, k, fmt, w, h);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); return { t, w, h }; };
  const drop = (...L) => { for (const x of L) if (x) gl.deleteTexture(x.t); };
  const fit = (x, fmt, w, h, mips) => { if (x && x.w === w && x.h === h) return x; drop(x); return texture(fmt, w, h, mips); };
  const put = (p, k, unit, t) => { if (!p.u[k]) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.uniform1i(p.u[k], unit); };
  const pass = (k, to, set, w, h) => { const p = prog(k); gl.bindFramebuffer(gl.FRAMEBUFFER, to ? fb : null); if (to) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to.t, 0); gl.viewport(0, 0, w ?? to.w, h ?? to.h); gl.useProgram(p.p); set(p); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const ready = () => { gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.bindVertexArray(vao); };
  const over = () => { for (let i = 0; i < 4; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); };

  // Metres across the lens opening. The toy lens is as wide as if the scene were a model on a table
  const focus = () => seen.near;
  const wideness = () => (o.mini ? Math.min(.05 / Math.max(focus(), 5e-4), 60) * Math.min(1, 2.6 / o.f + .1) : o.mm / 1000 / o.f);
  const perInv = (A, w, tx) => .5 * A * w / (2 * tx);

  const part = N => o.mini ? [wideness(), 'blur'] : [wideness() / Math.sqrt(N) * 1.25, 'fine'];   // what is left to blur in one of N drawings
  function blur(A, k, turn, mark) {   // from raw to soft
    const a = perInv(A, raw.w, view.tx), max = raw.w * (k === 'fine' ? .06 : .045), use = Math.min(max, a * Math.max(focus(), Math.abs(focus() - .8))) > .6;
    soft = fit(soft, gl.RGBA16F, raw.w, raw.h); if (use) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, raw.t); gl.generateMipmap(gl.TEXTURE_2D); }
    pass(k, soft, p => { put(p, 'uImg', 0, raw); gl.uniform1f(p.u.uA, use ? a : 0); gl.uniform1f(p.u.uIn, focus()); gl.uniform1f(p.u.uMax, max); gl.uniform1f(p.u.uTurn, turn); gl.uniform1f(p.u.uMark, mark ? 1 : 0); });
  }
  function add(jit, first, N) {
    const r = sum.w / raw.w, s = Math.max(.3, .56 / r); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); if (first) { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sum.t, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    pass('add', sum, p => { put(p, 'uImg', 0, soft); gl.uniform2f(p.u.uJit, ...jit); gl.uniform2f(p.u.uTo, sum.w, sum.h); gl.uniform1f(p.u.uSharp, .5 / (s * s)); gl.uniform1f(p.u.uBig, N * .3); }); gl.disable(gl.BLEND);
  }
  function shine(src) {         // the glow round bright light
    for (let i = 0; i < 6; i++) { const w = Math.max(2, src.w >> i + 2), h = Math.max(2, src.h >> i + 2); glow[i] = fit(glow[i], gl.RGBA16F, w, h); if (i < 5) wide[i] = fit(wide[i], gl.RGBA16F, w, h); }
    glow.forEach((g, i) => { const s = i ? glow[i - 1] : src; pass('down', g, p => { put(p, 'uImg', 0, s); gl.uniform2f(p.u.uPix, 1 / s.w, 1 / s.h); gl.uniform1f(p.u.uFirst, i ? 0 : 1); }); });
    for (let i = 4; i >= 0; i--) { const w = i === 4 ? glow[5] : wide[i + 1]; pass('up', wide[i], p => { put(p, 'uImg', 0, glow[i]); put(p, 'uWide', 1, w); gl.uniform2f(p.u.uPix, 1 / w.w, 1 / w.h); }); }
  }
  function measure(now) {       // now: wait for the answer. Otherwise it comes a few drawings later
    if (!now && wait) { const s = gl.clientWaitSync(wait, 0, 0); if (s === gl.TIMEOUT_EXPIRED) return; gl.deleteSync(wait); wait = null; const d = new Float32Array(4); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); learn(d); }
    one ??= texture(gl.RGBA16F, 1, 1); const a = o.point || [.5, .55];
    pass('meter', one, p => { put(p, 'uImg', 0, glow[2]); put(p, 'uRaw', 1, raw); gl.uniform3f(p.u.uAim, a[0], 1 - a[1], o.point ? 9 : 3.5); gl.uniform3f(p.u.uSun, sunAt[0], sunAt[1], sunAt[2]); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, one.t, 0);
    if (now) { const d = new Float32Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, d); learn(d, true); return; }
    if (!pbo) { pbo = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, 16, gl.STREAM_READ); }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); wait = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
  }
  // The focus and the exposure glide to where they should be, as a real camera's do
  function learn(d, now) { if (!Number.isFinite(d[0])) return; const k = now || seen.level === null ? 1 : .35; seen.level = (seen.level ?? d[0]) + (d[0] - (seen.level ?? d[0])) * k; seen.sun = d[2]; const was = seen.near; seen.near += (d[1] - seen.near) * k; moved = Math.abs(seen.near - was) > .004 * seen.near + 2e-5 || Math.abs(d[0] - seen.level) > .02; }
  let moved = false;
  // As the page's own eye does it: shade is opened up a little and glare held back, but evening stays evening
  function gain() { if (seen.level === null || !state) return 2 ** o.ev; const g = eyeOpen(2 ** seen.level, state), bright = g * 2 ** seen.level; return g * (bright > .42 ? (.42 / bright) ** .8 : 1) * 2 ** o.ev; }   // (a long lens on the sun: a real camera closes down much further)
  // The brightness of the real scene in stops at ISO 100
  const ev100 = () => seen.level === null || !state ? 12 : Math.log2(2 ** seen.level / state.exposure * K * 100 / 12.5);

  function develop(src, to, w, h, x = 0, y = 0, W = w, H = h, plain = false, full = 1) {
    const L = plain ? LOOKS.natural : LOOKS[o.look] || LOOKS.natural, tiny = Math.min(1, Math.max(0, (o.f - 6) / 8)), k = o.warm, m = 1 / (.2126 * (1 + .16 * k) + .7152 + .0722 * (1 - .3 * k));
    pass('final', to, p => { const u = p.u; put(p, 'uImg', 0, src); put(p, 'uGlow', 1, wide[0]); gl.uniform2f(u.uSize, W, H); gl.uniform2f(u.uAt, x, y); gl.uniform2f(u.uTan, view.tx, view.ty); gl.uniform4f(u.uSun, sunAt[0], sunAt[1], sunAt[2] && !o.mini ? seen.sun * tiny : 0, 0); gl.uniform3f(u.uStar, .8, o.blades % 2 ? o.blades * 2 : o.blades, .1 + .16 * tiny);
      gl.uniform3f(u.uWarm, (1 + .16 * k) * m, m, (1 - .3 * k) * m); gl.uniform1f(u.uGain, gain()); gl.uniform1f(u.uWide, .42 * Math.max(0, 1 - Math.log2(o.f / 1.4) / 3)); gl.uniform1f(u.uFringe, plain ? 0 : .0005); gl.uniform1f(u.uCrisp, plain ? 0 : full > 1 ? .5 : .3);
      gl.uniform1f(u.uSat, L.sat ?? 1); gl.uniform1f(u.uCurve, L.curve || 0); gl.uniform1f(u.uFade, L.fade || 0); gl.uniform3fv(u.uLow, L.low || [1, 1, 1]); gl.uniform3fv(u.uHigh, L.high || [1, 1, 1]);
      gl.uniform1f(u.uNoise, plain ? 0 : (.0045 * Math.sqrt(o.iso / 100) ** .8 + (L.grain || 0) * 2) * (full > 1 ? 1 : .6)); gl.uniform1f(u.uSeed, full > 1 ? .37 : .11); }, w, h);
  }

  // What scene.js asks for each drawing
  const lensing = {
    to: null,
    begin(v, W, H) {
      view = v; size = [W, H]; raw = fit(raw, gl.RGBA16F, W, H, true); lensing.to = raw; const i = job ? job.i : v.refine ? n : 0, N = job ? job.N : v.refine ? LIVE : 1;
      const d = state?.sunDir; if (d) { const sa = Math.sin(v.az), ca = Math.cos(v.az), sp = Math.sin(v.pitch), cp = Math.cos(v.pitch), f = sa * cp * d[0] + sp * d[1] - ca * cp * d[2], x = (ca * d[0] + sa * d[2]) / f / v.tx * .5 + .5, y = (-sa * sp * d[0] + cp * d[1] + ca * sp * d[2]) / f / v.ty * .5 + .5; sunAt = [x, y, f > 0 && x > -.05 && x < 1.05 && y > -.05 && y < 1.05 ? 1 : 0]; }
      if (N < 2) { hold = [0, 0]; return { shift: [0, 0], move: [0, 0], seconds: 0, turn: 0 }; }
      // Points of the opening lie on a sunflower spiral, taken in a mixed order so that time and place don't go together
      const s = (i * 7 + (N % 7 ? 0 : Math.floor(i * 7 / N))) % N, r = o.mini ? 0 : Math.sqrt((s + .5) / N) * wideness() / 2,   // (the toy lens is tens of metres wide: moving the eye that far would put it in a hill)
         a = s * 2.39996, m = [Math.cos(a) * r, Math.sin(a) * r], j = hold = [halton(i + 1, 2) - .5, halton(i + 1, 3) - .5], q = focus(), t = (halton(i + 1, 5)) * Math.max(o.shutter, 0);
      if (state?.clouds && t > .2) { drift = t; state.clouds.time = (state.clouds.time || 0) + t; }
      return { shift: [m[0] * q / v.tx + 2 * j[0] / W, m[1] * q / v.ty + 2 * j[1] / H], move: m, seconds: t, turn: i * .618034 % 1 };
    },
    done() {
      if (drift) { state.clouds.time -= drift; drift = 0; }
      ready();
      if (job) { blur(...part(job.N), job.i * .7549 % 1, job.keep); if (job.keep) { add(hold, job.i === 0, job.N); job.i++; } else { shine(soft); measure(true); } return over(); }
      if (!view.refine) { n = 0; blur(wideness(), 'blur', 0); shine(soft); measure(false); develop(soft, null, ...size); return over(); }
      sum = fit(sum, gl.RGBA16F, ...size); blur(...part(LIVE), n * .7549 % 1, true); add(hold, n === 0, LIVE); n++; if (n >= LIVE) { shine(sum); develop(sum, null, ...size); n = 0; } over();
    },
  };

  const settle = () => { gl.flush(); const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); return new Promise(ok => { const c = new MessageChannel(), t0 = performance.now(), look = () => { const r = gl.clientWaitSync(s, 0, 0); if (r === gl.TIMEOUT_EXPIRED && performance.now() - t0 < 20000) return setTimeout(look, 2); gl.deleteSync(s); ok(); }; c.port1.onmessage = look; c.port2.postMessage(0); }); };
  const free = () => { drop(raw, soft, sum, ...glow, ...wide); raw = soft = sum = null; glow = []; wide = []; n = 0; };

  // One exposure. expose(w, h, photo) makes one drawing; width, height: the finished picture. budget: ms to spend on it
  async function take({ expose, width, height, budget = [1500, 3200, 4500][quality], most = [20, 48, 96][quality], least = 16, onProgress = () => {}, stop = () => false }) {
    // The drawings are smaller than the picture: they are laid over each other by parts of a pixel
    const top = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 8192), k = Math.min(1, top / Math.max(width, height)), part = [1.5, 1.8, 1.8][quality]; width = Math.round(width * k); height = Math.round(height * k);
    const w = Math.round(width / part), h = Math.round(height / part); free();
    try {
      // First without keeping anything: shadows and clouds settle, the light and the focus are measured, and the device is timed
      job = { i: 0, N: 1, keep: false }; let ms = 0; for (let i = 0; i < 12; i++) { const t = performance.now(), left = expose(w, h, lensing); await settle(); ms = performance.now() - t; if (i > 0 && !left) break; if (stop()) return null; }
      const N = Math.round(Math.min(most, Math.max(least, budget / ms))); sum = texture(gl.RGBA16F, width, height); job = { i: 0, N, keep: true };
      while (job.i < N) { expose(w, h, lensing); await settle(); onProgress(job.i / N); if (gl.isContextLost()) throw new Error('context lost'); if (stop()) return null; }
      ready(); shine(sum);
      // Out of the graphics chip in strips, top first
      const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; const x = canvas.getContext('2d'), S = 256, strip = texture(gl.RGBA8, width, S), data = new Uint8Array(width * S * 4);
      for (let y = 0; y < height; y += S) { const t = Math.min(S, height - y); ready(); develop(sum, strip, width, t, 0, height - y - t, width, height, false, 2); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.readPixels(0, 0, width, t, gl.RGBA, gl.UNSIGNED_BYTE, data); const im = x.createImageData(width, t); for (let r = 0; r < t; r++) im.data.set(data.subarray((t - 1 - r) * width * 4, (t - r) * width * 4), r * width * 4); x.putImageData(im, 0, y); }
      drop(strip);
      // A small one before any look, for the game to judge
      const sw = Math.round(width >= height ? 96 : 96 * width / height), sh = Math.round(width >= height ? 96 * height / width : 96), from = [...glow].reverse().find(g => g.w >= sw && g.h >= sh) || glow[0], tiny = texture(gl.RGBA8, sw, sh), b = new Uint8Array(sw * sh * 4); ready(); develop(from, tiny, sw, sh, 0, 0, sw, sh, true); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.readPixels(0, 0, sw, sh, gl.RGBA, gl.UNSIGNED_BYTE, b); drop(tiny); const small = new ImageData(sw, sh); for (let r = 0; r < sh; r++) small.data.set(b.subarray((sh - 1 - r) * sw * 4, (sh - r) * sw * 4), r * sw * 4);
      onProgress(1); return { canvas, small, drawings: N, ms, width, height };
    } finally { job = null; over(); free(); }
  }
  return { set: v => { Object.assign(o, v); }, get o() { return o; }, live: lensing, light: s => { state = s; }, take, free,
    get moving() { return moved; }, seen: () => ({ ev100: ev100(), focus: focus() > 2e-5 ? 1 / focus() : Infinity, level: seen.level, sun: seen.sun, gain: gain() }),
    // How far off things may be and still look sharp, in metres, for a picture seen whole
    sharp() { const q = focus(), c = .00075 * 2 * (o.film / 2 / o.mm) / wideness(), a = q + c, b = q - c; return [1 / a, b > 1e-5 ? 1 / b : Infinity]; } };
}
