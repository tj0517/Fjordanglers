#!/usr/bin/env node
/**
 * FA-7.05 — writes the MapLibre style for the water map's basemap from a Protomaps flavor.
 *
 * `@protomaps/basemaps` is a devDependency only (tj, 2026-12-07): it runs here, once, and the style it
 * produces is committed; visitors never download the package.
 *
 *   node scripts/map/build-basemap-style.mjs --flavor light|white|grayscale [--labels all|towns|none] --out <file.json>
 *
 * --labels towns (tj, 2026-12-07): the basemap names only towns — localities of at least
 * TOWN_MIN_POPULATION people — and nothing else (no road, water or POI labels). Reykjavík is left out:
 * the map draws its own Reykjavík marker. So are the capital-area towns, which on a map of the whole
 * south-west sit on top of that marker. All other symbol layers are dropped.
 *
 * The style carries the placeholder `__BASEMAP__` wherever the basemap files are addressed (tiles,
 * fonts, sprites). The map swaps it for the address the files are served from (`/map` on our own
 * origin, `public/map/` — tj, 2026-12-07). Nothing here points at a third-party host.
 */
import { writeFileSync } from 'node:fs'
import { layers, namedFlavor } from '@protomaps/basemaps'

const FLAVORS = ['light', 'white', 'grayscale']
const TILES_FILE = 'iceland-sw.pmtiles'
const LABELS = ['all', 'towns', 'none']
const TOWN_MIN_POPULATION = 1000
// Reykjavík is drawn by the map itself; the capital-area towns would crowd its marker.
const TOWNS_LEFT_OUT = ['Reykjavík', 'Kópavogur', 'Hafnarfjörður', 'Mosfellsbær', 'Garðabær', 'Seltjarnarnes']

function fail(message) {
  console.error(`build-basemap-style: ${message}`)
  process.exit(1)
}

const args = process.argv.slice(2)
const valueOf = name => {
  const i = args.indexOf(name)
  return i === -1 ? null : args[i + 1] ?? null
}
const flavor = valueOf('--flavor')
const out = valueOf('--out')
const labels = valueOf('--labels') ?? 'all'
if (flavor == null || !FLAVORS.includes(flavor)) fail(`--flavor must be one of ${FLAVORS.join(', ')}`)
if (!LABELS.includes(labels)) fail(`--labels must be one of ${LABELS.join(', ')}`)
if (out == null) fail('--out <file.json> is required')

let styleLayers = layers('protomaps', namedFlavor(flavor), { lang: 'en' })
if (labels === 'none') styleLayers = styleLayers.filter(l => l.type !== 'symbol')
if (labels === 'towns') {
  styleLayers = styleLayers
    .filter(l => l.type !== 'symbol' || l.id === 'places_locality')
    .map(l => l.id !== 'places_locality' ? l : {
      ...l,
      filter: [
        'all',
        ['==', ['get', 'kind'], 'locality'],
        ['>=', ['coalesce', ['get', 'population'], 0], TOWN_MIN_POPULATION],
        ['!', ['in', ['get', 'name'], ['literal', TOWNS_LEFT_OUT]]],
      ],
    })
  if (!styleLayers.some(l => l.id === 'places_locality')) fail('places_locality layer not found in the flavor')
}

const style = {
  version: 8,
  name: `fa-basemap-${flavor}-labels-${labels}`,
  glyphs: '__BASEMAP__/fonts/{fontstack}/{range}.pbf',
  sprite: `__BASEMAP__/sprites/v4/${flavor}`,
  sources: {
    protomaps: {
      type: 'vector',
      url: `pmtiles://__BASEMAP__/${TILES_FILE}`,
      attribution:
        '<a href="https://protomaps.com">Protomaps</a> © <a href="https://openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    },
  },
  layers: styleLayers,
}

writeFileSync(out, `${JSON.stringify(style, null, 1)}\n`)
console.log(`build-basemap-style: ${out} — ${flavor}, labels ${labels}, ${styleLayers.length} layers`)
