// The map's look: the app's deep spruce, with paper roads and lettering. Orange is left for the sun.
// Works on OpenFreeMap tiles and on the packed maps in data/, which use the same (OpenMapTiles) layer names.
const FONT = ['National Park'], BOLD = ['National Park Bold', 'National Park']   /* the first name only sets the weight */, ink = '#fff4de', dim = '#c3d3c0', halo = 'rgba(9,30,28,.85)';
const name = ['coalesce', ['get', 'name:en'], ['get', 'name']];
const width = (a, b, c) => ['interpolate', ['exponential', 1.4], ['zoom'], 7, a, 11, b, 16, c];
const road = (id, classes, color, w, opacity = 1, minzoom = 5, dash) => ({ id, type: 'line', source: 'base', 'source-layer': 'transportation', minzoom, filter: ['in', ['get', 'class'], ['literal', classes]], layout: { 'line-cap': dash ? 'butt' : 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': w, 'line-opacity': opacity, ...(dash ? { 'line-dasharray': dash } : {}) } });
export const style = base => ({
  version: 8,
  sources: { base: { type: 'vector', ...base }, land: { type: 'raster', tiles: ['firstlight-land://{z}/{x}/{y}'], tileSize: 256, maxzoom: 13, attribution: '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain Tiles</a>' } },
  layers: [
    { id: 'ground', type: 'background', paint: { 'background-color': '#1f403a' } },
    { id: 'land', type: 'raster', source: 'land', paint: { 'raster-fade-duration': 150 } },
    { id: 'wood', type: 'fill', source: 'base', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': '#2e6b58', 'fill-opacity': .22 } },
    { id: 'park', type: 'line', source: 'base', 'source-layer': 'park', minzoom: 9, paint: { 'line-color': '#a9b98a', 'line-opacity': .3, 'line-width': 1.2, 'line-dasharray': [3, 2] } },
    { id: 'water', type: 'fill', source: 'base', 'source-layer': 'water', paint: { 'fill-color': '#142c3a' } },
    { id: 'river', type: 'line', source: 'base', 'source-layer': 'waterway', minzoom: 9, paint: { 'line-color': '#3f6a78', 'line-width': width(.4, .9, 3) } },
    road('path', ['path', 'track'], dim, width(.5, .8, 2), .7, 12.5, [2, 1.5]),
    road('minor', ['minor', 'service'], dim, width(.2, .4, 5), .4, 12),
    road('tertiary', ['tertiary'], dim, width(.3, .8, 7), .55, 11),
    road('secondary', ['secondary', 'primary'], ink, width(.4, 1.1, 9), .55, 9),
    road('major', ['motorway', 'trunk'], ink, width(.8, 1.9, 11), .75),
    { id: 'road-name', type: 'symbol', source: 'base', 'source-layer': 'transportation_name', minzoom: 12, layout: { 'symbol-placement': 'line', 'text-field': name, 'text-font': FONT, 'text-size': 13, 'symbol-spacing': 320 }, paint: { 'text-color': dim, 'text-halo-color': halo, 'text-halo-width': 1.4 } },
    { id: 'peak-name', type: 'symbol', source: 'base', 'source-layer': 'mountain_peak', minzoom: 11.5, layout: { 'text-field': ['concat', '▲\n', name], 'text-font': FONT, 'text-size': 12.5, 'text-max-width': 7, 'text-padding': 12, 'text-line-height': 1.05 }, paint: { 'text-color': '#c9d2ae', 'text-halo-color': halo, 'text-halo-width': 1.4 } },
    { id: 'small-place', type: 'symbol', source: 'base', 'source-layer': 'place', minzoom: 11, filter: ['in', ['get', 'class'], ['literal', ['village', 'hamlet', 'suburb']]], layout: { 'text-field': name, 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 9, 13, 14, 16], 'text-max-width': 7, 'text-padding': 6 }, paint: { 'text-color': dim, 'text-halo-color': halo, 'text-halo-width': 1.5 } },
    { id: 'town', type: 'symbol', source: 'base', 'source-layer': 'place', minzoom: 5, filter: ['in', ['get', 'class'], ['literal', ['town']]], layout: { 'text-field': name, 'text-font': BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 6, ['case', ['==', ['get', 'class'], 'city'], 14, 11], 12, ['case', ['==', ['get', 'class'], 'city'], 21, 17]], 'text-max-width': 8, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 20] }, paint: { 'text-color': ink, 'text-halo-color': halo, 'text-halo-width': 1.8 } },
    { id: 'region', type: 'symbol', source: 'base', 'source-layer': 'place', maxzoom: 7, filter: ['in', ['get', 'class'], ['literal', ['country', 'state']]], layout: { 'text-field': name, 'text-font': BOLD, 'text-size': 14, 'text-letter-spacing': .1 }, paint: { 'text-color': dim, 'text-halo-color': halo, 'text-halo-width': 1.5 } },
  ],
});

// What First Light puts on top: the line to the sunset, the spots, and the names of the best ones
export const marks = [
  { id: 'ray', type: 'line', source: 'ray', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#ffa03c', 'line-width': 3.5 } },
  { id: 'dots', type: 'circle', source: 'spots', minzoom: 11.8, filter: ['!', ['get', 'best']], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11.8, 2.5, 14, 5], 'circle-color': ink, 'circle-opacity': .75, 'circle-stroke-color': '#0b211f', 'circle-stroke-width': 1, 'circle-stroke-opacity': .6 } },
  { id: 'best', type: 'circle', source: 'spots', filter: ['all', ['get', 'best'], ['!', ['get', 'goal']]], paint: { 'circle-radius': 8, 'circle-color': ink, 'circle-stroke-color': '#0b211f', 'circle-stroke-width': 3 } },
  { id: 'been', type: 'symbol', source: 'spots', filter: ['all', ['get', 'been'], ['!', ['get', 'goal']], ['any', ['get', 'best'], ['>=', ['zoom'], 13]]], layout: { 'icon-image': 'fl-check', 'icon-size': ['case', ['get', 'best'], 1, .6], 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
  { id: 'shots', type: 'symbol', source: 'shots', minzoom: 13.5, layout: { 'icon-image': 'fl-shot', 'icon-rotate': ['get', 'az'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
  { id: 'best-name', type: 'symbol', source: 'spots', filter: ['get', 'best'], layout: { 'text-field': ['get', 'name'], 'text-font': BOLD, 'text-size': 15, 'text-max-width': 8, 'text-variable-anchor': ['left', 'right', 'bottom', 'top', 'bottom-left', 'top-left', 'bottom-right', 'top-right'], 'text-radial-offset': .9, 'text-justify': 'auto', 'symbol-sort-key': ['get', 'rank'], 'text-padding': 6 }, paint: { 'text-color': ink, 'text-halo-color': 'rgba(9,30,28,.95)', 'text-halo-width': 2 } },
  { id: 'city', type: 'symbol', source: 'base', 'source-layer': 'place', minzoom: 5, filter: ['in', ['get', 'class'], ['literal', ['city']]], layout: { 'text-field': name, 'text-font': BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 6, ['case', ['==', ['get', 'class'], 'city'], 14, 11], 12, ['case', ['==', ['get', 'class'], 'city'], 21, 17]], 'text-max-width': 8, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 20] }, paint: { 'text-color': ink, 'text-halo-color': halo, 'text-halo-width': 1.8 } },   // cities win over spot names
  { id: 'picked', type: 'circle', source: 'picked', paint: { 'circle-radius': 9, 'circle-color': '#0b211f', 'circle-stroke-color': ink, 'circle-stroke-width': 4 } },
  { id: 'goal', type: 'symbol', source: 'goal', layout: { 'icon-image': 'fl-challenge', 'icon-allow-overlap': true, 'text-field': ['get', 'name'], 'text-font': BOLD, 'text-size': 15, 'text-max-width': 8, 'text-anchor': 'left', 'text-offset': [1.5, 0], 'text-optional': true }, paint: { 'text-color': ink, 'text-halo-color': 'rgba(9,30,28,.95)', 'text-halo-width': 2 } },
];
