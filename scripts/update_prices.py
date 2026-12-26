"""Build prices.json: how far home prices in each ZIP code have moved since the Census figures.

Usage: python3 scripts/update_prices.py ZHVI_ZIP_CSV
  ZHVI_ZIP_CSV  Zillow Home Value Index by ZIP code, single-family and condo, middle tier, smoothed and
                seasonally adjusted, published for download at zillow.com/research/data (updated monthly):
                files.zillowstatic.com/research/public_csvs/zhvi/Zip_zhvi_uc_sfrcondo_tier_0.33_0.67_sm_sa_month.csv
                Free for public use with clear attribution to Zillow, which the page gives.

The map's home values are Census medians for block groups and tracts (ACS 2019-2023, in 2023 dollars). They
have the detail but are old; Zillow's index is current but only by ZIP code. Each ZIP's factor is its latest
index divided by its 2019-2023 average, with those years put in 2023 dollars the way the Census does it
(CPI-U annual averages). The page multiplies an area's Census value by the factor of the ZIP codes it is in.
ZIPs without an index (campuses) get the resident-weighted metro average and no trend.

Output: {"asof": "2026-11", "metro": [factor, 1-year change, 5-year change], "zips": {zip: the same}};
changes are fractions, and None where the index doesn't go back that far.
"""
import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CPI = {2019: 255.657, 2020: 258.811, 2021: 270.970, 2022: 292.655, 2023: 304.702}  # BLS CPI-U, U.S. city average


def main(path):
    C = json.loads((ROOT / "hex.json").read_text())["cols"]
    pop = defaultdict(float)
    for z, p in zip(C["zp"], C["p"]):
        pop[z] += p
    for t in json.loads((ROOT / "tracts.json").read_text()):  # tracts can touch ZIPs no hexagon is centered in
        for z in t.get("zp") or []:
            pop[z] += 0
    out = {}
    with open(path) as f:
        R = csv.DictReader(f)
        months = [c for c in R.fieldnames if re.match(r"\d{4}-\d\d-\d\d$", c)]
        base = [m for m in months if 2019 <= int(m[:4]) <= 2023]
        if len(base) != 60:
            sys.exit(f"expected 60 months for 2019-2023, found {len(base)}")
        for r in R:
            z = r["RegionName"].zfill(5)
            if r["State"] != "GA" or z not in pop:
                continue
            v = [float(r[m]) * CPI[2023] / CPI[int(m[:4])] for m in base if r[m]]
            now, y1, y5 = (r[months[i]] for i in (-1, -13, -61))
            if len(v) < 48 or not now:
                continue
            now = float(now)
            out[z] = [round(now / (sum(v) / len(v)), 4), round(now / float(y1) - 1, 4) if y1 else None, round(now / float(y5) - 1, 4) if y5 else None]
    W = sum(pop[z] for z in out)
    if W < 0.95 * sum(pop.values()):
        sys.exit("the index covers under 95% of residents: check the file")
    metro = [round(sum(o[i] * pop[z] for z, o in out.items() if o[i] is not None) / sum(pop[z] for z, o in out.items() if o[i] is not None), 4) for i in range(3)]
    # refuse a file that looks wrong rather than publish it: older than what's here, or a jump no month makes
    old = json.loads((ROOT / "prices.json").read_text()) if (ROOT / "prices.json").exists() else None
    if old:
        if months[-1][:7] < old["asof"]:
            sys.exit(f"the file ends in {months[-1][:7]}, before the current {old['asof']}")
        gap = (int(months[-1][:4]) - int(old["asof"][:4])) * 12 + int(months[-1][5:7]) - int(old["asof"][5:7])
        if abs(metro[0] / old["metro"][0] - 1) > 0.03 * max(1, gap):
            sys.exit(f"metro prices moved from {old['metro'][0]} to {metro[0]} in {gap} month(s): check the file")
        if len(out) < 0.95 * len(old["zips"]):
            sys.exit(f"only {len(out)} ZIPs, was {len(old['zips'])}: check the file")
    (ROOT / "prices.json").write_text(json.dumps({"asof": months[-1][:7], "metro": metro, "zips": dict(sorted(out.items()))}, separators=(",", ":")))
    F = sorted(o[0] for z, o in out.items() if pop[z] > 1000)
    print(f"{len(out)} ZIPs as of {months[-1]}, {W / sum(pop.values()):.1%} of residents; metro {metro}; factors {F[0]} to {F[-1]}; "
          f"no index: {sorted(z for z in pop if z not in out)}")


if __name__ == "__main__":
    main(*sys.argv[1:])
