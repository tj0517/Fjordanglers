#!/usr/bin/env python3
"""
FA-7.05 — extracts the geometry of the waters on the Iceland water map from an OpenStreetMap extract
and writes it as GeoJSON. Geometry only: the names shown on the page, colours and guides are edited
in the admin panel; each feature carries a stable `key` the panel's data points at.

    PYTHONPATH=<pyosmium dir> python3 scripts/map/extract-iceland-waters.py <iceland.osm.pbf> --out <file>

Source of the committed GeoJSON (location: FA-7.05 geometry decision):
    https://download.geofabrik.de/europe/iceland/iceland-261206.osm.pbf  (Geofabrik, 2026-12-06)
    md5    10b58da3c1009b525068f1fc00d1fcb9   (matches the published .md5)
    sha256 6e8aec499a444cedefa2cbe4e12b70b676917f63b95bad1752d5ebcd6691f146
    65,023,568 bytes; read with pyosmium 4.3.2 (libosmium 2.23.1), wheel sha256
    97e6f18590966fa40a476ea957f050b3e3946e7e9e251e579fdd584b44be06d3
Overpass was the planned source; it was at capacity for the whole of 2026-12-07 and only answered
the id lookup, so the source is Geofabrik (tj, 2026-12-07). Neither the .pbf nor pyosmium is in
the repo.

Waters are selected by OSM id, never by name. The ids were identified on 2026-12-07 inside the bbox
-22.4,63.55,-19.2,64.55 (no namesake there); the expected name and, where OSM has one, Wikidata id
are checked, so a wrong id fails instead of drawing another river. Small waters that OSM maps only
scantly are drawn as dots (PAGES.md "Mapa wód"): Villingavatn and Hólaá.

Coordinates are rounded to 5 decimals (~1 m) and lines simplified at ~10 m: the map shows the whole
south-west, where that is far below one pixel.

Data © OpenStreetMap contributors, ODbL — the map shows the attribution.
"""
import json
import math
import sys

import osmium

WATERS = [
    # key, OSM type, id, expected OSM name, Wikidata (None = not tagged), kind, how it is drawn
    ('thingvallavatn', 'relation', 37637, 'Þingvallavatn', 'Q335432', 'lake', 'area'),
    ('villingavatn', 'way', 28694529, 'Villingavatn', None, 'lake', 'dot'),
    ('sog', 'relation', 9540496, 'Sog', 'Q1066192', 'river', 'line'),
    ('holaa', 'way', 193810798, 'Hólaá', None, 'river', 'dot'),
    ('minnivallalaekur', 'way', 140114735, 'Minnivallalækur', None, 'river', 'line'),
    ('ytri_ranga', 'relation', 10221487, 'Ytri-Rangá', 'Q1790505', 'river', 'line'),
    ('eystri_ranga', 'relation', 13302742, 'Eystri-Rangá', None, 'river', 'line'),
]
SIMPLIFY_DEG = 0.0001  # ~10 m in latitude


def fail(message):
    print(f'extract-iceland-waters: {message}', file=sys.stderr)
    sys.exit(1)


def simplify(points):
    """Perpendicular-distance simplification (Douglas–Peucker) on (lon, lat) pairs."""
    if len(points) < 3:
        return points
    a, b = points[0], points[-1]
    dx, dy = b[0] - a[0], b[1] - a[1]
    length = math.hypot(dx, dy)
    best, at = 0.0, 0
    for i in range(1, len(points) - 1):
        x, y = points[i]
        d = math.hypot(x - a[0], y - a[1]) if length == 0 else abs(dy * x - dx * y + b[0] * a[1] - b[1] * a[0]) / length
        if d > best:
            best, at = d, i
    if best <= SIMPLIFY_DEG:
        return [a, b]
    return simplify(points[: at + 1])[:-1] + simplify(points[at:])


def tidy(line):
    return [[round(x, 5), round(y, 5)] for x, y in simplify(line)]


def chain(segments):
    """Joins way segments that share end points into as few chains as possible."""
    rest = [list(s) for s in segments]
    chains = []
    while rest:
        line = rest.pop(0)
        grown = True
        while grown:
            grown = False
            for i, s in enumerate(rest):
                if line[-1] == s[0]:
                    line = line + s[1:]
                elif line[-1] == s[-1]:
                    line = line + s[::-1][1:]
                elif line[0] == s[-1]:
                    line = s + line[1:]
                elif line[0] == s[0]:
                    line = s[::-1] + line[1:]
                else:
                    continue
                rest.pop(i)
                grown = True
                break
        chains.append(line)
    return chains


def check_tags(key, tags, name, wikidata):
    if tags.get('name') != name:
        fail(f'{key}: expected name {name!r}, OSM has {tags.get("name")!r}')
    if wikidata is not None and tags.get('wikidata') != wikidata:
        fail(f'{key}: expected wikidata {wikidata}, OSM has {tags.get("wikidata")!r}')


def main():
    args = sys.argv[1:]
    if len(args) != 3 or args[1] != '--out':
        fail('usage: extract-iceland-waters.py <iceland.osm.pbf> --out <file.geojson>')
    pbf, out = args[0], args[2]

    relation_ids = {w[2] for w in WATERS if w[1] == 'relation'}
    relations = {}
    for rel in osmium.FileProcessor(pbf, osmium.osm.RELATION):
        if rel.id in relation_ids:
            relations[rel.id] = {
                'tags': dict(rel.tags),
                'members': [(m.ref, m.role) for m in rel.members if m.type == 'w'],
            }
    for key, kind_osm, osm_id, *_ in WATERS:
        if kind_osm == 'relation' and osm_id not in relations:
            fail(f'{key}: relation {osm_id} not in the extract')

    way_ids = {w[2] for w in WATERS if w[1] == 'way'}
    for rel in relations.values():
        way_ids.update(ref for ref, _ in rel['members'])
    ways = {}
    for obj in osmium.FileProcessor(pbf, osmium.osm.NODE | osmium.osm.WAY).with_locations():
        if obj.is_way() and obj.id in way_ids:
            ways[obj.id] = {'tags': dict(obj.tags), 'coords': [(n.lon, n.lat) for n in obj.nodes]}

    features = []
    for key, kind_osm, osm_id, name, wikidata, kind, draw in WATERS:
        if kind_osm == 'way':
            way = ways.get(osm_id) or fail(f'{key}: way {osm_id} not in the extract')
            check_tags(key, way['tags'], name, wikidata)
            parts = [way['coords']]
        else:
            rel = relations[osm_id]
            check_tags(key, rel['tags'], name, wikidata)
            missing = [ref for ref, _ in rel['members'] if ref not in ways]
            if missing:
                fail(f'{key}: member ways missing from the extract: {missing[:5]}')

        if draw == 'dot':
            pts = parts[0]
            geometry = {'type': 'Point', 'coordinates': [round(sum(p[0] for p in pts) / len(pts), 5), round(sum(p[1] for p in pts) / len(pts), 5)]}
        elif kind_osm == 'way':
            geometry = {'type': 'LineString', 'coordinates': tidy(parts[0])}
        elif draw == 'area':
            def rings(role):
                return [tidy(r) for r in chain([ways[ref]['coords'] for ref, rl in rel['members'] if rl == role]) if len(r) >= 4 and r[0] == r[-1]]
            outer, inner = rings('outer'), rings('inner')
            if len(outer) != 1:
                fail(f'{key}: expected one closed outer ring, got {len(outer)}')
            geometry = {'type': 'Polygon', 'coordinates': [outer[0], *inner]}
        else:
            # A waterway relation: its main stream (role "" or "main_stream"), not side streams or tributaries.
            lines = [tidy(c) for c in chain([ways[ref]['coords'] for ref, rl in rel['members'] if rl in ('', 'main_stream')])]
            geometry = {'type': 'LineString', 'coordinates': lines[0]} if len(lines) == 1 else {'type': 'MultiLineString', 'coordinates': lines}

        features.append({'type': 'Feature', 'properties': {'key': key, 'name': name, 'kind': kind, 'osm': f'{kind_osm}/{osm_id}'}, 'geometry': geometry})

    collection = {'type': 'FeatureCollection', 'features': features}
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(collection, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    for feat in features:
        g = feat['geometry']
        n = json.dumps(g['coordinates']).count('[') - (1 if g['type'] != 'Point' else 0)
        print(f"  {feat['properties']['key']:<17} {feat['properties']['osm']:<17} {g['type']:<15} ~{n} points")
    print(f'extract-iceland-waters: wrote {out}')


main()
