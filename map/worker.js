// Does the heavy sums away from the page
import { sunsetGrid, shadeGrid, profile, lonX, latY } from './horizon.js';
let grids = null;
onmessage = ({ data: m }) => {
  let r;
  if (m.grids) grids = m.grids;
  if (m.do === 'sunset') r = sunsetGrid(grids, m.box, m.w, m.h, m.path, m.lat);
  else if (m.do === 'shade') r = shadeGrid(grids, m.box, m.w, m.h, m.sun, m.lat);
  else if (m.do === 'profile') r = profile(m.near, lonX(m.lon), latY(m.lat), m.lat);
  postMessage({ id: m.id, r }, r && r.buffer ? [r.buffer] : []);
};
