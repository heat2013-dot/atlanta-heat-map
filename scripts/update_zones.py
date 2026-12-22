"""Refresh the map's school attendance zones from georgiacivicdata.org.

Rewrites, in place:
  tracts.json  each tract's "z" (zoned elementary/middle/high schools, with the
               share of the tract's land in each zone), "zv" (zone vintage) and "sch"
               (the Schools measure: zoned school scores, see zoned_score)
  es.json, ms.json, hs.json   the elementary, middle and high school zone overlays

Zones come from the georgiacivicdata.org API (CC BY 4.0), school year 2026-27.
Newton County publishes no current zones, so its tracts and high school zones
keep the 2015-16 NCES SABS boundaries already in the files (high school
overlay and tract lists; there is no Newton elementary or middle overlay).

School scores: Georgia stopped publishing an overall CCRPI score after 2019,
so, as elsewhere on the map, each school's 2025 score is the weighted mean of
its published 2025 CCRPI components, using the state's last official weights:
content mastery 30, progress 35, closing gaps 15, readiness 20 (elementary and
middle); 30/30/10/15 plus graduation 15 (high); 40.5/3.5/25.5/30.5 for K-2
primary schools. A missing component's weight is left out. Schools with no
2025 CCRPI (new schools, special programs) show "no score".

Usage: python3 scripts/update_zones.py   (needs: pip install shapely)
"""
import csv, io, json, re, sys, urllib.request
from collections import defaultdict
from pathlib import Path

from shapely.geometry import shape, Point
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent


def zone_rings(g):
    """Outline rings for a zone, simplified to about 30 m, valid (no self-crossings or slivers) after
    rounding to 4 decimals, so the page and the outline downloads get clean shapes."""
    import shapely
    g = shapely.make_valid(g.simplify(0.0003, preserve_topology=True))
    g = shapely.set_precision(g, 1e-4)  # snaps to the 4-decimal grid and keeps it valid
    polys = [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and p.area > 2e-7]  # drop slivers under ~0.2 ha
    return [[[round(x, 4), round(y, 4)] for x, y in ring.coords]
            for poly in polys for ring in [poly.exterior, *poly.interiors]]
API = "https://georgiacivicdata.org/api/v1/datasets"
YEAR = 2027  # 2026-27
# GOSA district codes for the map's 15 counties plus its five city systems.
# Newton County (707) is left out: no current zones are published.
DISTRICTS = {
    "761": "Atlanta Public Schools", "628": "Cherokee", "631": "Clayton", "633": "Cobb",
    "638": "Coweta", "644": "DeKalb", "648": "Douglas", "656": "Fayette", "658": "Forsyth",
    "660": "Fulton", "667": "Gwinnett", "675": "Henry", "710": "Paulding", "722": "Rockdale",
    "773": "City Schools of Decatur", "781": "Marietta City", "764": "Buford City",
    "608": "Bartow", "767": "Cartersville City",
}
KEEP_OLD_COUNTIES = {"Newton"}
MIN_SHARE = 0.10  # list a zone for a tract if it covers at least 10% of its land
LEVELS = {"elementary": "e", "middle": "m", "high": "h"}
WEIGHTS = {
    "elementary": {"content_mastery": 30, "progress": 35, "closing_gaps": 15, "readiness": 20},
    "middle": {"content_mastery": 30, "progress": 35, "closing_gaps": 15, "readiness": 20},
    "high": {"content_mastery": 30, "progress": 30, "closing_gaps": 10, "readiness": 15,
             "graduation_rate_component": 15},
    "primary": {"content_mastery": 40.5, "progress": 3.5, "closing_gaps": 25.5, "readiness": 30.5},
}


def zoned_score(z):
    """The map's school score for a tract: for each level, the average 2025 score of its zoned
    schools weighted by the share of the tract each zone covers; then the mean of the levels.
    A tract split between a K-3 primary and a 4-5 elementary averages the two."""
    levels = []
    for k in "emh":
        s = [(x[1], x[2]) for x in z.get(k, []) if x[1] is not None]
        if s:
            levels.append(sum(v * w for v, w in s) / sum(w for _, w in s))
    return round(sum(levels) / len(levels), 1) if levels else None


def get(path, **q):
    url = f"{API}/{path}?" + "&".join(f"{k}={v}" for k, v in q.items())
    req = urllib.request.Request(url, headers={"User-Agent": "atlanta-heat-map-build"})
    with urllib.request.urlopen(req, timeout=600) as r:
        return r.read()


STOP = {"school", "the", "of", "and", "a"}


def norm(name):
    s = re.sub(r"[^a-z0-9]+", " ", name.lower().replace("&", " and "))
    return " ".join(w for w in s.split() if w not in STOP)


def main():
    tracts = json.loads((ROOT / "tracts.json").read_text())
    old_hs = json.loads((ROOT / "hs.json").read_text())

    codes = ",".join(DISTRICTS)

    # 1. 2025 school scores from CCRPI components, by (district, school, cluster).
    attrs = json.loads(get("school_attendance_zones/rows", district_code=codes, format="json"))["data"]
    top_grade = defaultdict(str)
    for a in attrs:
        g = "00" if a["grade_high"] in ("pk", "k") else a["grade_high"]
        k = (a["district_code"], a["school_code"])
        top_grade[k] = max(top_grade[k], g)
    scores = defaultdict(dict)
    for r in csv.DictReader(io.StringIO(get(
        "ccrpi_scoring_by_component/download", format="csv", district_code=codes, year=2025
    ).decode())):
        if not r["school_code"]:
            continue
        k = (r["district_code"], r["school_code"])
        primary = r["grade_cluster"] == "elementary" and (
            "primary" in r["school_name"].lower() or "00" < top_grade.get(k, "05") <= "02")
        num = den = 0.0
        for comp, w in WEIGHTS["primary" if primary else r["grade_cluster"]].items():
            if r[comp]:
                v = float(r[comp]) * (100 if comp == "graduation_rate_component" else 1)
                num, den = num + w * v, den + w
        if den:
            scores[k][r["grade_cluster"]] = num / den

    def score(district, school, level):
        s = scores.get((district, school))
        if not s:
            return None
        return round(s.get(level, sum(s.values()) / len(s)))


    # 2. Zone-to-tract shares; a school's share is its largest over the grades of a level.
    rows = csv.DictReader(io.StringIO(get(
        "school_attendance_zone_tracts/download", format="csv", district_code=codes, year=YEAR
    ).decode()))
    share = defaultdict(dict)  # (tract, level) -> {(district, school): (area, pop, name)}
    for r in rows:
        key = (r["tract_geoid"], LEVELS[r["zone_level"]])
        sk = (r["district_code"], r["school_code"])
        a, p = float(r["pct_of_tract_area"] or 0), float(r["pct_of_tract_population"] or 0)
        prev = share[key].get(sk)
        if prev is None or a > prev[0]:
            share[key][sk] = (a, max(p, prev[1] if prev else 0), r["school_name"], sk)

    full = {v: k for k, v in LEVELS.items()}
    changed = 0
    for t in tracts:
        if t["c"] in KEEP_OLD_COUNTIES:
            t["zv"] = "2015–16"
            continue
        z = {}
        for k in "emh":
            cands = share.get((t["g"], k), {})
            top = max(cands.values(), default=None, key=lambda v: (v[1], v[0]))
            pick = [v for v in cands.values() if v[0] >= MIN_SHARE or v is top]
            pick.sort(key=lambda v: -v[0])
            if pick:
                z[k] = [[v[2], score(*v[3], full[k]), max(1, round(v[0] * 100))] for v in pick]
        t["z"], t["zv"] = z, "2026–27"
        changed += 1
    for t in tracts:  # Newton's kept 2015-16 lists included
        t["sch"] = zoned_score(t["z"])
        t.pop("ns", None)
        t.pop("sr", None)

    # 3. Zone overlays, one file per level. Newton has no current zones: its
    #    2015-16 high school zones are kept; it has no elementary or middle overlay.
    keep_area = unary_union([
        shape({"type": "Polygon", "coordinates": g}) for t in tracts
        if t["c"] in KEEP_OLD_COUNTIES for g in t["geo"]
    ])
    counts = {}
    for level, fname in (("high", "hs.json"), ("middle", "ms.json"), ("elementary", "es.json")):
        out = [z for z in old_hs if keep_area.contains(Point(z["lo"], z["la"]))] if level == "high" else []
        gj = json.loads(get("school_attendance_zones/rows", district_code=codes,
                            zone_level=level, resolution="display", format="geojson"))
        parts, names = defaultdict(list), {}
        for f in gj["features"]:  # a school can have one polygon per grade run
            k = (f["properties"]["district_code"], f["properties"]["school_code"])
            parts[k].append(shape(f["geometry"]))
            names[k] = f["properties"]["school_name"]
        for k, geoms in parts.items():
            g = unary_union(geoms)
            rings = zone_rings(g)
            pt = g.representative_point()
            out.append({"n": names[k], "s": score(*k, level),
                        "la": round(pt.y, 4), "lo": round(pt.x, 4), "geo": rings})
        (ROOT / fname).write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
        counts[level] = len(out)

    (ROOT / "tracts.json").write_text(json.dumps(tracts, separators=(",", ":"), ensure_ascii=False))
    print(f"tracts updated: {changed}; zones: {counts}")
    missing = sorted({(x[0]) for t in tracts if t["zv"] == "2026–27"
                      for k in "emh" for x in t["z"].get(k, []) if x[1] is None})
    print(f"zoned schools with no 2025 score: {len(missing)}")
    for n in missing:
        print("  " + n)


if __name__ == "__main__":
    sys.exit(main())
