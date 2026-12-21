"""Add Census demographics to each tract (ACS 5-year 2020-2024, via georgiacivicdata.org).

Rewrites tracts.json in place, adding:
  kid  share of residents under 18 (%)        - a map view
  sen  share of residents 65 and older (%)    - a map view
  den  residents per square mile of land      - a map view
  dm   race and ethnicity and foreign-born share, shown as map views and in the info card:
       {"r": [white, black, hispanic, asian, other] (% of residents), "fb": foreign-born %}

Race, ethnicity and national origin are shown for information only. They are
deliberately not scoring factors: ranking neighborhoods by who lives there
steers people by race or national origin, which fair housing law prohibits.

Usage: python3 scripts/update_demographics.py
"""
import csv, io, json, sys, urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API = "https://georgiacivicdata.org/api/v1"
YEAR = 2024  # ACS 5-year 2020-2024


def get(path, **q):
    url = f"{API}/{path}?" + "&".join(f"{k}={v}" for k, v in q.items())
    req = urllib.request.Request(url, headers={"User-Agent": "atlanta-heat-map-build"})
    with urllib.request.urlopen(req, timeout=600) as r:
        return r.read()


def rows(dataset, **q):
    return csv.DictReader(io.StringIO(get(f"datasets/{dataset}/download", format="csv",
                                          year=YEAR, detail="tracts", **q).decode()))


def main():
    tracts = json.loads((ROOT / "tracts.json").read_text())
    want = {t["g"] for t in tracts}

    age = defaultdict(dict)
    for r in rows("population_by_age"):
        if r["tract_geoid"] in want:
            age[r["tract_geoid"]][r["age_bracket"]] = float(r["population_count"] or 0)
    race = defaultdict(dict)
    for r in rows("population_by_race"):
        if r["tract_geoid"] in want:
            race[r["tract_geoid"]][r["demographic"]] = float(r["population_count"] or 0)
    fb = defaultdict(dict)
    for r in rows("foreign_born_population", citizenship_status="all", region_of_birth="all",
                  native_birthplace_detail="all", place_of_birth="all,foreign_born"):
        if r["tract_geoid"] in want:
            fb[r["tract_geoid"]][r["place_of_birth"]] = float(r["population_count"] or 0)
    land = {d["tract_geoid"]: d["land_area_sq_mi"] for d in json.loads(get(
        "dimensions/tracts/rows", limit=5000))["data"] if d["tract_geoid"] in want}

    pct = lambda n, d: round(100 * n / d, 1) if d else None
    for t in tracts:
        g = t["g"]
        a, rc, f = age.get(g, {}), race.get(g, {}), fb.get(g, {})
        pop = a.get("all", 0)
        t["kid"] = pct(a.get("under_5", 0) + a.get("5_17", 0), pop)
        t["sen"] = pct(a.get("65_plus", 0), pop)
        t["den"] = round(pop / land[g]) if pop and land.get(g) else None
        rt = rc.get("all", 0)
        other = sum(rc.get(k, 0) for k in ("native_american", "pacific_islander", "other", "multiracial"))
        t["dm"] = {"r": [pct(rc.get(k, 0), rt) for k in ("white", "black", "hispanic", "asian")] + [pct(other, rt)]
                   if rt else None,
                   "fb": pct(f.get("foreign_born", 0), f.get("all", 0))}

    (ROOT / "tracts.json").write_text(json.dumps(tracts, separators=(",", ":"), ensure_ascii=False))
    missing = sum(t["kid"] is None for t in tracts)
    print(f"tracts updated: {len(tracts)}; with no residents in the survey: {missing}")


if __name__ == "__main__":
    sys.exit(main())
