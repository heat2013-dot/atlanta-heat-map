"""Set each tract's crime rate from the police agency that covers it.

Rewrites tracts.json in place:
  cr  index crimes per 1,000 residents for the area
  cs  where it came from: [[agency, year, rate, share of the tract's land], ...]

An area inside a city with its own police department gets that department's
rate; the rest of a county gets its county police rate, or the sheriff's where
the county has no county police. A tract that straddles a city line gets a
blend weighted by land area. Rates are FBI "offenses known" (murder, rape,
robbery, aggravated assault, burglary, larceny, motor vehicle theft, arson)
per agency, from georgiacivicdata.org, divided by the population the FBI says
the agency serves. 2025 is used when the agency reported all twelve months,
else 2024. A city police department with neither, or an area of a county with
no county-wide agency (Fulton), gets the county police or sheriff's rate, or
for Fulton the GBI 2024 county rate (the map's former figure).

City limits: Census TIGER/Line places for Georgia.

Usage: python3 scripts/update_crime.py   (needs: pip install shapely pyshp)
"""
import csv, io, json, sys, tempfile, urllib.request, zipfile
from collections import defaultdict
from pathlib import Path

import shapefile  # pyshp
from shapely.geometry import shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
API = "https://georgiacivicdata.org/api/v1"
TIGER = "https://www2.census.gov/geo/tiger/TIGER2025/PLACE/tl_2025_13_place.zip"
COUNTIES = {"13015": "Bartow", "13057": "Cherokee", "13063": "Clayton", "13067": "Cobb", "13077": "Coweta",
            "13089": "DeKalb", "13097": "Douglas", "13113": "Fayette", "13117": "Forsyth",
            "13121": "Fulton", "13135": "Gwinnett", "13151": "Henry", "13217": "Newton",
            "13223": "Paulding", "13247": "Rockdale"}
MIN_SHARE = 0.03  # drop slivers from boundary mismatch, then renormalize


def get(url, **q):
    if q:
        url += "?" + "&".join(f"{k}={v}" for k, v in q.items())
    req = urllib.request.Request(url, headers={"User-Agent": "atlanta-heat-map-build"})
    with urllib.request.urlopen(req, timeout=600) as r:
        return r.read()


def short(name):
    return (name.replace(" Police Department", " Police")
                .replace(" Sheriff's Office", " Sheriff"))


def main():
    tracts = json.loads((ROOT / "tracts.json").read_text())

    agencies = {a["ori"]: a for a in json.loads(get(
        f"{API}/dimensions/law_enforcement_agencies/rows", limit=5000))["data"]}
    offenses = {(r["ori"], r["year"]): r for r in csv.DictReader(io.StringIO(get(
        f"{API}/datasets/agency_offenses/download", format="csv", month="all",
        offense="all", year="2024,2025").decode()))}
    county_rate = {r["county_fips"]: float(r["offenses_per_1k"]) for r in csv.DictReader(io.StringIO(get(
        f"{API}/datasets/county_offenses/download", format="csv", year=2024, offense="all").decode()))
        if r["offenses_per_1k"]}

    def rate(ori):
        for y in ("2025", "2024"):  # a year's total is blank unless all 12 months were reported
            r = offenses.get((ori, y))
            if r and r["num_offenses"] and float(r["num_population"] or 0) > 0:
                return float(r["num_offenses"]) * 1000 / float(r["num_population"]), y
        return None, None

    # County-wide agency for areas outside a city police jurisdiction.
    county_agency = {}
    for kind in ("sheriff", "county_police"):  # county police wins where both exist
        for o, a in agencies.items():
            if a["agency_type"] == kind and a["county_fips"] in COUNTIES and rate(o)[0] is not None:
                county_agency[a["county_fips"]] = o

    # City limits of every city with its own reporting police department.
    city_pd = {a["place_fips"]: o for o, a in agencies.items()
               if a["agency_type"] == "city_police" and a["place_fips"]}
    with tempfile.TemporaryDirectory() as d:
        zipfile.ZipFile(io.BytesIO(get(TIGER))).extractall(d)
        sf = shapefile.Reader(str(next(Path(d).glob("*.shp"))))
        fields = [f[0] for f in sf.fields[1:]]
        cities = {}
        for rec, shp in zip(sf.records(), sf.shapes()):
            geoid = dict(zip(fields, rec))["GEOID"]
            if geoid in city_pd:
                cities[geoid] = shape(shp.__geo_interface__).buffer(0)

    def fallback(fips):
        o = county_agency.get(fips)
        if o:
            r, y = rate(o)
            return short(agencies[o]["agency_name"]) + " rate", y, r
        return f"{COUNTIES[fips]} County average", "2024", county_rate[fips]

    fallback_used = defaultdict(int)
    for t in tracts:
        fips = t["g"][:5]
        geom = unary_union([shape({"type": "Polygon", "coordinates": p}) for p in t["geo"]]).buffer(0)
        total = geom.area or 1
        parts = []  # (share, label, year, rate)
        covered = 0.0
        for geoid, city in cities.items():
            if not city.intersects(geom):
                continue
            share = city.intersection(geom).area / total
            if share < MIN_SHARE:
                continue
            covered += share
            o = city_pd[geoid]
            r, y = rate(o)
            if r is None:
                fallback_used[short(agencies[o]["agency_name"])] += 1
                name, y, r = fallback(fips)
                parts.append((share, f"{short(agencies[o]['agency_name'])} did not report; {name}", y, r))
            else:
                parts.append((share, short(agencies[o]["agency_name"]), y, r))
        rest = 1 - covered
        if rest >= MIN_SHARE or not parts:
            o = county_agency.get(fips)
            if o:
                r, y = rate(o)
                parts.append((rest, short(agencies[o]["agency_name"]), y, r))
            else:
                fallback_used[f"{COUNTIES[fips]} unincorporated"] += 1
                parts.append((rest, *fallback(fips)))
        s = sum(p[0] for p in parts) or 1
        parts = sorted(((p[0] / s, *p[1:]) for p in parts), key=lambda p: -p[0])
        t["cr"] = round(sum(p[0] * p[3] for p in parts), 2)
        t["cs"] = [[p[1], int(p[2]), round(p[3], 1), round(p[0] * 100)] for p in parts]

    (ROOT / "tracts.json").write_text(json.dumps(tracts, separators=(",", ":"), ensure_ascii=False))
    used = defaultdict(int)
    for t in tracts:
        for name, year, r, _ in t["cs"]:
            used[(name, year, r)] += 1
    print(f"tracts updated: {len(tracts)}")
    for (name, year, r), n in sorted(used.items(), key=lambda x: x[0][2]):
        print(f"  {r:6.1f}  {name} ({year}): {n} tracts")
    if fallback_used:
        print("fallback rate used for:", dict(fallback_used))


if __name__ == "__main__":
    sys.exit(main())
