# First Light

A 3D golden hour simulator for scouting photos: https://petelarper.github.io/first-light/

Stand at a real viewpoint, drag the sun through any day of the year, and see where the light, shadow and haze fall. Walk or fly around, check the 2D sunset map for good spots, and take pictures that are scored on light, timing and framing.

Detailed regions: the Virginia Blue Ridge, San Francisco Bay, Yosemite, the Grand Canyon and the Great Smokies. Anywhere else is built in the browser from public elevation data.

## Run it

There is no build step. Serve the folder and open it:

```sh
python3 -m http.server 8000
```

Then go to http://localhost:8000. Opening `index.html` as a file does not work, because the page uses JavaScript modules.

## What is where

| Path | What it holds |
|---|---|
| `main.js` | The engine, and the list of parts it loads |
| `ui.js`, `pages.js`, `poster.js` | The interface |
| `scene.js`, `land-gl.js`, `light*.js` | Drawing the land, sky and light |
| `anywhere.js`, `terrain.js`, `regions/` | Terrain, packed for the detailed regions and fetched for everywhere else |
| `city/`, `city-layer.js`, `traffic.js`, `bridge.js` | San Francisco |
| `map/` | The 2D sunset map |
| `game/`, `photo/` | The game and the camera |
| `places.json` | The built-in viewpoints |

Some `.png` files in `map/data/`, `city/data/` and `regions/` are packed data, not pictures. Don't recompress them.

## What is real

Land heights, land cover, building outlines, streets and the position of the sun come from real data or calculation. Single trees, rocks, seasonal color, and the colors, faces and windows of buildings are invented.

## Credits

See [CREDITS.md](CREDITS.md). The weather forecast uses Open-Meteo's free service, which is for non-commercial use only.
