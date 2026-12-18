# Basemap files in `public/map/` (FA-7.05)

Served from our own origin (tj, 2026-12-07: hosting A — static files, Range 206 checked on a static
file of the site). No third-party map host is contacted by visitors.

| File | Source | How |
|---|---|---|
| `iceland-sw.pmtiles` (4,056,054 B, z0–10) | `https://build.protomaps.com/20261207.pmtiles` (Protomaps daily build, tiles 4.15.2) | `pmtiles extract … --bbox=-22.4,63.55,-19.2,64.55 --maxzoom=10` with go-pmtiles v1.31.2 (binary sha256 `3ed7dbf4ec2e6dfe5e25b6f70d1ffc932729f93c86db353bf514dd71010a312f`) |
| `fonts/Noto Sans {Medium,Regular}/{0-255,256-511,8192-8447}.pbf` | github.com/protomaps/basemaps-assets, commit `028c18f713baecad011301ff7a69acc39bcc2ae7` | copied; only the two stacks and three ranges the style uses (Latin, Latin Extended-A incl. Icelandic, punctuation) |
| `sprites/v4/light{,@2x}.{json,png}` | same commit | copied |
| `style.json` | `@protomaps/basemaps` 5.7.2 (devDependency) | `node scripts/map/build-basemap-style.mjs --flavor light --labels towns --out public/map/style.json` |

Map data © OpenStreetMap contributors (ODbL); basemap by Protomaps — the map shows both.

sha256 (from `public/map/`):

```
ba2f0118dd024e3041b158e5f9eb49bc0a658019f53f458e9f5c0b8efcd79b91  ./fonts/Noto Sans Medium/0-255.pbf
d5e801a1a5b1d409d3298c3a1e1ca76328e2314a751078833a618620e8e66e4d  ./fonts/Noto Sans Medium/256-511.pbf
cc38e4956207f0edba1aaf749b61e8f6f1678ef1ad443d32ee285b21d0eb67aa  ./fonts/Noto Sans Medium/8192-8447.pbf
62c6d49b15fa836eb6aa45e259c7ca6762f44b011b09e47776efbe4a6db1b397  ./fonts/Noto Sans Regular/0-255.pbf
2eca7561f9f566bcacfda5dd04fb5880baec1328ec0f5484678289a13994de8a  ./fonts/Noto Sans Regular/256-511.pbf
8ea977a587352fe31b4159ffdbc9a40be79056f2472017c742ea1e4a931864b9  ./fonts/Noto Sans Regular/8192-8447.pbf
bcabdef8f6194f2999b1d4562fabe0ac5356533d7516eca2fa92f2e7577e538f  ./iceland-sw.pmtiles
bfac76cf7ed5c2aa2992695904056a1c6b07785b7fd20e6c640cb44fd6244a2e  ./sprites/v4/light.json
b6a34640917bdc57d0bd080836db33376371a3312ebe7b849045268015de3481  ./sprites/v4/light.png
1fb5b123fbe35d2e1f6ac171513ce01df89e671273a417ee89c44886a4c132f0  ./sprites/v4/light@2x.json
23f6e9df27c2e9a14385763980a24e3608966bfc8192a106058bc2ca959ab563  ./sprites/v4/light@2x.png
e01cf71f2fe31c5d959dd1aa3dac91369ae7a87ba8b95a33f13d59138a0d4507  ./style.json
```
