// First Light: sky, haze, terrain light and terrain shadows for WebGL 2. Works with light.js. No dependencies.
// Needs only core WebGL 2 plus one of EXT_color_buffer_float / EXT_color_buffer_half_float (for shadows).
// Nothing here filters a 32-bit float texture, and every render target is 16-bit float.

import { CURVE, CLOUD_HEIGHTS } from './light.js';

// ---- Paste this into a fragment shader after `precision highp float; precision highp sampler2DArray;` ----
// Before it you may set: #define FL_SHAFT_STEPS n   (0..12: shade in the haze behind ridges; default 4)
export const FL_GLSL = `
#ifndef QUALITY
#define QUALITY 2
#endif
#ifndef FL_SHAFT_STEPS
#define FL_SHAFT_STEPS 4
#endif
uniform highp sampler2D flSkyTex;           // from lightState().sky
uniform highp sampler2DArray flShadowTex;   // r: shadow height over the ground, g: distance to what casts it / 64, b: shadow height
uniform float flTurn;   // other grain for each drawing that is averaged at rest
uniform vec3 flSunDir, flSunColor, flFill[5], flHazeExt, flAirExt;
uniform vec4 flRect[3];                     // each shadow layer: corner x, z and 1 / size
uniform vec4 flShade;                       // tangent of the sun's altitude, layers in use, haze height, shadows on
uniform vec3 flTexel;                       // metres per shadow texel in each layer
uniform highp sampler2D flCloudTex;         // four seamless noises, each spread evenly over 0..1
uniform vec4 flCloud;                       // cover of the low, middle and high clouds; w: 0 none, else 1
uniform vec4 flCloudMove;                   // drift of the pattern (xy) and its place (zw), in km
uniform vec3 flCloudSun[9];                 // sunlight on each layer: toward the sun, overhead, away from it
uniform vec3 flCloudKind;                    // way of the wind up high (cosine, sine); how tall low clouds pile up, 0..1
uniform float flCloudThrough;               // share of the sun that gets through on average
uniform vec4 flFog;                         // low fog: its top (metres, as worldPos.y), how thick, how softly it ends; w: 0 none, else 1
uniform vec4 flEye;                         // the viewer; w: seconds, for waves
uniform vec2 flAnchor;                      // p.xz + flAnchor names the same spot on the ground however far the origin has moved

float flHG(float c, float g){ float d = 1. + g*g - 2.*g*c; return (1. - g*g)/(12.5664*d*sqrt(d)); }
float flPhase(float c){ return .75*flHG(c, .62) + .17*flHG(c, .9) + .08*flHG(c, -.2); }

// The sky table: air light in the lower half, haze light (without its angle) in the upper half
void flSkyParts(vec3 d, out vec3 air, out vec3 haze){
  float v = sqrt(asin(clamp(d.y, 0., 1.))/1.570796), l = length(d.xz)*length(flSunDir.xz);
  float u = l > 1e-5 ? acos(clamp(dot(d.xz, flSunDir.xz)/l, -1., 1.))/3.141593 : .5;
  vec2 q = vec2(u*${(32 - 1).toFixed(1)} + .5, v*${(40 - 1).toFixed(1)} + .5)/vec2(32., 80.);
  air = texture(flSkyTex, q).rgb; haze = texture(flSkyTex, q + vec2(0., .5)).rgb;
}
// What three colours of light leave out. Away from a low sun the sky near the horizon goes from yellow to rose and lavender; once the
// sun is down the earth's own shadow climbs there as a blue-gray band with the pink belt of Venus over it. Overhead stays a clean blue
vec3 flDusk(vec3 c, vec3 dir){
  float deg = asin(clamp(flSunDir.y, -1., 1.))*57.2958, night = smoothstep(-8., -3.5, deg), e = asin(clamp(dir.y, 0., 1.))*57.2958, l = dot(c, vec3(.2126, .7152, .0722));
  c = mix(c, l*vec3(.62, .97, 1.95), .30*smoothstep(8., 45., e)*night);
  float on = smoothstep(11., 1., deg)*night; if(on <= 0.) return c;
  float toward = dot(dir.xz, flSunDir.xz)/max(length(dir.xz)*length(flSunDir.xz), 1e-4), back = smoothstep(.55, -.75, toward), top = max(-deg, 0.)*1.5 + 1.;
  float belt = exp(-(e - top - 5.)*(e - top - 5.)/49.), low = (1. - smoothstep(top - 1.5, top + 3., e))*smoothstep(3., -.5, deg);
  c = mix(c, l*vec3(1.42, .88, 1.10), belt*back*on*.5); return mix(c, l*vec3(.68, .95, 1.45)*.88, low*back*on*.6);
}
// The sky without the sun's disc
vec3 flSkyGlow(vec3 dir){
  vec3 a, h; flSkyParts(dir, a, h);
  return flDusk(a + h*flPhase(dot(dir, flSunDir)), dir);
}
vec3 flSunDisc(vec3 dir){
  float s = length(dir - flSunDir), e = 1. - smoothstep(.0044, .0050, s);
  return flSunColor*30.*e*(.5 + .5*sqrt(max(1. - s*s/2.5e-5, 0.)));
}

float flLit(vec4 s, float over, float texel, float soft){   // over: metres above the shadow's edge
  float w = max(s.g*64.*.0047, .3 + .25*texel*flShade.x) + soft;
  return smoothstep(-w, w, over);
}
float flLayer(int i, vec3 p, bool ground, float soft){
  vec4 s = texture(flShadowTex, vec3((p.xz - flRect[i].xy)*flRect[i].zw, float(i)));
  return flLit(s, ground ? -s.r : p.y - s.b, flTexel[i], soft);
}
float flVisible(vec3 p, bool ground, float soft){
  if(flShade.w < .5) return 1.;
  int n = int(flShade.y);
  for(int i = 0; i < n; i++){
    vec2 q = abs((p.xz - flRect[i].xy)*flRect[i].zw - .5); float m = max(q.x, q.y);
    if(m >= .5) continue;
    float a = flLayer(i, p, ground, soft), k = smoothstep(.44, .485, m);
    if(k > 0.) a = mix(a, i + 1 < n ? flLayer(i + 1, p, ground, soft) : 1., k);
    return a;
  }
  return 1.;
}
// ---- Clouds: three thin decks at real heights, bent down to the horizon with the earth ----
// How thick a layer is at a point (km): 0 clear .. 1 solid. i: 0 low heaps, 1 middle ripples, 2 high streaks
mat2 flWind(){ return mat2(flCloudKind.x, flCloudKind.y, -flCloudKind.y, flCloudKind.x); }
float flDeck(int i, vec2 p, float cover, out float n){
  float soft;
  if(i == 0){ vec4 a = texture(flCloudTex, p/24.), b = texture(flCloudTex, p/5.3 + .31); n = a.r*.80 + b.g*.20; soft = .22; }
  else if(i == 1){ vec4 a = texture(flCloudTex, p/86. + .17), b = texture(flCloudTex, p/15. + .53); n = a.r*.72 + b.b*.28; soft = .34; }
  else { vec2 q = flWind()*p; vec4 a = texture(flCloudTex, q/210. + .71), b = texture(flCloudTex, q/vec2(190., 40.) + a.gb*vec2(.03, .006)); n = a.r*.5 + b.a*.5; soft = .62; }
  float edge = 1.04 - cover*(1.04 + soft*.6);                    // full cover closes every gap
  return smoothstep(edge, edge + soft, n);
}
vec2 flDrift(int i){ return flCloudMove.zw + flCloudMove.xy*(i == 0 ? 1. : i == 1 ? 1.5 : 2.4); }
vec3 flCloudLight(int i, float along){                            // along: km toward the sun
  float a = clamp(along/220., -1., 1.); vec3 m = flCloudSun[i*3 + 1];
  return a > 0. ? mix(m, flCloudSun[i*3], a) : mix(m, flCloudSun[i*3 + 2], -a);
}
// Under heavy cloud the air itself is darker, right down to the horizon
float flGloom(){ return .4 + .6*smoothstep(0., .4, flCloudThrough); }
// The sky with clouds over it. solid returns how much of what lies behind is hidden
vec3 flClouds(vec3 sky, vec3 dir, out float solid){
  solid = 0.;
  if(flCloud.w < .5 || dir.y < .002) return sky;
  vec2 s = flSunDir.xz/max(length(flSunDir.xz), 1e-4); float c = dot(dir, flSunDir), hd = max(length(dir.xz), 1e-4);
  vec3 under = (flFill[0]*.32 + mix(flFill[3], flFill[2], .5 + .5*dot(dir.xz/hd, s))*.42)/3.141593;
  sky *= flGloom();
  float glow = .55 + 1.7*(.7*flHG(c, .6) + .3*flHG(c, .86));     // thin cloud lights up round the sun
  for(int i = 2; i >= 0; i--){                                   // farthest first
    float cover = i == 0 ? flCloud.x : i == 1 ? flCloud.y : flCloud.z; if(cover < .01) continue;
    float h = i == 0 ? ${(CLOUD_HEIGHTS[0]/1000).toFixed(2)} : i == 1 ? ${(CLOUD_HEIGHTS[1]/1000).toFixed(2)} : ${(CLOUD_HEIGHTS[2]/1000).toFixed(2)}, k, t; h -= flEye.y*.001; if(h < .03) continue; k = 6371.*dir.y; t = (2.*6371.*h + h*h)/(sqrt(k*k + 2.*6371.*h + h*h) + k);
    vec2 p = dir.xz*t, q = p + (flEye.xz + flAnchor)*.001 + flDrift(i); float n, n2, d = flDeck(i, q, cover, n); if(d <= .003) continue;
    // The side toward the sun is bright, the far side and the thick middle are in the cloud's own shade
    float d2 = flDeck(i, q + s*(i == 0 ? .5 : i == 1 ? 1.6 : 5.), cover, n2), thick = i == 0 ? 1. : i == 1 ? .75 : .3;
    float lit = clamp(.62 + (d - d2)*.8 - (i == 0 ? .47 : .56)*d*thick, .03, 1.);
    vec3 col = flCloudLight(i, dot(p, s))*lit*mix(glow, .55, d*thick)*.34 + under*((i == 0 ? 1.35 : 1.12) - .38*d*thick)*(1.3 - .6*n);
    col *= 1./(1. + .35*max(dot(col, vec3(.2126, .7152, .0722)) - .5, 0.));   // (keeps colour in the brightest edges)
    float a = d*(i == 0 ? .97 : i == 1 ? .90 : .62);
    a *= (1. - exp(-60.*dir.y))*smoothstep(.03, .4, h);                                     // the last degree melts into the haze
    vec3 far = exp(-(flHazeExt*(i == 0 ? 500. : 250.) + flAirExt*500.)*min(t, 260.)*.55);
    sky = mix(sky, mix(sky, col, far), a); solid = 1. - (1. - solid)*(1. - a);
  }
  return sky;
}
// Shade of the clouds on the land, sliding with them: 1 full sun
float flCloudShade(vec3 p){
  if(flCloud.w < .5) return 1.;
  float up = max(flSunDir.y, .06), s = 1., n;
  if(flCloud.x > .01) s *= 1. - .92*flDeck(0, (p.xz + flAnchor + flSunDir.xz*(${CLOUD_HEIGHTS[0]}. - p.y)/up)*.001 + flDrift(0), flCloud.x, n);
  if(flCloud.y > .01) s *= 1. - .72*flDeck(1, (p.xz + flAnchor + flSunDir.xz*(${CLOUD_HEIGHTS[1]}. - p.y)/up)*.001 + flDrift(1), flCloud.y, n);
  return s*(1. - .28*flCloud.z);
}
// How much of the sun's disc is seen, 0..1. flGroundSun is for the ground itself; flSunVisibility for any point in the air
float flGroundSun(vec3 worldPos){ return flVisible(worldPos, true, 0.)*flCloudShade(worldPos); }
float flSunVisibility(vec3 worldPos){ return flVisible(worldPos, false, 0.)*flCloudShade(worldPos); }

// Sky toward dir (unit vector), with the sun and any clouds
vec3 flSky(vec3 dir){
  float solid; vec3 c = flClouds(flSkyGlow(dir), dir, solid), sun = flSunDisc(dir);
  return c + sun*(1. - solid)*(1. - solid);
}

// ---- The sky as you look at it: low clouds with real depth, finer high ones, and the colours of dusk ----
// Costs far more than flSky, so it is only for the sky itself. Reflections and windows use flSky, which has the same clouds, flat.
uniform highp sampler3D flCloudVol;         // seamless billows: r large, g small
#if QUALITY > 1
#define FL_CLOUD_STEPS 88
#define FL_CLOUD_LIGHT 5
#elif QUALITY > 0
#define FL_CLOUD_STEPS 32
#define FL_CLOUD_LIGHT 3
#else
#define FL_CLOUD_STEPS 0
#define FL_CLOUD_LIGHT 0
#endif
#if FL_CLOUD_STEPS > 0
// How solid a low cloud is, 0..1. q: km over the ground with the drift added, y: 0 its flat base .. 1 the highest top
float flPuff(vec2 q, float y, float H, float cover, float lod, bool fine){
  if(y <= 0. || y >= 1.) return 0.;
  vec4 big = textureLod(flCloudTex, q/24., lod + 1.5); float n = big.r*.86 + textureLod(flCloudTex, q/5.3 + .31, lod + 3.).g*.14;
  float edge = 1.02 - cover*1.17, e = smoothstep(edge, edge + .34, n); if(e <= 0.) return 0.;
  float s = min(e*mix(.65 + .75*big.b, .8 + 1.05*big.b, flCloudKind.z) - y, y*5.);   // some heaps stay low, others climb; over a heap's own height there is nothing
  if(s < -.36) return 0.;
  float w = 1.15*textureLod(flCloudVol, vec3(q.x, y*H, q.y)/2.9, lod).r - .575, up = smoothstep(.04, .42, y);
  if(fine) w += (textureLod(flCloudVol, vec3(q.x, y*H, q.y)/.93, lod).g - .5)*mix(.75, .42, up);
  return clamp((s + w*.72*(.5 + .5*up))*mix(1.5, QUALITY > 1 ? 4.2 : 3., up), 0., 1.);   // hard on top, ragged and thin below
}
vec4 flHeaps(vec3 dir, float h, float cover, vec3 under, float glow, vec2 s, out float dist){
  float H = mix(1.3 + .9*flCloudKind.z, .7, smoothstep(.45, .9, cover)), k = 6371.*dir.y, h1 = h + H;
  float t0 = (2.*6371.*h + h*h)/(sqrt(k*k + 2.*6371.*h + h*h) + k), t1 = (2.*6371.*h1 + h1*h1)/(sqrt(k*k + 2.*6371.*h1 + h1*h1) + k);
  dist = t0; if(t0 > 150.) return vec4(0.);
  // Long strides through clear air, short ones inside a cloud, and its near face is found exactly
  float wide = (t1 - t0)/float(FL_CLOUD_STEPS)*1.6, slim = min(wide, (.07 + t0*.004)*(72./float(FL_CLOUD_STEPS))), dt = wide, lod = clamp(log2(max(t0*(QUALITY > 1 ? .0013 : .0026), .02)/.045), 0., 5.);
  float t = t0 + dt*fract(flTurn + fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))), T = 1., far = 0.; bool clear = true; vec3 c = vec3(0.);
  vec2 o = (flEye.xz + flAnchor)*.001 + flDrift(0);
  vec3 shade = mix(under, flFill[0]*.24, .55); float dull = mix(.72, 1., smoothstep(.05, .35, flSunDir.y));   // low clouds sit in the haze and take a low sun's red less than high ones
  for(int i = 0; i < FL_CLOUD_STEPS; i++, t += dt){
    if(t > t1) break;
    #define FL_AT(t) flPuff(dir.xz*(t) + o, (dir.y*(t) + (t)*(t)*(1. - dir.y*dir.y)/12742. - h)/H, H, cover, lod, true)
    float d = FL_AT(t); if(d <= .004){ clear = true; dt = wide; continue; }
    if(clear){ clear = false; float lo = max(t - wide, t0), hi = t; for(int j = 0; j < 4; j++){ float m = (lo + hi)*.5; if(FL_AT(m) > .004) hi = m; else lo = m; } t = hi + slim*.5; dt = slim; d = max(FL_AT(t), .004); }
    vec2 p = dir.xz*t; float y = (dir.y*t + t*t*(1. - dir.y*dir.y)/12742. - h)/H, sig = min(13., 3./dt);
    float tau = 0., was = 0., a = .09;                           // toward the sun: how much cloud lies in the way
    for(int j = 0; j < FL_CLOUD_LIGHT; j++){ float m = (was + a)*.5; tau += flPuff(p + o + flSunDir.xz*m, y + flSunDir.y*m/H, H, cover, lod + float(j)*.4, j < 2)*(a - was); was = a; a *= FL_CLOUD_LIGHT > 3 ? 2.1 : 3.; }
    tau *= 9.; vec3 L = dull*flCloudLight(0, dot(p, s)); L = mix(L, vec3(dot(L, vec3(.3, .5, .2))), .18)*.52*(1. - .72*smoothstep(.45, .9, cover));   // (a closed deck shades itself for miles)
    // The base is lit only by sky and ground, gray-blue; the side toward the sun warm
    float top = smoothstep(.0, .5, y); vec3 e = L*(glow*exp(-tau) + .34*exp(-tau*.22)*(.35 + .65*top))*(.6 + .4*d)*(.55 + .45*top) + shade*(.40 + .75*top)*(1.12 - .3*d);
    float a1 = 1. - exp(-d*sig*dt); c += e*a1*T; far += t*a1*T; T *= 1. - a1; if(T < .015) break;
  }
  float a = 1. - T; if(a < .004) return vec4(0.); dist = far/a; return vec4(c/a, min(a*1.015, 1.));
}
#endif
void flCloudSetup(vec3 dir, out vec2 s, out vec3 under, out float glow){
  s = flSunDir.xz/max(length(flSunDir.xz), 1e-4); float c = dot(dir, flSunDir), hd = max(length(dir.xz), 1e-4);
  under = (flFill[0]*.32 + mix(flFill[3], flFill[2], .5 + .5*dot(dir.xz/hd, s))*.42)/3.141593;
  glow = .55 + 1.7*(.7*flHG(c, .6) + .3*flHG(c, .86));
}
vec4 flCloudOver(vec3 sky, vec3 col, float a, int i, float t, float h, vec3 dir){      // colour times cover, and cover, with the air in front
  col *= 1./(1. + .35*max(dot(col, vec3(.2126, .7152, .0722)) - .5, 0.)); a *= (1. - exp(-60.*dir.y))*smoothstep(.03, .4, h);
  vec3 far = exp(-(flHazeExt*(i == 0 ? 500. : 250.) + flAirExt*500.)*min(t, 260.)*(i == 0 ? .7 : .55)); if(i == 0){ far *= exp(-t*.003); a *= .72 + .28*exp(-t*.012); } return vec4(mix(sky, col, far)*a, a);
}
// The low clouds alone, for a picture of half the size drawn before the sky: colour times cover, and cover
vec4 flLowClouds(vec3 dir){
#if FL_CLOUD_STEPS == 0
  return vec4(0.);
#else
  float h = ${(CLOUD_HEIGHTS[0]/1000).toFixed(2)} - flEye.y*.001; if(flCloud.w < .5 || flCloud.x < .01 || dir.y < .002 || h < .03) return vec4(0.);
  vec2 s; vec3 under; float glow, t; flCloudSetup(dir, s, under, glow);
  vec4 v = flHeaps(dir, h, flCloud.x, under, glow, s, t); return v.a <= 0. ? vec4(0.) : flCloudOver(flSkyGlow(dir)*flGloom(), v.rgb, v.a, 0, t, h, dir);
#endif
}
vec3 flCloudsFull(vec3 sky, vec3 dir, vec4 low, out float solid){
#if FL_CLOUD_STEPS == 0
  return flClouds(sky, dir, solid);
#else
  solid = 0.; if(flCloud.w < .5 || dir.y < .002) return sky;
  vec2 s; vec3 under; float glow; flCloudSetup(dir, s, under, glow); sky *= flGloom();
  for(int i = 2; i > 0; i--){
    float cover = i == 1 ? flCloud.y : flCloud.z; if(cover < .01) continue;
    float h = (i == 1 ? ${(CLOUD_HEIGHTS[1]/1000).toFixed(2)} : ${(CLOUD_HEIGHTS[2]/1000).toFixed(2)}) - flEye.y*.001, t, a; vec3 col; if(h < .03) continue;
    {
      float k = 6371.*dir.y; t = (2.*6371.*h + h*h)/(sqrt(k*k + 2.*6371.*h + h*h) + k);
      vec2 p = dir.xz*t, q = p + (flEye.xz + flAnchor)*.001 + flDrift(i); float n, n2, d = flDeck(i, q, cover, n), near = exp(-t*.018);
      if(d <= .003) continue;
      float d2 = flDeck(i, q + s*(i == 1 ? 1.1 : 4.), cover, n2), lod = log2(max(t*.0016/max(dir.y, .05), .03)/.045);
      if(i == 1){                                                // rows of small puffs, each with its own lit side
        vec2 r = mat2(.8, .6, -.6, .8)*q/vec2(2.3, 3.1); r += (texture(flCloudTex, q/70.).ba - .5)*.35;
        vec2 wv = textureLod(flCloudVol, vec3(r, .37), max(lod, 0.)).rg; float w = wv.r*.55 + textureLod(flCloudVol, vec3(r*.43 + .2, .81), max(lod - 1., 0.)).r*.45 + (wv.g - .5)*.2, w2 = textureLod(flCloudVol, vec3(r + mat2(.8, .6, -.6, .8)*s*.22/vec2(2.3, 3.1), .37), max(lod, 0.)).r;
        float g = near*(1. - .55*d); d = clamp(d + (w - .60)*3.*g*(.35 + .65*texture(flCloudTex, q/31. + .4).g)*1.3*smoothstep(0., .25, d), 0., 1.); d2 += (w2 - .50)*2.*g;
      } else {                                                   // ice: long fine hairs drawn out by the wind
        vec2 r = flWind()*q; r.y += 1.6*sin(r.x*.031 + flCloudMove.z) + .5*sin(r.x*.083 + r.y*.05);   // (one slow bend; real fibres are nearly straight)
        float w = texture(flCloudTex, r/vec2(120., 17.)).a*.65 + texture(flCloudTex, r/vec2(47., 5.) + .37).a*.35, tuft = textureLod(flCloudVol, vec3(r/vec2(52., 9.), .6), max(lod - 2., 0.)).g;
        d *= mix(1., smoothstep(.12, 1., w*(.55 + .8*tuft))*1.45, .45 + .45*near)*smoothstep(0., .6, d);
      }
      float thick = i == 1 ? .75 : .3, lit = clamp(.62 + (d - d2)*.8 - (i == 1 ? .34 : .56)*d*thick, .03, 1.);
      col = flCloudLight(i, dot(p, s))*lit*mix(glow, .55, d*thick)*.36 + under*(1.12 - .38*d*thick)*(1.3 - .6*n);
      a = clamp(d, 0., 1.)*(i == 1 ? .90 : .62);
    }
    vec4 v = flCloudOver(sky, col, a, i, t, h, dir); sky = sky*(1. - v.a) + v.rgb; solid = 1. - (1. - solid)*(1. - v.a);
  }
  sky = sky*(1. - low.a) + low.rgb; solid = 1. - (1. - solid)*(1. - low.a);
  return sky;
#endif
}
vec3 flStars(vec3 dir){
  float on = smoothstep(-.09, -.2, flSunDir.y); if(on <= 0. || dir.y < .02) return vec3(0.);
  vec3 a = abs(dir), q = dir*170., id = floor(q), f = fract(q) - .5; float r = fract(sin(dot(id, vec3(12.99, 78.23, 37.72)))*43758.55); if(r < .94) return vec3(0.);
  vec3 o = fract(sin(id.yzx*vec3(91.3, 47.7, 63.1) + r*77.)*917.3)*.5 - .25; float d = length(f - o);
  return mix(vec3(.75, .85, 1.), vec3(1., .85, .7), fract(r*991.))*smoothstep(.16, .0, d)*(.12 + 1.6*pow(fract(r*3571.), 6.))*on*smoothstep(.02, .3, dir.y);
}
// low: what flLowClouds drew at this spot, smoothed
vec3 flSkyFull(vec3 dir, vec4 low){
  float solid, c1 = dot(dir, flSunDir); vec3 a, h; flSkyParts(dir, a, h);
  vec3 sky = flDusk(a + h*(flPhase(c1) + .035*min(flHG(c1, .975), 60.)), dir);     // a small bright aureole hugs the sun
  sky /= 1. + .45*max(dot(sky, vec3(.2126, .7152, .0722)) - .55, 0.);               // and the glow round it rolls off before it swallows the sky
  // Near the horizon the air bends the sun's disc: it is wider than high
  vec3 d2 = normalize(vec3(dir.x, flSunDir.y + (dir.y - flSunDir.y)*(1. + .2*exp(-max(flSunDir.y, 0.)*22.)), dir.z)), sun = flSunDisc(d2) + flStars(dir);
  // The glare a lens (or an eye) puts round the sun: fierce at the edge, gone a hand's width away. Thin cloud lets part of it through
  float s = length(dir - flSunDir); vec3 glare = flSunColor*(5.*exp(-s/.012) + 1.5*exp(-s/.038) + .24*exp(-s/.14))*smoothstep(-.012, .004, flSunDir.y);
  vec3 c = flCloudsFull(sky, dir, low, solid); return c + sun*(1. - solid)*(1. - solid) + glare*(1. - .8*solid);
}

// Light from the whole sky and the ground around on a surface facing n
vec3 flAmbient(vec3 n){
  vec2 s = flSunDir.xz/max(length(flSunDir.xz), 1e-4); float f = dot(n.xz, s); vec3 q = n*n; float f2 = f*f;
  return (flFill[n.y > 0. ? 0 : 1]*q.y + flFill[f > 0. ? 2 : 3]*f2 + flFill[4]*max(1. - q.y - f2, 0.))*1.2;   // (shade stays readable, as on film)
}
// Ground lit by sun, sky and shadow. albedo linear, n unit normal, open: how much of the sky is seen, 0..1
vec3 flTerrainLight(vec3 albedo, vec3 n, vec3 worldPos, float open){
  float nl = max(dot(n, flSunDir), 0.);
  vec3 c = flAmbient(n)*open;
  if(nl > 0.) c += flSunColor*nl*flGroundSun(worldPos);
  return albedo*c/3.141593;
}

// Fog lying in the low ground, over the bay or in a valley, with hills standing out of it
vec3 flLowFog(vec3 c, vec3 eye, vec3 p){
  if(flFog.w < .5) return c;
  vec3 v = p - eye; float t = length(v); vec4 n = texture(flCloudTex, (p.xz + flAnchor)*vec2(.00011, .00016) + flCloudMove.xy*.12);
  float top = flFog.x + (n.r - .5)*90. + (n.g - .5)*35., k = flFog.z, a = (top - eye.y)/k, b = (top - p.y)/k;      // the fog is full below top - k and gone above top
  float fa = clamp(a, 0., 1.), fb = clamp(b, 0., 1.), Ga = a <= 0. ? 0. : a < 1. ? a*a*.5 : a - .5, Gb = b <= 0. ? 0. : b < 1. ? b*b*.5 : b - .5;
  float mean = abs(b - a) < .01 ? .5*(fa + fb) : (Gb - Ga)/(b - a), seen = exp(-flFog.y*mean*t);
  vec3 d = v/max(t, 1e-3), col = (flFill[0]*.62 + mix(flFill[3], flFill[2], .5 + .5*dot(normalize(d.xz + 1e-5), normalize(flSunDir.xz + 1e-5)))*.3)/3.141593 + flSunColor*flCloudThrough*(.05 + .5*flPhase(dot(d, flSunDir)))*(.45 + .75*n.g);
  return mix(col, c, seen);
}
// Air and haze between the eye and a point: far ridges pale, turn blue away from the sun and gold toward it
vec3 flHaze(vec3 color, vec3 camPos, vec3 worldPos){
  color = flLowFog(color, camPos, worldPos);
  vec3 v = worldPos - camPos; float t = length(v); vec3 d = v/max(t, 1e-3);
  float y = v.y/flShade.z, m = exp(-camPos.y/flShade.z)*t*(abs(y) < 1e-3 ? 1. : (1. - exp(-y))/y);
  vec3 th = flHazeExt*m*1.4, ta = flAirExt*t, sum = th + ta, seen = exp(-sum);
  float tw = 1. - smoothstep(-.06, -.004, flSunDir.y);              // at dusk ridges take the blue from higher up, and darken
  vec3 a, h; flSkyParts(normalize(vec3(d.x, max(d.y, .14*tw), d.z)), a, h); float dk = 1. - tw*(.68 - .1*dot(normalize(d.xz), normalize(flSunDir.xz + 1e-5))); a *= dk; h *= dk;
  float lit = 1.;
#if FL_SHAFT_STEPS > 0
  // Haze lying in the shade of a ridge does not glow
  // (few samples, each softened by how far apart they are, so they blend instead of showing as bands or grain)
  // (close by there is too little haze to show it)
  if(max(sum.r, max(sum.g, sum.b)) > .008){ float s = 0., far = min(t, 40000.)/float(FL_SHAFT_STEPS);
    for(int i = 0; i < FL_SHAFT_STEPS; i++) s += flVisible(camPos + d*far*(float(i) + .5), false, far*.05);
    lit = s/float(FL_SHAFT_STEPS); }
#endif
  lit *= flCloudThrough; a *= flGloom();
  // Air lying in the shade of a ridge or below the last sun is lit by the sky overhead alone, and is blue: that is what sets one ridge off from the next
  float la = dot(a, vec3(.2126, .7152, .0722)); a = mix(a, flFill[0]*(la/max(dot(flFill[0], vec3(.2126, .7152, .0722)), 1e-5)), .42*(1. - lit) + .10);
  vec3 air = flDusk(a*(.8 + .2*lit) + h*flPhase(dot(d, flSunDir))*lit, d); air /= 1. + .45*max(dot(air, vec3(.2126, .7152, .0722)) - .55, 0.);   // (rolls off as the sky does in flSkyFull, or far ridges under the sun outshine it)
  return color*seen + air*(1. - seen);
}

// ---- Water ----
// The slope of the waves at a spot (metres, with the anchor added). foot: metres of water in a pixel away from the viewer (xy, as
// a vector) and across (z). calm: 0 open sea .. 1 a pond. Waves too fine for the pixel are left out and returned as rough, the
// spread of their slopes, so far water shimmers without crawling
vec2 flWaves(vec2 p, vec3 foot, float calm, out float rough){
  vec2 g = vec2(0.); float a = 1., len = mix(19., 4., calm), t = flEye.w; rough = mix(.0022, .0006, calm);
  vec2 q = p, z = p*.0021; float gust = .5 + .25*sin(z.x + 1.7*sin(z.y*.8)) + .25*sin(z.y*2.3 + 1.3*sin(z.x*1.9 + 2.));   // smoother and rougher patches
  vec2 y2 = p*.0011 + .9*vec2(sin(p.y*.0017 + 1.), sin(p.x*.0013 + 4.)); gust *= .6 + .4*smoothstep(.0, .45, abs(sin(y2.x*2.1 + 1.6*sin(y2.y*1.7)))); rough *= .35 + 1.1*gust;   // slicks along the currents
  float steep = mix(.055, .02, calm)*(.35 + 1.05*gust);
#if QUALITY > 1
  const int N = 16;
#else
  const int N = 10;
#endif
  for(int i = 0; i < N; i++){
    float f = float(i), an = sin(f*2.17 + .6)*(.5 + .07*f) + sin(f*5.3)*.35 + .3; vec2 d = vec2(cos(an), sin(an));   // from the west, finer ones from all over
    float k = 6.28318/len, y = dot(vec2(-d.y, d.x), p)*k, x = dot(d, q)*k + t*sqrt(9.8*k) + f*4.1 + 1.5*sin(y*.23 + f*2.7) + .8*sin(y*.61 - f), keep = 1. - smoothstep(.07, .30, (abs(dot(d, foot.xy)) + foot.z)/len), e = exp(sin(x) - 1.);
    float s = steep*a*2.2, dx = e*cos(x)*s;
    g += d*dx*keep; q += d*dx*len*.3*keep; rough += s*s*.17*(1. - keep*keep);
    len *= QUALITY > 1 ? .71 : .58; a *= i < 3 ? 1.12 : .98;
  }
  return g;
}
vec3 flFoot(vec3 V, float dist, float px){ return vec3(normalize(V.xz + 1e-5)*dist*px/max(V.y, .003), dist*px); }
// Light coming off water at p toward the eye. px: a pixel's width at one metre. sun: how much of the sun reaches it (flGroundSun, times the city's shade).
// body: what the water itself throws back, about vec3(.012,.035,.036) for the sea, browner for rivers. wash: 0..1, foam (surf)
// mirror returns how strongly it reflects: write 1. - mirror to alpha, and light-post.js puts hills and buildings in the water
vec3 flWater(vec3 p, vec3 eye, float px, float sun, float calm, vec3 body, float wash, out float mirror){
  vec3 V = eye - p; float dist = length(V); V /= dist; V.y = max(V.y, .0025);
  float rough; vec2 g = flWaves(p.xz + flAnchor, flFoot(V, dist, px), calm, rough); float sg = sqrt(rough);
  // Seen at a slant, the sides of the waves that face the viewer fill the view, and they mirror the sky higher up
  float low = 1. - smoothstep(0., .35, V.y); vec2 hv = normalize(V.xz + 1e-5);
  vec3 n = normalize(vec3(-g.x, 1., -g.y)); float back = dot(n, V); if(back < .02) n = normalize(n + V*(.03 - back));
  vec3 m = normalize(n + vec3(hv.x, 0., hv.y)*sg*.65*low), r = reflect(-V, m); r.y = .5*(r.y + sqrt(r.y*r.y + .0022)); r = normalize(r);
  float nv = clamp(dot(n, V), 0., 1.), F = .02 + .98*pow(1. - nv, 5.*exp(-2.69*sg))/(1. + 22.7*pow(sg, 1.5));
  vec3 sky = flSkyGlow(r);
#if QUALITY > 0
  float solid; sky = flClouds(sky, r, solid);
#endif
  sky = min(sky, vec3(12.));
  // The sun's road: how many little waves are tilted just right to throw it at the eye
  vec3 road = vec3(0.);
  if(flSunDir.y > -.01 && sun > 0.){
    vec3 h = normalize(V + vec3(flSunDir.x, max(flSunDir.y, .004), flSunDir.z)); vec2 z = -h.xz/h.y - g; float s2 = rough + 2.2e-5;
    float hv5 = .02 + .98*pow(1. - max(dot(h, V), 0.), 5.);
    road = flSunColor*sun*hv5*exp(-dot(z, z)/(2.*s2))/(6.28318*s2*4.*h.y*h.y*h.y*h.y*max(V.y, .5*sg + .02));
    road *= 1./(1. + max(road.r, max(road.g, road.b))/26.);
  }
  vec3 fill = flFill[0]/3.141593, deep = body*(fill + flSunColor*sun*max(flSunDir.y, 0.)*.25)*(1. + 2.5*max(dot(g, -hv), 0.)*low);
  vec3 foam = .72*(fill + flSunColor*sun*(max(flSunDir.y, 0.) + .08)/3.141593);
  mirror = F*(1. - wash); return mix(deep*(1. - F) + sky*F + road, foam, wash);
}

// ---- Surfaces ----
float flHash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
// Light thrown back by sunlit walls and streets nearby onto a surface facing n, h metres above the street (add it to flAmbient).
// A wall in the shade usually looks at one in the sun; low down, the houses opposite stand in shade themselves
vec3 flBounce(vec3 n, float h){
  vec2 s = flSunDir.xz/max(length(flSunDir.xz), 1e-4); float low = length(flSunDir.xz), up = max(flSunDir.y, 0.);
  float walls = (.5 - .5*dot(n.xz, s))*(1. - .7*abs(n.y))*mix(.22, 1., smoothstep(0., 24., h + 40.*up))*(1. - .5*smoothstep(45., 110., h));
  float street = (.5 - .5*n.y)*up*exp(-max(h, 0.)*.03);
  return flSunColor*flCloudThrough*smoothstep(-.005, .03, flSunDir.y)*(vec3(.40, .34, .27)*walls*low*.24 + vec3(.19, .18, .165)*street);
}
// The sheen of a rough surface (road, stone, paint) lit from ahead. Multiply by the share of sun that reaches it
vec3 flSheen(vec3 n, vec3 V, float rough){
  float nl = dot(n, flSunDir), nv = max(dot(n, V), .03); if(nl <= 0.) return vec3(0.);
  vec3 h = normalize(V + flSunDir); float a = rough*rough, a2 = a*a, nh = max(dot(n, h), 0.), d = nh*nh*(a2 - 1.) + 1., k = a*.5;
  float F = .035 + .5*pow(1. - max(dot(h, V), 0.), 5.); return flSunColor*F*a2/(3.1416*d*d)*nl*.25/((nl*(1. - k) + k)*(nv*(1. - k) + k));
}
// What a window mirrors: sky above, and the houses across the street with their own windows and sunlight, which are made up but stay
// in place as you move. p, n: the glass; V: toward the eye; h: metres above the street; px: metres in a pixel; sun: 0..1 on the glass
vec3 flGlass(vec3 p, vec3 n, vec3 V, float h, float px, float sun){
  vec2 al = normalize(vec2(-n.z, n.x) + 1e-5), g = p.xz + flAnchor; float u = dot(g, al);
  // No two panes hang quite straight, and each is a little bowed
  vec2 q = vec2(u/1.5, h/1.8), id = floor(q), f = q - id - .5; float still = smoothstep(1.4, 3., h), near = (1. - smoothstep(.25, 1.1, px))*still; vec2 j = vec2(flHash(id + 3.), flHash(id + 51.)) - .5;
  vec2 b = (j*.009 + f*.0035)*near + (vec2(flHash(floor(id/4.)), flHash(floor(id/4.) + 9.)) - .5)*.004*still; vec3 m = normalize(n + vec3(al.x, 0., al.y)*b.x + vec3(0., b.y, 0.)), r = reflect(-V, m);
  float hz = max(length(r.xz), .05), hit = 0.; vec3 c = vec3(0.);
#if QUALITY > 0
  if(abs(n.y) < .5){
    float face = max(dot(r, n)/hz, .12);
    for(int i = 0; i < 2; i++){
      float t = (i == 0 ? 21. : 95.)/face, y = h + r.y/hz*t; vec2 at = g + r.xz/hz*t; float lot = dot(at, al)/(i == 0 ? 11. : 29.), k = mix(.55, flHash(vec2(floor(lot), floor(dot(at, vec2(-al.y, al.x))/60.) + float(i)*7.)), still), k2 = fract(k*17.3);
      float H = i == 0 ? 8. + 15.*k + 34.*step(.78, k2) : 14. + 85.*k*k; float soft = (1. - still)*7. + .01, over = 1. - smoothstep(H - soft, H + soft, y); if(over <= 0.) continue;   // (a car's bent paint melts the roofs together)
      float blur = px*(1. + t*.02), fine = (1. - smoothstep(.12, .7, blur))*still;
      vec3 street = (flAmbient(vec3(0., 1., 0.))*.6 + flBounce(vec3(0., 1., 0.), 0.))*.11/3.1416; float foot = 1. - smoothstep(-soft*.3, soft*.3, y);
      vec3 wall = mix(vec3(.50, .45, .37), k2 < .5 ? vec3(.33, .25, .20) : vec3(.30, .33, .35), smoothstep(.2, .8, fract(k*5.7))), nw = vec3(-n.x, 0., -n.z);
      vec2 wf = abs(fract(vec2(fract(lot)*(i == 0 ? 4. : 9.), y/3.5)) - .5); float w = mix(.32, smoothstep(.34, .28, wf.x)*smoothstep(.36, .30, wf.y), fine);
      float lit = smoothstep(-3., 4., y - (i == 0 ? 9. + 9.*k2 : 14.)*(1. - .8*max(flSunDir.y, 0.)));
      vec3 e = flAmbient(nw)*.7 + flBounce(nw, y) + flSunColor*flCloudThrough*lit*max(dot(nw, flSunDir), 0.);
      c += (1. - hit)*over*mix(mix(wall*e/3.1416, flFill[0]*.10, w*.85), street, foot); hit += (1. - hit)*over; if(hit > .99) break;
    }
  }
#endif
  if(hit < .99){ r.y = max(abs(r.y), .01); vec3 up = flSkyGlow(normalize(r));
#if QUALITY > 0
    float solid; up = flClouds(up, normalize(r), solid);
#endif
    c += (1. - hit)*min(up, vec3(12.)); }
  // Panes that happen to hang right flash with the sun
  float a = 1. - max(dot(r, flSunDir), 0.);
  return c + flSunColor*sun*(1. - .6*hit)*(exp2(-1100.*a)*16.*near + exp2(-160.*a)*2.5);
}

// Linear light to screen colour (sRGB), with a grain too fine to see that keeps the sky from banding
vec3 flToneMap(vec3 c){
  // As a camera records it: strong colour gives way to brightness bit by bit, so embers stay orange and a bright sky ends in white
  // without a hard edge (the shape and the mixing of colours follow Troy Sobotka's AgX, in Benjamin Wrensch's short form)
  c = mat3(.842479, .0423282, .0423757, .0784336, .878469, .0784336, .0792237, .0791661, .879143)*max(c, 0.);
  c = clamp((log2(max(c*2.15, 1e-10)) + 12.47393)/16.5, 0., 1.); vec3 c2 = c*c, c4 = c2*c2;
  c = 15.5*c4*c2 - 40.14*c4*c + 31.96*c4 - 6.868*c2*c + .4298*c2 + .1191*c - .00232;
  c = pow(max(c, 0.), vec3(1.5)); float l = dot(c, vec3(.2126, .7152, .0722)); c = (l + (c - l)*1.22)*1.06;                     // a fuller print: deeper darks, richer colour
  vec3 x = clamp(mat3(1.196879, -.0528969, -.0529716, -.0980209, 1.151903, -.0980435, -.0990297, -.0989612, 1.151074)*c, 0., 1.);
  float g = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  return x + (g - .5)/255.;
}
`;

const QUAD = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p*2. - 1., 0., 1.); }`;
// The shadow's upper surface over every point of a grid, found by doubling: first what one step toward the sun would
// cast here, then two, four, eight... so nine passes reach across 512 squares
const COMMON = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uA, uB; uniform vec2 uStep; uniform float uDrop, uDist; uniform int uSize; out vec4 o;
const float LOW = -8000.;
vec4 pack(float s, float d){ s = clamp(s, LOW, 8000.); float hi = floor(s/8.)*8.; return vec4(hi, s - hi, d, 1.); }
`;
// The land under one layer, straight from the height texture: a plain one, or one whose cells are stored wrapped round
const HEIGHT = COMMON + `
uniform vec4 uGrid, uSrc; uniform ivec4 uCell; uniform float uCurve;   // uSrc: plain: corner x, z, 1/dx, 1/dz; wrapped: centre x, z, metres a cell, half width
float at(ivec2 i){ return texelFetch(uA, clamp(i, ivec2(0), textureSize(uA, 0) - 1), 0).r; }
float plain(vec2 q){ q = clamp(q, vec2(0.), vec2(textureSize(uA, 0) - 1)); ivec2 i = ivec2(q); vec2 f = q - vec2(i); return mix(mix(at(i), at(i + ivec2(1, 0)), f.x), mix(at(i + ivec2(0, 1)), at(i + 1), f.x), f.y); }
void main(){
  vec2 p = uGrid.xy + floor(gl_FragCoord.xy)*uGrid.zw; float h = 0.;
  if(uCell.w > 0){                                               // uCell: first cell x, z, cells a step, cells a side
    ivec2 c = uCell.xy + ivec2(gl_FragCoord.xy)*uCell.z; int k = uCell.z;
    for(int y = 0; y < k; y++) for(int x = 0; x < k; x++) h += texelFetch(uA, (c + ivec2(x, y)) & (uCell.w - 1), 0).r;
    h /= float(k*k); vec2 e = abs(p - uSrc.xy); if(max(e.x, e.y) > uSrc.w - uSrc.z*2.){ o = pack(LOW, 0.); return; }
  } else {
    vec2 q = (p - uSrc.xy)*uSrc.zw, d = uGrid.zw*uSrc.zw*.25;
    h = d.x > .3 ? (plain(q - d) + plain(q + d) + plain(q + vec2(d.x, -d.y)) + plain(q + vec2(-d.x, d.y)))*.25 : plain(q);
  }
  o = pack(h - dot(p, p)*uCurve, 0.);
}`;
const FIRST = COMMON + `
float H(ivec2 i){ vec4 t = texelFetch(uA, i, 0); return t.x + t.y; }
void main(){
  vec2 q = gl_FragCoord.xy - .5 + uStep; ivec2 i = ivec2(floor(q)); vec2 f = q - vec2(i);
  if(min(q.x, q.y) < 0. || max(q.x, q.y) > float(uSize - 1)){ o = pack(LOW, 0.); return; }
  ivec2 k = min(i + 1, ivec2(uSize - 1));
  o = pack(mix(mix(H(i), H(ivec2(k.x, i.y)), f.x), mix(H(ivec2(i.x, k.y)), H(k), f.x), f.y) - uDrop, uDist);
}`;
const DOUBLE = COMMON + `
void main(){
  vec4 a = texelFetch(uA, ivec2(gl_FragCoord.xy), 0); float s = a.x + a.y, d = a.z;
  vec2 q = gl_FragCoord.xy - .5 + uStep; ivec2 i = ivec2(floor(q)); vec2 f = q - vec2(i);
  if(min(q.x, q.y) >= 0. && max(q.x, q.y) <= float(uSize - 1)){
    ivec2 k = min(i + 1, ivec2(uSize - 1));
    vec4 b = mix(mix(texelFetch(uA, i, 0), texelFetch(uA, ivec2(k.x, i.y), 0), f.x), mix(texelFetch(uA, ivec2(i.x, k.y), 0), texelFetch(uA, k, 0), f.x), f.y);
    float t = b.x + b.y - uDrop; if(t > s){ s = t; d = b.z + uDist; }
  }
  o = pack(s, d);
}`;
// Joins on the shadows that come in from the next, wider grid, and stores heights the way FL_GLSL reads them
const FINISH = COMMON + `
uniform sampler2D uH; uniform highp sampler2DArray uO; uniform vec4 uGrid, uOuter; uniform float uHasOuter; uniform vec3 uSun;   // uSun: heading x, z and tangent
void main(){
  ivec2 i = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(uA, i, 0); float s = a.x + a.y, d = a.z;
  vec2 p = uGrid.xy + vec2(i)*uGrid.zw; vec4 g = texelFetch(uH, i, 0); float h = g.x + g.y;
  if(uHasOuter > .5){
    vec2 lo = uGrid.xy, hi = lo + uGrid.zw*float(uSize - 1), dir = uSun.xy;
    vec2 e = (mix(lo, hi, step(0., dir)) - p)/(mix(vec2(-1.), vec2(1.), step(0., dir))*max(abs(dir), 1e-6));
    float t = max(min(e.x, e.y), 0.); vec4 b = texture(uO, vec3((p + dir*t - uOuter.xy)*uOuter.zw, uHasOuter));
    float c = b.b - t*uSun.z; if(c > s){ s = c; d = b.g + t/64.; }
  }
  o = vec4(clamp(s - h, -4000., 4000.), d, s, 1.);
}`;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('First Light shader: ' + gl.getShaderInfoLog(s));
    gl.attachShader(p, s); gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('First Light shader: ' + gl.getProgramInfoLog(p));
  return p;
}
// Four seamless 256 x 256 noises: r broad heaps, g small billows, b ripples, a streaks. Each is spread evenly, so that a
// threshold at 1 - cover leaves just that share of the sky covered
function cloudNoise() {
  const N = 256, out = new Uint8Array(N * N * 4), hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const layer = (F, G, oct, fall, fold, s) => {
    const f = new Float32Array(N * N);
    for (let o = 0, a = 1; o < oct; o++, a *= fall) {
      const nx = F << o, ny = G << o; if (nx > N / 2 || ny > N / 2) break;
      const L = new Float32Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) L[j * nx + i] = hash(i, j, s * 31 + o);
      for (let y = 0; y < N; y++) {
        const v = y * ny / N, j = v | 0, b = v - j, w = b * b * (3 - 2 * b), j0 = j * nx, j1 = (j + 1) % ny * nx;
        for (let x = 0; x < N; x++) {
          const u = x * nx / N, i = u | 0, c = u - i, q = c * c * (3 - 2 * c), i1 = (i + 1) % nx;
          let n = (L[j0 + i] * (1 - q) + L[j0 + i1] * q) * (1 - w) + (L[j1 + i] * (1 - q) + L[j1 + i1] * q) * w;
          if (fold && o > 0) n = 1 - Math.abs(2 * n - 1);
          f[y * N + x] += n * a;
        }
      }
    }
    return f;
  };
  [layer(5, 5, 6, 0.52, true, 1), layer(8, 8, 5, 0.55, true, 2), layer(6, 14, 5, 0.55, false, 3), layer(4, 9, 5, 0.6, false, 4)].forEach((f, ch) => {
    let lo = Infinity, hi = -Infinity; for (const v of f) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const H = new Float64Array(1025), q = 1023.99 / (hi - lo); for (const v of f) H[((v - lo) * q | 0) + 1]++;
    for (let i = 1; i <= 1024; i++) H[i] += H[i - 1];
    for (let i = 0; i < f.length; i++) out[i * 4 + ch] = H[((f[i] - lo) * q | 0) + 1] / f.length * 255;
  });
  return out;
}

// A seamless 64 x 64 x 64 block of round billows for the insides of the low clouds. r: large ones with smaller on them, g: small ones
function billows() {
  const N = 64, out = new Uint8Array(N * N * N * 2), rnd = (x, y, z, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  // 1 at the middle of a billow, falling toward 0 between them; g billows across
  const cells = (g, s) => {
    const P = new Float32Array(g * g * g * 3), f = new Float32Array(N * N * N), m = N / g; for (let i = 0, z = 0; z < g; z++) for (let y = 0; y < g; y++) for (let x = 0; x < g; x++) for (let k = 0; k < 3; k++) P[i++] = rnd(x, y, z, s * 7 + k);
    for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      const X = x / m, Y = y / m, Z = z / m, a = X | 0, b = Y | 0, c = Z | 0; let best = 9;
      for (let w = -1; w < 2; w++) for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) {
        const o = (((c + w + g) % g * g + (b + v + g) % g) * g + (a + u + g) % g) * 3, dx = a + u + P[o] - X, dy = b + v + P[o + 1] - Y, dz = c + w + P[o + 2] - Z, d = dx * dx + dy * dy + dz * dz; if (d < best) best = d;
      }
      f[i] = 1 - Math.sqrt(best);
    }
    return f;
  };
  const A = cells(4, 1), B = cells(8, 2), C = cells(16, 3), byte = v => Math.max(0, Math.min(255, v * 255));
  for (let i = 0; i < A.length; i++) { out[i * 2] = byte((A[i] * 0.6 + B[i] * 0.28 + C[i] * 0.12 - 0.48) * 1.7 + 0.5); out[i * 2 + 1] = byte((B[i] * 0.55 + C[i] * 0.45 - 0.48) * 1.7 + 0.5); }
  return out;
}

// gl: a WebGL2 context. grids: up to three, finest first, heights in metres WITHOUT earth curvature (pass curve: 0 if yours have
// it). Each is either plain, { data, width, height, x0, z0, dx, dz }, or stored wrapped, { n, mpp, cx, cz, hTex }: cell (I, J)
// stands at x = I*mpp, z = J*mpp and lives at texel (I & n-1, J & n-1) of the R32F texture hTex; optional ix, iz are added to
// I, J before wrapping. shadowSize: samples across each shadow layer, a power of two.
export function createLight(gl, grids = [], { shadowSize = 512, curve = CURVE } = {}) {
  const canRender = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  const N = shadowSize; let layers = [];
  const tex = (target, filter) => {
    const t = gl.createTexture(); gl.bindTexture(target, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(target, k, v);
    return t;
  };
  const upload = f => { const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), pre = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL), al = gl.getParameter(gl.UNPACK_ALIGNMENT), pbo = gl.getParameter(gl.PIXEL_UNPACK_BUFFER_BINDING);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    f(); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre); gl.pixelStorei(gl.UNPACK_ALIGNMENT, al); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, pbo); };

  const sky = tex(gl.TEXTURE_2D, gl.LINEAR);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, 32, 80);
  const shadow = tex(gl.TEXTURE_2D_ARRAY, gl.LINEAR);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA16F, canRender ? N : 1, canRender ? N : 1, 3);
  let progs = null, work = [], fbo = null, vao = null;
  if (canRender) {
    progs = { height: program(gl, QUAD, HEIGHT), first: program(gl, QUAD, FIRST), double: program(gl, QUAD, DOUBLE), finish: program(gl, QUAD, FINISH) };
    work = [0, 1, 2, 3, 4].map(i => { const t = tex(gl.TEXTURE_2D, i < 2 || i > 3 ? gl.NEAREST : gl.LINEAR); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, N, N); return t; });
    fbo = gl.createFramebuffer(); vao = gl.createVertexArray();
  }
  gl.bindTexture(gl.TEXTURE_2D, null); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  const rect = new Float32Array(12), texel = new Float32Array(3), locs = new WeakMap();
  const loc = (p, n) => { let m = locs.get(p); if (!m) locs.set(p, m = {}); return n in m ? m[n] : (m[n] = gl.getUniformLocation(p, n)); };
  const noise = tex(gl.TEXTURE_2D, gl.LINEAR), puffs = tex(gl.TEXTURE_3D, gl.LINEAR); let noisy = false;
  gl.texStorage3D(gl.TEXTURE_3D, 5, gl.RG8, 64, 64, 64); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.REPEAT);
  gl.bindTexture(gl.TEXTURE_3D, null); gl.bindTexture(gl.TEXTURE_2D, noise);
  gl.texStorage2D(gl.TEXTURE_2D, 9, gl.RGBA8, 256, 256); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT);
  gl.bindTexture(gl.TEXTURE_2D, null);
  let last = null, tangent = 0, sunNow = null, lit = null, fresh = true;

  // Swaps in another set of grids. Costs a texture upload for plain grids and nothing for wrapped ones; the shadows follow in
  // update() or step()
  function setGrids(list) {
    for (const l of layers) if (l.own) gl.deleteTexture(l.tex);
    layers = canRender ? list.slice(0, 3).map(g => {
      if (g.hTex) return { g, dirty: true, step: Math.max(1, Math.round(g.n / N)) };
      const t = tex(gl.TEXTURE_2D, gl.NEAREST); upload(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, g.width, g.height, 0, gl.RED, gl.FLOAT, g.data)); gl.bindTexture(gl.TEXTURE_2D, null);
      return { g, dirty: true, own: true, tex: t, x0: g.x0, z0: g.z0, dx: (g.width - 1) * g.dx / (N - 1), dz: (g.height - 1) * g.dz / (N - 1) };
    }) : [];
    layers.forEach(place); fresh = true;
  }
  // Where a layer lies: a wrapped grid's layer follows its centre in steps of 16 samples
  function place(l) {
    const g = l.g; if (l.own) return; l.tex = g.hTex; const s = g.mpp * l.step, q = 16 * l.step, at = c => (Math.round(c / g.mpp / q) * q - N / 2 * l.step);
    l.i0 = at(g.cx); l.j0 = at(g.cz); l.dx = l.dz = s; const mid = l.step / 2 * g.mpp; l.x0 = l.i0 * g.mpp + mid; l.z0 = l.j0 * g.mpp + mid;
  }
  const moved = l => { if (l.own) return false; const g = l.g, q = 16 * l.step, at = c => Math.round(c / g.mpp / q) * q - N / 2 * l.step; return at(g.cx) !== l.i0 || at(g.cz) !== l.j0; };

  // Draws the shadows of the layers in list (indices, widest first)
  function shadows(dir, list) {
    const len = Math.hypot(dir[0], dir[2]) || 1e-6, hx = dir[0] / len, hz = dir[2] / len;
    tangent = Math.min(Math.max(dir[1] / len, -0.02), 50);
    const old = { fb: gl.getParameter(gl.FRAMEBUFFER_BINDING), vp: gl.getParameter(gl.VIEWPORT), pr: gl.getParameter(gl.CURRENT_PROGRAM), va: gl.getParameter(gl.VERTEX_ARRAY_BINDING), mask: gl.getParameter(gl.COLOR_WRITEMASK), unit: gl.getParameter(gl.ACTIVE_TEXTURE),
      on: [gl.DEPTH_TEST, gl.BLEND, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST].filter(c => gl.isEnabled(c)) };
    for (const c of old.on) gl.disable(c);
    gl.colorMask(true, true, true, true); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, N, N); gl.bindVertexArray(vao);
    const pass = (p, out, inputs, set) => {
      gl.useProgram(p); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out, 0);
      inputs.forEach(([name, t, kind], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(kind || gl.TEXTURE_2D, t); gl.uniform1i(loc(p, name), i); });
      gl.uniform1i(loc(p, 'uSize'), N); set(); gl.drawArrays(gl.TRIANGLES, 0, 3);
      inputs.forEach(([, , kind], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(kind || gl.TEXTURE_2D, null); });
    };
    for (const i of list) {
      const l = layers[i], g = l.g; place(l); l.dirty = false;
      const m = Math.max(Math.abs(hx) / l.dx, Math.abs(hz) / l.dz), d = 1 / m, sx = hx * d / l.dx, sz = hz * d / l.dz;
      const step = (p, k) => { gl.uniform2f(loc(p, 'uStep'), sx * k, sz * k); gl.uniform1f(loc(p, 'uDrop'), d * k * tangent); gl.uniform1f(loc(p, 'uDist'), d * k / 64); };
      const h = progs.height, land = work[4];
      pass(h, land, [['uA', l.tex]], () => {
        gl.uniform4f(loc(h, 'uGrid'), l.x0, l.z0, l.dx, l.dz); gl.uniform1f(loc(h, 'uCurve'), curve);
        if (l.own) { gl.uniform4i(loc(h, 'uCell'), 0, 0, 0, 0); gl.uniform4f(loc(h, 'uSrc'), g.x0, g.z0, 1 / g.dx, 1 / g.dz); }
        else { gl.uniform4i(loc(h, 'uCell'), l.i0 + (g.ix || 0), l.j0 + (g.iz || 0), l.step, g.n); gl.uniform4f(loc(h, 'uSrc'), g.cx, g.cz, g.mpp, g.n / 2 * g.mpp); }
      });
      pass(progs.first, work[0], [['uA', land]], () => step(progs.first, 1));
      let a = 0;
      for (let k = 1; k < N; k *= 2) { pass(progs.double, work[1 - a], [['uA', work[a]]], () => step(progs.double, k)); a = 1 - a; }
      const o = layers[i + 1], p = progs.finish;                 // long shadows from beyond this layer's edge come from the wider one
      pass(p, work[2], [['uA', work[a]], ['uO', shadow, gl.TEXTURE_2D_ARRAY], ['uH', land]], () => {
        gl.uniform4f(loc(p, 'uGrid'), l.x0, l.z0, l.dx, l.dz); gl.uniform1f(loc(p, 'uHasOuter'), o ? i + 1 : 0); gl.uniform3f(loc(p, 'uSun'), hx, hz, tangent);
        if (o) gl.uniform4f(loc(p, 'uOuter'), rect[i * 4 + 4], rect[i * 4 + 5], rect[i * 4 + 6], rect[i * 4 + 7]);
      });
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, shadow); gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, 0, 0, N, N); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      rect.set([l.x0 - l.dx / 2, l.z0 - l.dz / 2, 1 / (l.dx * N), 1 / (l.dz * N)], i * 4); texel[i] = Math.max(l.dx, l.dz);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, old.fb); gl.viewport(...old.vp); gl.useProgram(old.pr); gl.bindVertexArray(old.va); gl.colorMask(...old.mask); gl.activeTexture(old.unit);
    for (const c of old.on) gl.enable(c);
  }
  // Redraws at most `most` layers that are out of date, widest first; returns how many still are
  function step(most = 1) {
    if (!sunNow) return 0;
    layers.forEach(l => { if (moved(l)) l.dirty = true; });
    const list = []; for (let i = layers.length - 1; i >= 0 && list.length < most; i--) if (layers[i].dirty) list.push(i);
    if (list.length) { shadows(sunNow, list); last = [...sunNow]; }
    return layers.filter(l => l.dirty).length;
  }
  setGrids(grids);

  return {
    get hasShadows() { return layers.length > 0; },
    // Call when the time, date or haze changes, before drawing. Texture units 0 to 2 are left unbound. most: how many of the three
    // shadow layers to redraw now (the rest follow with step()); all of them the first time. Returns how many are left to do.
    update(state, most = 3) {
      const unit = gl.getParameter(gl.ACTIVE_TEXTURE);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sky);
      upload(() => gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 32, 80, gl.RGBA, gl.FLOAT, state.sky));
      if (state.cloud && !noisy) {                                // (made the first time there are clouds)
        noisy = true; gl.bindTexture(gl.TEXTURE_2D, noise);
        upload(() => gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, cloudNoise())); gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindTexture(gl.TEXTURE_3D, puffs); upload(() => gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, 64, 64, 64, gl.RG, gl.UNSIGNED_BYTE, billows())); gl.generateMipmap(gl.TEXTURE_3D); gl.bindTexture(gl.TEXTURE_3D, null);
      }
      gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(unit);
      const s = state.sunDir;
      // (a twentieth of a sun's width makes no visible difference, and below the horizon there is nothing to cast)
      if (state.altitude <= -1.5) return 0;
      sunNow = s; if (!lit || Math.hypot(s[0] - lit[0], s[1] - lit[1], s[2] - lit[2]) > 0.0004) { layers.forEach(l => { l.dirty = true; }); lit = [...s]; }
      const n = step(fresh ? 3 : most); fresh = false; return n;
    },
    // For moving about. step(): call once a frame; redraws one layer that a slide of its grid or touch() has put out of date and
    // returns how many are left. touch(k): new heights arrived in grid k. setGrids(list): other grids, no recompiling.
    // shift(dx, dz): the origin has moved, add this to every position.
    shift(dx, dz) { layers.forEach((l, i) => { rect[i * 4] += dx; rect[i * 4 + 1] += dz; l.dirty = true; if (l.own) { l.g = { ...l.g, x0: l.g.x0 + dx, z0: l.g.z0 + dz }; l.x0 += dx; l.z0 += dz; } }); },
    step, setGrids, touch(k) { if (layers[k]) layers[k].dirty = true; },
    // Sets every fl uniform of a program that includes FL_GLSL, and makes it current. Uses texture units firstUnit to
    // firstUnit + 3. Clouds drift with state.clouds.time, which may change between calls without a new state.
    // eye, anchor: see flEye and flAnchor above; seconds: a running clock for the waves.
    bind(p, firstUnit, state, eye = [0, 0, 0], anchor = [0, 0], seconds = 0) {
      const f = state.fill, set3 = (n, v) => gl.uniform3f(loc(p, n), v[0], v[1], v[2]);
      gl.useProgram(p);
      gl.activeTexture(gl.TEXTURE0 + firstUnit); gl.bindTexture(gl.TEXTURE_2D, sky); gl.uniform1i(loc(p, 'flSkyTex'), firstUnit);
      gl.activeTexture(gl.TEXTURE0 + firstUnit + 1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, shadow); gl.uniform1i(loc(p, 'flShadowTex'), firstUnit + 1);
      gl.activeTexture(gl.TEXTURE0 + firstUnit + 2); gl.bindTexture(gl.TEXTURE_2D, noise); gl.uniform1i(loc(p, 'flCloudTex'), firstUnit + 2);
      if (loc(p, 'flCloudVol')) { gl.activeTexture(gl.TEXTURE0 + firstUnit + 3); gl.bindTexture(gl.TEXTURE_3D, puffs); gl.uniform1i(loc(p, 'flCloudVol'), firstUnit + 3); }   // (only the sky itself has it)
      const c = state.cloud, km = c ? (state.clouds.time || 0) * 0.008 : 0, seed = c ? state.clouds.seed || 0 : 0, at = n => (Math.sin(seed * n + n) * 43758.5453 % 1) * 400;   // (a wind of 8 m/s from the west)
      if (c) { gl.uniform4f(loc(p, 'flCloud'), ...c.cover, 1); gl.uniform3fv(loc(p, 'flCloudSun[0]'), c.colors); } else gl.uniform4f(loc(p, 'flCloud'), 0, 0, 0, 0);
      gl.uniform4f(loc(p, 'flCloudMove'), -km, -km * 0.25, at(12.9898), at(78.233)); gl.uniform1f(loc(p, 'flCloudThrough'), c ? c.through : 1);
      const wind = c ? state.clouds.wind ?? .49 : 0; gl.uniform3f(loc(p, 'flCloudKind'), Math.cos(wind), Math.sin(wind), c ? state.clouds.tall ?? .4 : 0);
      gl.uniform4f(loc(p, 'flEye'), eye[0], eye[1], eye[2], seconds); gl.uniform2f(loc(p, 'flAnchor'), anchor[0], anchor[1]);
      const fog = state.clouds && state.clouds.fog > 0.01 ? state.clouds : null; gl.uniform4f(loc(p, 'flFog'), fog ? (fog.fogTop ?? 140) - state.above : 0, fog ? 0.0035 * fog.fog : 0, 90, fog ? 1 : 0);   // (fogTop: metres above the sea)
      set3('flSunDir', state.sunDir); set3('flSunColor', state.sunColor); set3('flHazeExt', state.hazeExt); set3('flAirExt', state.airExt);
      gl.uniform3fv(loc(p, 'flFill[0]'), [...f.up, ...f.down, ...f.toward, ...f.away, ...f.side]);
      gl.uniform4fv(loc(p, 'flRect[0]'), rect); gl.uniform3fv(loc(p, 'flTexel'), texel);
      gl.uniform4f(loc(p, 'flShade'), Math.max(tangent, 0), layers.length, state.hazeHeight, last ? 1 : 0);
    },
    dispose() {
      for (const t of [sky, shadow, noise, puffs, ...work, ...layers.filter(l => l.own).map(l => l.tex)]) gl.deleteTexture(t);
      if (progs) { for (const p of Object.values(progs)) gl.deleteProgram(p); gl.deleteFramebuffer(fbo); gl.deleteVertexArray(vao); }
    },
  };
}
