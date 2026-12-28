"""Add GA 400 north of I-285 to ref.json, which the HPMS query in build_ref.py misses. Run it after build_ref.py.

Usage: python3 scripts/add_ga400.py SEGMENTS_PARQUET   (Overture transportation segments, see build_roads.py)

Roads come from OpenStreetMap by way of Overture Maps (ODbL). Only the northbound side is used.
"""
import json
import math
import sys

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq
import shapely
from shapely.geometry import LineString, MultiLineString
from shapely.ops import linemerge

REF = __file__.rsplit("/scripts/", 1)[0] + "/ref.json"
START, END = 33.9117, 34.42  # where the HPMS part stops, and the north edge of Forsyth County


def km(a, b):
    return math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 92)


def main(path):
    f, lines = pq.ParquetFile(path), []
    for i in range(f.num_row_groups):
        t = f.read_row_group(i, columns=["class", "subclass", "names", "geometry", "bbox"])
        t = t.filter(pc.is_in(t["class"], value_set=pa.array(["motorway", "trunk"])))
        for r in t.to_pylist():
            name, b = (r["names"] or {}).get("primary"), r["bbox"]
            north = r["class"] == "trunk" and name is None and b["ymin"] > 34.27 and -84.12 < b["xmin"] < -83.95
            if r["subclass"] or not (name == "Turner McDonald Parkway" or north):
                continue
            g = shapely.from_wkb(r["geometry"])
            if g.coords[-1][1] > g.coords[0][1]:
                lines.append(g)
    m = linemerge(MultiLineString(lines))
    segs = [m] if m.geom_type == "LineString" else sorted(m.geoms, key=lambda g: g.bounds[1])
    print("pieces", [(round(s.coords[0][1], 3), round(s.coords[-1][1], 3), round(s.length, 3)) for s in segs])
    pts = []  # one line from south to north; the pieces only meet end to start
    for s in segs:
        if s.length > .01 and (not pts or s.coords[0][1] >= pts[-1][1] - .002):
            pts += list(s.coords)
    pts = [p for p in pts if START <= p[1] <= END]
    line = LineString(pts).simplify(.0004)
    d = json.load(open(REF))
    h = next(h for h in d["hw"] if h["n"] == "400")
    h["c"] = [c for c in h["c"] if c[0][0] < START - .01 or c[-1][0] < START - .01] + [[[round(y, 4), round(x, 4)] for x, y in line.coords]]
    d["sh"] = [q for q in d["sh"] if not (q[2] == "400" and q[0] > START)]
    for i in range(5):
        p = line.interpolate((i + .5) / 5, normalized=True)
        d["sh"].append([round(p.y, 4), round(p.x, 4), "400", 4])
    json.dump(d, open(REF, "w"), separators=(",", ":"))
    gap = max(km(a, b) for a, b in zip([(y, x) for x, y in pts], [(y, x) for x, y in pts][1:]))
    print("points", len(line.coords), "longest step km", round(gap, 2), "ends", pts[0], pts[-1])


main(sys.argv[1])
