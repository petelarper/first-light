// First Light: everything between the drawn picture and the screen, for WebGL 2.
//   shade where things meet (corners, under trees and cars), buildings and hills mirrored in water,
//   an eye that gets used to shade and glare, glow round bright light, and the tone map.
//
// const post = makePost(gl, { program, head, glsl, quality, use });
//   program(gl, vs, fs) -> { p, u }   links a program and looks up its uniforms
//   head, glsl                        first lines of a shader, and FL_GLSL (light-gl.js)
//   use(p)                            sets the fl uniforms of a program: light.bind(p, 10, state, ...)
//   quality                           0 weak phone (no corner shade, no mirrored buildings), 1 phone, 2 computer
// post.resize(w, h)
// const more = post.draw({ frame, width, height, logFar, tx, ty, basis: { F, R, U }, eye, dt });
//   frame     framebuffer with RGBA16F colour and DEPTH_COMPONENT24, multisampled or not. Alpha is 1 everywhere except on water,
//             where it is 1 - mirror (from flWater)
//   logFar    the one in gl_Position.z = (log2(1 + w)*logFar*2 - 1)*w
//   tx, ty    tangents of half the view's width and height; basis: unit vectors forward, right, up
//   dt        seconds since the last draw. Leave it out, or pass more than 1, to skip getting used to the light
//   returns   true while the eye is still getting used to the light: keep drawing
// It draws to the screen, uses texture units 0 to 5, and leaves depth test and blending off.

const VS = `out vec2 vQ; void main(){ vQ = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(vQ*2. - 1., 0., 1.); }`;

// Distance along the view from the depth buffer, and the point it stands for (x right, y up, z forward, in metres)
const DEPTH = `
uniform highp sampler2D uDepth; uniform float uLogFar; uniform vec2 uT;
float away(float d){ return exp2(d/uLogFar) - 1.; }
vec3 spot(vec2 u, float w){ return vec3((u*2. - 1.)*uT*w, w); }
float grain(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715)))); }
`;

// How much of the sky is hidden by things close by. r: open 0..1, g and b: distance, for joining the picture up again
const SHADE = `in vec2 vQ; out vec4 o; uniform vec2 uPix; ${DEPTH}
vec2 code(float w){ float v = clamp(log2(1. + w)/17., 0., 1.)*255.; return vec2(floor(v)/255., fract(v)); }
void main(){
  ivec2 full = textureSize(uDepth, 0), at = min(ivec2(gl_FragCoord.xy)*2, full - 1);
  float d = texelFetch(uDepth, at, 0).r; if(d > .99999){ o = vec4(1., 1., 1., 1.); return; }
  float w = away(d); vec2 px = 1./vec2(full), u = (vec2(at) + .5)*px; vec3 p = spot(u, w);
  float fade = 1. - smoothstep(1200., 3000., w); if(fade <= 0.){ o = vec4(1., code(w), 1.); return; }
  // The face this pixel lies on, from whichever neighbours are nearest in depth
  ivec2 X = ivec2(2, 0), Y = ivec2(0, 2);
  float l = away(texelFetch(uDepth, max(at - X, ivec2(0)), 0).r), r = away(texelFetch(uDepth, min(at + X, full - 1), 0).r), b = away(texelFetch(uDepth, max(at - Y, ivec2(0)), 0).r), t = away(texelFetch(uDepth, min(at + Y, full - 1), 0).r);
  vec3 ex = abs(l - w) < abs(r - w) ? p - spot(u - vec2(2., 0.)*px, l) : spot(u + vec2(2., 0.)*px, r) - p;
  vec3 ey = abs(b - w) < abs(t - w) ? p - spot(u - vec2(0., 2.)*px, b) : spot(u + vec2(0., 2.)*px, t) - p;
  vec3 n = normalize(cross(ey, ex)); if(dot(n, p) > 0.) n = -n;
  float R = clamp(w*.05, 1.2, 14.), rp = clamp(R/(w*uT.y*2.), .006, .2);         // reach in metres, and as a share of the picture's height
  R = rp*w*uT.y*2.; vec2 asp = vec2(uT.y/uT.x, 1.); float a0 = grain(gl_FragCoord.xy)*6.2832, s = 0.;
  for(int i = 0; i < TAPS; i++){
    float q = (float(i) + .5)/float(TAPS); q *= mix(q, 1., .35); float a = a0 + float(i)*2.39996; vec2 v = u + vec2(cos(a), sin(a))*asp*rp*q;
    if(v.x <= 0. || v.y <= 0. || v.x >= 1. || v.y >= 1.) continue;
    float z = texelFetch(uDepth, ivec2(v*vec2(full)), 0).r; if(z > .99999) continue;
    vec3 e = spot(v, away(z)) - p; float e2 = dot(e, e), up = dot(e, n)/sqrt(e2 + 1e-6);
    s += max(up - .12 - .0006*w/R, 0.)*(1. - smoothstep(.5*R*R, 2.2*R*R, e2));
  }
  float open = pow(clamp(1. - s*3.9/float(TAPS), 0., 1.), 1.5);
  o = vec4(mix(1., open, fade), code(w), 1.);
}`;
// Smooths the grain of the pass above without crossing edges
const SMOOTH = `in vec2 vQ; out vec4 o; uniform sampler2D uImg;
float far(vec4 c){ return c.g + c.b/255.; }
void main(){ ivec2 i = ivec2(gl_FragCoord.xy), m = textureSize(uImg, 0) - 1; vec4 c = texelFetch(uImg, i, 0); float s = 0., w = 0., z = far(c);
  for(int y = -2; y <= 1; y++) for(int x = -2; x <= 1; x++){ vec4 q = texelFetch(uImg, clamp(i + ivec2(x, y), ivec2(0), m), 0); float k = max(1. - abs(far(q) - z)*900., .001); s += q.r*k; w += k; }
  o = vec4(s/w, c.gba); }`;
// Halves a picture; the first time also tames lone blinding pixels
const DOWN = `in vec2 vQ; out vec4 o; uniform sampler2D uImg; uniform vec2 uPix; uniform float uFirst;
vec3 g(vec2 d){ vec3 c = texture(uImg, vQ + d*uPix).rgb; if(any(isnan(c)) || any(isinf(c))) return vec3(0.); return min(c, vec3(40.)); }
void main(){ vec3 a = g(vec2(-1., -1.)), b = g(vec2(1., -1.)), c = g(vec2(-1., 1.)), d = g(vec2(1., 1.)), e = g(vec2(0.));
  if(uFirst > .5){ vec4 w = 1./(1. + vec4(max(a.r, a.g), max(b.r, b.g), max(c.r, c.g), max(d.r, d.g))); float v = 1./(1. + max(e.r, e.g)); o = vec4((a*w.x + b*w.y + c*w.z + d*w.w + e*v)/(w.x + w.y + w.z + w.w + v), 1.); }
  else o = vec4((a + b + c + d)*.2 + e*.2, 1.); }`;
// Doubles the wider glow and adds it to the narrower one
const UP = `in vec2 vQ; out vec4 o; uniform sampler2D uImg, uWide; uniform vec2 uPix;
void main(){ vec3 c = texture(uWide, vQ).rgb*4.;
  c += (texture(uWide, vQ + uPix*vec2(1., 0.)).rgb + texture(uWide, vQ - uPix*vec2(1., 0.)).rgb + texture(uWide, vQ + uPix*vec2(0., 1.)).rgb + texture(uWide, vQ - uPix*vec2(0., 1.)).rgb)*2.;
  c += texture(uWide, vQ + uPix).rgb + texture(uWide, vQ - uPix).rgb + texture(uWide, vQ + uPix*vec2(1., -1.)).rgb + texture(uWide, vQ + uPix*vec2(-1., 1.)).rgb;
  o = vec4(mix(texture(uImg, vQ).rgb, c/16., .62), 1.); }`;
// One pixel: how far the eye has opened. The light of the moment (flFill, flSunColor) says how bright an open view would be
const EYE = `in vec2 vQ; out vec4 o; uniform sampler2D uImg, uWas; uniform float uKeep;
void main(){ float s = 0., w = 0.; vec3 L = vec3(.2126, .7152, .0722);
  for(int y = 0; y < 8; y++) for(int x = 0; x < 12; x++){ vec2 u = (vec2(x, y) + .5)/vec2(12., 8.), d = u - vec2(.5, .45); float k = exp(-dot(d, d)*3.5); s += k*log2(max(dot(texture(uImg, u).rgb, L), 1e-4)); w += k; }
  float seen = exp2(s/w), open = dot(flFill[0], L)/3.1416*.34 + dot(flSunColor, L)*max(flSunDir.y, 0.)*.05 + .02;
  float want = clamp(pow(open/seen, open > seen ? .68 : .45), .66, 1.95), was = texelFetch(uWas, ivec2(0), 0).r; if(!(was > .1 && was < 9.)) was = want;
  o = vec4(mix(want, was, uKeep), 0., 0., 1.); }`;

// Hills and buildings in the water, at half size: follows the mirrored ray through the picture. a: how surely it met something.
// Each pixel looks a little higher or lower, as rough water does, and the pass after this one smooths that into a streak
const MIRROR = `in vec2 vQ; out vec4 o; uniform sampler2D uImg; uniform vec3 uF, uR, uU, uAt; ${DEPTH}
void main(){
  o = vec4(0.); ivec2 at = ivec2(vQ*vec2(textureSize(uImg, 0))); float d = texelFetch(uDepth, at, 0).r; if(d > .99999 || texelFetch(uImg, at, 0).a > .97) return;
  float w = away(d), n1 = grain(gl_FragCoord.xy), n2 = grain(gl_FragCoord.yx + 17.); vec3 q = spot(vQ, w), p = uAt + uR*q.x + uU*q.y + uF*q.z, V = normalize(uAt - p); float dist = length(uAt - p), rough;
  vec2 g = flWaves(p.xz + flAnchor, flFoot(V, dist, uT.y*4./float(textureSize(uImg, 0).y)), .2, rough);
  g = g*.3 - normalize(V.xz + 1e-5)*(n2 - .3)*sqrt(rough)*.28;
  vec3 r = reflect(-V, normalize(vec3(-g.x, 1., -g.y))); r.y = max(abs(r.y), .002); r = normalize(r);
  vec3 rv = vec3(dot(r, uR), dot(r, uU), dot(r, uF)); float T = 9000., up = rv.y - uT.y*rv.z;      // the ray's end: far off, over the top of the picture, or behind the viewer
  if(up > 1e-5) T = min(T, (uT.y*q.z - q.y)/up); if(rv.z < 0.) T = min(T, (q.z - .2)/-rv.z); if(T <= 0.) return;
  float z1 = q.z + rv.z*T, was = 0.;
  for(int i = 0; i < STEPS; i++){                                // steps of even length on the screen, so that no tower is stepped over
    float a = (float(i) + n1 + .15)/float(STEPS); a *= a; float t = T*a*q.z/(z1 + a*(q.z - z1)); if(t > T) break;
    vec3 s = q + rv*t; vec2 u = s.xy/(s.z*uT)*.5 + .5; if(u.x < 0. || u.x > 1. || u.y > 1. || u.y < 0.) break;
    float z = textureLod(uDepth, u, 0.).r, sw = away(z);
    if(z < .99999 && s.z > sw && s.z - sw < max(abs(rv.z)*(t - was)*1.5, sw*.04) && textureLod(uImg, u, 0.).a > .97){
      float lo = was, hi = t; for(int j = 0; j < 4; j++){ float m = (lo + hi)*.5; vec3 e = q + rv*m; vec2 v = e.xy/(e.z*uT)*.5 + .5; if(e.z > away(textureLod(uDepth, v, 0.).r)){ hi = m; u = v; } else lo = m; }
      vec4 m = textureLod(uImg, u, 0.); vec2 e = min(u, 1. - u); float hit = smoothstep(0., .06, min(e.x, e.y)); if(m.a > .97 && !any(isnan(m)) && !any(isinf(m))) o = vec4(min(m.rgb, vec3(12.))*hit, hit); return; }
    was = t;
  }
}`;
const STREAK = `in vec2 vQ; out vec4 o; uniform sampler2D uImg, uSea;
void main(){ o = vec4(0.); ivec2 i = ivec2(gl_FragCoord.xy), m = textureSize(uImg, 0) - 1; if(texture(uSea, vQ).a > .97) return; float n = 0.;
  for(int y = -4; y <= 4; y++) for(int x = -1; x <= 1; x++){ ivec2 q = clamp(i + ivec2(x, y), ivec2(0), m); if(texelFetch(uSea, min(q*2, textureSize(uSea, 0) - 1), 0).a > .97) continue; float k = exp(-float(y*y)*.09 - float(x*x)*.5); o += texelFetch(uImg, q, 0)*k; n += k; }
  o /= max(n, 1e-3); }`;

const FINAL = `in vec2 vQ; out vec4 o; uniform sampler2D uImg, uGlow, uShade, uWas, uMirror; ${DEPTH}
float far(vec4 c){ return c.g + c.b/255.; }
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy); vec4 c4 = texelFetch(uImg, at, 0); vec3 c = c4.rgb; float d = texelFetch(uDepth, at, 0).r;
#if QUALITY > 0
  if(d < .99999){
    float w = away(d); vec3 L = vec3(.2126, .7152, .0722);
    // Water: what the mirrored rays met goes where the sky was
    if(c4.a < .97){
      vec4 m = texture(uMirror, vQ); c = mix(c, m.rgb/max(m.a, 1e-4)*.62, .75*(1. - c4.a)*min(m.a, 1.)*exp(-w*dot(flHazeExt + flAirExt, vec3(.333))));
    } else {
      // Corner shade takes away light of the sky, not of the sun: bright, sunlit things keep most of theirs
      ivec2 h = textureSize(uShade, 0) - 1; vec2 f = vec2(at)*.5; ivec2 b = ivec2(f); f -= vec2(b); float s = 0., n = 0., z = clamp(log2(1. + w)/17., 0., 1.);
      for(int i = 0; i < 4; i++){ ivec2 e = ivec2(i & 1, i >> 1); vec4 q = texelFetch(uShade, min(b + e, h), 0); vec2 m = mix(1. - f, f, vec2(e)); float k = m.x*m.y*max(1. - abs(far(q) - z)*700., .002) + 1e-5; s += q.r*k; n += k; }
      float a = max(s/n, mix(.6, .2, smoothstep(3., 9., w))), l = dot(c, L), sky = dot(flFill[0], L)/3.1416;
      a = mix(a, 1., .6*smoothstep(sky*.6, sky*1.7 + .001, l)); a = mix(1., a, exp(-w*dot(flHazeExt + flAirExt, vec3(.5))));
      c *= pow(vec3(a), vec3(.94, 1., 1.05));
    }
  }
#endif
  if(any(isnan(c)) || any(isinf(c))) c = vec3(0.);
#ifdef RAW
  o = vec4(min(c, vec3(400.)), 1./max(away(d), .05)); return;   // for the camera: plain light, and one over how far off it is
#endif
  c = mix(c, texture(uGlow, vQ).rgb, .075);
  c *= texelFetch(uWas, ivec2(0), 0).r;
  vec2 v = vQ - .5; c *= 1. - .22*dot(v, v);
  o = vec4(flToneMap(c), 1.);
}`;

// How far the eye (EYE above) opens for a picture whose average light, as the mean of the logarithms, is seen. state: from lightState()
const lum = c => .2126*c[0] + .7152*c[1] + .0722*c[2];
export function eyeOpen(seen, state) {
  const r = (lum(state.fill.up)/3.1416*.34 + lum(state.sunColor)*Math.max(state.sunDir[1], 0)*.05 + .02)/seen;
  return Math.min(1.95, Math.max(.66, Math.pow(r, r > 1 ? .68 : .45)));
}

export function makePost(gl, { program, head, glsl, quality = 2, use }) {
  const top = head + (/#define QUALITY/.test(head + glsl) ? '' : `#define QUALITY ${quality}\n`);
  const make = (fs, light, more = '') => program(gl, head + VS, (light ? top + more + glsl : head + more) + fs);
  const P = { down: make(DOWN), up: make(UP), eye: make(EYE, true), final: make(FINAL, true) };
  if (quality > 0) { P.shade = make(SHADE, false, `#define TAPS ${quality > 1 ? 14 : 8}\n`); P.smooth = make(SMOOTH); P.mirror = make(MIRROR, true, `#define STEPS ${quality > 1 ? 32 : 16}\n`); P.streak = make(STREAK); }
  const vao = gl.createVertexArray(), fb = gl.createFramebuffer(), read = gl.createFramebuffer();
  let W = 0, H = 0, S = {}, first = true, calm = 0, seen = '';
  const texture = (fmt, w, h, filter) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return { t, w, h };
  };
  const was = [0, 1].map(() => texture(gl.RGBA16F, 1, 1, gl.NEAREST));
  const free = () => { for (const s of [S.color, S.depth, S.shade, S.smooth, S.mirror, S.streak, ...(S.glow || []), ...(S.sum || [])]) if (s) gl.deleteTexture(s.t); };

  function resize(w, h) {
    if (w === W && h === H) return; free(); W = w; H = h;
    S = { color: texture(gl.RGBA16F, w, h, gl.LINEAR), depth: texture(gl.DEPTH_COMPONENT24, w, h, gl.NEAREST), glow: [], sum: [] };
    if (quality > 0) for (const k of ['mirror', 'streak']) S[k] = texture(gl.RGBA16F, (w + 1) >> 1, (h + 1) >> 1, gl.LINEAR);
    if (quality > 0) for (const k of ['shade', 'smooth']) S[k] = texture(gl.RGBA8, (w + 1) >> 1, (h + 1) >> 1, gl.NEAREST);
    for (let i = 0, k = 2; i < 5; i++, k++) { const a = Math.max(2, w >> k), b = Math.max(2, h >> k); S.glow.push(texture(gl.RGBA16F, a, b, gl.LINEAR)); if (i < 4) S.sum.push(texture(gl.RGBA16F, a, b, gl.LINEAR)); }
  }
  const put = (k, prog, unit, t) => { if (!prog.u[k]) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(prog.u[k], unit); };
  const pass = (prog, to, set) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? fb : null); if (to) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to.t, 0);
    gl.viewport(0, 0, to ? to.w : W, to ? to.h : H); gl.useProgram(prog.p); set(prog); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // to: { t, w, h }, an RGBA16F texture of the same size. Then the picture goes there as plain light with one over the distance in metres as alpha,
  // before glow, eye and tone map (photo mode does those itself), and nothing is drawn to the screen
  function draw({ frame, width, height, logFar, tx, ty, basis, eye, dt, to = null }) {
    resize(width, height);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, frame); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, read);
    gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, S.color.t, 0); gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, S.depth.t, 0);
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT | (quality > 0 || to ? gl.DEPTH_BUFFER_BIT : 0), gl.NEAREST);
    if (gl.invalidateFramebuffer) gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindVertexArray(vao);
    const view = p => { put('uDepth', p, 3, S.depth.t); gl.uniform1f(p.u.uLogFar, logFar); gl.uniform2f(p.u.uT, tx, ty); };
    if (quality > 0) { pass(P.shade, S.shade, view); pass(P.smooth, S.smooth, p => put('uImg', p, 0, S.shade.t));
      pass(P.mirror, S.mirror, p => { use(p.p); view(p); put('uImg', p, 0, S.color.t); gl.uniform3fv(p.u.uF, basis.F); gl.uniform3fv(p.u.uR, basis.R); gl.uniform3fv(p.u.uU, basis.U); gl.uniform3fv(p.u.uAt, eye); });
      pass(P.streak, S.streak, p => { put('uImg', p, 0, S.mirror.t); put('uSea', p, 1, S.color.t); }); }
    if (to) { P.raw ??= make(FINAL, true, '#define RAW\n'); pass(P.raw, to, p => { use(p.p); view(p); put('uImg', p, 0, S.color.t); if (quality > 0) { put('uShade', p, 2, S.smooth.t); put('uMirror', p, 5, S.streak.t); } });
      for (let i = 0; i < 6; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); return false; }
    // Glow: halved five times from a quarter size down, then added up again from the widest
    S.glow.forEach((g, i) => { const src = i ? S.glow[i - 1] : S.color; pass(P.down, g, p => { put('uImg', p, 0, src.t); gl.uniform2f(p.u.uPix, 1 / src.w, 1 / src.h); gl.uniform1f(p.u.uFirst, i ? 0 : 1); }); });
    for (let i = 3; i >= 0; i--) { const wide = i === 3 ? S.glow[4] : S.sum[i + 1]; pass(P.up, S.sum[i], p => { put('uImg', p, 0, S.glow[i].t); put('uWide', p, 1, wide.t); gl.uniform2f(p.u.uPix, 1 / wide.w, 1 / wide.h); }); }
    // The eye
    const now = [...eye, ...basis.F].map(v => v.toFixed(3)).join(), jump = first || !(dt >= 0 && dt < 1); first = false;
    calm = now !== seen ? 0 : calm + (jump ? 9 : dt); seen = now; was.reverse();
    pass(P.eye, was[0], p => { use(p.p); put('uImg', p, 0, S.glow[3].t); put('uWas', p, 1, was[1].t); gl.uniform1f(p.u.uKeep, jump ? 0 : Math.exp(-dt * 1.5)); });
    pass(P.final, null, p => {
      use(p.p); view(p); put('uImg', p, 0, S.color.t); put('uGlow', p, 1, S.sum[0].t); if (quality > 0) put('uShade', p, 2, S.smooth.t); put('uWas', p, 4, was[0].t);
      if (quality > 0) put('uMirror', p, 5, S.streak.t);
    });
    for (let i = 0; i < 6; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.bindVertexArray(null); return calm < 3;
  }
  function dispose() { free(); was.forEach(w => gl.deleteTexture(w.t)); Object.values(P).forEach(p => gl.deleteProgram(p.p)); gl.deleteFramebuffer(fb); gl.deleteFramebuffer(read); gl.deleteVertexArray(vao); W = H = 0; }
  // jump(): the next draw gets used to the light at once, after travelling somewhere else
  return { resize, draw, dispose, jump() { first = true; } };
}
