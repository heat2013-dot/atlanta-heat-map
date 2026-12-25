"""Build ref.json: freeways and county lines drawn above the colored areas.

Usage: python3 scripts/build_ref.py COUNTIES_SHP
  COUNTIES_SHP: Census cartographic boundary counties, e.g.
  https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_us_county_500k.zip (unzipped)

Freeways come from FHWA HPMS (Georgia 2018): every interstate (functional
system 1) plus the other freeways GA 400, US 78 (Stone Mountain Freeway) and
GA 316, one direction of travel each. Output:
  hw: [{n: route number, s: 2 interstate / 3 US / 4 state, c: [line, ...]}]
  sh: [[lat, lon, n, s], ...] shield positions, about every 20 km per route
  co: [{n: county name, c: [ring, ...], la, lo}] for the 15 metro counties
Coordinates are [lat, lon] rounded to 4 decimals, lines simplified to ~50 m.
"""
import json
import math
import sys
import urllib.parse
import urllib.request

import shapefile
from shapely.geometry import LineString, MultiLineString, shape
from shapely.ops import linemerge

ROOT = __file__.rsplit("/scripts/", 1)[0]
BOX = (-85.25, 33.15, -83.6, 34.5)
HPMS = "https://geo.dot.gov/server/rest/services/Hosted/Georgia_2018_PR/FeatureServer/0/query"
FREEWAYS = {400: 4, 78: 3, 316: 4}  # route number: signing (the HPMS signing code is not reliable here)
COUNTIES = {"Bartow", "Cherokee", "Clayton", "Cobb", "Coweta", "DeKalb", "Douglas", "Fayette", "Forsyth",
            "Fulton", "Gwinnett", "Henry", "Newton", "Paulding", "Rockdale"}


def fetch(where):
    x0, y0, x1, y1 = BOX
    box = json.dumps({"xmin": x0 - .3, "ymin": y0 - .3, "xmax": x1 + .3, "ymax": y1 + .3, "spatialReference": {"wkid": 4326}})
    feats, off = [], 0
    while True:
        q = dict(where=where, geometry=box, geometryType="esriGeometryEnvelope", inSR=4326, spatialRel="esriSpatialRelIntersects",
                 outFields="route_number,route_id", outSR=4326, f="geojson", resultOffset=off, resultRecordCount=2000, orderByFields="objectid")
        page = json.load(urllib.request.urlopen(HPMS + "?" + urllib.parse.urlencode(q), timeout=120))["features"]
        feats += page
        off += len(page)
        if len(page) < 2000:
            return feats


def ll(coords):
    return [[round(y, 4), round(x, 4)] for x, y in coords]


def km(a, b):
    return math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 92)


def main(shp):
    hw, sh = [], []
    feats = fetch("f_system=1 AND route_id LIKE '%INC'")
    feats += fetch("f_system=2 AND route_number IN (%s) AND route_id LIKE '%%INC'" % ",".join(map(str, FREEWAYS)))
    by = {}
    for f in feats:
        n = f["properties"]["route_number"]
        g = f["geometry"]
        if not n or not g:
            continue
        parts = [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]
        by.setdefault(n, []).extend(LineString(p) for p in parts if len(p) > 1)
    clip = shape({"type": "Polygon", "coordinates": [[(BOX[0], BOX[1]), (BOX[2], BOX[1]), (BOX[2], BOX[3]), (BOX[0], BOX[3]), (BOX[0], BOX[1])]]})
    for n, lines in sorted(by.items()):
        m = linemerge(MultiLineString(lines)).intersection(clip).simplify(.0005)
        segs = [m] if m.geom_type == "LineString" else [g for g in getattr(m, "geoms", []) if g.geom_type == "LineString"]
        segs = [s for s in segs if s.length > .01]
        if not segs:
            continue
        s = FREEWAYS.get(n, 2)
        hw.append({"n": str(n), "s": s, "c": [ll(seg.coords) for seg in segs]})
        placed = []  # shields: one about every 20 km, not next to another for the same route
        for seg in segs:
            L = seg.length
            k = max(1, round(L * 100 / 20))
            for i in range(k):
                p = seg.interpolate((i + .5) / k, normalized=True)
                q = [round(p.y, 4), round(p.x, 4)]
                if all(km(q, o) > 12 for o in placed):
                    placed.append(q)
                    sh.append(q + [str(n), s])
    co = []
    r = shapefile.Reader(shp)
    for g, rec in zip(r.shapes(), r.records()):
        if rec["STATEFP"] != "13" or rec["NAME"] not in COUNTIES:
            continue
        p = shape(g.__geo_interface__).simplify(.0008)
        polys = [p] if p.geom_type == "Polygon" else list(p.geoms)
        c = p.representative_point()
        co.append({"n": rec["NAME"], "c": [ll(q.exterior.coords) for q in polys], "la": round(c.y, 4), "lo": round(c.x, 4)})
    out = {"hw": hw, "sh": sh, "co": sorted(co, key=lambda x: x["n"])}
    json.dump(out, open(f"{ROOT}/ref.json", "w"), separators=(",", ":"))
    print({h["n"]: len(h["c"]) for h in hw}, "shields", len(sh), "counties", len(co))


if __name__ == "__main__":
    main(sys.argv[1])
