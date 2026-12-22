"""Add a county's Census tracts to tracts.json, with the base numbers every tract has.

Adds, for each tract in the county (replacing any it already has):
  g, c, t     tract GEOID, county name, tract number
  p           population (ACS 5-year 2019-2023, table B01003)
  inc, hv     median household income and median home value (ACS 2019-2023)
  pov, ba     poverty rate and share of adults 25+ with a bachelor's degree or more (%)
  own         share of occupied homes that are owner-occupied (%, ACS table B25003)
  geo, la, lo outline (Census 2023 cartographic tracts, simplified) and center point
  sch, ns     average 2025 CCRPI score of the public schools within 2.5 miles, and how many;
              a rural tract with none that close uses its 3 nearest schools (and gets sr: their
              farthest distance in miles)

Income, home value, poverty and education come from georgiacivicdata.org; population,
homeownership and outlines from the Census Bureau (www2.census.gov). They reproduce the
values of the tracts already on the map exactly. School scores use update_zones.py's
CCRPI formula; locations are the current Georgia school directory (active, non-charter
schools), which differs slightly from the NCES 2023-24 list the first tracts used.

Then run the other update scripts so the new tracts get zones, crime, demographics,
place names, ZIP codes and school combinations (see README).

Usage: python3 scripts/add_tracts.py 13015 Bartow   (needs: pip install shapely pyshp)
"""
import csv, io, json, math, sys, tempfile, urllib.request, zipfile
from pathlib import Path

import shapefile  # pyshp
from shapely.geometry import shape

from update_zones import WEIGHTS

ROOT = Path(__file__).resolve().parent.parent
API = "https://georgiacivicdata.org/api/v1"
ACS = "https://www2.census.gov/programs-surveys/acs/summary_file/2023/table-based-SF/data/5YRData/acsdt5y2023-{}.dat"
TRACTS = "https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_13_tract_500k.zip"
YEAR = 2023  # ACS 5-year 2019-2023, the vintage of the other tracts
RADIUS_MI = 2.5


def get(url, **q):
    if q:
        url += "?" + "&".join(f"{k}={v}" for k, v in q.items())
    req = urllib.request.Request(url, headers={"User-Agent": "atlanta-heat-map-build"})
    with urllib.request.urlopen(req, timeout=900) as r:
        return r.read()


def civic(dataset):
    return csv.DictReader(io.StringIO(get(f"{API}/datasets/{dataset}/download", format="csv",
                                          year=YEAR, detail="tracts").decode()))


def acs_table(table, fips):
    out = {}
    for line in get(ACS.format(table)).decode().splitlines():
        p = line.split("|")
        if p[0].startswith("1400000US" + fips):
            out[p[0][9:]] = p
    return out


def num(v):
    return None if v in ("", None) else float(v)


def school_points():
    rows, off = [], 0
    while True:
        d = json.loads(get(f"{API}/dimensions/schools/rows", limit=1000, offset=off))
        rows += d["data"]
        off += len(d["data"])
        if not d["pagination"].get("has_more") or not d["data"]:
            break
    loc = {(s["district_code"], s["school_code"]): s for s in rows}
    scores = {}
    for r in csv.DictReader(io.StringIO(get(f"{API}/datasets/ccrpi_scoring_by_component/download",
                                            format="csv", year=2025).decode())):
        if not r["school_code"]:
            continue
        n = d = 0.0
        for comp, w in WEIGHTS[r["grade_cluster"]].items():
            if r[comp]:
                n += w * float(r[comp]) * (100 if comp == "graduation_rate_component" else 1)
                d += w
        if d:
            scores.setdefault((r["district_code"], r["school_code"]), []).append(n / d)
    return [(s["latitude"], s["longitude"], sum(v) / len(v)) for k, v in scores.items()
            if (s := loc.get(k)) and s["latitude"] and s["active"] and not s["charter"]]


def miles(a, b, c, d):
    h = math.sin(math.radians(c - a) / 2) ** 2 + math.cos(math.radians(a)) * math.cos(math.radians(c)) * math.sin(math.radians(d - b) / 2) ** 2
    return 3958.8 * 2 * math.asin(math.sqrt(h))


def nearby(schools, la, lo):
    """Scores of the schools within RADIUS_MI; if there are none, the 3 nearest and how far they reach."""
    d = sorted((miles(la, lo, a, b), s) for a, b, s in schools)
    near = [s for m, s in d if m <= RADIUS_MI]
    if near:
        return near, None
    return [s for _, s in d[:3]], round(d[2][0], 1)


def fill_gaps(tracts, schools):
    """Give tracts already on the map that have no school score the same 3-nearest fallback."""
    for t in tracts:
        if t.get("sch") is None:
            near, sr = nearby(schools, t["la"], t["lo"])
            t["sch"], t["ns"], t["sr"] = round(sum(near) / len(near), 1), len(near), sr


def main(fips, county):
    tracts = [t for t in json.loads((ROOT / "tracts.json").read_text()) if not t["g"].startswith(fips)]

    with tempfile.TemporaryDirectory() as d:
        zipfile.ZipFile(io.BytesIO(get(TRACTS))).extractall(d)
        sf = shapefile.Reader(str(next(Path(d).glob("*.shp"))))
        fields = [f[0] for f in sf.fields[1:]]
        shapes = {}
        for rec, shp in zip(sf.records(), sf.shapes()):
            r = dict(zip(fields, rec))
            if r["GEOID"].startswith(fips):
                shapes[r["GEOID"]] = (r["NAME"], shape(shp.__geo_interface__))
    want = set(shapes)

    inc = {r["tract_geoid"]: num(r["median_household_income"]) for r in civic("median_household_income")
           if r["race_iteration"] == "all" and r["tract_geoid"] in want}
    hv = {r["tract_geoid"]: num(r["median_home_value"]) for r in civic("median_home_value") if r["tract_geoid"] in want}
    pov = {r["tract_geoid"]: num(r["poverty_rate"]) for r in civic("poverty")
           if r["race_iteration"] == "all" and r["tract_geoid"] in want}
    ba, adults = {}, {}
    for r in civic("educational_attainment"):
        g = r["tract_geoid"]
        if g in want:
            adults[g] = num(r["num_adults_25_plus"])
            if r["attainment_level"] in ("bachelors", "graduate"):
                ba[g] = ba.get(g, 0) + (num(r["num_in_attainment_level"]) or 0)
    pop = acs_table("b01003", fips)
    tenure = acs_table("b25003", fips)
    schools = school_points()
    fill_gaps(tracts, schools)

    added = []
    for g in sorted(want):
        name, geom = shapes[g]
        polys = getattr(geom, "geoms", [geom])
        geo = [[[[round(x, 4), round(y, 4)] for x, y in p.simplify(0.0005, preserve_topology=True).exterior.coords]]
               for p in polys if p.area > 1e-7]
        c = geom.centroid
        la, lo = round(c.y, 4), round(c.x, 4)
        near, sr = nearby(schools, la, lo)
        occ = tenure.get(g)
        t = {"g": g, "c": county, "t": name, "p": int(pop[g][1]) if g in pop else 0,
             "inc": int(inc[g]) if inc.get(g) is not None else None,
             "hv": int(hv[g]) if hv.get(g) is not None else None,
             "pov": round(100 * pov[g], 1) if pov.get(g) is not None else None,
             "ba": round(100 * ba.get(g, 0) / adults[g], 1) if adults.get(g) else None,
             "own": round(100 * int(occ[3]) / int(occ[1]), 1) if occ and int(occ[1]) else None,
             "geo": geo, "la": la, "lo": lo,
             "sch": round(sum(near) / len(near), 1) if near else None, "ns": len(near)}
        if sr:
            t["sr"] = sr
        added.append(t)
    tracts += added
    (ROOT / "tracts.json").write_text(json.dumps(tracts, separators=(",", ":"), ensure_ascii=False))
    print(f"{county}: {len(added)} tracts added; {len(tracts)} in all")
    for t in added:
        print(" ", t["t"], t["p"], t["inc"], t["hv"], t["pov"], t["ba"], t["own"], t["sch"], t["ns"], t.get("sr", ""))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2]))
