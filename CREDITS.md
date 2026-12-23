# Credits

## Data in this repository

- **Elevation:** USGS 3DEP (public domain), and [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) by Mapzen, USGS and others. The [full list of elevation sources and their notices](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) covers every country.
- **Land cover:** © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Resampled and repacked here.
- **Buildings, streets, map and search data** (`city/data/`, `map/data/`): © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), Microsoft, Esri Community Maps, [Overture Maps Foundation](https://overturemaps.org). The data taken from OpenStreetMap is available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).

## Services the page calls

- **Elevation for any place:** Terrain Tiles, hosted on AWS Open Data
- **Map:** [OpenFreeMap](https://openfreemap.org) © [OpenMapTiles](https://openmaptiles.org), data from [OpenStreetMap](https://www.openstreetmap.org/copyright)
- **Place search:** [Photon](https://photon.komoot.io) by komoot, using OpenStreetMap data, with Open-Meteo geocoding as the fallback
- **Weather:** [Weather data by Open-Meteo.com](https://open-meteo.com/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with air quality data from CAMS
- **Font:** National Park, from Google Fonts

## Software in this repository

- [MapLibre GL JS](https://maplibre.org), BSD 3-Clause: `map/vendor/LICENSE.txt`
- [@photostructure/tz-lookup](https://github.com/photostructure/tz-lookup), CC0 1.0: `map/vendor/tz-LICENSE.txt`
