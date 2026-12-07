#!/usr/bin/env node
/**
 * FA-7.05 — writes the MapLibre style for the water map's basemap from a Protomaps flavor.
 *
 * `@protomaps/basemaps` is a devDependency only (tj, 2026-12-07): it runs here, once, and the style it
 * produces is committed; visitors never download the package.
 *
 *   node scripts/map/build-basemap-style.mjs --flavor light|white|grayscale [--no-labels] --out <file.json>
 *
 * The style carries the placeholder `__BASEMAP__` wherever the basemap files are addressed (tiles,
 * fonts, sprites). The map swaps it for the public URL of the `basemap` Storage bucket at runtime,
 * because that URL differs between the local stack and production. Nothing here points at a
 * third-party host.
 */
import { writeFileSync } from 'node:fs'
import { layers, namedFlavor } from '@protomaps/basemaps'

const FLAVORS = ['light', 'white', 'grayscale']
const TILES_FILE = 'iceland-sw.pmtiles'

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
const withLabels = !args.includes('--no-labels')
if (flavor == null || !FLAVORS.includes(flavor)) fail(`--flavor must be one of ${FLAVORS.join(', ')}`)
if (out == null) fail('--out <file.json> is required')

let styleLayers = layers('protomaps', namedFlavor(flavor), { lang: 'en' })
// Without labels: the basemap draws no text or icons of its own (only our waters are named).
if (!withLabels) styleLayers = styleLayers.filter(l => l.type !== 'symbol')

const style = {
  version: 8,
  name: `fa-basemap-${flavor}${withLabels ? '' : '-nolabels'}`,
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
console.log(`build-basemap-style: ${out} — ${flavor}, ${withLabels ? 'with' : 'without'} labels, ${styleLayers.length} layers`)
