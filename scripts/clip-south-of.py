#!/usr/bin/env python3
"""
Clip a GeoJSON FeatureCollection to polygons south of a given latitude.

Usage (pipe from jq):
  jq '.features[] | select(.properties.ADM0_A3=="ARG" or .properties.ADM0_A3=="CHL")' \
      ne_50m_admin_0_countries.geojson \
    | python3 scripts/clip-south-of.py --lat 38.0 \
    > packages/db/data/map/patagonia-outline.json

Stdin: newline-delimited GeoJSON Feature objects.
Stdout: a single GeoJSON object with top-level keys "source" and "geometry"
        (MultiPolygon, rings whose bounding-box top is south of --lat).
"""
import argparse
import json
import sys

def rings_south_of(geometry: dict, lat: float) -> list[list[list[list[float]]]]:
    """Return polygon rings (as MultiPolygon coordinates) south of `lat`."""
    if geometry["type"] == "Polygon":
        polys = [geometry["coordinates"]]
    elif geometry["type"] == "MultiPolygon":
        polys = geometry["coordinates"]
    else:
        return []

    out: list[list[list[float]]] = []
    for rings in polys:
        outer = rings[0]
        max_lat = max(pt[1] for pt in outer)
        if max_lat <= lat:
            out.append(rings)
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lat", type=float, required=True,
                        help="Keep rings whose northernmost point is AT OR BELOW this latitude")
    parser.add_argument("--source", default="",
                        help="Optional source annotation written into the output")
    args = parser.parse_args()

    all_rings: list[list[list[float]]] = []
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        feature = json.loads(line)
        geom = feature.get("geometry") or feature
        all_rings.extend(rings_south_of(geom, args.lat))

    result: dict = {
        "source": args.source or (
            "Natural Earth 1:50m Cultural Vectors — Admin 0 Countries (ne_50m_admin_0_countries), "
            "clipped south of {}°S".format(args.lat)
        ),
        "geometry": {
            "type": "MultiPolygon",
            "coordinates": all_rings,
        },
    }
    print(json.dumps(result, separators=(",", ":")))


if __name__ == "__main__":
    main()
