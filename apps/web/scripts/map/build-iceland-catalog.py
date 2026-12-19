#!/usr/bin/env python3
"""
FA-7.05 — builds the catalog of Iceland's named lakes, rivers and streams the admin panel searches
when a water is added to a page (tj D1, 2026-12-07: a file in the repo, read only by admin server
actions; adding a water copies its geometry into the database).

    PYTHONPATH=<pyosmium dir> python3 scripts/map/build-iceland-catalog.py <iceland.osm.pbf> --out ../../packages/db/data/map/iceland-catalog.json

Source of the committed catalog:
    https://download.geofabrik.de/europe/iceland/iceland-261206.osm.pbf  (Geofabrik, 2026-12-06;
    `iceland-latest.osm.pbf` redirected to it; OSM replication timestamp 2026-12-06T21:21:20Z)
    md5    10b58da3c1009b525068f1fc00d1fcb9   (matches the published .md5)
    sha256 6e8aec499a444cedefa2cbe4e12b70b676917f63b95bad1752d5ebcd6691f146
    65,023,568 bytes; read with pyosmium 4.3.2 (libosmium 2.23.1), wheel sha256
    97e6f18590966fa40a476ea957f050b3e3946e7e9e251e579fdd584b44be06d3
Overpass was the planned source; it was at capacity for the whole of 2026-12-07 and only answered
the id lookup, so the source is Geofabrik (tj, 2026-12-07). Neither the .pbf nor pyosmium is in
the repo.

What a catalog entry is, keyed by OSM id (`ref`):
  - lake   — a named area tagged natural=water (water = lake, reservoir, pond, lagoon, oxbow, basin or
             none); `ref` is the way or multipolygon relation.
  - river / stream — named waterway=river / waterway=stream ways joined into one water: ways with
             the same name that share an end node, and ways in the same type=waterway relation of
             that name. It is a river when any of its ways is one. `ref` is that relation when there
             is one, else the lowest way id. River areas (natural=water + water=river, or
             waterway=riverbank — mostly unnamed in OSM) are attached to the river or stream whose
             line runs through them, so a river is drawn as a whole water where OSM has its area
             and as a band along the line where it does not (tj, 2026-12-07).
Every entry has the nearest town or village (name + km) and a mini preview in the panel, because
names repeat (183 lake names occur more than once), a marker point (inside the lake / half-way
along the river), a bbox, and the geometry as a GeoJSON GeometryCollection of at most one
MultiPolygon (areas) and one MultiLineString (lines).

Coordinates are rounded to 5 decimals (~1 m) and simplified at ~30 m (tj D1); a ring that would
collapse is kept unsimplified.

Data © OpenStreetMap contributors, ODbL — the map shows the attribution.
"""
import collections
import json
import math
import sys

import osmium

SOURCE = {
    'file': 'iceland-261206.osm.pbf',
    'url': 'https://download.geofabrik.de/europe/iceland/iceland-261206.osm.pbf',
    'md5': '10b58da3c1009b525068f1fc00d1fcb9',
    'osm_replication_timestamp': '2026-12-06T21:21:20Z',
    'licence': 'ODbL, © OpenStreetMap contributors',
}
TOL = 0.0003  # ~30 m
LAKE_WATER = {None, 'lake', 'reservoir', 'pond', 'lagoon', 'oxbow', 'basin'}
RIVER_AREA_WATER = {'river', 'stream', 'canal'}
PLACES = {'city', 'town', 'village'}


def fail(message):
    print(f'build-iceland-catalog: {message}', file=sys.stderr)
    sys.exit(1)


# ─── geometry helpers ──────────────────────────────────────────────────────────

def simplify(pts):
    """Douglas–Peucker on (lon, lat) pairs, iterative."""
    if len(pts) < 3:
        return list(pts)
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop()
        a, b = pts[i], pts[j]
        dx, dy = b[0] - a[0], b[1] - a[1]
        length = math.hypot(dx, dy)
        best, at = 0.0, -1
        for k in range(i + 1, j):
            x, y = pts[k]
            d = math.hypot(x - a[0], y - a[1]) if length == 0 else abs(dy * x - dx * y + b[0] * a[1] - b[1] * a[0]) / length
            if d > best:
                best, at = d, k
        if at != -1 and best > TOL:
            keep[at] = True
            stack.append((i, at))
            stack.append((at, j))
    return [p for p, k in zip(pts, keep) if k]


def r5(pts):
    return [[round(x, 5), round(y, 5)] for x, y in pts]


def tidy_line(pts):
    return r5(simplify(pts))


def tidy_ring(pts):
    s = simplify(pts)
    return r5(s if len(s) >= 4 else pts)


def chain(segments):
    """Joins line segments that share end points into as few chains as possible."""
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


def inside(pt, ring):
    x, y = pt
    hit = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            hit = not hit
    return hit


def in_polygon(pt, polygon):
    return inside(pt, polygon[0]) and not any(inside(pt, hole) for hole in polygon[1:])


def bbox_of(points):
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    return [min(xs), min(ys), max(xs), max(ys)]


def km(a, b):
    lat = math.radians((a[1] + b[1]) / 2)
    return math.hypot((a[0] - b[0]) * 111.32 * math.cos(lat), (a[1] - b[1]) * 110.57)


def ring_area(ring):
    return abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(ring, ring[1:]))) / 2


def interior_point(polygons):
    """A point well inside the largest polygon: the grid sample farthest from its edges."""
    poly = max(polygons, key=lambda p: ring_area(p[0]))
    minx, miny, maxx, maxy = bbox_of(poly[0])
    edges = [seg for ring in poly for seg in zip(ring, ring[1:])]

    def edge_distance(p):
        best = float('inf')
        for (x1, y1), (x2, y2) in edges:
            dx, dy = x2 - x1, y2 - y1
            t = 0 if dx == dy == 0 else max(0, min(1, ((p[0] - x1) * dx + (p[1] - y1) * dy) / (dx * dx + dy * dy)))
            best = min(best, math.hypot(p[0] - (x1 + t * dx), p[1] - (y1 + t * dy)))
        return best

    n = 12
    candidates = [((minx + (i + 0.5) * (maxx - minx) / n), (miny + (j + 0.5) * (maxy - miny) / n)) for i in range(n) for j in range(n)]
    candidates = [c for c in candidates if in_polygon(c, poly)]
    if not candidates:
        return poly[0][0]
    return max(candidates, key=edge_distance)


def halfway(lines):
    """The point half-way along the longest line."""
    line = max(lines, key=lambda ln: sum(km(a, b) for a, b in zip(ln, ln[1:])))
    total = sum(km(a, b) for a, b in zip(line, line[1:]))
    walked = 0.0
    for a, b in zip(line, line[1:]):
        step = km(a, b)
        if walked + step >= total / 2:
            return b
        walked += step
    return line[-1]


# ─── read ──────────────────────────────────────────────────────────────────────

def main():
    args = sys.argv[1:]
    if len(args) != 3 or args[1] != '--out':
        fail('usage: build-iceland-catalog.py <iceland.osm.pbf> --out <file.json>')
    pbf, out = args[0], args[2]

    lakes, river_areas = [], []
    fab = osmium.geom.GeoJSONFactory()
    for a in osmium.FileProcessor(pbf, osmium.osm.AREA | osmium.osm.NODE | osmium.osm.WAY | osmium.osm.RELATION).with_areas().with_locations():
        if not a.is_area():
            continue
        t = a.tags
        natural, water, waterway, name = t.get('natural'), t.get('water'), t.get('waterway'), t.get('name')
        is_river_area = (natural == 'water' and water in RIVER_AREA_WATER) or waterway == 'riverbank'
        is_lake = natural == 'water' and water in LAKE_WATER and not is_river_area
        if not (is_lake and name) and not is_river_area:
            continue
        try:
            coords = json.loads(fab.create_multipolygon(a))['coordinates']
        except Exception:  # an area libosmium could not assemble — OSM data error, skipped
            continue
        polygons = [[[tuple(p) for p in ring] for ring in poly] for poly in coords]
        ref = f"{'way' if a.from_way() else 'relation'}/{a.orig_id()}"
        if is_lake:
            lakes.append({'ref': ref, 'name': name, 'polygons': polygons})
        else:
            river_areas.append({'ref': ref, 'polygons': polygons, 'bbox': bbox_of([p for poly in polygons for p in poly[0]])})

    ways, relations, places = [], [], []
    for o in osmium.FileProcessor(pbf, osmium.osm.NODE | osmium.osm.WAY | osmium.osm.RELATION).with_locations():
        if o.is_node():
            if o.tags.get('place') in PLACES and o.tags.get('name'):
                places.append((o.tags['name'], (o.location.lon, o.location.lat)))
        elif o.is_way():
            kind, name = o.tags.get('waterway'), o.tags.get('name')
            if kind in ('river', 'stream') and name:
                try:
                    pts = [(n.lon, n.lat) for n in o.nodes]
                except osmium.InvalidLocationError:
                    continue
                ways.append({'id': o.id, 'name': name, 'kind': kind, 'ends': (o.nodes[0].ref, o.nodes[-1].ref), 'pts': pts})
        elif o.tags.get('type') == 'waterway' and o.tags.get('name'):
            relations.append({'id': o.id, 'name': o.tags['name'], 'ways': {m.ref for m in o.members if m.type == 'w'}})

    # ─── join river/stream ways into waters ───────────────────────────────────
    parent = list(range(len(ways)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def union(i, j):
        parent[find(i)] = find(j)

    by_end = collections.defaultdict(list)
    for i, w in enumerate(ways):
        for end in w['ends']:
            by_end[(w['name'], end)].append(i)
    for members in by_end.values():
        for j in members[1:]:
            union(j, members[0])
    index_of = {w['id']: i for i, w in enumerate(ways)}
    for rel in relations:
        members = [index_of[wid] for wid in rel['ways'] if wid in index_of and ways[index_of[wid]]['name'] == rel['name']]
        for j in members[1:]:
            union(j, members[0])
    groups = collections.defaultdict(list)
    for i in range(len(ways)):
        groups[find(i)].append(ways[i])

    rel_by_way = collections.defaultdict(list)
    for rel in relations:
        for wid in rel['ways']:
            rel_by_way[wid].append(rel)

    linear = []
    for members in groups.values():
        name = members[0]['name']
        candidates = collections.Counter(rel['id'] for w in members for rel in rel_by_way[w['id']] if rel['name'] == name)
        ref = f'relation/{candidates.most_common(1)[0][0]}' if candidates else f"way/{min(w['id'] for w in members)}"
        kind = 'river' if any(w['kind'] == 'river' for w in members) else 'stream'
        lines = chain([w['pts'] for w in members])
        linear.append({'ref': ref, 'name': name, 'kind': kind, 'lines': lines, 'bbox': bbox_of([p for ln in lines for p in ln]), 'areas': []})

    # ─── attach river areas to the river line running through them ────────────
    def overlaps(a, b):
        return a[0] <= b[2] and b[0] <= a[2] and a[1] <= b[3] and b[1] <= a[3]

    attached = 0
    for area in river_areas:
        best, best_hits = None, 0
        for water in linear:
            if not overlaps(area['bbox'], water['bbox']):
                continue
            hits = sum(1 for ln in water['lines'] for p in ln if any(in_polygon(p, poly) for poly in area['polygons']))
            if hits > best_hits:
                best, best_hits = water, hits
        if best is not None:
            best['areas'].extend(area['polygons'])
            attached += 1

    # ─── entries ─────────────────────────────────────────────────────────────
    def nearest_town(pt):
        name, at = min(places, key=lambda p: km(pt, p[1]))
        return name, round(km(pt, at))

    entries = []
    for lake in lakes:
        polys = [[tidy_ring(r) for r in poly] for poly in lake['polygons']]
        marker = interior_point(lake['polygons'])
        town, dist = nearest_town(marker)
        entries.append({
            'ref': lake['ref'], 'name': lake['name'], 'kind': 'lake', 'town': town, 'km': dist,
            'marker': r5([marker])[0], 'bbox': [round(v, 5) for v in bbox_of([p for poly in polys for p in poly[0]])],
            'geometry': {'type': 'GeometryCollection', 'geometries': [{'type': 'MultiPolygon', 'coordinates': polys}]},
        })
    for water in linear:
        lines = [tidy_line(ln) for ln in water['lines']]
        polys = [[tidy_ring(r) for r in poly] for poly in water['areas']]
        marker = halfway(water['lines'])
        town, dist = nearest_town(marker)
        geometries = ([{'type': 'MultiPolygon', 'coordinates': polys}] if polys else []) + [{'type': 'MultiLineString', 'coordinates': lines}]
        all_pts = [p for ln in lines for p in ln] + [p for poly in polys for p in poly[0]]
        entries.append({
            'ref': water['ref'], 'name': water['name'], 'kind': water['kind'], 'town': town, 'km': dist,
            'marker': r5([marker])[0], 'bbox': [round(v, 5) for v in bbox_of(all_pts)],
            'geometry': {'type': 'GeometryCollection', 'geometries': geometries},
        })

    refs = collections.Counter(e['ref'] for e in entries)
    dupes = [r for r, c in refs.items() if c > 1]
    if dupes:
        fail(f'refs used twice: {dupes[:5]}')
    entries.sort(key=lambda e: (e['name'], e['ref']))
    with open(out, 'w', encoding='utf-8') as f:
        json.dump({'source': SOURCE, 'entries': entries}, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    kinds = collections.Counter(e['kind'] for e in entries)
    print(f"build-iceland-catalog: {len(entries)} waters ({', '.join(f'{k} {v}' for k, v in sorted(kinds.items()))}); "
          f'{attached} of {len(river_areas)} river areas attached; {len(places)} places; wrote {out}')


main()
