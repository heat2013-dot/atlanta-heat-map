"""Build hex.json: the Neighborhoods tab's hexagon grid (about 0.75 km² per hexagon).

Usage:
  python3 scripts/build_hex.py [--bg] BLOCKS_SHP PLACES_SHP ZCTA_SHP ACS_DIR [OVERTURE_PLACES_PARQUET]
    BLOCKS_SHP  Census 2020 blocks for Georgia (tl_2020_13_tabblock20.shp: POP20)
    PLACES_SHP  Census TIGER places for Georgia, full detail (tl_2023_13_place.shp)
    ZCTA_SHP    Census 2020 ZIP code tabulation areas (cb_2020_us_zcta520_500k.shp)
    ACS_DIR     ACS 5-year 2019-2023 table-based summary files cut to Georgia block groups:
                b19013 b25077 c17002 b15003 b25003 (.dat), from
                www2.census.gov/programs-surveys/acs/summary_file/2023/table-based-SF/data/5YRData/
    OVERTURE_PLACES_PARQUET  optional local copy of the places add_amenities.py downloads

--bg writes bg.json instead: the same thing for Census block groups (each drawn from its
populated 2020 blocks only, so empty land is blank), cut along the same zone lines and city
limits, for the Layers > Areas "block groups" choice.

Where people live: each 2020 Census block's population goes to the hexagons it covers
(by land area for blocks larger than about a fifth of a hexagon, else to the hexagon
holding its center). Hexagons with fewer than 5 residents are left out, so lakes,
parks, the airport and industrial land stay uncolored.

What each hexagon gets, and from where:
  inc hv pov ba own  ACS block groups, weighted by the hexagon's residents in each. A block
                     group's figure is used when it is reliable enough (coefficient of variation
                     at most 40% for medians; at least 300 people or 100 homes behind a rate),
                     else its tract's figure from tracts.json. "cs" says which: 0 all block
                     group, 1 mixed, 2 all tract.
  sch, ze zm zh      the elementary, middle and high zones containing the hexagon's center
                     (es/ms/hs.json), scored like update_zones.zoned_score; the tract's zones
                     where the center falls outside every zone
  cr, ag             the crime rate of the agency policing the center: the city's police if the
                     center is inside a city that has one in the tract's list, else the county's
  tx, tj             property tax mills at the center (add_tax.mills: county, school, city)
  am, cv             drive minutes to groceries, parks, care and MARTA (add_amenities)
  zp                 ZIP code at the center; pl the city at the center, else the tract's place
  ti                 the tract with most of the hexagon's residents (county, demographics)
"""
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import shapefile
import shapely
from shapely import STRtree
from shapely.geometry import Point, Polygon, shape
from shapely.validation import make_valid

sys.path.insert(0, str(Path(__file__).resolve().parent))
import add_amenities  # noqa: E402
import add_tax  # noqa: E402
from update_zones import zoned_score  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
LAT0, LON0 = 33.8, -84.4
MY = 110574.0
MX = 111320.0 * math.cos(math.radians(LAT0))
S = 540.0  # hexagon circumradius in metres: 0.758 km² each
MIN_POP = 5
SQ3 = math.sqrt(3)


def to_m(lon, lat):
    return (lon - LON0) * MX, (lat - LAT0) * MY


def to_ll(x, y):
    return LON0 + x / MX, LAT0 + y / MY


def hex_of(x, y):
    q = (SQ3 / 3 * x - y / 3) / S
    r = (2 / 3 * y) / S
    cx, cz = q, r
    cy = -cx - cz
    rx, ry, rz = round(cx), round(cy), round(cz)
    dx, dy, dz = abs(rx - cx), abs(ry - cy), abs(rz - cz)
    if dx > dy and dx > dz:
        rx = -ry - rz
    elif dy > dz:
        ry = -rx - rz
    else:
        rz = -rx - ry
    return int(rx), int(rz)


def center(q, r):
    return S * SQ3 * (q + r / 2), S * 1.5 * r


def hexagon(q, r):
    cx, cy = center(q, r)
    return Polygon([(cx + S * math.cos(math.radians(60 * k - 30)), cy + S * math.sin(math.radians(60 * k - 30))) for k in range(6)])


def project(g):
    return shapely.transform(g, lambda a: np.column_stack(((a[:, 0] - LON0) * MX, (a[:, 1] - LAT0) * MY)))


def acs(path):
    rows = {}
    with open(path) as f:
        head = f.readline().rstrip("\n").split("|")
        for line in f:
            p = line.rstrip("\n").split("|")
            rows[p[0][9:]] = {h: (float(v) if v not in ("", None) else None) for h, v in zip(head[1:], p[1:])}
    return rows


def block_group_values(acs_dir):
    """{block group GEOID: {inc, hv, pov, ba, own}}, None where too unreliable."""
    inc, hv, pov, edu, ten = (acs(f"{acs_dir}/{t}.dat") for t in ("b19013", "b25077", "c17002", "b15003", "b25003"))
    out = {}

    def median(row, e, m):
        v, moe = row.get(e), row.get(m)
        if v is None or v < 0 or moe is None or moe < 0:
            return None
        return v if (moe / 1.645) / v <= 0.40 else None

    for g in inc:
        o = {"inc": median(inc[g], "B19013_E001", "B19013_M001"),
             "hv": median(hv.get(g, {}), "B25077_E001", "B25077_M001")}
        c = pov.get(g, {})
        n = c.get("C17002_E001") or 0
        o["pov"] = round(100 * ((c.get("C17002_E002") or 0) + (c.get("C17002_E003") or 0)) / n, 1) if n >= 300 else None
        e = edu.get(g, {})
        n = e.get("B15003_E001") or 0
        o["ba"] = round(100 * sum(e.get(f"B15003_E0{k}") or 0 for k in (22, 23, 24, 25)) / n, 1) if n >= 300 else None
        t = ten.get(g, {})
        n = t.get("B25003_E001") or 0
        o["own"] = round(100 * (t.get("B25003_E002") or 0) / n, 1) if n >= 100 else None
        out[g] = o
    return out


TOL_BG = float(__import__('os').environ.get('TOL_BG', '0.0002'))  # block group outlines: simplified to about 20 m
U = 2e-5  # coordinate step for piece outlines and centers, degrees
SLIVER = 0.03  # a piece under 3% of a hexagon joins its largest neighbor (zone maps rarely line up exactly)


def _polys(g):
    if g.is_empty:
        return []
    if g.geom_type == "Polygon":
        return [g]
    return [p for x in getattr(g, "geoms", []) for p in _polys(x)]


def split_pieces(rows, places_shp):
    """Cut each hexagon along elementary, middle and high school zone lines and city limits, one row per piece.
    Each piece keeps the resident points inside it; pieces with nobody living in them are dropped."""
    cut = []
    for fn in ("es.json", "ms.json", "hs.json"):
        Z = json.loads((ROOT / fn).read_text())
        geoms = []
        for z in Z:
            g = None
            for ring in z["geo"]:
                if len(ring) >= 4:
                    p = make_valid(Polygon(ring))
                    g = p if g is None else g.symmetric_difference(p)  # even-odd: holes cancel
            if g is not None and not g.is_empty:
                geoms.append(g)
        cut.append((STRtree(geoms), geoms))
    r = shapefile.Reader(places_shp)
    x0, y0, x1, y1 = to_ll(-150000, -130000) + to_ll(150000, 130000)
    cities = [make_valid(shape(sh.__geo_interface__)) for sh, rec in zip(r.shapes(), r.records())
              if rec["LSAD"] != "57" and not (sh.bbox[2] < x0 or sh.bbox[0] > x1 or sh.bbox[3] < y0 or sh.bbox[1] > y1)]
    cut.append((STRtree(cities), cities))
    out, nsplit, nempty = [], 0, 0
    A = 3 * SQ3 / 2 * S * S / (MX * MY)  # a hexagon's area in square degrees: slivers are measured against it
    for row in rows:
        if "shape" in row:  # a block group: its populated blocks
            hx = row.pop("shape")
        else:
            hx = Polygon([to_ll(x, y) for x, y in hexagon(row["q"], row["r"]).exterior.coords])
        # each piece is everything in the area that has the same zones and city, whether in one part or several
        pieces = [hx]
        for tree, geoms in cut:
            cand = [geoms[i] for i in tree.query(hx) if geoms[i].intersects(hx)]
            if len(cand) < 1:
                continue
            nxt = []
            for pc in pieces:
                rest = pc
                for g in cand:
                    part = rest.intersection(g)
                    if part.area > 0:
                        nxt.append(shapely.union_all(_polys(part)))
                    rest = rest.difference(g)
                    if rest.is_empty:
                        break
                if rest.area > 0:
                    nxt.append(shapely.union_all(_polys(rest)))
            pieces = nxt
        big = [p for p in pieces if p.area >= SLIVER * A]
        if not big:
            big = [max(pieces, key=lambda p: p.area)]
        for p in pieces:
            if p.area >= SLIVER * A or any(p is b for b in big):
                continue
            touch = [i for i, b in enumerate(big) if b.distance(p) < 1e-9]
            i = max(touch or range(len(big)), key=lambda i: big[i].area)
            big[i] = big[i].union(p)
        P = [[] for _ in big]
        for pt in row["pts"]:
            lo, la = to_ll(pt[0], pt[1])
            q = Point(lo, la)
            i = next((i for i, b in enumerate(big) if b.contains(q)), None)
            if i is None:
                i = min(range(len(big)), key=lambda i: big[i].distance(q))
            P[i].append(pt)
        if len(big) == 1 and "id" not in row:
            out.append(dict(row, k=0, geo=None, la=None, lo=None))
            continue
        nsplit += len(big) > 1
        live = [(b, pp) for b, pp in zip(big, P) if sum(x[2] for x in pp) >= 0.5]
        nempty += len(big) - len(live)
        for k, (p, pp) in enumerate(sorted(live, key=lambda bp: -bp[0].area)):
            ip = p.representative_point()
            # lines simplified to about 10 m; points in steps of U degrees (about 2 m) from the hexagon's center
            # (for block groups, q = r = 0: from the map's reference point),
            # each after the first stored as the change from the one before
            geo = []
            clo, cla = to_ll(*center(row["q"], row["r"]))
            ox = oy = 0
            parts = _polys(p.simplify(TOL_BG if "id" in row else 0.0001).buffer(0))
            if "id" in row:
                # block groups: points measured from the piece's inside point, and islands under about 1 ha
                # (a house or two cut off by empty blocks) not drawn; their residents still count
                ox, oy = round((round(ip.x, 5) - clo) / U), round((round(ip.y, 5) - cla) / U)
                parts = [q for q in parts if q.area > 1e-6] or sorted(parts, key=lambda q: -q.area)[:1]
            for q in parts:
                poly = []
                for ring in [q.exterior, *(h for h in q.interiors if Polygon(h).area > 1e-6)]:
                    pts = [(round((x - clo) / U) - ox, round((y - cla) / U) - oy) for x, y in ring.coords]
                    enc = [pts[0][0], pts[0][1]]
                    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
                        if (x1, y1) != (x0, y0):
                            enc += [x1 - x0, y1 - y0]
                    if len(enc) >= 8:  # at least 4 points once rounded
                        poly.append(enc)
                    elif not poly:
                        break
                if poly:
                    geo.append(poly)
            out.append(dict(row, k=k, geo=geo, la=round(ip.y, 5), lo=round(ip.x, 5), pts=pp))
    print(f"areas cut along school zone lines or city limits: {nsplit}; empty pieces left blank: {nempty}; areas now {len(out)}")
    return out


def main(blocks_shp, places_shp, zcta_shp, acs_dir, overture=None, unit="hex"):
    T = json.loads((ROOT / "tracts.json").read_text())
    TI = {t["g"]: i for i, t in enumerate(T)}
    fips = {t["g"][:5] for t in T}

    # 1. residents per hexagon, per block group and per tract
    pop = defaultdict(float)
    bg = defaultdict(lambda: defaultdict(float))
    tr = defaultdict(lambda: defaultdict(float))
    pts = defaultdict(list)  # (x, y, residents, block group) inside each hexagon, to share among its pieces
    bgshape = defaultdict(list)  # block group mode: the populated blocks of each block group
    bgall = defaultdict(list)  # and its empty ones
    r = shapefile.Reader(blocks_shp)
    f = [x[0] for x in r.fields[1:]]
    iS, iC, iG, iP = f.index("STATEFP20"), f.index("COUNTYFP20"), f.index("GEOID20"), f.index("POP20")
    big = 0.2 * 3 * SQ3 / 2 * S * S
    nb = 0
    for i, rec in enumerate(r.iterRecords()):
        if rec[iS] + rec[iC] not in fips:
            continue
        if not rec[iP]:
            if unit == "bg":
                bgall[rec[iG][:12]].append(make_valid(shape(r.shape(i).__geo_interface__)))
            continue
        nb += 1
        g, p = rec[iG], rec[iP]
        ll = make_valid(shape(r.shape(i).__geo_interface__))
        if unit == "bg":
            c = project(ll).representative_point()
            bgshape[g[:12]].append(ll)
            bgall[g[:12]].append(ll)
            pts[g[:12]].append((c.x, c.y, p, g[:12]))
            continue
        geom = project(ll)
        if geom.area < big:
            c = geom.representative_point()
            parts = [(hex_of(c.x, c.y), 1.0, c)]
        else:
            x0, y0, x1, y1 = geom.bounds
            parts = []
            for rr in range(math.floor((y0 - S) / (1.5 * S)), math.ceil((y1 + S) / (1.5 * S)) + 1):
                for qq in range(math.floor((x0 - S) / (S * SQ3) - rr / 2), math.ceil((x1 + S) / (S * SQ3) - rr / 2) + 1):
                    part = geom.intersection(hexagon(qq, rr))
                    if part.area > 0:
                        parts.append(((qq, rr), part.area, part.representative_point()))
            tot = sum(a for _, a, _ in parts) or 1
            parts = [(h, a / tot, c) for h, a, c in parts]
        for h, w, c in parts:
            pts[h].append((c.x, c.y, p * w, g[:12]))
            pop[h] += p * w
            bg[h][g[:12]] += p * w
            tr[h][g[:11]] += p * w
    if unit == "bg":
        def bg_shape(g):
            # populated blocks, with gaps under about 30 m closed, kept inside the block group;
            # empty patches under about 1 ha inside it are filled
            whole = shapely.union_all(bgall[g])
            pop_ = shapely.union_all(bgshape[g]).buffer(0.0003, join_style="mitre").buffer(-0.0003, join_style="mitre")
            out = pop_.intersection(whole)
            polys = [Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 1e-6]) for p in _polys(out)]
            return shapely.union_all([p for p in polys if p.area > 0])
        start = [{"q": 0, "r": 0, "id": g, "pts": pts[g], "shape": bg_shape(g)}
                 for g in sorted(bgshape) if sum(x[2] for x in pts[g]) >= MIN_POP]
        print(f"blocks with residents: {nb}; block groups with {MIN_POP}+ residents: {len(start)}")
    else:
        H = sorted(h for h, v in pop.items() if v >= MIN_POP)
        print(f"blocks with residents: {nb}; hexagons with {MIN_POP}+ residents: {len(H)} of {len(pop)}")
        start = [{"q": q, "r": rr, "pts": pts[q, rr]} for q, rr in H]

    # 2. cut hexagons along school zone lines and city limits; residents go to the piece they live in
    rows = split_pieces(start, places_shp)

    # 2b. Census values: block group where reliable, else tract, weighted by each piece's residents
    BG = block_group_values(acs_dir)
    keep = []
    for row in rows:
        bgw, trw = defaultdict(float), defaultdict(float)
        for _, _, p, g in row.pop("pts"):
            bgw[g] += p
            trw[g[:11]] += p
        if row["la"] is None:
            x, y = center(row["q"], row["r"])
            row["lo"], row["la"] = (round(v, 5) for v in to_ll(x, y))
        tg = max(((g, w) for g, w in trw.items() if g in TI), key=lambda kv: kv[1], default=(None, 0))[0]
        if tg is None:  # only residents of tracts outside the map
            continue
        row["p"], row["ti"] = round(sum(bgw.values())), TI[tg]
        src = set()
        for k in ("inc", "hv", "pov", "ba", "own"):
            num = den = 0.0
            for g, w in bgw.items():
                v = BG.get(g, {}).get(k)
                if v is not None:
                    src.add(0)
                else:
                    t = T[TI[g[:11]]] if g[:11] in TI else None
                    v = t.get(k) if t else None
                    if v is not None:
                        src.add(2)
                if v is not None:
                    num += v * w
                    den += w
            row[k] = round(num / den, 1) if den else None
        row["cs"] = 0 if src == {0} else 2 if src == {2} else 1
        keep.append(row)
    rows = keep

    # 3. school zones at each piece's inside point
    zones, ztab = {}, {}
    for k, fn in (("e", "es.json"), ("m", "ms.json"), ("h", "hs.json")):
        Z = json.loads((ROOT / fn).read_text())
        rings, owner = [], []
        for zi, z in enumerate(Z):
            for ring in z["geo"]:
                if len(ring) >= 4:
                    rings.append(make_valid(Polygon(ring)))
                    owner.append(zi)
        zones[k] = (Z, STRtree(rings), rings, owner)
        ztab[k] = {}
    fallback = 0
    for row in rows:
        p = Point(row["lo"], row["la"])
        z = {}
        for k, (Z, tree, rings, owner) in zones.items():
            hits = defaultdict(int)
            for i in tree.query(p):
                if rings[i].contains(p):
                    hits[owner[i]] += 1
            inside = [zi for zi, n in hits.items() if n % 2 == 1]  # even-odd: holes cancel
            if not inside:  # in a gap between zone maps: the nearest zone, if within about 1.5 km
                j = tree.nearest(p)
                if rings[j].distance(p) < 0.015:
                    inside = [owner[j]]
            if inside:
                z[k] = [[Z[zi]["n"], Z[zi]["s"], round(100 / len(inside))] for zi in inside]
        t = T[row["ti"]]
        for k in "emh":
            if k not in z and t.get("z", {}).get(k):
                z[k] = t["z"][k]
                fallback += 1
        row["sch"] = zoned_score(z)
        for k in "emh":
            ids = []
            for n, s, w in z.get(k, []):
                key = (n, s)
                if key not in ztab[k]:
                    ztab[k][key] = len(ztab[k])
                ids.append([ztab[k][key], w])
            row["z" + k] = ids
    print("school levels taken from the tract (center outside every zone):", fallback)

    # 4. city at the center: crime agency, property tax, place name
    r = shapefile.Reader(places_shp)
    PL = [(rec["NAME"], make_valid(shape(sh.__geo_interface__))) for sh, rec in zip(r.shapes(), r.records()) if rec["LSAD"] != "57"]
    ptree = STRtree([g for _, g in PL])
    agtab, tjtab = {}, {}
    for row in rows:
        p = Point(row["lo"], row["la"])
        city = next((PL[i][0] for i in ptree.query(p) if PL[i][1].contains(p)), None)
        t = T[row["ti"]]
        cs = t.get("cs") or []
        pick = None
        if city:
            pick = next((x for x in cs if x[0].startswith(city + " ")), None)
        if pick is None:
            pick = next((x for x in cs if not any(x[0].startswith(n + " ") for n, _ in PL)), None)
        if pick is None and cs:
            pick = max(cs, key=lambda x: x[3])
        if pick:
            key = (pick[0], pick[1], pick[2])
            agtab.setdefault(key, len(agtab))
            row["ag"], row["cr"] = agtab[key], pick[2]
        else:
            row["ag"], row["cr"] = None, t.get("cr")
        cs_, ci = add_tax.mills(t["c"], city)
        row["tx"] = [round(cs_, 2), round(ci, 2)]
        j = city or f"Unincorporated {t['c']}"
        tjtab.setdefault(j, len(tjtab))
        row["tj"] = tjtab[j]
        pl = t.get("pl") or ""
        row["pl"] = city or (pl if pl.startswith("Uninc.") else f"Uninc. {t['c']}")

    # 5. ZIP code at the center
    r = shapefile.Reader(zcta_shp)
    x0, y0, x1, y1 = add_amenities.BOX
    ZC = []
    for sh, rec in zip(r.shapes(), r.records()):
        bx = sh.bbox
        if bx[2] < x0 or bx[0] > x1 or bx[3] < y0 or bx[1] > y1:
            continue
        ZC.append((rec["ZCTA5CE20"], make_valid(shape(sh.__geo_interface__))))
    ztree = STRtree([g for _, g in ZC])
    for row in rows:
        p = Point(row["lo"], row["la"])
        hit = next((ZC[i][0] for i in ztree.query(p) if ZC[i][1].contains(p)), None)
        row["zp"] = hit or ZC[ztree.nearest(p)][0]

    # 6. drive minutes to everyday places
    add_amenities.amenities(rows, overture)

    # 7. write column arrays (geometry is rebuilt in the browser from q, r and the grid)
    for row in rows:
        if row["geo"] is None:
            row["la"] = row["lo"] = None  # the page finds a whole hexagon's center from q and r
        else:  # a piece's inside point, in steps of U from the hexagon's center
            clo, cla = to_ll(*center(row["q"], row["r"]))
            row["la"], row["lo"] = round((row["la"] - cla) / U), round((row["lo"] - clo) / U)
        for k in ("inc", "hv"):  # in hundreds of dollars
            row[k] = None if row[k] is None else round(row[k] / 100)
    keys = (["id"] if unit == "bg" else []) + ["q", "r", "k", "geo", "la", "lo", "p", "ti", "inc", "hv", "pov", "ba", "own", "cs", "sch", "ze", "zm", "zh", "ag", "cr", "tx", "tj", "cv", "zp", "pl"]
    cols = {k: [row[k] for row in rows] for k in keys}
    cols["am"] = [[None if row["am"][k] is None else round(row["am"][k]) for k in "gpuhm"] for row in rows]
    out = {
        "grid": {"lat0": LAT0, "lon0": LON0, "mx": MX, "my": MY, "s": S, "u": U},
        "tracts": [t["g"] for t in T],
        "zones": {k: [list(key) for key, _ in sorted(v.items(), key=lambda kv: kv[1])] for k, v in ztab.items()},
        "agencies": [list(key) for key, _ in sorted(agtab.items(), key=lambda kv: kv[1])],
        "juris": [k for k, _ in sorted(tjtab.items(), key=lambda kv: kv[1])],
        "cols": cols,
    }
    (ROOT / ("bg.json" if unit == "bg" else "hex.json")).write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    print(f"hexagons: {len(rows)}; census from block groups only {sum(r['cs'] == 0 for r in rows)}, "
          f"mixed {sum(r['cs'] == 1 for r in rows)}, tract only {sum(r['cs'] == 2 for r in rows)}")


if __name__ == "__main__":
    a = sys.argv[1:]
    if a and a[0] == "--bg":
        main(*a[1:], unit="bg")
    else:
        main(*a)
