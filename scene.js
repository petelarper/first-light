// Draws the land and the sky. The land is one wedge-shaped mesh that always fans out from the camera, so detail goes where the
// picture needs it: every vertex looks its height up in the grids of terrain.js.
import { bridge } from './bridge.js';
import { makeLand } from './terrain.js';
import { makeLight } from './light-adapter.js';
import { makeCityLayer, QUALITY } from './city-layer.js';
import { makePost } from './light-post.js';
import { seasonOf } from './plants.js';
import { makeStill } from './still.js';
import { HEAD, GRID, SEG, FAR, LAND_VS, LAND_FS } from './land-gl.js';

const CURVE = 14640000; // CURVE: twice the earth's radius, stretched a little for refraction

// Things built of plain faces: the bridge
const SOLID_VS = HEAD + `
layout(location = 0) in vec3 aP; layout(location = 1) in vec3 aN; layout(location = 2) in vec4 aM; uniform mat4 uVP; uniform float uLogFar; out vec3 vP, vN; out vec4 vM; uniform vec3 uEye; uniform float uPix;
// A rope is never thinner than a pixel, or it breaks into dots. A pair too close together to tell apart is drawn as one
void main(){ vP = aP; vN = aN; vM = aM; if(aM.w > 5.5 && aM.w < 6.5) { float px = distance(aP, uEye)*uPix; vP += aN*max(0., px*.8 - .075) + vec3(aM.x, 0., aM.z)*smoothstep(.12, .24, px); vM.xz = vec2(0.); } gl_Position = uVP*vec4(vP, 1.); float w = max(gl_Position.w, .05); gl_Position.z = (log2(1. + w)*uLogFar*2. - 1.)*gl_Position.w; }`;
const SOLID_FS = L => HEAD + L.glsl + `
in vec3 vP, vN; in vec4 vM; out vec4 o; uniform vec3 uEye;
float bH(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
float bN(vec2 p){ vec2 i = floor(p), f = p - i; f = f*f*(3. - 2.*f); return mix(mix(bH(i), bH(i + vec2(1., 0.)), f.x), mix(bH(i + vec2(0., 1.)), bH(i + 1.), f.x), f.y); }
// A line of half width h at distance d, softened over a pixel
float bL(float d, float h, float e){ return clamp((h - abs(d))/e + .5, 0., 1.); }
void main(){
  vec3 V = normalize(uEye - vP), n = normalize(vN), q = vM.xyz; float px = max(length(fwidth(vP))*.6, .002); int k = int(vM.w + .5); if(k == 6) k = 0;
  vec2 g = fwidth(q.xy); vec2 s = abs(n.y) > .7 ? q.xz : vec2(q.x + q.z, q.y); vec3 c = vec3(.285, .062, .030); float ao = 1.; vec3 lamp = vec3(0.);
  float near = 1. - smoothstep(.1, .6, px), old = bN(vec2(s.x*.55, s.y*.045)), blot = bN(s*.13 + 3.); 
  if(k == 0 || k == 3){ // red lead paint: runs of rust and salt, plate joints, rows of rivets
    c *= mix(1., (.80 + .28*old)*(.86 + .26*blot), 1. - smoothstep(1., 9., px)); c = mix(c, c*vec3(.62, .55, .60), .5*smoothstep(.62, .85, old*blot*1.9)*near); vec2 p = abs(fract(s/vec2(1.1, 3.4)) - .5)*vec2(1.1, 3.4);
    c *= 1. - .22*near*max(bL(p.x - .55, .012, px), bL(p.y - 1.7, .025, px)); float r = length(vec2(p.x - .45, (fract(s.y/.22) - .5)*.22)); c *= 1. + .22*(1. - smoothstep(.02, .02 + px, r))*(1. - smoothstep(.01, .06, px)); }
  if(k == 3){ // posts every 7.6 m with a slope between, and nothing behind them. From afar it is a darker band
    float y = q.y - floor(q.y), e = max(g.x, .02), t = q.x/7.62, f = fract(t), up = mod(floor(t), 2.) < .5 ? f : 1. - f, top = 70. + 6.*(1. - (q.x - 638.)*(q.x - 638.)/962361.), h = clamp((q.y - top + 7.2)/6., 0., 1.);
    float far = smoothstep(.3, 1.9, max(g.x, g.y)), m = max(bL(min(f, 1. - f)*7.62, .24 + far*1.6, e), bL((h - up)*6.*.79, .26 + far*2.6, max(g.y, .02) + e*.6)); if(m < .5 && far < .98) discard; c *= mix(1., .55, far); }
  else if(k == 4){ float e = max(g.x, .004), m = max(bL(abs(fract(q.x/.26) - .5)*.26, .035, e), step(abs(fract(q.x/3.8) - .5)*3.8, .1)); float far = smoothstep(.08, .22, g.x); if(far < .5 && m < .5) discard; if(far >= .5 && q.y - 70. - 6.*(1. - (q.x - 638.)*(q.x - 638.)/962361.) < 1.05) discard; }
  else if(k == 1){ c = vec3(.40, .375, .335)*(.72 + .36*old)*(.85 + .3*blot); vec2 p = abs(fract(s/vec2(4.8, 1.6)) - .5)*vec2(4.8, 1.6); c *= 1. - .18*near*max(bL(p.x - 2.4, .02, px), bL(p.y - .8, .02, px)); if(q.y < 9.) c = mix(vec3(.10, .105, .075), c, smoothstep(1., 4.5, q.y + 2.*old)); }
  else if(k == 2){ float z = abs(q.z); c = vec3(.105, .102, .098)*(.85 + .3*bN(q.xz*vec2(.05, 1.6)))*(1. - .1*bN(q.xz*vec2(.3, .4))); float e = max(fwidth(q.z), .01), dash = step(fract(q.x/12.), .3), a = 1. - smoothstep(.3, 1.2, e); float l = max(bL(abs(z - 3.1), .07, e)*dash, bL(abs(z - 6.2), .07, e)*dash); c = mix(c, vec3(.62), l*a); c = mix(c, vec3(.62, .42, .06), bL(z - .22, .07, e)*a); }
  else if(k == 7) c = vec3(.02, .025, .03);
  else if(k > 7){ c = k == 8 ? vec3(.62, .62, .60) : k == 9 ? vec3(.03, .033, .037) : k == 10 ? vec3(.30, .32, .34) : k == 11 ? vec3(.16, .018, .014) : vec3(.03, .07, .14); float up = q.y - 70. - 6.*(1. - (q.x - 638.)*(q.x - 638.)/962361.); if(abs(n.y) < .5 && up > .55 && up < .8){ float side = fract((q.z + 9.3)/3.1)*3.1 - 1.55; bool ends = abs(dFdx(q.x)) + abs(dFdy(q.x)) < (abs(dFdx(q.z)) + abs(dFdy(q.z)))*.05; if(ends && abs(side) > .5){ lamp = vec3(1., .85, .6)*1.4; c = vec3(.5); } } }
  else if(k == 5){ c = vec3(.7, .6, .42); lamp = vec3(1., .62, .26)*1.6; }
  if(k == 0 && abs(n.x) > .5) ao = 1.; if(n.y < -.5) ao = .5; if(dot(n, V) < 0. && (k == 3 || k == 4)) n = -n;
  vec3 r = lightLand(c, n, V, ao, lightShadow(vP + n*2.), 0.); r += lamp*smoothstep(.05, -.09, flSunDir.y)*(lightFill().g*9. + .012);
  float f = k == 0 ? .04 + .3*pow(1. - max(dot(n, V), 0.), 5.) : k > 6 ? .08 + .5*pow(1. - max(dot(n, V), 0.), 4.) : 0.; if(f > 0.){ vec3 w = reflect(-V, n); w.y = abs(w.y); r = mix(r, lightSky(w), f*.6); }
  o = vec4(lightHaze(r, uEye, vP), 1.); }`;
const SKY_VS = HEAD + `out vec2 vQ; void main(){ vQ = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2)*2. - 1.; gl_Position = vec4(vQ, 1., 1.); }`;
const SKY_FS = L => HEAD + L.glsl + `
in vec2 vQ; out vec4 o; uniform vec3 uR, uU, uF; uniform highp sampler2D uLow; uniform float uLowOn;
void main(){
  vec4 low = vec4(0.); if(uLowOn > .5){ vec2 q = vQ*.5 + .5, e = (QUALITY > 1 ? .6 : .8)/vec2(textureSize(uLow, 0)); low = (texture(uLow, q + e) + texture(uLow, q - e) + texture(uLow, q + vec2(e.x, -e.y)) + texture(uLow, q + vec2(-e.x, e.y)))*.25; }
  o = vec4(lightSkyFull(normalize(uF + uR*vQ.x + uU*vQ.y), low), 1.); }`;
// The low clouds have real depth, which is a lot of work: they are drawn at half the size first
const LOW_FS = L => HEAD + L.glsl + `
in vec2 vQ; out vec4 o; uniform vec3 uR, uU, uF; void main(){ o = lightLowClouds(normalize(uF + uR*vQ.x + uU*vQ.y)); if(any(isnan(o)) || any(isinf(o))) o = vec4(0.); }`;
export function program(gl, vs, fs) {
  const p = gl.createProgram(), sh = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([t, s]) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); return x; });
  gl.linkProgram(p); let u = null;
  // The answer is only asked for when the program is first used: until then the browser builds many programs side by side
  const names = () => { if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(sh.map(x => gl.getShaderInfoLog(x)).join('\n') + gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i), k = a.name.replace('[0]', ''); u[k] = gl.getUniformLocation(p, a.name); } sh.forEach(x => gl.deleteShader(x)); return u; };
  const side = gl.getExtension('KHR_parallel_shader_compile');
  return { p, get u() { return u ??= names(); }, get ready() { return !!u || !side || gl.getProgramParameter(p, side.COMPLETION_STATUS_KHR); } };
}

export function makeScene(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: new URLSearchParams(location.search).has("still") });
  if (!gl) return null;
  const hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  let rock = 1, place = null;
  const L = makeLight(gl), ground = makeLand(gl);
  // Another land, in the same drawing context. All of what has come so far goes up at once
  function load(T) { place = T; rock = T.rock; ground.open(T); ground.pump(Infinity, () => {}); L.load(ground.G); solid(bridge(T)); city.clear(); post.jump(); }
  // A little of the land that has arrived since. Returns whether the picture has changed
  const pump = () => ground.pump(2.5e6, k => L.touch(k));
  function shift(T, dx, dz) { L.shift(dx, dz); solid(bridge(T)); }
  const span = { vao: gl.createVertexArray(), b: [gl.createBuffer(), gl.createBuffer(), gl.createBuffer()], n: 0 };
  function solid(m) { span.n = m ? m.pos.length / 3 : 0; if (!m) return; span.fine = m.fine; span.ends = m.ends; gl.bindVertexArray(span.vao); [m.pos, m.nor, m.mat].forEach((d, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, span.b[i]); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, i > 1 ? 4 : 3, gl.FLOAT, false, 0, 0); }); gl.bindVertexArray(null); }
  // How far the eye is from the bridge: its finest parts are left out from more than 1.5 km
  const spanAway = e => { const [a, b] = span.ends, u = b.map((v, i) => v - a[i]), l = u[0] * u[0] + u[2] * u[2], t = Math.max(-.4, Math.min(1.4, ((e[0] - a[0]) * u[0] + (e[2] - a[2]) * u[2]) / l)); return Math.hypot(e[0] - a[0] - u[0] * t, e[2] - a[2] - u[2] * t); };
  const city = makeCityLayer(gl, { program, head: HEAD, grid: GRID, L }), steel = program(gl, SOLID_VS, SOLID_FS(L)), land = program(gl, LAND_VS, LAND_FS(L)), sky = program(gl, SKY_VS, SKY_FS(L)), puffs = QUALITY > 0 && hdr ? program(gl, SKY_VS, LOW_FS(L)) : null, post = makePost(gl, { program, head: HEAD, glsl: L.glsl, quality: QUALITY, use: L.use });
  const rest = makeStill(gl, { program, head: HEAD }), none = gl.createVertexArray(), vao = gl.createVertexArray(); let rings = 0, count = 0;
  function mesh(r) {
    rings = r; const I = new Uint32Array(r * SEG * 6); let o = 0;
    for (let k = 0; k < r; k++) for (let s = 0; s < SEG; s++) { const a = k * (SEG + 1) + s, b = a + SEG + 1; I[o++] = a; I[o++] = a + 1; I[o++] = b; I[o++] = b; I[o++] = a + 1; I[o++] = b + 1; }
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); gl.bindVertexArray(null); count = I.length;
  }
  mesh(QUALITY > 1 ? 1000 : 600);

  // What the land and sky are drawn on, several samples to a pixel. light-post.js takes it from there to the screen
  const fmt = hdr ? gl.RGBA16F : gl.RGBA8; let W = 0, H = 0, S = {};
  function resize(w, h) {
    if (w === W && h === H) return; W = w; H = h;
    if (S.rc) { gl.deleteRenderbuffer(S.rc); gl.deleteRenderbuffer(S.rd); gl.deleteFramebuffer(S.f); if (S.low) { gl.deleteTexture(S.low); gl.deleteFramebuffer(S.lf); } }
    S = {};
    const n = Math.max(0, ...[...(gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES) || [])].filter(k => k <= 4));
    S.rc = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, S.rc); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, fmt, w, h);
    S.rd = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, S.rd); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h);
    S.f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, S.f);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, S.rc); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, S.rd);
    if (puffs) {
      S.low = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.low); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, (w + 1) >> 1, (h + 1) >> 1);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      S.lf = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, S.lf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, S.low, 0); gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }
  const bind = (P, k, unit, t) => { if (!P.u[k]) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(P.u[k], unit); };
  const bindA = (P, k, unit, t) => { if (!P.u[k]) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.uniform1i(P.u[k], unit); };
  const grids = P => { const X = ground.tex, [g, c] = ground.uniforms(); bindA(P, 'uH', 0, X.h); bindA(P, 'uS', 1, X.s); bindA(P, 'uC', 2, X.c); bindA(P, 'uT', 3, X.t); bind(P, 'uHF', 4, X.hF); bind(P, 'uSF', 5, X.sF); bind(P, 'uCF', 6, X.cF); bind(P, 'uM', 7, X.m); gl.uniform4fv(P.u.uG, g); gl.uniform4fv(P.u.uGC, c); gl.uniform1f(P.u.uCurve, CURVE); gl.uniform1f(P.u.uRock, rock); };

  // view.photo: the camera of photo mode. begin(view, W, H) -> { shift: [x, y] in half pictures, move: [right, up] in metres, seconds } moves this one drawing;
  // to: the texture it wants instead of the screen (see light-post.js); done() is called after it
  // view: {eye [x,y,z], az, pitch (radians), tx, ty (tangents of the half angles), doy}; light: whatever light-adapter's set() takes
  function draw(view, light) {
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST);
    const cam = view.photo ? view.photo.begin(view, W, H) : null; if (cam) view = { ...view, now: (view.now || 0) + (cam.seconds || 0), eye: [Math.cos(view.az) * cam.move[0] - Math.sin(view.az) * Math.sin(view.pitch) * cam.move[1], Math.cos(view.pitch) * cam.move[1], Math.sin(view.az) * cam.move[0] + Math.cos(view.az) * Math.sin(view.pitch) * cam.move[1]].map((v, i) => v + view.eye[i]) };
    L.place(view.eye, view.anchor || [0, 0], view.now || 0); const waiting = L.set(light, view.hurry); city.shadows(light.sun, view.hurry, view.eye);
    const { eye, az, pitch, tx, ty } = view, sa = Math.sin(az), ca = Math.cos(az), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const F = [sa * cp, sp, -ca * cp], R = [ca, 0, sa], U = [-sa * sp, cp, ca * sp], d = v => -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]);
    const row = (v, k) => [v[0] / k, v[1] / k, v[2] / k, d(v) / k], x = row(R, tx), y = row(U, ty), w = row(F, 1), vp = new Float32Array(16);
    for (let c = 0; c < 4; c++) { vp[c * 4] = x[c]; vp[c * 4 + 1] = y[c]; vp[c * 4 + 2] = 0; vp[c * 4 + 3] = w[c]; }
    L.turn(cam ? cam.turn : view.refine ? rest.n * .618034 % 1 : 0);
    if (cam) { for (let c = 0; c < 4; c++) { vp[c * 4] += cam.shift[0] * w[c]; vp[c * 4 + 1] += cam.shift[1] * w[c]; } }
    else if (view.refine) { const [jx, jy] = rest.shift(); for (let c = 0; c < 4; c++) { vp[c * 4] += 2 * jx / W * w[c]; vp[c * 4 + 1] += 2 * jy / H * w[c]; } } else rest.reset();
    // The wedge just wide enough for the picture
    let half = 0; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const f = cp - b * (ty * (1 + (cam ? Math.abs(cam.shift[1]) : 0))) * sp, r = a * tx * (1 + (cam ? Math.abs(cam.shift[0]) : 0)); half = Math.max(half, f <= .02 ? Math.PI : Math.abs(Math.atan2(r, f))); }
    if (Math.abs(pitch) + Math.atan(ty) > 1.45) half = Math.PI;
    const step = half >= Math.PI ? 2 * Math.PI / SEG : Math.pow(2, Math.ceil(Math.log2(half * 2.02 / (SEG - 2)) * 4) / 4), a0 = half >= Math.PI ? 0 : Math.floor((az - SEG * step / 2) / step) * step;
    const Fs = cam ? F.map((v, i) => v - R[i] * tx * cam.shift[0] - U[i] * ty * cam.shift[1]) : F, rays = P => { const m = (v, k) => v.map(q => q * k); gl.useProgram(P.p); L.use(P.p); gl.uniform3fv(P.u.uF, Fs); gl.uniform3fv(P.u.uR, m(R, tx)); gl.uniform3fv(P.u.uU, m(U, ty)); gl.bindVertexArray(none); }, low = puffs && light.cloud && light.cloud.cover[0] > .01;
    if (low) { gl.bindFramebuffer(gl.FRAMEBUFFER, S.lf); gl.viewport(0, 0, (W + 1) >> 1, (H + 1) >> 1); rays(puffs); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.f); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    const south = place.lat < 0, doy = (view.doy + (south ? 182.5 : 0)) % 365;
    // The city first: the ground is the dearest thing to draw, and what stands in front of it hides much of it
    if (span.n) { gl.useProgram(steel.p); grids(steel); L.use(steel.p); gl.uniformMatrix4fv(steel.u.uVP, false, vp); gl.uniform3fv(steel.u.uEye, eye); gl.uniform1f(steel.u.uPix, 2 / (H * Math.hypot(vp[1], vp[5], vp[9]))); gl.uniform1f(steel.u.uLogFar, 1 / Math.log2(FAR * 1.5)); gl.bindVertexArray(span.vao); gl.drawArrays(gl.TRIANGLES, 0, spanAway(eye) < 1500 ? span.n : span.n - span.fine); }
    city.draw(vp, eye, 1 / Math.log2(FAR * 1.5), 2 * ty / H, grids, seasonOf(Math.abs(place.lat), eye[1] + place.elevation, doy, place.med || 0));
    gl.useProgram(land.p); grids(land); L.use(land.p);
    gl.uniformMatrix4fv(land.u.uVP, false, vp); gl.uniform3fv(land.u.uEye, eye); gl.uniform3f(land.u.uWedge, a0, step, 0); gl.uniform1f(land.u.uRings, rings); gl.uniform1f(land.u.uLogFar, 1 / Math.log2(FAR * 1.5));
    gl.uniform1f(land.u.uDoy, doy); gl.uniform1f(land.u.uDry, place.dry || 0); gl.uniform1f(land.u.uMed, place.med || 0); gl.uniform3f(land.u.uClim, Math.abs(place.lat), place.elevation, .5 + .5 * Math.cos((doy - 28) / 365 * 2 * Math.PI)); gl.uniform1f(land.u.uPx, 2 * ty / H); gl.uniform1f(land.u.uWave, (view.now || 0) * .15); city.use(land); gl.uniform2fv(land.u.uAnchor, view.anchor || [0, 0]); gl.uniform1f(land.u.uBald, view.bald ?? 1); const B = (city.on || city.area?.early) && city.area; gl.uniform4fv(land.u.uCityBox, B ? B.box : [0, 0, 0, 0]); gl.uniform1f(land.u.uCityWood, B ? B.wood : 0);
    gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0); city.under(vp, eye, 1 / Math.log2(FAR * 1.5), grids, light.sun);
    rays(sky); gl.uniform1f(sky.u.uLowOn, low ? 1 : 0); bind(sky, 'uLow', 0, low ? S.low : null); gl.drawArrays(gl.TRIANGLES, 0, 3); bind(sky, 'uLow', 0, null);
    const settling = post.draw({ frame: S.f, width: W, height: H, logFar: 1 / Math.log2(FAR * 1.5), tx, ty, basis: { F: Fs, R, U }, eye, dt: view.dt, to: cam ? view.photo.to : null });
    if (cam) { view.photo.done(); return waiting; }
    if (view.refine) { rest.take(W, H); return 0; }
    return waiting || (settling ? 1 : 0);
  }
  return { gl, load, pump, flush: () => ground.pump(Infinity, k => L.touch(k)), shift, draw, city, resize, mesh, get rings() { return rings; }, get triangles() { return count / 3; }, L };
}
