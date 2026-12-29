"""Build sites.json: where each zoned school's building stands.

Points come from the National Center for Education Statistics (EDGE, Public School Locations,
2024-25; public domain), matched by name and place to the schools in es.json, ms.json and hs.json.
FIX holds schools that have opened, moved or been renamed since that list; check it when NCES
publishes a newer year. Run after update_zones.py, so names match the zones.

Each row: [school name as in the zone files, levels ("e", "m", "h" or several), latitude, longitude, street, city, score per level]

Usage: python3 scripts/add_school_sites.py   (needs: pip install shapely)
"""
import json, math, re, sys, urllib.parse, urllib.request
from pathlib import Path

from shapely.geometry import Point, Polygon

ROOT = Path(__file__).resolve().parent.parent
API = ("https://services1.arcgis.com/Ua5sjt3LWTPigjyD/ArcGIS/rest/services/"
       "Public_School_Locations_Current/FeatureServer/0/query?")
# (level, name): (lat, lon, street, city), or the name NCES uses
FIX = {
    ("e", "Crossroads Elementary School"): (34.0332, -84.7686, "Seven Hills Connector", "Dallas"),  # opened Aug 2026, beside Crossroads Middle
    ("m", "Murphy Middle School"): (33.9202, -83.8295, "2945 Indian Shoals Rd", "Dacula"),  # opened Aug 2026
    ("e", "Briar Hills Elementary School"): (33.67, -84.4812, "2816 Briarwood Blvd", "East Point"),
    ("m", "Forest Park Middle School"): (33.6221, -84.3593, "930 Finley Dr", "Forest Park"),  # new building, fall 2025
    ("e", "Stephenson Elementary School"): "Pine Ridge Elementary School",  # renamed
    ("m", "Luther J. Price Middle School"): "Judson Price Middle School",
    ("e", "Mary McLeod Bethune Elementary School"): "Bethune Elementary School",
    ("e", "Cary Reynolds Elementary School"): "Cary Reynolds Elementary School",  # really is outside its zone, in the old Nancy Creek building
}
SHORT = {"elem": "elementary", "es": "elementary", "ms": "middle", "hs": "high", "mt": "mount"}
SKIP = {"school", "the", "at", "of", "and", "for"}
LEVEL = {"elementary", "middle", "high", "primary", "intermediate"}
OK = {"e": {"elementary", "primary", "intermediate"}, "m": {"middle"}, "h": {"high"}}


def words(name):
    name = re.sub(r"(?<=\b[A-Za-z])[. ]+(?=[A-Za-z]\b)", "", name)  # "J.C." and "W C" become one word
    name = re.sub(r"[^a-z0-9 ]", " ", re.sub(r"['’]", "", name.lower()))
    return {w for w in (SHORT.get(w, w) for w in name.split()) if w not in SKIP}


def nces():
    out = []
    while True:
        q = dict(where="STATE='GA'", geometry="-85.5,33.0,-83.4,34.7", geometryType="esriGeometryEnvelope", inSR=4326,
                 outFields="NAME,LAT,LON,STREET,CITY", returnGeometry="false", f="json", orderByFields="OBJECTID",
                 resultOffset=len(out), resultRecordCount=1000)
        with urllib.request.urlopen(API + urllib.parse.urlencode(q), timeout=90) as r:
            got = json.load(r)["features"]
        out += [f["attributes"] for f in got]
        if len(got) < 1000:
            return out


def main():
    P = nces()
    for p in P:
        p["w"] = words(p["NAME"])
    sites, bad = {}, []
    for k, f in (("e", "es"), ("m", "ms"), ("h", "hs")):
        for z in json.loads((ROOT / f"{f}.json").read_text()):
            rings = [Polygon(r).buffer(0) for r in z["geo"] if len(r) > 3]
            fix = FIX.get((k, z["n"]))
            if isinstance(fix, tuple):
                la, lo, street, city = fix
            else:
                best = None
                w = words(fix or z["n"])
                for p in P:
                    d = min(g.distance(Point(p["LON"], p["LAT"])) for g in rings) * 100  # about km
                    if d > (8 if fix else 3) or fix and p["NAME"] != fix:
                        continue
                    a, b = w - LEVEL, p["w"] - LEVEL
                    if not a & b:
                        continue
                    score = len(a & b) / len(a | b) + (.25 if a <= b or b <= a else 0) + (.1 if w == p["w"] else 0) - .03 * d
                    if p["w"] & LEVEL and not p["w"] & OK[k]:
                        score -= .6
                    if best is None or score > best[0]:
                        best = (score, p)
                if best is None or best[0] < .85 and not fix:
                    bad.append((k, z["n"], best and (round(best[0], 2), best[1]["NAME"])))
                    continue
                p = best[1]
                la, lo, street, city = p["LAT"], p["LON"], p["STREET"].strip(), p["CITY"].strip()
                if city.isupper():
                    city = city.title()
            key = (z["n"], round(la, 4), round(lo, 4))
            if key in sites:
                sites[key][1] += k
                sites[key][6].append(z.get("s"))
            else:
                sites[key] = [z["n"], k, key[1], key[2], street, city, [z.get("s")]]
    rows = sorted(sites.values(), key=lambda r: (r[0], r[2], r[3]))
    # two schools on one campus get points side by side, so both symbols can be tapped
    seen = {}
    for r in rows:
        k = (r[2], r[3])
        if k in seen:
            print("same campus:", seen[k], "/", r[0])
            r[3] = round(r[3] + .0006, 4)
        seen[k] = r[0]
    (ROOT / "sites.json").write_text(json.dumps(rows, separators=(",", ":"), ensure_ascii=False))
    print(len(rows), "buildings;", sum(len(r[1]) for r in rows), "school levels")
    for b in bad:
        print("NOT PLACED", b)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
