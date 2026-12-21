"""Add each tract's ZIP codes, for the "Homes for sale" links.

Rewrites tracts.json in place, adding
  zp  ZIP codes (2020 Census ZCTAs) covering at least 20% of the tract's land,
      largest first, e.g. ["30306", "30307"]; at least one per tract

From the Census 2020 ZCTA-to-tract relationship file.

Usage: python3 scripts/update_zips.py
"""
import csv, io, json, urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REL = "https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_tract20_natl.txt"


def main():
    tracts = json.loads((ROOT / "tracts.json").read_text())
    want = {t["g"] for t in tracts}
    req = urllib.request.Request(REL, headers={"User-Agent": "atlanta-heat-map-build"})
    text = urllib.request.urlopen(req, timeout=600).read().decode("utf-8-sig")
    parts = defaultdict(list)
    for r in csv.DictReader(io.StringIO(text), delimiter="|"):
        g = r["GEOID_TRACT_20"]
        if g in want and r["GEOID_ZCTA5_20"]:
            parts[g].append((int(r["AREALAND_PART"] or 0), r["GEOID_ZCTA5_20"]))
    missing = 0
    for t in tracts:
        p = sorted(parts.get(t["g"], []), reverse=True)
        land = sum(a for a, _ in p) or 1
        z = [zc for a, zc in p if a / land >= 0.2] or [zc for _, zc in p[:1]]
        if z:
            t["zp"] = z[:3]
        else:
            missing += 1
    (ROOT / "tracts.json").write_text(json.dumps(tracts, separators=(",", ":"), ensure_ascii=False))
    print("tracts:", len(tracts), "without a ZIP:", missing,
          "with 2+ ZIPs:", sum(1 for t in tracts if len(t.get("zp", [])) > 1))


if __name__ == "__main__":
    main()
