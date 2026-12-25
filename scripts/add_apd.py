"""Give tracts inside the City of Atlanta their own crime rate from Atlanta Police reports.

Run after update_crime.py. Rewrites tracts.json in place: the "Atlanta Police" entry of each
tract's crime sources (cs) gets a rate for that tract, and the tract's blended rate (cr) is
recomputed. Hexagons pick this up when build_hex.py is run again.

Source: Atlanta Police Department crime reports counted by 2020 census tract
(georgiacivicdata.org, dataset atlanta_crime_incidents, 2023-2025). Counted: the eight
crimes the FBI rate uses (homicide, rape, robbery, aggravated assault, burglary, larceny
(shoplifting, theft from cars and other larceny), auto theft, arson). Counts of 1-3 that
the source withholds are taken as 2.

Scale: the reports are spread across tracts, then scaled so that the city as a whole has
the same rate as the FBI figure used for every other agency on the map. Only how crime is
spread within Atlanta changes, so Atlanta stays comparable with other cities.

Residents: the tract's residents living inside Atlanta's city limits, from 2020 Census
blocks. Tracts with fewer than 300 such residents (the airport, parks, rail yards) keep the
citywide rate, since a per-resident rate means little there. So do tracts where Atlanta
Police logged fewer than 20 reports a year of any kind (around Emory, the CDC and campuses),
where another police force takes most reports and APD's count would look falsely low.

Usage: python3 scripts/add_apd.py BLOCKS_SHP PLACES_SHP APD_TRACTS_CSV
  BLOCKS_SHP     tl_2020_13_tabblock20.shp
  PLACES_SHP     tl_2023_13_place.shp (Census TIGER places, full detail)
  APD_TRACTS_CSV georgiacivicdata.org/api/v1/datasets/atlanta_crime_incidents/download?format=csv&detail=tracts
"""
import csv
import json
import sys
from collections import defaultdict
from pathlib import Path

import shapefile
from shapely import STRtree
from shapely.geometry import Point, shape
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parent.parent
GROUPS = {"homicide", "rape", "robbery", "aggravated_assault", "burglary", "all_other_larceny",
          "shoplifting", "theft_from_auto", "auto_theft", "arson"}
YEARS = {2023, 2024, 2025}
MIN_RES = 300
MIN_ALL = 20  # APD offenses of any kind per year
LABEL = "Atlanta Police"


def main(blocks_shp, places_shp, apd_csv):
    T = json.loads((ROOT / "tracts.json").read_text())
    atl = [t for t in T if any(x[0] == LABEL for x in t.get("cs") or [])]
    want = {t["g"] for t in atl}

    r = shapefile.Reader(places_shp)
    city = next(make_valid(shape(s.__geo_interface__)) for s, rec in zip(r.shapes(), r.records()) if rec["NAME"] == "Atlanta")
    inside, total = defaultdict(int), defaultdict(int)
    r = shapefile.Reader(blocks_shp)
    f = [x[0] for x in r.fields[1:]]
    iG, iP, iX, iY = f.index("GEOID20"), f.index("POP20"), f.index("INTPTLON20"), f.index("INTPTLAT20")
    for rec in r.iterRecords():
        g = rec[iG][:11]
        if g not in want or not rec[iP]:
            continue
        total[g] += rec[iP]
        if city.contains(Point(float(rec[iX]), float(rec[iY]))):
            inside[g] += rec[iP]

    off, allo = defaultdict(float), defaultdict(float)
    with open(apd_csv) as fh:
        for row in csv.DictReader(fh):
            if int(row["year"]) not in YEARS:
                continue
            n = float(row["num_offenses"]) if row["num_offenses"] else 2.0
            if row["offense_group"] in GROUPS:
                off[row["tract_geoid"]] += n
            elif row["offense_group"] == "all":
                allo[row["tract_geoid"]] += n
    years = len(YEARS)

    fbi = next(x[2] for t in atl for x in t["cs"] if x[0] == LABEL)
    res = {}
    for t in atl:
        share = inside[t["g"]] / total[t["g"]] if total[t["g"]] else 0
        res[t["g"]] = t["p"] * share  # ACS residents, the share inside the city
    used = {g for g in want if res[g] >= MIN_RES and allo[g] / len(YEARS) >= MIN_ALL}
    city_rate = sum(off[g] for g in used) / years / sum(res[g] for g in used) * 1000
    k = fbi / city_rate
    n = 0
    for t in atl:
        if t["g"] not in used:
            continue
        rate = round(k * off[t["g"]] / years / res[t["g"]] * 1000, 1)
        for x in t["cs"]:
            if x[0] == LABEL:
                x[0], x[2] = LABEL + ", this tract", rate
        t["cr"] = round(sum(x[2] * x[3] for x in t["cs"]) / sum(x[3] for x in t["cs"]), 2)
        n += 1
    (ROOT / "tracts.json").write_text(json.dumps(T, separators=(",", ":"), ensure_ascii=False))
    rates = sorted(x[2] for t in atl for x in t["cs"] if x[0].startswith(LABEL + ","))
    print(f"Atlanta tracts: {len(atl)}; own rate: {n}; scale {k:.2f} (APD reports {city_rate:.1f} per 1,000 vs FBI {fbi})")
    print("rates: min", rates[0], "10%", rates[len(rates) // 10], "median", rates[len(rates) // 2],
          "90%", rates[9 * len(rates) // 10], "max", rates[-1])


if __name__ == "__main__":
    main(*sys.argv[1:])
