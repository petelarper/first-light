// How the land looks: the shaders of the one big mesh that scene.js draws. Owned by the ground part.
// p is metres from the origin of the loaded land, x east and z south. The eye moves about in it (uEye), and now and then the origin jumps
// to a new spot: patterns that must stay where they are on the ground take p + uAnchor.
import { CITY_SHADE, QUALITY } from './city-layer.js';
import { GROUND_LOOK } from './ground-look.js';

export const SEG = QUALITY > 1 ? 640 : 300, FAR = 78000;

export const HEAD = `#version 300 es
#define QUALITY ${QUALITY}
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray;
`;
export const GRID = `
// Three height grids that slide with the eye. Near and middle are layers of one texture, the far one is its own. A cell keeps its place in the texture
// while it is in use, so texel = cell & (n - 1). Index 3 is the finest grid, 2 m a cell for some 900 m round the eye, in layer 2; its half width is 0 while there is none. uG: pixels a side, 1/metres per pixel, half the width in use. uGC: centre in metres, offset in cells
uniform sampler2DArray uH, uS, uC, uT; uniform sampler2D uHF, uSF, uCF; uniform vec4 uG[4], uGC[4]; uniform sampler2D uM;   /* uM: what the ground is made of, on the finest grid */ uniform float uCurve;
ivec2 cellOf(vec2 i, int k){ return (ivec2(i) + ivec2(uGC[k].zw)) & (int(uG[k].x) - 1); }
#define PICK(t, i) texelFetch(t, i, 0).r
float hAt(int k, vec2 p){
  vec2 u = p*uG[k].y - .5, i = floor(u), f = u - i; ivec2 a = cellOf(i, k), b = cellOf(i + 1., k); vec4 h;
  if(k != 2){ int l = k == 3 ? 2 : k; h = vec4(PICK(uH, ivec3(a, l)), PICK(uH, ivec3(b.x, a.y, l)), PICK(uH, ivec3(a.x, b.y, l)), PICK(uH, ivec3(b, l))); }
  else h = vec4(PICK(uHF, a), PICK(uHF, ivec2(b.x, a.y)), PICK(uHF, ivec2(a.x, b.y)), PICK(uHF, b));
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
vec2 gridUV(vec2 p, int k){ return (p*uG[k].y + uGC[k].zw)/uG[k].x; }
float outOf(vec2 p, int k){ vec2 d = abs(p - uGC[k].xy); return smoothstep(.8, .97, max(d.x, d.y)/max(uG[k].z, 1e-3)); }
vec2 gridMix(vec2 p){ return vec2(outOf(p, 0), outOf(p, 1)); }
float fineMix(vec2 p){ return uG[3].z > 0. ? outOf(p, 3) : 1.; }   // 0 on the finest grid, 1 beyond it
vec4 mixed(sampler2DArray near, sampler2D far, vec2 p){ vec2 m = gridMix(p); vec4 c = mix(mix(texture(near, vec3(gridUV(p, 0), 0.)), texture(near, vec3(gridUV(p, 1), 1.)), m.x), texture(far, gridUV(p, 2)), m.x*m.y); return mix(texture(near, vec3(gridUV(p, 3), 2.)), c, fineMix(p)); }
// How high a building stands here: the height of the whole cell, so that walls are straight
float tallCell(int k, vec2 p){ float v = texelFetch(uT, ivec3(cellOf(floor(p*uG[k].y), k), k), 0).r*255.; return v > 100. ? 2.*v - 100. : v; }
float tallAt(vec2 p){ vec2 m = gridMix(p); return m.x < .5 ? tallCell(0, p) : m.y < .5 ? tallCell(1, p)*.75 : 0.; }
float ground(vec2 p){
  float s = fineMix(p); if(s <= 0.) return hAt(3, p) - dot(p, p)/uCurve;
  vec2 m = gridMix(p); float h = 0.;
  if(m.x < 1.) h += hAt(0, p)*(1. - m.x);
  if(m.x > 0. && m.y < 1.) h += hAt(1, p)*m.x*(1. - m.y);
  if(m.x*m.y > 0.) h += hAt(2, p)*m.x*m.y;
  if(s < 1.) h = mix(hAt(3, p), h, s);
  return h - dot(p, p)/uCurve;
}
// Where the city plants its own trees, the made-up woods make room
uniform vec4 uCityBox; uniform float uCityWood; uniform vec3 uEye;
vec4 coverAt(vec2 p){ vec4 c = mixed(uC, uCF, p); if(uCityWood > 0. && all(greaterThan(p, uCityBox.xy)) && all(lessThan(p, uCityBox.zw))) c.r *= smoothstep(uCityWood*.8, uCityWood, length(p - uEye.xz)); return c; }
float h1(vec2 p){ uvec2 q = uvec2(ivec2(floor(p)) + 1048576); uint n = q.x*0x9E3779B1u ^ q.y*0x85EBCA77u; n ^= n >> 15u; n *= 0x2C1B3C6Du; n ^= n >> 12u; n *= 0x297A2D39u; n ^= n >> 15u; return float(n & 0xFFFFFFu)/16777216.; }
float vn(vec2 p){ vec2 i = floor(p), f = p - i, u = f*f*(3.-2.*f); return mix(mix(h1(i), h1(i + vec2(1,0)), u.x), mix(h1(i + vec2(0,1)), h1(i + vec2(1,1)), u.x), u.y); }
// The city's streets from above: a wide picture, and a finer one round the viewpoint. uStreetK: one over the width of each in metres
uniform highp sampler2DArray uStreet; uniform vec2 uStreetK; uniform float uStreetWrap;   // uStreetWrap: 1 when the pictures wrap round and are centred on the eye, 0 when they are centred on the origin
vec3 streetAt(vec2 p, float k, float i){ return vec3(p*k + .5*(1. - uStreetWrap), i); }
float streetIn(vec2 p, float k){ vec2 q = abs(p*k); return k > 0. ? 1. - smoothstep(.44, .49, max(q.x, q.y)) : 0.; }
// The rough ground at the overlook: slabs of rock standing a little out of the turf
uniform vec2 uAnchor; uniform float uBald;   /* uAnchor: see the top. uBald: 1 at a viewpoint, where trees keep clear of the view; less when walking through a wood; 0 in the air */
uniform float uDry;    // 0 .. 1 how much of the land is bare
uniform float uMed;    // 1 where summers are dry and winters green
uniform float uRock;   // 1 a rocky overlook, 0 a mown field
float slab(vec2 p){ return uRock*smoothstep(.50, .62, vn(p*.42 + 4.)*.7 + vn(p*1.7)*.3); }
` + GROUND_LOOK + `
// What the ground is made of here: rock, stones, turf, forest floor. At a rocky overlook some slabs are added round the viewpoint. lie: slopeAt
vec4 madeOf(vec2 p, vec2 pw, vec4 cover, vec4 lie, float R){
  float f = fineMix(p); vec4 m = f < 1. ? texture(uM, gridUV(p, 3)) : vec4(0.); if(f > 0.) m = mix(m, groundMix(pw, lie.xy, cover, lie.z), f);
  float turf = m.a*max(max(uMed, smoothstep(.08, .2, uDry))*.85, .8*min(uBald, 1.)*(1. - uRock*.6)*(1. - smoothstep(45., 75., R))); m.a -= turf; m.b += turf;   // by a dry coast the woods are evergreen: scrub and grass between them, few fallen leaves
  if(uRock > 0. && uBald > .3 && R < 90.) m = mix(m, vec4(1., 0., 0., 0.), slab(pw)*(1. - smoothstep(60., 90., R)));
  return m;
}
// Hill country inside the city's own picture: headlands, bluffs and steep parks, which nobody mows. 0 lawn .. 1 wild
uniform vec3 uClim;   /* degrees from the equator, metres above the sea at the origin, winter 1 .. summer 0 */
float untamed(vec2 p, float y){ vec2 s = textureLod(uS, vec3(gridUV(p, 0), 0.), 1.5).xy; return uMed*max(smoothstep(37.8125, 37.8155, uClim.x - p.y/110990.), max(smoothstep(.22, .36, length(s)), smoothstep(170., 200., y + uClim.y))); }
vec4 slopeAt(vec2 p){ return mixed(uS, uSF, p); }   // slope east, slope south, bare ground, lasting snow
// Tree crowns: one to a 9 m cell. x height of the crown surface 0..1, yz its slope, w which tree
vec4 crown(vec2 p){
  vec2 q = p/9., i = floor(q); vec4 b = vec4(0., 0., 0., .5);
  for(int y = -1; y <= 1; y++) for(int x = -1; x <= 1; x++){
    vec2 c = i + vec2(x, y), m = q - c - .5; if(max(abs(m.x), abs(m.y)) >= 1.2) continue;   // no crown reaches further than .85 + .35
    float a = h1(c), e = h1(c + 71.); vec2 d = m - (vec2(a, e) - .5)*.7; float l = dot(d, d); if(l >= .7225) continue; float R = .55 + .3*h1(c + 33.), r2 = l/(R*R);
    if(r2 < 1.){ float z = (.62 + .38*fract(a*7.))*(1. - r2*.75); if(z > b.x) b = vec4(z, d*(-1.5/(R*R)), h1(c + 9.)); }
  }
  return b;
}
`;
export const LAND_VS = HEAD + GRID + `
uniform mat4 uVP; uniform vec3 uWedge; uniform float uRings, uLogFar;   // uWedge: first bearing, step, first ring
out vec3 vP; out float vTree;
void main(){
  int s = gl_VertexID % ${SEG + 1}, k = gl_VertexID/${SEG + 1};
  float a = uWedge.x + float(s)*uWedge.y, t = float(k)/uRings;
  float r = t < .14 ? .7*exp(t/.14*4.96) : 100.*exp((t - .14)/.86*${Math.log(FAR / 100).toFixed(5)});
  if(k == 0) r = 0.;   // no hole at the feet
  vec2 p = uEye.xz + vec2(sin(a), -cos(a))*r; vec2 pw = p + uAnchor; float y = ground(p); vTree = 0.;
  // The wood on the slopes, except on the cleared ground right at the overlook, and never tall enough to close the view
  float R = r, rough = 1., B = max(uBald, .02);
  if(R > 60.*B && R < 9000.){
    float tr = coverAt(p).r*smoothstep(90.*B, 240.*B, R), room = uEye.y - 2. - .115*R - y + 60.*smoothstep(350., 1300., R) + 90.*(1. - smoothstep(.6, 1., uBald));
    float top = 17.*smoothstep(.25, .6, tr)*(1. - smoothstep(5000., 9000., R));
    top = min(top, max(room, 0.)); float far = smoothstep(350., 900., r); y += top*mix(crown(pw).x*(.62 + .5*vn(pw*.45) + .3*vn(pw*1.1)), .5 + .35*vn(pw/26.), far); vTree = top;
  }
  y += tallAt(p);
  if(R < 90.){ vec4 st = uStreetK.y > 0. ? textureLod(uStreet, streetAt(p, uStreetK.y, 1.), 0.) : uStreetK.x > 0. ? textureLod(uStreet, streetAt(p, uStreetK.x, 0.), 0.) : vec4(0.); rough = 1. - max(max(st.r, st.g), max(st.b*(1. - untamed(p, y)), st.a*st.r)); }
  if(R < 90. && rough > 0.) y += rough*groundBump(pw, madeOf(p, pw, coverAt(p), slopeAt(p), R))*smoothstep(1., 5., R)*(1. - smoothstep(60., 90., R));
  vP = vec3(p.x, y, p.y);
  gl_Position = uVP*vec4(vP, 1.); float w = max(gl_Position.w, .05);
  gl_Position.z = (log2(1. + w)*uLogFar*2. - 1.)*gl_Position.w;   // logarithmic depth: the triangles are small enough for it
}`;
// Streets close by. st: roadway, pavement, lawn, paint; within a roadway the lawn channel marks yellow paint. Less than full means a patch, a joint or a cover
const STREET_LOOK = `
float crackAt(vec2 q){ q += (vec2(vn(q*1.7), vn(q*1.7 + 37.)) - .5)*.9; vec2 i = floor(q), f = q - i; float a = 9., b = 9.; for(int y = -1; y < 2; y++) for(int x = -1; x < 2; x++){ vec2 g = vec2(x, y), d = g + vec2(h1(i + g), h1(i + g + 71.)) - f; float l = dot(d, d); if(l < a){ b = a; a = l; } else b = min(b, l); } return sqrt(b) - sqrt(a); }
void streetLook(vec2 w, vec2 at, vec4 st, float yard, float px, inout vec3 alb, inout vec2 bump, out float gloss){
  float road = smoothstep(.12, .12 + clamp(px*2., .12, .4), st.r), walk = max(smoothstep(.12, .45, st.g), yard)*(1. - road), f1 = 1. - smoothstep(.006, .035, px), f0 = 1. - smoothstep(.03, .16, px), lump = vn(w*13.), f2 = 1. - smoothstep(.04, .2, px), f3 = 1. - smoothstep(.4, 2., px);
  float big = vn(w*.23), mid = vn(w*1.3 + 7.), grit = h1(floor(w*140.)), stone = vn(w*48.);
  // Asphalt: pale stones in dark tar, older and newer lengths, seams filled with tar, oil where cars stand, dust against the kerb
  float old = vn(w*.045 + 3.); vec3 tar = mix(vec3(.080, .081, .082), vec3(.170, .167, .160), old*.7 + .3*big); tar *= mix(1., .86 + .28*mid, f3); tar *= mix(1., .80 + .40*lump, f0); tar *= mix(1., .55 + .9*mix(stone, grit, .55), f1);
  float worn = 1. - smoothstep(.72, .97, st.r); tar = mix(tar, vec3(.036, .037, .040), worn*road*.65*smoothstep(.5, .75, st.r));
  if(f2 > 0. && road > 0.){ float need = smoothstep(.42, .62, vn(w*.11 + 19.)); if(need > 0.){ float c = crackAt(w*.42), wd = .012 + px*.6; tar = mix(tar, vec3(.026), need*f2*.38*(1. - smoothstep(wd, wd*2.2, c))); if(f1 > 0.){ float d = crackAt(w*2.6 + 5.), z = smoothstep(.62, .74, vn(w*.31 + 50.)); tar = mix(tar, vec3(.026), need*z*f1*.7*(1. - smoothstep(.02, .07, d))); } } }
  float oil = smoothstep(.66, .84, vn(w*.55 + 80.))*smoothstep(.4, .7, mid); tar = mix(tar, vec3(.022, .022, .024), oil*.5*f3);
  float gutter = road*(1. - smoothstep(.55, .98, st.r)); tar = mix(tar, vec3(.13, .12, .10)*(.7 + .6*mid), gutter*.35*step(.5, 1. - st.g));
  // Concrete: slabs poured in different years, dark joints, gum and stains
  float N = float(textureSize(uStreet, 0).x), nearest = textureLod(uStreet, vec3((floor(at*N) + .5)/N, 1.), 0.).a, an = nearest*1.5708; nearest = mix(nearest, st.a, smoothstep(.10, .25, px)); vec2 s = mat2(cos(an), -sin(an), sin(an), cos(an))*w/.92, sf = abs(fract(s) - .5); float slab = h1(floor(s/2.)), je = (.5 - max(sf.x, sf.y))*.92, jw = max(px*.7, .004), joint = (1. - smoothstep(.004, .004 + jw*2., je))*walk/(1. + jw*40.); vec3 con = mix(vec3(.27, .262, .245), vec3(.38, .37, .345), mix(.5, .62*slab + .38*big, f3)); con *= mix(1., .92 + .16*mid, f3)*mix(1., .92 + .16*lump, f0)*mix(1., .80 + .40*mix(stone, grit, .6), f1);
  con *= mix(1., .90 + .2*slab, f3); con *= 1. - .7*joint*f3; vec2 gc = floor(w*2.3), gp = w*2.3 - gc - .25 - .5*vec2(h1(gc), h1(gc + 9.)); con *= 1. - .5*step(.72, h1(gc + 33.))*f1*(1. - smoothstep(.05, .075, length(gp))); con = mix(con, vec3(.10, .095, .085), .35*f3*smoothstep(.62, .85, vn(w*.8 + 140.)));
  // The middle of the street is yd metres off, to either side. Wheels polish two tracks in each lane, and oil drips between them
  float yd = (st.b*255. - 128.)/127.*4., ay = abs(yd), lane = smoothstep(.75, .95, st.r); float trk = 1. - smoothstep(.12, .42, abs(abs(ay - 1.75) - .78)), drip = 1. - smoothstep(.1, .4, abs(ay - 1.75)); tar *= mix(1., (1. + .30*trk*(.5 + big))*(1. - .20*drip*(.4 + mid)), lane*f3);
  // Paint worn through where wheels cross it: crossings from the picture, lines drawn here
  float wl = max(px*.7, .006), cover = min(1., .10/max(px, .001)), rub = smoothstep(.30, .55, vn(w*5.)*.55 + vn(w*.9 + 60.)*.45 + .12), mask = smoothstep(.34, .42, nearest)*road, rail = smoothstep(.12, .2, nearest)*(1. - smoothstep(.30, .36, nearest))*step(.9, st.r + worn); float two = 1. - smoothstep(.05, .05 + wl, abs(ay - .12)), white = 1. - smoothstep(.06, .06 + wl, abs(ay - 3.3)), cross_ = smoothstep(.50, .74, st.a)*smoothstep(.45, .7, st.r), yellow = step(ay, 1.)*(1. - cross_), paint = max(cross_, mask*max(two, white)*cover);
  // Cable car tracks: two steel rails and the cable's slot, set in a paler strip
  float bed = 1. - smoothstep(.84, .84 + wl, abs(ay - 1.65)), iron = max(1. - smoothstep(.030, .046 + wl, abs(abs(ay - 1.65) - .533)), 1. - smoothstep(.060, .075 + wl, abs(ay - 1.65)))*min(1., .09/max(px, .001)), slot = (1. - smoothstep(.004, .012 + wl, abs(ay - 1.65)))*min(1., .022/max(px, .001)); bed *= rail; iron *= rail;
  tar = mix(tar, con*.78, bed*.85); tar = mix(tar, vec3(.20, .195, .185), iron); tar = mix(tar, vec3(.020), slot*rail*.9);
  vec3 ink = mix(vec3(.60, .59, .55), vec3(.56, .36, .045), yellow)*(.85 + .2*mid);
  alb = mix(alb, con, walk); alb = mix(alb, tar, road); alb = mix(alb, ink, paint*mix(.72, .30 + .62*rub, f2));
  if(f1 > 0.) bump += f1*(road*.34 + walk*.12)*(vec2(vn(w*42.), vn(w*42. + 90.)) - .5); if(f3 > 0.) bump += f3*road*.035*(vec2(vn(w*1.1 + 20.), vn(w*1.1 + 70.)) - .5);
  gloss = road*(.35 + .5*max(oil, worn*.6) + .25*paint)*.7*(1. - slot*rail) + .35*iron*road*(1. - slot);
}`;
export const LAND_FS = L => HEAD + GRID + L.glsl + CITY_SHADE + STREET_LOOK + `
in vec3 vP; in float vTree; out vec4 o;
uniform float uDoy, uPx, uWave;
// A city lawn: watered green, mown in strips, worn and yellow in places, with clover, daisies and fallen leaves close by. small: tilts the ground's normal
vec3 lawnLook(vec2 q, float px, float broad, float mid, inout vec2 small){
  float a = 1. - smoothstep(.004, .03, px), b = 1. - smoothstep(.02, .16, px), c = 1. - smoothstep(.15, 1.2, px), t = vn(q*.55 + 7.), u = mix(.5, vn(q*2.3), c), worn = smoothstep(.62, .80, mid*.45 + t*.4 + u*.22);
  vec3 g = mix(vec3(.150, .185, .058), vec3(.215, .235, .085), clamp(broad*.35 + t*.4 + (u - .5)*.4 + .1, 0., 1.)); g *= 1. + .07*c*(smoothstep(-.2, .2, sin(dot(q, vec2(.8, .6))*3.7)) - .5);
  g = mix(g, vec3(.290, .255, .135), worn*.6);
  if(b > 0.){ float way = glCells(q*4.3 + .5*vec2(vn(q*7.), vn(q*7. + 30.))).w*6.283; vec2 d = vec2(cos(way), sin(way)), w = vec2(dot(q, d), dot(q, vec2(-d.y, d.x)));   // every tussock lies its own way
    float s1 = vn(vec2(w.x*165., w.y*36.)), s2 = vn(vec2(dot(w, vec2(.5, .87))*145., dot(w, vec2(-.87, .5))*32.) + 9.), tuft = vn(q*13.), blade = max(s1, s2);
    g *= mix(1., (.38 + 1.05*blade)*(.68 + .62*tuft), mix(b*.6, 1., a)); small += (vec2(s1, s2) - .5)*.55*b + (vec2(tuft, vn(q*13. + 40.)) - .5)*.6*b;
    g = mix(g, vec3(.100, .175, .050)*(.7 + .7*vn(q*38.)), .5*b*smoothstep(.60, .86, vn(q*.9 + 60.) + (vn(q*8.) - .5)*.22 + (vn(q*27.) - .5)*.2));   // clover, in ragged patches
    vec2 cell = floor(q*5.), f = fract(q*5.) - .5; float h = h1(cell); vec2 o = f - (vec2(h1(cell + 9.), h1(cell + 21.)) - .5)*.7; float near = 1. - smoothstep(.012, .05, px);
    if(h > .90 && t > .5) g = mix(g, mix(vec3(.62, .62, .56), vec3(.60, .42, .04), step(length(o), .022)), near*(1. - smoothstep(.055, .070, length(o))));   // daisies
    else if(h < .07){ float k = h*90.; vec2 e = vec2(cos(k)*o.x + sin(k)*o.y, cos(k)*o.y - sin(k)*o.x); g = mix(g, mix(vec3(.24, .13, .05), vec3(.30, .23, .09), h*14.), near*step(abs(e.y), .10*(1. - e.x*e.x*22.))); } }   // fallen leaves
  return g; }
void main(){
  vec3 dv = vP - uEye; float dist = length(dv); vec3 V = -dv/dist; vec2 p = vP.xz, pw = p + uAnchor; float R = length(p - uEye.xz), B = max(uBald, .02);
  vec4 cv = coverAt(p), lie = slopeAt(p); vec2 sl = lie.xy; float dry = uDry*(1. - smoothstep(.2, .5, cv.r));
  float px = dist*uPx/max(abs(V.y) + .15, .15);   // a pixel's reach along the ground
  float n1 = vn(pw/310.), n2 = vn(pw/67. + 9.), n3 = vn(pw/21. + 3.);
  // The year in the trees: bare in winter, green from late April, colour in October
  float hi = clamp((vP.y + 700.)/800., 0., 1.);   // spring climbs the mountain, autumn comes down it
  float lat = uClim.x, alt = vP.y + uClim.y, tropic = 1. - smoothstep(24., 32., lat);
  float leaf = smoothstep(104. + 16.*hi, 132. + 14.*hi, uDoy)*(1. - smoothstep(300. - 12.*hi, 318. - 10.*hi, uDoy)), fall = smoothstep(272. - 8.*hi, 292. - 8.*hi, uDoy), fresh = (1. - smoothstep(125., 165., uDoy))*(1. - tropic); leaf = mix(leaf, 1., tropic); fall *= 1. - tropic;
  float tree = smoothstep(.2, .6, cv.r + (n3 - .5)*.35)*smoothstep(55.*B, 100.*B, R);
  float near = 1. - smoothstep(2., 15., px); vec4 cr = tree*near > 0. ? crown(pw) : vec4(0., 0., 0., .5);
  vec3 wood = vec3(0.); if(tree > 0.){
  float id = mix(clamp((vn(pw/34. + 12.) - .5)*1.7 + .5 + (vn(pw/11.) - .5)*.5*(1. - smoothstep(6., 20., px)), 0., 1.), cr.w, near), fir = clamp(.14 + .75*smoothstep(46., 58., lat) + .6*smoothstep(1300., 2400., alt)*smoothstep(28., 36., lat), 0., .97), ever = mix(fir*.9, step(1. - fir, cr.w), near); ever = max(mix(ever, 1., smoothstep(.62, .74, n2*.7 + n3*.3)*.75), uMed*.85);
  vec3 bare = mix(vec3(.080,.064,.052), vec3(.118,.096,.080), id)*(.72 + .56*n1)*(.86 + .28*vn(vec2(dot(pw, vec2(.8,.6))/2.2, dot(pw, vec2(-.6,.8))/7.))), green = mix(vec3(.030,.058,.014), vec3(.055,.085,.020), id*.6 + n2*.4);
  green = mix(green, vec3(.10,.145,.030), fresh*.7);
  vec3 au = id < .4 ? vec3(.19,.080,.030) : id < .7 ? vec3(.21,.13,.036) : vec3(.13,.048,.028); au = mix(vec3(.165,.085,.034), au, near)*(.7 + .5*n2);
  wood = mix(bare, mix(green, au, fall), leaf); wood = mix(wood, vec3(.022,.036,.018), ever);
  }
  // Fields and pasture: a patchwork, tan in winter
  vec2 fq = pw/230. + (vec2(vn(pw/500.), vn(pw/500. + 31.)) - .5)*2.; float fid = h1(fq);
  float grow = mix(smoothstep(85., 125., uDoy)*(1. - smoothstep(295., 335., uDoy)), 1., tropic); grow = mix(grow, (uDoy > 200. ? smoothstep(325., 395., uDoy) : smoothstep(325., 395., uDoy + 365.)*(1. - smoothstep(105., 150., uDoy))), uMed);
  vec3 past = mix(mix(vec3(.172,.150,.097), vec3(.112,.114,.062), fid), mix(vec3(.065,.105,.026), vec3(.13,.13,.045), fid*fid), grow)*(.85 + .3*n3);
  float fineF = 1. - smoothstep(.006, .03, px), medF = 1. - smoothstep(.03, .15, px);
  // Bare country: sand and stony soil with scrub in the hollows, red or pale from one district to the next
  float open_ = max(smoothstep(.25, .75, lie.z + (n3 - .5)*.3), dry*.85);
  if(open_ > 0.){
    vec3 soil = mix(vec3(.30,.20,.125), vec3(.34,.27,.185), smoothstep(.3, .7, vn(pw/1900. + 5.)))*(.8 + .25*n2 + .15*n3)*(1. + .25*(mix(.5, vn(pw*vec2(9., 7.)), medF) - .5));
    float bush = smoothstep(.56, .66, vn(pw/2.6 + 11.)*.65 + n3*.35); soil = mix(soil, vec3(.085,.085,.045), .75*mix(.22, bush, 1. - smoothstep(.8, 3., px))*(1. - .8*lie.z));
    past = mix(past, soil, open_);
  }
  // Close by: rock, stones, turf and fallen leaves, each with its own small shapes
  float desert = smoothstep(.12, .4, uDry), granite = uMed*smoothstep(800., 1300., alt), nearby = glSeen(1.6, px)*(1. - tree), shine = 1.; float sheer = length(sl), crag = 0.; vec3 stone = sheer > .3 || desert + granite > .3 || nearby > 0. ? groundRock(pw, alt, desert, granite)*mix(vec3(1.), vec3(1.42, 1.05, .72), uMed*(1. - granite)*(1. - desert)*(.45 + .5*n3)) : vec3(0.); vec4 made = vec4(0.); vec2 small = vec2(0.);
  // Rock from a distance: streaks down the faces, beds, joints and hollows, each scale going as it gets finer than a pixel
  vec2 down = sl/max(sheer, .01), wfc = vec2(dot(pw, vec2(-down.y, down.x)), alt), jag = vec2(0.);
  if(sheer > .3 || desert + granite > .3){
    float wall = smoothstep(.7, 1.6, sheer), a1 = 1. - smoothstep(12., 40., px), a2 = 1. - smoothstep(4., 14., px), a3 = 1. - smoothstep(1., 4., px); vec2 fq = mix(pw, vec2(wfc.x, wfc.y*.8), wall);
    float s1 = vn(vec2(wfc.x/19., alt/120.) + 3.), s2 = vn(vec2(wfc.x/5.5, alt/45.) + 30.), r1 = abs(vn(fq/31. + 7.) - .5)*2., r2 = abs(vn(fq/9. + 60.) - .5)*2., r3 = abs(vn(fq/2.8 + 90.) - .5)*2.;
    stone *= 1. + wall*((s1 - .5)*.55*a1 + (s2 - .5)*.45*a2); stone *= 1. - .34*(1. - smoothstep(0., .16, r1))*a1 - .30*(1. - smoothstep(0., .2, r2))*a2 - .22*(1. - smoothstep(0., .25, r3))*a3; stone *= .94 + .24*(vn(fq/6. + 21.) - .3)*a2;
    jag = (vec2(vn(fq/23. + 5.), vn(fq/23. + 55.)) - .5)*.8*a1 + (vec2(vn(fq/7. + 5.), vn(fq/7. + 55.)) - .5)*.8*a2 + (vec2(vn(fq/2.3 + 5.), vn(fq/2.3 + 55.)) - .5)*.6*a3;
    // High granite country is bare where it's steep, with single dark pines in the cracks
    crag = granite*smoothstep(.28, .62, sheer + (n3 - .5)*.35 + (vn(pw/8. + 14.) - .5)*.3*a2); vec2 pc = pw/8.5, pi_ = floor(pc); float pine = step(h1(pi_ + 5.), .34*(1. - wall))*(1. - smoothstep(.16, .30, length(pc - pi_ - .3 - .4*vec2(h1(pi_), h1(pi_ + 17.)))));
    past = mix(past, mix(stone, vec3(.022,.034,.018), mix(.05*(1. - wall), pine, a2)), crag);
  }
  if(nearby > 0.){ made = madeOf(p, pw, cv, lie, R); float park = streetIn(p - uEye.xz*uStreetWrap, uStreetK.x)*(1. - smoothstep(.7, 1.1, length(sl)))*(1. - untamed(p, vP.y)), was = made.r*.96 + made.g*.85; made = mix(made, vec4(made.r*.04, made.g*.15, made.b + was, made.a), park); vec3 look = past; groundLook(vec3(pw.x, vP.y, pw.y), sl, made, px, mix(max(grow, .26), grow, uMed), desert, granite, stone, look, small, shine); past = mix(past, look, 1. - tree); }
  vec3 alb = mix(past, mix(wood, past*.72, desert*.6), tree);
  // Towns: roofs and pavement between the trees
  float bu = cv.g*smoothstep(60., 200., R); if(bu > .02){
    vec2 tq = mat2(.94,.34,-.34,.94)*pw/15.; float ti = h1(tq), tj = h1(tq + 13.); vec2 tf = abs(fract(tq) - .5);
    float roof = step(.45, ti)*step(max(tf.x*(1.1 + tj), tf.y*(2.1 - tj)), .40); vec3 rc = tj < .45 ? vec3(.10,.095,.09) : tj < .75 ? vec3(.16,.10,.075) : vec3(.42,.41,.39);
    vec3 town = mix(vec3(.12,.118,.112), rc, roof); alb = mix(alb, mix(vec3(.15,.14,.13), town, 1. - smoothstep(5., 14., px)), bu*.8);
  }
  // City streets: roadway, pavement, lawns and painted lines
  vec2 pe = p - uEye.xz*uStreetWrap; float fineIn = streetIn(pe, uStreetK.y), inCity = max(streetIn(pe, uStreetK.x), fineIn), pave = 0., wild = 1., gloss = 0.; vec2 tread = vec2(0.), turf = vec2(0.);
  vec4 wide = texture(uStreet, streetAt(p, uStreetK.x, 0.)), fine = texture(uStreet, streetAt(p, uStreetK.y, 1.)); float pool = wide.a; wide.a = 0.;   // the wide picture's fourth channel is the light of the street lamps
  float free = 0.; if(inCity > 0.){ free = untamed(p, vP.y); vec4 st = mix(wide, fine, fineIn)*inCity; bu = max(bu, inCity*max(cv.g, (1. - free)*(1. - smoothstep(.1, .4, lie.z))*(1. - smoothstep(4.5, 6., alt))));   // the flat waterfront is paved, also where the cover map says grass; real lawns are in st.b
    float grit = .88 + .24*mix(.5, vn(pw*3.1), 1. - smoothstep(.2, 1., px));
    alb = mix(alb, mix(vec3(.20,.19,.17), vec3(.13,.13,.12), n3)*grit, bu*inCity*.85*(1. - st.b)); { float lawn = st.b*(1. - st.r)*(1. - free); alb = mix(alb, lawnLook(pw, px, n2, n3, turf), smoothstep(.05, .55, lawn)*.95); turf *= lawn; }
    alb = mix(alb, vec3(.33,.32,.30)*grit, st.g); alb = mix(alb, vec3(.062,.063,.066)*grit, st.r); alb = mix(alb, vec3(.62,.60,.54), st.a*st.r); if(fineIn > 0.){ vec3 close = alb; streetLook(pw, streetAt(p, uStreetK.y, 1.).xy, fine, smoothstep(.15, .4, bu)*(1. - smoothstep(.1, .4, fine.b)), px, close, tread, gloss); alb = mix(alb, close, fineIn); tread *= fineIn; gloss *= fineIn; } pave = max(max(st.r, st.g), st.a*st.r); wild = 1. - max(pave, st.b*(1. - st.r)*(1. - free)); }
  // Buildings: plain blocks at their real heights, with a face, a roof and windows made up
  vec3 fc = cross(dFdx(vP), dFdy(vP)), flatN = dot(fc, fc) > 1e-20 ? normalize(fc) : vec3(0., 1., 0.); flatN *= sign(dot(flatN, V)); float up = 0., tl = 0., block = 0.; if(vTree < .01){ up = vP.y - ground(p); tl = max(tallAt(p), up); block = smoothstep(1.2, 2.5, tl); } float wall = (1. - smoothstep(.45, .8, abs(flatN.y)))*block, lamps = 0.;
  if(block > 0.){
    vec2 bi = floor(pw/mix(18., 34., step(25., tl))); float bh = h1(bi), bk = h1(bi + 57.);
    vec3 face = bh < .5 ? mix(vec3(.46,.43,.38), vec3(.36,.33,.29), bk) : bh < .8 ? mix(vec3(.42,.30,.22), vec3(.30,.24,.21), bk) : mix(vec3(.17,.20,.23), vec3(.26,.28,.29), bk), roof = mix(vec3(.17,.165,.16), vec3(.33,.32,.30), bk);
    vec2 wc = vec2(dot(p, vec2(.74, .67))/3.6, (vP.y + 500.)/3.6); vec2 wf = abs(fract(wc) - .5); float pane = step(wf.x, .3)*step(wf.y, .28), clear = 1. - smoothstep(1.2, 3.5, px*(.15 + abs(V.y)) + dist*uPx);
    face *= mix(.78, mix(1., .35, pane), clear); alb = mix(alb, mix(roof, face, wall), block); bu *= 1. - block; tree *= 1. - block;
    float lit = step(.62, h1(floor(wc) + bi*7.)); lamps = wall*mix(.13, pane*lit, clear)*block;
  }
  // Rock breaking through on the steepest ground, and close by at the overlook
  // Dry coast hills: straw and a little new green, low grey-green scrub, ochre earth where it's steep or trodden
  { float gr = dot(alb, vec3(.3,.6,.1)); alb = mix(alb, mix(vec3(gr), alb, .78)*1.12, (1. - tree)*grow*wild*(1. - block)*(1. - bu)); }
  vec2 tuftG = vec2(0.); float coast = uMed*(1. - tree)*(1. - dry)*(1. - block)*wild*(1. - bu)*(1. - granite)*step(alt, 1200.)*(1. - inCity*(1. - free)); if(coast > .01){
    float lum = clamp(dot(alb, vec3(.33))/.125, .45, 1.5), b1 = vn(pw/7. + 40.), fe = 1. - smoothstep(.15, .8, px); vec2 pf = pw + vec2(.6, -.45)*vP.y;   // laid down the face, so that steep ground isn't streaked
    float leafy = vn(pf*2.9)*.6 + vn(pf*7.7)*.4, sc = vn(pf/2.7 + 11.)*.5 + vn(pf/6.1 + 3.)*.3 + mix(.5, vn(pf/.9), fe)*.2, bush = smoothstep(.50, .66, sc + (leafy - .5)*.34*fe)*mix(1., .55 + .6*leafy, fe)*(1. - smoothstep(6., 20., px)*.5)*mix(.35, 1., smoothstep(60., 220., R)), dirt = smoothstep(.50, .66, length(sl)*.55 + b1*.35 + (vn(pw/1.6) - .5)*.25*fe);
    vec3 c = mix(vec3(.205,.165,.088), vec3(.105,.115,.045), smoothstep(.45, .75, b1*.6 + n2*.4)*grow*.4)*lum; c = mix(c, mix(vec3(.27,.185,.105), vec3(.33,.26,.17), vn(pw/3.3))*(.75 + .5*vn(pw*3.)*fe + .25*(1. - fe)), dirt*.85);
    c = mix(c, mix(vec3(.040,.050,.024), vec3(.085,.095,.052), vn(pw*4.3)*fe + .5*(1. - fe)), bush); alb = mix(alb, c, coast); float e = .35;
    tuftG = coast*bush*fe*((vec2(vn(pw/.9 + vec2(e, 0.)) - vn(pw/.9 - vec2(e, 0.)), vn(pw/.9 + vec2(0., e)) - vn(pw/.9 - vec2(0., e))))*-1.6 + (vec2(vn(pw*5.), vn(pw*5. + 30.)) - .5)*1.4);
  }
  float g_rock, steep = length(sl), rk = smoothstep(.75, 1.1, steep + (n3 - .5)*.5)*(1. - .7*tree)*(1. - block)*(1. - .8*bu)*(1. - pave);
  g_rock = max(rk, crag*(1. - tree)); rk *= 1. - nearby*wild; if(rk > 0.) alb = mix(alb, stone*(.72 + .35*n3 + .35*mix(.5, vn(pw*.7), 1. - smoothstep(.5, 2., px))), rk);
  // Snow: a line that lies high in the tropics and at the sea near the poles, and comes down in winter
  float line = lat < 25. ? 5000. : lat < 45. ? mix(5000., 2900., (lat - 25.)/20.) : lat < 66. ? mix(2900., 900., (lat - 45.)/21.) : mix(900., -200., clamp((lat - 66.)/12., 0., 1.));
  line -= 2500.*uClim.z*smoothstep(28., 45., lat);
  float snow = smoothstep(-160., 260., alt - line + (n2 - .5)*300. + (n3 - .5)*120.)*(1. - smoothstep(.85, 1.35, steep + (n3 - .5)*.4)); snow = max(snow, smoothstep(.4, .7, lie.w)*(1. - mix(.4, 1., uClim.z)*smoothstep(.95, 1.4, steep))); snow *= 1. - .55*tree;
  alb = mix(alb, vec3(.78,.80,.84), snow);
  vec2 g = sl;
  g += near*tree*cr.yz*vec2(.55*mix(.5, 1., leaf))*step(.001, cr.x);
  if(near*tree > 0. && px < 1.5){   // twigs and leaf clumps on the nearest trees
    float f = near*tree*(1. - smoothstep(.4, 1.5, px)); vec2 q = pw*1.3, w = pw*3.7;
    g += f*(vec2(vn(q + vec2(.4, 0.)) - vn(q - vec2(.4, 0.)), vn(q + vec2(0., .4)) - vn(q - vec2(0., .4)))*2.2 + (vec2(vn(w), vn(w + 40.)) - .5)*2.2);
    alb *= mix(1., .35 + 1.1*vn(pw*2.3)*(.5 + vn(pw*6.1)), f*.8);
  }
  float mid = tree*(1. - near)*(1. - smoothstep(60., 500., px));
  if(mid > 0.){ g += mid*(vec2(vn(pw/26.), vn(pw/26. + 50.)) - .5)*.8; if(px < 25.) g += mid*(vec2(vn(pw/11. + 8.), vn(pw/11. + 70.)) - .5)*.9*(1. - smoothstep(8., 25., px)); }
  g += tuftG; g += (small*(1. - .6*coast)*(1. - tree)*wild + turf)*(1. - snow*.8) + tread*(1. - block) + jag*g_rock*(1. - nearby)*(1. - snow*.6)*(1. - block)*wild;
  vec3 n = normalize(vec3(-g.x, 1., -g.y));
  n = normalize(mix(n, flatN, block)); if(block > 0.) g = vec2(0.);
  float ao = cv.a*mix(1., mix(.78, .35 + .75*cr.x + .22*(1. - leaf)*(1. - cr.x), near), tree);
  float sh = lightShadow(vP); if(sh > 0.) sh *= cityShade(vP, vec3(0., 1., 0.));
  if(R < 60. && wild > .3 && sh > 0. && flSunDir.y > 0. && tree < .5){   // the shadows of the bumps, a hand to a few metres long
    float oc = 0., r0 = groundBump(pw, made), l = length(flSunDir.xz), ta = flSunDir.y/max(l, 1e-3), sd = dot(sl, flSunDir.xz)/max(l, 1e-3); vec2 q = flSunDir.xz/max(l, 1e-3);
    if(ta < 1.5) for(int i = 0; i < 5; i++){ float d = .14*exp2(float(i)*1.05); oc = max(oc, (groundBump(pw + q*d, made) - r0 + (sd - ta)*d)/(.02 + .06*d)); }
    sh *= 1. - .85*wild*smoothstep(0., 1., oc)*(1. - smoothstep(40., 60., R));
  }
  vec3 c = lightLand(alb, n, V, ao, sh, tree);
  // A low sun and the sky glance off a roadway
  if(gloss > 0. && block < .5){ vec3 r = reflect(-V, n); r.y = abs(r.y); float f = gloss*(.02 + .5*pow(1. - max(dot(n, V), 0.), 5.)); c = mix(c, lightSky(normalize(r + vec3(0., .25, 0.))), f*.45); c += flSunColor*sh*f*exp2(-26.*(1. - max(dot(r, flSunDir), 0.)))*.5; }
  float wat = smoothstep(.45, .7, cv.b);
  float mirror = 0.;
  if(wat > 0.){ float sea = 1. - smoothstep(2., 6., alt), calm = mix(1., .3, sea), wash = sea*(1. - smoothstep(.45, .8, cv.b + (vn(pw/3.1) - .5)*.25))*smoothstep(.35, .6, vn(pw/1.7 + uWave))*(1. - smoothstep(1., 6., px))*.7;
    c = mix(c, flWater(vP, uEye, uPx, sh, calm, mix(vec3(.022,.05,.045), vec3(.012,.034,.042), sea), wash, mirror), wat); mirror *= wat; }
  // Lamps and windows come on as the sun goes
  float dusk = smoothstep(.05, -.09, flSunDir.y);
  if(dusk > 0.){ float street = cv.g*smoothstep(150., 400., R)*(1. - block)*mix(.05, step(.93, h1(floor(pw/14.)))*.7, 1. - smoothstep(6., 20., px)); street *= 1. - inCity; c += vec3(1., .74, .46)*alb*(pool*6.5 + pave*.35)*inCity*dusk*(lightFill().g*2.2 + .0022); c += vec3(1., .60, .27)*(lamps*1.1 + street)*dusk*(lightFill().g*2.2 + .0015); }
  c = lightHaze(c, uEye, vP); if(any(isnan(c)) || any(isinf(c))) c = lightFill()*.2;   // one bad pixel would spread through the glow
  o = vec4(c, 1. - clamp(mirror, 0., 1.));
}`;
