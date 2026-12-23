// Joins the light (light.js, light-gl.js) to the land and sky drawn in scene.js
import { QUALITY } from './city-layer.js';
import { createLight, FL_GLSL } from './light-gl.js';

export function makeLight(gl) {
  let fl = null; const glsl = `#define QUALITY ${QUALITY}\n` + '#define FL_SHAFT_STEPS 4\nprecision highp sampler2DArray;\n' + FL_GLSL + `
vec3 lightFill(){ return flFill[0]/3.141593; }
vec3 lightSky(vec3 d){ return min(flSky(d), vec3(12.)); }
vec3 lightSkyFull(vec3 d, vec4 low){ return flSkyFull(d, low); }
vec4 lightLowClouds(vec3 d){ return flLowClouds(d); }
float lightShadow(vec3 p){ return flGroundSun(p); }
// ng: the lie of the land, n: with the small shapes on it. Trees stand upright, so a low sun lights a wood more than a lawn,
// and shines through its edges when you look toward it
vec3 lightLand(vec3 a, vec3 n, vec3 v, float ao, float sh, float tree){
  // No soil, bark or dead leaf is as pure a red or green as the light can make it look: the strongest are held back
  float red = smoothstep(1.2, 1.8, a.r/max(a.g, 1e-3)), rich = smoothstep(.45, .85, 1. - a.b/max(max(a.r, a.g), 1e-3)); a = mix(a, dot(a, vec3(.33, .55, .12))*vec3(1.12, 1.02, .62), rich*mix(.28, .85, red)*max(tree, smoothstep(.3, .6, n.y)));
  // Grass, straw and leaves (told by their colour) also stand upright and let light through, and have no polish; bare stone, paint and road have a little
  float grassy = smoothstep(.12, .5, 1. - a.b/max(max(a.r, a.g), 1e-3))*smoothstep(.35, .75, n.y)*(1. - tree), soft = max(tree, .25*grassy);
  vec3 m = normalize(n + vec3(flSunDir.x, 0., flSunDir.z)*.45*soft); float nl = max(dot(m, flSunDir), 0.), c = max(dot(-v, flSunDir), 0.), back = c*c*c*c;
  vec3 thin = a*mix(vec3(1.), vec3(1.05, 1.15, .7), soft);
  return (a*(flAmbient(n)*ao + flSunColor*sh*nl*mix(1., ao, .5*tree)) + thin*flSunColor*sh*(.22*tree + .16*grassy)*back)/3.141593 + flSheen(n, v, .68)*sh*(1. - tree)*(1. - .88*grassy)*.7;
}
vec3 lightHaze(vec3 c, vec3 e, vec3 p){ return flHaze(c, e, p); }
vec3 lightTone(vec3 c){ return flToneMap(c); }
`;
  const turns = new Map(); let grain = 0, st = null, eye = [0, 0, 0], anchor = [0, 0], now = 0;
    return { glsl, load(grids) { if (fl) fl.setGrids(grids); else fl = createLight(gl, grids); if (st) fl.update(st); },
      // hurry: one shadow layer a frame, so that nothing stops while time runs or land arrives. Returns how many layers still wait
      set(s, hurry) { if (s.fresh) { st = s; return fl.update(s, hurry ? 1 : 3); } return fl.step(hurry ? 1 : 3); }, touch(k) { fl.touch(k); }, shift(dx, dz) { fl.shift(dx, dz); }, place(e, a, t) { eye = e; anchor = a; now = t; }, turn(v) { grain = v; }, use(p) { fl.bind(p, 10, st, eye, anchor, now); if (!turns.has(p)) turns.set(p, gl.getUniformLocation(p, "flTurn")); gl.uniform1f(turns.get(p), grain); } };
}
