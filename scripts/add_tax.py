"""Add an estimated property tax rate to each tract in tracts.json.

Usage: python3 scripts/add_tax.py PLACES_SHP
  PLACES_SHP: Census cartographic boundary file of Georgia places, e.g.
  https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_13_place_500k.zip (unzipped)

Rates come from data/millage_2025.json (Georgia Department of Revenue, 2025 tax
digest millage rates). For each tract we find how much of it lies in each city,
then add up the levies a homeowner there pays:
  county (incorporated or unincorporated rate) + county service districts that
  apply there (fire, police, EMS, recreation) + school district + city.
Each tract gets
  tx  = [county and school mills, city mills], averaged over the tract by area
  txj = the jurisdiction that covers most of the tract, e.g. "Roswell" or
        "Unincorporated Cherokee"
The page turns mills into dollars: Georgia assesses homes at 40% of market value
and the statewide homestead exemption takes $2,000 off the assessed value for
county and school taxes. Local homestead exemptions, value freezes and senior
exemptions are not included.
"""
import json
import sys

import shapefile
from shapely import STRtree
from shapely.geometry import MultiPolygon, Polygon, shape
from shapely.validation import make_valid

ROOT = __file__.rsplit("/scripts/", 1)[0]
M = json.load(open(f"{ROOT}/data/millage_2025.json"))["counties"]

# City school systems (independent of the county system).
CITY_SCHOOL = {
    "Atlanta": "IND SCHOOL ATLANTA",
    "Decatur": "IND SCHOOL DECATUR 50%",
    "Marietta": "IND SCHOOL MARIETTA",
    "Buford": "IND SCHOOL BUFORD",
    "Cartersville": "IND SCHOOL CARTERSVILLE",
    "Social Circle": "IND SCHOOL SOCIAL CIRCLE",
}
# Digest names that differ from the Census city name.
CITY_ROW = {"Decatur": "DECATUR 50%", "Nelson": "NELSON - CHEROKEE", "Auburn": "AUBURN - GWINNETT"}

# County service-district levies. "all": every home in the county.
# "uninc": unincorporated areas. "except": every city but these (and unincorporated).
# "only": these cities (and unincorporated). A city name maps to extra rows for it.
EXTRA = {
    "Cherokee": {"uninc": ["COUNTY FIRE DIST - UNINC"],
                 "Ball Ground": ["COUNTY FIRE DIST - INC BALL GR"], "Nelson": ["COUNTY FIRE DIST - INC NELSON"],
                 "Holly Springs": ["HOLLY SPRINGS FIRE"], "Waleska": ["WALESKA FIRE"]},
    "Clayton": {"only": (["COUNTY FIRE DISTRICT"], {"Jonesboro", "Lake City", "Lovejoy"})},
    "Cobb": {"except": (["COUNTY FIRE DISTRICT"], {"Marietta", "Smyrna"})},
    "Coweta": {"all": ["COUNTYWIDE 911", "COUNTY WIDE EMS", "COUNTY WIDE PARKS & RECREATION"],
               "except": (["COUNTY FIRE DISTRICT"], {"Newnan"})},
    "DeKalb": {"uninc": ["COUNTY SSD - UNINC"], "city_ssd": "COUNTY SSD - ", "no_ssd": {"Atlanta", "Decatur"}},
    "Fayette": {"all": ["COUNTY EMS", "COUNTY WIDE EMERGENCY SVC"],
                "only": (["COUNTY FIRE DISTRICT"], {"Brooks", "Tyrone", "Woolsey"})},
    "Forsyth": {"all": ["COUNTY FIRE DIST - COUNTYWIDE"]},
    "Gwinnett": {"all": ["COUNTY FIRE AND EMS", "COUNTY WIDE RECREATION", "ECONOMIC DEVELOPMENT"],
                 "uninc": ["COUNTY SSD - UNINC CODE ENF"],
                 "only": (["COUNTY POLICE"], {"Peachtree Corners", "Mulberry", "Rest Haven", "Berkeley Lake"})},
    "Henry": {"all": ["COUNTY WIDE WATER BOND"],
              "uninc": ["SSD FIRE", "SSD POLICE", "SSD RECREATION", "SSD UNINCORPORATED"],
              "McDonough": ["SSD MCD FIRE", "SSD MCD POLICE"]},
    "Newton": {"except": (["COUNTY FIRE DISTRICT"], {"Covington"})},
    "Paulding": {"all": ["COUNTY FIRE - COUNTY WIDE"]},
}
missing = set()


def rate(county, row):
    v = M[county].get(row)
    if v is None:
        missing.add((county, row))
        return 0.0
    return v[0] + v[1]


def mills(county, city):
    """[county and school mills, city mills] for a home in `city` (None: unincorporated)."""
    rows = M[county]
    cs = rate(county, "COUNTY INCORPORATED" if city else "COUNTY UNINCORPORATED")
    ex = EXTRA.get(county, {})
    names = list(ex.get("all", []))
    if city is None:
        names += ex.get("uninc", [])
    elif city in ex:
        names += ex[city]
    for key in ("except", "only"):
        if key in ex:
            r, s = ex[key]
            if city is None or (city not in s if key == "except" else city in s):
                names += r
    if "city_ssd" in ex and city and city not in ex["no_ssd"] and ex["city_ssd"] + city.upper() in rows:
        names.append(ex["city_ssd"] + city.upper())
    cs += sum(rate(county, n) for n in names)
    cs += rate(county, CITY_SCHOOL.get(city, "SCHOOL")) if city in CITY_SCHOOL and CITY_SCHOOL[city] in rows else rate(county, "SCHOOL")
    ci = 0.0
    if city:
        row = CITY_ROW.get(city, city.upper())
        if row in rows:
            ci = rate(county, row)
        else:
            missing.add((county, "city " + city))
    return cs, ci


def main(shp):
    r = shapefile.Reader(shp)
    P = [(rec["NAME"], make_valid(shape(sh.__geo_interface__)))
         for sh, rec in zip(r.shapes(), r.records()) if rec["LSAD"] != "57"]  # 57 = unincorporated CDP
    tree = STRtree([p[1] for p in P])
    path = f"{ROOT}/tracts.json"
    T = json.load(open(path))
    for t in T:
        g = make_valid(MultiPolygon([Polygon(p[0], p[1:]) for p in t["geo"]]))
        parts = []
        for i in tree.query(g):
            share = g.intersection(P[i][1]).area / g.area
            if share > 0.02:
                parts.append((P[i][0], share))
        rest = max(0.0, 1 - sum(s for _, s in parts))
        if rest > 0.02 or not parts:
            parts.append((None, rest if parts else 1.0))
        tot = sum(s for _, s in parts)
        cs = sum(mills(t["c"], c)[0] * s for c, s in parts) / tot
        ci = sum(mills(t["c"], c)[1] * s for c, s in parts) / tot
        t["tx"] = [round(cs, 2), round(ci, 2)]
        top = max(parts, key=lambda p: p[1])[0]
        t["txj"] = top or f"Unincorporated {t['c']}"
    json.dump(T, open(path, "w"), separators=(",", ":"))
    if missing:
        print("not in the digest (counted as 0):", sorted(missing))
    tx = sorted(sum(t["tx"]) for t in T)
    print(f"total mills: min {tx[0]:.1f} median {tx[len(tx)//2]:.1f} max {tx[-1]:.1f}")


if __name__ == "__main__":
    main(sys.argv[1])
