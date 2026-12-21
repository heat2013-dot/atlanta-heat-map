"""Split the metro into pieces that share the same elementary, middle and high
school zones, for the Schools tab's "All three" view.

Reads es.json, ms.json and hs.json (built by update_zones.py) and writes
feeders.json: {"pieces": [{e, m, h, geo}], "outlines": {"<v>": rings}}.
e, m and h are indexes into es.json, ms.json and hs.json, and geo is a list of
rings (even-odd fill, like the zone files). outlines["v"] is the merged edge of
every piece whose three schools average at least v (rounded to a whole number),
for each average v that occurs from CUT_MIN up, so the map can outline the area
meeting any cutoff. Pieces with an unscored school are never outlined. Areas without zones at all three levels (Newton County) are left out.

Usage: python3 scripts/update_feeders.py   (needs: pip install shapely)
"""
import json
from functools import reduce
from pathlib import Path

from shapely.geometry import Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parent.parent
MIN_AREA = 2e-6   # about 0.02 sq km: drops slivers where zone edges don't line up
SIMPLIFY = 0.0002
CUT_MIN = 70      # lowest cutoff the map offers for "all three" (average of the three scores)


def geom(z):
    polys = [Polygon(r).buffer(0) for r in z["geo"] if len(r) >= 4]
    return reduce(lambda a, b: a.symmetric_difference(b), polys).buffer(0)


def polys(g):
    if g.geom_type == "Polygon":
        return [g]
    if hasattr(g, "geoms"):  # MultiPolygon or a GeometryCollection with stray lines and points
        return [p for part in g.geoms for p in polys(part)]
    return []


def rings(g):
    out = []
    for p in polys(g):
        if p.geom_type != "Polygon" or p.area < MIN_AREA:
            continue
        for r in [p.exterior, *p.interiors]:
            out.append([[round(x, 5), round(y, 5)] for x, y in r.coords])
    return out


def main():
    Z = {k: json.loads((ROOT / f"{k}s.json").read_text()) for k in "emh"}
    G = {k: [geom(z) for z in Z[k]] for k in "emh"}
    T = {k: STRtree(G[k]) for k in "mh"}
    out = []
    for ei, eg in enumerate(G["e"]):
        for mi in T["m"].query(eg):
            em = eg.intersection(G["m"][mi])
            if em.area < MIN_AREA:
                continue
            for hi in T["h"].query(em):
                p = em.intersection(G["h"][hi])
                if p.area < MIN_AREA:
                    continue
                p = p.simplify(SIMPLIFY, preserve_topology=True)
                r = rings(p)
                if r:
                    out.append({"e": ei, "m": int(mi), "h": int(hi), "geo": r})
    # merged outline for each cutoff that changes which pieces qualify
    def avg(o):
        S = [Z[k][o[k]]["s"] for k in "emh"]
        return -1 if None in S else int(sum(S) / 3 + 0.5)  # rounds halves up, like Math.round in the page
    shapes = [(avg(o), reduce(lambda a, b: a.symmetric_difference(b), [Polygon(r).buffer(0) for r in o["geo"]]).buffer(1e-5))
              for o in out]
    outlines = {}
    for v in sorted({l for l, _ in shapes if l >= CUT_MIN}):
        u = unary_union([g for l, g in shapes if l >= v]).buffer(-1e-5).simplify(0.0003, preserve_topology=True)
        outlines[str(v)] = [[[round(x, 4), round(y, 4)] for x, y in r] for r in
                            (lambda R: R)([c for p in polys(u) if p.area >= MIN_AREA for c in
                                           [list(p.exterior.coords), *[list(i.coords) for i in p.interiors if Polygon(i).area >= 5 * MIN_AREA]]])]
    (ROOT / "feeders.json").write_text(json.dumps({"pieces": out, "outlines": outlines}, separators=(",", ":")))
    print(len(out), "pieces;", round((ROOT / "feeders.json").stat().st_size / 1e6, 2), "MB")
    for t in (80, 90, 95):
        n = sum(1 for o in out if avg(o) >= t)
        print(f"  average of three >= {t}: {n} pieces")


if __name__ == "__main__":
    main()
