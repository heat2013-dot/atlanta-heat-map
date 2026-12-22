"""Repair es.json, ms.json and hs.json in place without downloading anything: rebuild each zone from
its rings (a ring inside an odd number of others is a hole) and run it through zone_rings, which
removes self-crossings and slivers. update_zones.py now does the same when it rebuilds the files."""
import json
from pathlib import Path

import shapely
from shapely.geometry import Polygon

from update_zones import ROOT, zone_rings

for fname in ("es.json", "ms.json", "hs.json"):
    Z = json.loads((ROOT / fname).read_text())
    before = sum(len(z["geo"]) for z in Z)
    for z in Z:
        g = None
        for r in z["geo"]:
            if len({tuple(c) for c in r}) < 3:
                continue
            p = shapely.make_valid(Polygon(r))
            g = p if g is None else g.symmetric_difference(p)
        rings = zone_rings(g) if g is not None and not g.is_empty else []
        if rings:
            z["geo"] = rings
    (ROOT / fname).write_text(json.dumps(Z, separators=(",", ":"), ensure_ascii=False))
    print(fname, len(Z), "zones; rings", before, "->", sum(len(z["geo"]) for z in Z))
