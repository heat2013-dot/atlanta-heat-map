"""Build school.json: one area per combination of elementary, middle and high school zone.

Usage: python3 scripts/build_school.py BLOCKS_SHP     (run after build_hex.py; needs shapely 2.1+)
  BLOCKS_SHP  Census 2020 blocks for Georgia (tl_2020_13_tabblock20.shp), for where people live

Shapes: es.json, ms.json and hs.json are laid over each other across the 15 counties, so every
area has one zone per level (or the pair of schools that share a zone, such as K-3 and 4-5).
Zone maps rarely line up exactly, so parts with almost nobody in them, and gaps where a level is
missing, join the neighbor they share the longest edge with. Newton County publishes no current
elementary or middle zones, so its areas are its high school zones.

Values: resident-weighted averages of the hexagon pieces (hex.json) inside each area, which are
already cut along zone lines and city limits. "hr" is the range of typical home values across
the area: the 10th to 90th percentile of residents. The center is the piece nearest the middle
of where people live, and is the point used for commute times.
"""
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import shapefile
import shapely
from shapely import STRtree
from shapely.geometry import Polygon
from shapely.validation import make_valid

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_hex import _polys, center, to_ll  # noqa: E402
from update_zones import zoned_score  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
GRID = 1e-6
MIN_POP = 50     # an area or detached part with fewer residents joins a neighbor
KM2 = 1 / (92.505 * 110.574)  # one square km in square degrees here


def rings_geom(rings):
    g = None
    for r in rings:
        if len(r) >= 4:
            p = make_valid(Polygon(r))
            g = p if g is None else g.symmetric_difference(p)
    return shapely.set_precision(shapely.union_all(_polys(g)), GRID) if g is not None else None


def main(blocks_shp):
    T = json.loads((ROOT / "tracts.json").read_text())
    fips = {t["g"][:5] for t in T}
    Z = {k: json.loads((ROOT / f"{k}s.json").read_text()) for k in "emh"}
    tg = [shapely.union_all([make_valid(Polygon(p[0], p[1:])) for p in t["geo"]]) for t in T]
    shapely.prepare(tg)
    base = shapely.set_precision(shapely.union_all(shapely.set_precision(tg, GRID)).buffer(1e-4).buffer(-1e-4), GRID)
    # fill the small gaps between tract outlines; the airport, which has no residents or zones, stays blank
    base = shapely.union_all([Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 5 * KM2]) for p in _polys(base)])
    newton = shapely.union_all([g for g, t in zip(tg, T) if t["c"] == "Newton"])

    # 1. overlay the three zone maps: cut the metro along every zone line at once, then look up each piece's zones
    shapely.prepare(base)
    G = {k: [rings_geom(z["geo"]) for z in Z[k]] for k in "emh"}
    lines = shapely.union_all([base.boundary, *(g.boundary for k in "emh" for g in G[k])], grid_size=GRID)
    faces = np.array([p for p in shapely.get_parts(shapely.polygonize(shapely.get_parts(lines)))])
    mid = shapely.point_on_surface(faces)
    ok = shapely.contains(base, mid)
    faces, mid = faces[ok], mid[ok]
    at = [{"e": [], "m": [], "h": []} for _ in faces]
    for k in "emh":
        for i, zi in zip(*(a.tolist() for a in STRtree(G[k]).query(mid, predicate="within"))):
            at[i][k].append(zi)
    same = defaultdict(list)
    for i, s in enumerate(at):
        same[tuple(tuple(sorted(s[k])) for k in "emh")].append(faces[i])
    parts = [(p, k) for k, F in same.items() for p in _polys(shapely.union_all(F, grid_size=GRID))]
    print("parts after overlay:", len(parts))

    # 2. residents of each part
    r = shapefile.Reader(blocks_shp)
    f = [x[0] for x in r.fields[1:]]
    ix = [f.index(k) for k in ("STATEFP20", "COUNTYFP20", "POP20", "INTPTLON20", "INTPTLAT20")]
    B = [(float(x[ix[3]]), float(x[ix[4]]), x[ix[2]]) for x in r.iterRecords() if x[ix[0]] + x[ix[1]] in fips and x[ix[2]]]
    pts = shapely.points([b[:2] for b in B])
    shp, key = [p for p, _ in parts], [k for _, k in parts]
    pop = [0.0] * len(shp)
    for b, i in zip(*(a.tolist() for a in STRtree(shp).query_nearest(pts, all_matches=False))):
        pop[i] += B[b][2]

    H = json.loads((ROOT / "hex.json").read_text())
    c, U = H["cols"], H["grid"]["u"]
    n = len(c["q"])
    ll = []
    for i in range(n):
        lo, la = to_ll(*center(c["q"][i], c["r"][i]))
        ll.append((lo + (c["lo"][i] or 0) * U, la + (c["la"][i] or 0) * U))
    # 3. join leftovers to the neighbor sharing the longest edge, smallest first
    tree = STRtree(shp)
    owner = list(range(len(shp)))

    def root(i):
        while owner[i] != i:
            i = owner[i]
        return i
    isn = [newton.contains(p.representative_point()) for p in shp]
    whole = [bool(k[2]) if n else all(k) for k, n in zip(key, isn)]
    tot = Counter()
    for k, p in zip(key, pop):
        tot[k] += p
    held = Counter()
    for i, a in zip(*(a.tolist() for a in STRtree(shp).query_nearest(shapely.points(ll), all_matches=False))):
        held[key[a]] += c["p"][i]

    def leftover(i):
        if not whole[i] or tot[key[i]] < MIN_POP or held[key[i]] < MIN_POP:
            return True
        return pop[i] < MIN_POP and shp[i].area < 1.0 * KM2
    todo = sorted((i for i in range(len(shp)) if leftover(i)), key=lambda i: shp[i].area)
    left = set(todo)
    moved = 0
    for _ in range(12):
        again = []
        for i in todo:
            best = defaultdict(float)
            for j in tree.query(shp[i].buffer(GRID * 3)):
                j = int(j)
                if j == i or j in left or (isn[j] != isn[i] and pop[i]):
                    continue
                L = shp[i].buffer(GRID * 3).intersection(shp[j].boundary).length
                if L > 0:
                    best[root(j)] += L
            if best:
                owner[i] = max(best, key=best.get)
                moved += pop[i]
                left.discard(i)
            else:
                again.append(i)
        if not again or len(again) == len(todo):
            todo = again
            break
        todo = again
    for i in todo:  # empty strips along the outer edge: the nearest area
        j = min((int(j) for j in tree.query(shp[i].buffer(0.02)) if int(j) not in left), key=lambda j: shp[i].distance(shp[j]), default=None)
        if j is not None:
            owner[i] = root(j)
            left.discard(i)
    todo = [i for i in todo if i in left]
    print(f"leftover parts joined to a neighbor, holding {round(moved)} residents; not joined: {len(todo)} parts, {round(sum(pop[i] for i in todo))} residents")
    group = defaultdict(list)
    for i in range(len(shp)):
        if i not in left:
            group[(key[root(i)], isn[root(i)])].append(shp[i])
    keys = sorted(group, key=lambda k: (k[1], k[0]))
    geoms = [shapely.union_all(group[k], grid_size=GRID) for k in keys]
    hole = [Polygon(h) for p in _polys(shapely.union_all(geoms)) for h in p.interiors]
    print("holes left in the map (sq km):", sorted((round(h.area / KM2, 3) for h in hole), reverse=True)[:8], len(hole))
    simp = shapely.coverage_simplify(geoms, 0.00025)
    if not shapely.coverage_is_valid(geoms):
        print("warning: areas overlap slightly before simplifying")

    # 4. resident-weighted values from the hexagon pieces
    mem = defaultdict(list)
    for i, a in zip(*(a.tolist() for a in STRtree(geoms).query_nearest(shapely.points(ll), all_matches=False))):
        mem[a].append(i)
    out = []
    for a, (k, nw) in enumerate(keys):
        M = [i for i in mem[a] if c["p"][i]]
        if not M:
            print("no residents:", k)
            continue
        W = sum(c["p"][i] for i in M)

        def avg(f, d=1):
            v = [(f(i), c["p"][i]) for i in M if f(i) is not None]
            w = sum(x[1] for x in v)
            return round(sum(x * y for x, y in v) / w, d) if w else None

        def share(f):
            C = Counter()
            for i in M:
                C[f(i)] += c["p"][i]
            return [(x, w / W) for x, w in C.most_common()]
        hv = sorted((c["hv"][i], c["p"][i]) for i in M if c["hv"][i] is not None)

        def q(p):
            t, s = p * sum(x[1] for x in hv), 0
            for v, w in hv:
                s += w
                if s >= t:
                    return v
        z = {}
        for lv, ids in zip("emh", k):
            if ids:
                z[lv] = [[Z[lv][i]["n"], Z[lv][i]["s"], round(100 / len(ids))] for i in ids]
        mx, my = sum(ll[i][0] * c["p"][i] for i in M) / W, sum(ll[i][1] * c["p"][i] for i in M) / W
        near = min(M, key=lambda i: ((ll[i][0] - mx) * 0.83) ** 2 + (ll[i][1] - my) ** 2)
        ag = [(H["agencies"][x], w) for x, w in share(lambda i: c["ag"][i]) if x is not None]
        # Atlanta's agencies are per tract: show the city once, at this area's own average
        atl = [(x, w) for x, w in ag if "this tract" in x[0]]
        if len(atl) > 1:
            w = sum(y for _, y in atl)
            ag = [(x, y) for x, y in ag if "this tract" not in x[0]] + [(["Atlanta (tracts here)", atl[0][0][1], round(sum(x[2] * y for x, y in atl) / w, 1)], w)]
            ag.sort(key=lambda x: -x[1])
        geo = [[[[round(x, 5), round(y, 5)] for x, y in rg.coords] for rg in [p.exterior, *p.interiors]] for p in _polys(simp[a])]
        out.append({
            "geo": geo, "la": round(ll[near][1], 5), "lo": round(ll[near][0], 5), "p": W, "n": int(nw),
            "c": [x for x, w in share(lambda i: T[c["ti"][i]]["c"]) if w >= 0.02 or w == 1],
            "z": z, "sch": zoned_score(z), "inc": avg(lambda i: c["inc"][i], 0), "hv": avg(lambda i: c["hv"][i], 0),
            "hr": [q(0.1), q(0.9)] if hv else None,
            "pov": avg(lambda i: c["pov"][i]), "ba": avg(lambda i: c["ba"][i]), "own": avg(lambda i: c["own"][i]),
            "cr": avg(lambda i: c["cr"][i]), "ag": [[*x, round(100 * w)] for x, w in ag if w >= 0.01],
            "tx": [avg(lambda i: c["tx"][i][0], 2), avg(lambda i: c["tx"][i][1], 2)],
            "tj": [[H["juris"][x], round(100 * w)] for x, w in share(lambda i: c["tj"][i]) if w >= 0.02],
            "am": [avg(lambda i: c["am"][i][j], 0) for j in range(5)], "cv": avg(lambda i: c["cv"][i], 2),
            "zp": [x for x, w in share(lambda i: c["zp"][i]) if w >= 0.1], "zw": [[x, round(100 * w)] for x, w in share(lambda i: c["zp"][i]) if w >= 0.02], "pl": [[x, round(100 * w)] for x, w in share(lambda i: c["pl"][i]) if w >= 0.1],
        })
    (ROOT / "school.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    P = sorted(o["p"] for o in out)
    print(len(out), "areas;", sum(P), "residents; smallest", P[:5], "median", P[len(P) // 2], "largest", P[-3:],
          "; two schools at a level:", sum(any(len(v) > 1 for v in o["z"].values()) for o in out))


if __name__ == "__main__":
    main(*sys.argv[1:])
