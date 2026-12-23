// What the ground is made of close up: rock, stones, turf and forest floor. One GLSL function, for the land shader.
// It needs h1 and vn from land-gl.js. All patterns take ground positions that stay put (p + uAnchor), and each one fades to its average
// before it gets finer than a pixel, so nothing shimmers while moving.
//
//   vec4 groundMix(vec2 pw, vec2 slope, vec4 cover, float bare)
//     share of rock, stones, turf, forest floor where the 2 m grid doesn't reach. Inside it, sample that grid's `ground` texture instead.
//   vec3 groundRock(vec2 pw, float alt, float dry, float pale)     what bare rock looks like from any distance
//   void groundLook(vec3 pw, vec2 slope, vec4 mix, float px, float grow, float dry, float pale, vec3 base, inout vec3 albedo, inout vec2 bend, out float rough)
//     pw      x and z with uAnchor added, y as drawn             slope   dh/dx, dh/dz
//     px      size of a pixel on the ground, metres              grow    0 dead winter grass .. 1 green
//     dry     0 .. 1 desert: red and cream layers, sand          pale    0 .. 1 pale granite in place of grey-green stone
//     base    groundRock(pw, metres above the sea, dry, pale), the mean colour of rock here
//     albedo  comes in as the colour for far away and goes out blended with the close look, which is complete below about 0.05 m a pixel
//     bend    is added to: the slope of the small shapes         rough   1 dull .. 0.5 slightly shiny
//   float groundBump(vec2 pw, vec4 mix)   the height in metres of the same shapes, for the vertex shader within some 60 m. Below 0.6 m.
export const GROUND_LOOK = `
vec4 groundMix(vec2 pw, vec2 slope, vec4 cover, float bare){
  float s = length(slope), n = vn(pw/21. + 3.) - .5, k = vn(pw/9. + 40.) - .5;
  float rock = max(smoothstep(.75, 1.25, s + n*.5 + bare*.15), smoothstep(.16, .32, k*.6 + n*.5 + bare*.16 + min(s, 1.)*.14 - .05)*.8*(1. - .85*cover.r)), stone = clamp(smoothstep(.5, .85, s)*.5 + bare, 0., 1.)*(1. - rock), leaf = cover.r*(1. - rock)*(1. - stone*.6);
  return vec4(rock, stone, max(0., 1. - rock - stone - leaf), leaf);
}
// The colour of bare rock from any distance. alt: metres above the sea. The desert colours are the beds of the Grand Canyon at their real
// heights, which also makes believable layers elsewhere
vec3 groundRock(vec2 pw, float alt, float dry, float pale){
  float a = alt + (vn(pw/900.) - .5)*50. + (vn(pw/90.) - .5)*9., n = vn(vec2(a*.35, 3.)), t = vn(vec2(a*.09, 8.));
  vec3 c = mix(vec3(.16,.158,.142), vec3(.21,.20,.18), vn(pw/40. + 6.)); c = mix(c, mix(vec3(.31,.305,.29), vec3(.40,.39,.37), vn(pw/33. + 6.)), pale); if(dry < .05) return c;
  vec3 d = vec3(.095,.088,.085);                                        // the dark inner gorge
  d = mix(d, vec3(.21,.145,.10), smoothstep(1065., 1080., a)); d = mix(d, mix(vec3(.215,.20,.14), vec3(.27,.225,.155), t), smoothstep(1130., 1150., a));   // brown sandstone, green-grey shale
  d = mix(d, vec3(.32,.165,.105), smoothstep(1310., 1330., a)); d = mix(d, mix(vec3(.30,.13,.08), vec3(.36,.215,.145), t), smoothstep(1475., 1490., a));   // red wall, red beds
  d = mix(d, vec3(.285,.10,.06), smoothstep(1765., 1780., a)); d = mix(d, vec3(.44,.38,.29), smoothstep(1855., 1864., a)); d = mix(d, mix(vec3(.33,.27,.20), vec3(.42,.36,.275), t), smoothstep(1955., 1975., a));   // red shale, white cliff, cream rim
  return mix(c, d*(.78 + .44*n), dry);
}
// Loose cells: xy from the nearest point to here, z how far inside its cell, w which cell
vec4 glCells(vec2 q){
  vec2 i = floor(q), id = i, near = vec2(9.); float a = 99., b = 99.;
  for(int y = -1; y <= 1; y++) for(int x = -1; x <= 1; x++){ vec2 c = i + vec2(x, y); vec2 d = q - (c + .15 + .7*vec2(h1(c), h1(c + 37.))); float r = dot(d, d); if(r < a){ b = a; a = r; id = c; near = d; } else if(r < b) b = r; }
  return vec4(near, sqrt(b) - sqrt(a), h1(id + 5.));
}
float glSeen(float size, float px){ return 1. - smoothstep(.25, .8, px/size); }   // 1 while a shape of this size covers a few pixels
vec2 glSlope(vec2 q, float e){ float a = vn(q); return vec2(vn(q + vec2(e, 0.)) - a, vn(q + vec2(0., e)) - a)/e; }
// Worn rock: soft swells broken into steps. x height 0..1, y how deep in the angle of a step
vec2 glRock(vec2 u){
  float n = vn(u*.55)*.6 + vn(u*1.45 + 9.)*.28 + vn(u*3.9 + 4.)*.12, t = n*8. + vn(u*.21 + 70.)*3., f = fract(t), r = smoothstep(.62, .97, f);
  return vec2(mix(n, (floor(t) + r - vn(u*.21 + 70.)*3.)/8., .8), smoothstep(.42, .64, f)*(1. - smoothstep(.66, .84, f)));
}
float groundBump(vec2 pw, vec4 m){ return m.r*.20*glRock(pw).x + m.g*.045*vn(pw*3.1) + m.b*.10*vn(pw*.9 + 5.) + m.a*.08*vn(pw*.8 + 21.); }
void groundLook(vec3 pw, vec2 slope, vec4 m, float px, float grow, float dry, float pale, vec3 base, inout vec3 albedo, inout vec2 bend, out float rough){
  rough = 1.; float close = glSeen(1.6, px); if(close <= 0.) return;
  float s = length(slope); vec2 q = pw.xz;
  // On steep ground, patterns are laid on the face, not dropped on it from above
  float face = smoothstep(.8, 1.3, s); vec2 f = vec2(dot(q, vec2(.82, .57)) + dot(q, vec2(-.57, .82))*.35, pw.y*1.05);
  vec2 u = face > .5 ? f : q;
  float big = vn(q/3.1 + 17.), mid = vn(q*1.27 + 5.), sF = glSeen(.35, px), tF = glSeen(.09, px), hF = glSeen(.03, px);
  float grain = mix(.5, vn(u*19.), tF)*.6 + mix(.5, vn(u*63.), hF)*.4;

  vec3 turf = vec3(.1), litter = vec3(.1), stones = vec3(.1), rock = vec3(.1); vec2 gT = vec2(0.), gL = gT, gS = gT, gR = gT; float hT = 0., hL = 0., hS = 0., hR = 0.;
  if(m.b > .01){   // turf: tussocks, blades that lie over downhill, dead stalks and bald spots
    vec4 c = glCells(q*2.6 + (vec2(big, mid) - .5)*1.2); float hump = smoothstep(.0, .5, c.z), id = mix(.5, c.w, sF*hump), tuft = mix(.5, hump*(1. - smoothstep(.2, .9, length(c.xy))), sF);
    float way = c.w*6.283; vec2 d = vec2(cos(way), sin(way)), b = vec2(dot(q, d), dot(q, vec2(-d.y, d.x))), e = vec2(dot(b, vec2(.5, .87)), dot(b, vec2(-.87, .5)));   // every tussock lies its own way, two layers of blades across each other
    float blade = mix(.5, max(vn(vec2(b.x*120., b.y*17.)), vn(vec2(e.x*105., e.y*15.) + 9.))*1.3 - .3, hF)*.6 + mix(.5, vn(vec2(b.x*34., b.y*13.) + 20.), tF)*.4;
    vec3 dead = mix(vec3(.188,.162,.103), vec3(.138,.119,.077), mid), live = mix(vec3(.045,.072,.018), vec3(.095,.115,.034), big*.7 + id*.3);
    turf = mix(dead, live, clamp(grow*1.2 - .1 + (id - .5)*.25 + (big - .5)*.45, 0., 1.))*(.72 + .2*tuft + .75*(blade - .42)); hT = .25 + .3*tuft + .35*blade;
    float bald = smoothstep(.68, .84, mid*.5 + big*.5); turf = mix(turf, vec3(.105,.085,.062)*(.6 + .8*grain), bald*.4);
    gT = (c.xy*.16*sF*hump + (vec2(vn(q*31.), vn(q*31. + 50.)) - .5)*.34*tF + (vec2(blade, vn(b*41.)) - .5)*.4*hF)*(1. - .4*bald);   // small: grass lets light through, so its sides are never as dark as those of a stone
  }
  if(m.a > .01){   // forest floor: leaves on leaves, needles and twigs, moss in the damp
    vec3 col = vec3(.075,.052,.034)*(.7 + .6*grain); float top = .25*grain;
#if QUALITY > 1
    const int LAYERS = 3;
#else
    const int LAYERS = 2;
#endif
    for(int i = 0; i < LAYERS; i++){
      float z = float(i); mat2 r = mat2(.8, .6, -.6, .8); vec2 l = (i == 0 ? q : i == 1 ? r*q : r*r*q)*(10. + 3.*z) + z*17. + (vn(q*4. + z*9.) - .5); vec2 id = floor(l); float a = h1(id), t = a*6.283, k = h1(id + 7.);
      vec2 d = fract(l) - .5 - (vec2(h1(id + 13.), h1(id + 29.)) - .5)*.35; d = vec2(d.x*cos(t) + d.y*sin(t), d.y*cos(t) - d.x*sin(t)); float w = .20*(1. - 4.6*d.x*d.x)*(1. + .25*cos(d.x*42.)), on = (1. - smoothstep(w - .05, w, abs(d.y)))*step(.22, k);
      vec3 lc = k < .5 ? mix(vec3(.155,.106,.066), vec3(.215,.160,.100), h1(id + 3.)) : k < .85 ? vec3(.110,.080,.056) : mix(vec3(.200,.115,.058), vec3(.10,.115,.035), grow);
      lc *= .75 + .35*a - .3*(1. - smoothstep(.0, .025, abs(d.y))); col = mix(col, lc, on*tF); top = mix(top, .4 + .15*z, on*tF); gL += on*tF*vec2(cos(t + 1.6), sin(t + 1.6))*(d.y*4.) + on*tF*(vec2(a, k) - .5)*.7;
    }
    vec3 mean = vec3(.118,.088,.060); col = mix(mix(mean, vec3(.15,.118,.066), smoothstep(.4, .7, big)*.6)*(.85 + .3*mid), col*(.8 + .4*big), tF);
    float moss = smoothstep(.62, .95, big*.6 + mid*.4)*(1. - dry)*.6; col = mix(col, mix(vec3(.05,.07,.018), vec3(.085,.115,.03), grain)*(.7 + .5*grain), moss*.75); litter = col; hL = top; gL = gL*.6 + glSlope(q*2.6, .3)*.3*sF;
  }
  if(m.g > .01){   // stones of two sizes in grit, sand in dry country
    vec4 a = glCells(u*1.5 + (vec2(mid, big) - .5)*.9), b = glCells(u*5.7 + 11.), d = glCells(u*19. + 5.); float edge = .06 + .08*mid;
    float A = smoothstep(edge, edge + .10, a.z)*step(.62, a.w)*(1. - smoothstep(.34, .46, length(a.xy)))*sF, D = smoothstep(.10, .22, b.z)*step(.42, b.w)*glSeen(.17, px), E = smoothstep(.08, .24, d.z)*step(.3, d.w)*tF;
    vec3 grit = mix(vec3(.135,.112,.086), vec3(.30,.205,.13), dry), sa = mix(vec3(.18,.17,.15), vec3(.34,.235,.165), dry); grit = mix(grit, vec3(.27,.25,.22), pale*.7); sa = mix(sa, vec3(.36,.345,.32), pale);
    stones = grit*(.6 + .8*grain); hS = .2*grain; stones = mix(stones, mix(grit, sa, .5)*(.6 + .7*d.w), E); hS = mix(hS, .3, E); stones = mix(stones, sa*(.55 + .6*b.w)*(.75 + .5*grain), D); hS = mix(hS, .45, D); stones = mix(stones, sa*(.5 + .55*a.w)*(.7 + .6*grain), A); hS = mix(hS, .85, A);
    stones *= 1. - .45*(1. - smoothstep(0., .12, b.z))*D - .3*sF*(1. - A)*step(.62, a.w)*(1. - smoothstep(.36, .6, length(a.xy)));
    gS = mix(mix(d.xy*1.3*E, b.xy*2.1*D, D), (a.xy*2.4 + glSlope(u*5. + a.w*30., .3)*.35), A) + vec2(vn(q*37.) - .5, vn(q*37. + 9.) - .5)*.8*tF;
  }
  if(m.r > .01){   // rock: beds, joints, worn faces and lichen
    vec2 w = mix(u, u*vec2(.55, 1.7), face) + (vec2(vn(u*.4), vn(u*.4 + 31.)) - .5)*1.5; float e = max(.04, px); vec2 a = glRock(w), dx = glRock(w + vec2(e, 0.)), dz = glRock(w + vec2(0., e)); float shape = glSeen(.7, px);
    float crack = 0.;
    // Broken faces: each block tilts its own way, with a dark joint round it, and smaller chips on the big blocks
    vec2 jw = mat2(.86, .5, -.5, .86)*w; vec4 B1 = glCells(jw*vec2(.42, .85) + (vn(u*1.7) - .5)*.55 + (vn(u*6.3 + 9.) - .5)*.20), B2 = glCells(jw*vec2(1.7, 2.6) + B1.w*40.); float s1 = glSeen(.6, px), s2 = sF*step(.35, B1.w), j1 = (1. - smoothstep(.015, .06 + px*.3, B1.z))*s1*smoothstep(.35, .7, big + B1.w*.3), j2 = (1. - smoothstep(.02, .07 + px, B2.z))*s2;
    vec2 tilt = (fract(B1.w*vec2(17.3, 43.7)) - .5)*1.1*s1 + (fract(B2.w*vec2(23.1, 61.7)) - .5)*.7*s2; float block_ = (.90 + .2*fract(B1.w*7.7))*(.9 + .2*fract(B2.w*9.1)*s2 + .1*(1. - s2)); crack = max(crack, max(j1, j2*.6));
    float worn = vn(u*2.3 + 20.), thin = mix(.5, vn(vec2(pw.y*9. + mid*1.5, u.x*.35)), glSeen(.3, px)), bed = vn(vec2(pw.y*1.6 + (big - .5)*1.5, 3.));
    rock = base*(.90 + .20*(a.x*.6 + worn*.5 - .1))*(1. + .25*dry*(bed - .5))*(.70 + .3*(thin - .5)*(1. - pale*.6) + .55*(grain - .3)); rock *= mix(1., .55 + .9*vn(vec2(u.x*1.1, pw.y*.12)), face*.45);   // dark streaks where water runs down
    float lichen = smoothstep(.58, .74, mix(.5, vn(u*5.1 + 60.)*.7 + vn(u*13.)*.3, glSeen(.3, px))*.55 + worn*.45)*(1. - dry*.85)*(1. - pale*.6); rock = mix(rock, mix(vec3(.23,.245,.195), vec3(.25,.215,.09), step(.72, mid)), lichen*.45);
    float moss = smoothstep(.5, .75, big*.7 + a.y*.5)*(1. - face)*(1. - dry)*(1. - pale); rock = mix(rock, vec3(.05,.066,.02)*(.7 + .6*grain), moss*.6); rock *= block_*(1. - .62*crack - .05*a.y*shape); float spot = smoothstep(.60, .66, vn(u*7. + 40.)*.6 + vn(u*21.)*.4)*tF*(1. - dry*.8); rock = mix(rock, vec3(.30,.31,.27)*(.8 + .4*grain), spot*.55*(1. - crack)); hR = .35 + .6*a.x - .4*crack;
    gR = tilt + vec2(dx.x - a.x, dz.x - a.x)/e*.16*shape + (vec2(vn(u*17.), vn(u*17. + 30.)) - .5)*.42*tF + (vec2(vn(u*57.), vn(u*57. + 30.)) - .5)*.5*hF; rough = 1. - .25*m.r*(1. - moss);
  }
  // Where two kinds meet, the one standing higher wins, so stones poke through leaves and turf creeps into cracks
  vec4 h = vec4(hR, hS, hT, hL)*.55 + m*1.25; h = mix(vec4(-9.), h, step(.01, m)); float t = max(max(h.x, h.y), max(h.z, h.w)) - .16; vec4 k = max(h - t, 0.); k /= dot(k, vec4(1.)); k = mix(m/max(dot(m, vec4(1.)), .01), k, sF);
  albedo = mix(albedo, rock*k.x + stones*k.y + turf*k.z + litter*k.w, close); bend += (gR*k.x + gS*k.y + gT*k.z + gL*k.w)*close;
}
`;
