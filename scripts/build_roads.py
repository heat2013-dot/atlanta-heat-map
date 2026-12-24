"""Build roads.bin.gz, the road network the page uses for drive-time estimates.

Source: Overture Maps transportation segments (OpenStreetMap roads), read straight from
Overture's public S3 bucket for a box around the 15 counties. Driveways, parking aisles,
paths and tracks are left out. Dead-end residential streets are pruned and chains of road between
intersections are merged into one edge, so the file holds only intersections and the travel time between them.

Each edge gets an off-peak travel time from its length and an effective speed: the posted
limit where OpenStreetMap has one, else a typical limit for the road type, reduced for
signals and turns on surface streets (see SPEED). The page applies rush-hour slowdowns
from the Atlanta Regional Commission's corridor congestion data (see RUSH below).

roads.bin.gz is gzip; inside (little-endian):
  uint32 node count N, uint32 edge count E
  N x int32 lon*1e5, N x int32 lat*1e5
  E x uint32 from, E x uint32 to, E x uint16 off-peak seconds, E x uint16 rush-hour seconds (capped),
  E x uint8 road type,
  E x uint8 direction (0 both ways, 1 from->to only)

Usage: python3 scripts/build_roads.py [segments.parquet]   (needs: pip install pyarrow shapely)
Without an argument it downloads the segments (about 230 MB) first.
"""
import json, math, struct, sys
from collections import defaultdict
from pathlib import Path

import pyarrow.compute as pc
import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parent.parent
RELEASE = "2026-12-16.0"
BOX = (-85.25, 33.15, -83.6, 34.5)  # the 15 counties plus a margin
TYPES = ["motorway", "motorway_link", "trunk", "trunk_link", "primary", "secondary",
         "tertiary", "unclassified", "residential"]
# typical speed limit (mph) when OSM has none, and the share of it a car averages off-peak
SPEED = {"motorway": (65, 0.95), "motorway_link": (40, 0.8), "trunk": (55, 0.85),
         "trunk_link": (35, 0.8), "primary": (45, 0.75), "secondary": (40, 0.75),
         "tertiary": (35, 0.8), "unclassified": (30, 0.8), "residential": (25, 0.8)}
# Rush hour. The Atlanta Regional Commission measured the peak-period Travel Time Index (rush-hour
# travel time / free-flow travel time, from INRIX speed data) for 362 corridors: interstates,
# expressways and main roads (dataset "Corridors_05292024", CC BY 4.0). A road on one of those
# corridors gets that corridor's index. Other roads get ARC's median index for their road type at
# their distance from downtown (5, 15, 25, 35+ miles; interpolated between). Local streets, which
# ARC does not cover, get an assumed small slowdown.
ARC_URL = ("https://services1.arcgis.com/Ug5xGQbHsD8zuZzM/arcgis/rest/services/Corridors_05292024/"
           "FeatureServer/0/query?where=1%3D1&outFields=Corridor,TTI,FACTYPE&outSR=4326&f=geojson")
DOWNTOWN = (-84.388, 33.749)
RUSH = {  # median ARC index by distance band 5 / 15 / 25 / 35+ miles
    "motorway": (1.44, 1.54, 1.39, 1.27),        # Interstate Freeway
    "trunk": (1.40, 1.40, 1.25, 1.25),           # Expressway / Parkway (few corridors)
    "primary": (1.64, 1.60, 1.58, 1.48),         # Principal arterial
    "secondary": (1.68, 1.54, 1.54, 1.40),       # Minor arterial
    "tertiary": (1.50, 1.45, 1.35, 1.30),        # Collector (few corridors; smoothed)
    "unclassified": (1.10, 1.08, 1.05, 1.05),    # assumed
    "residential": (1.10, 1.08, 1.05, 1.05),     # assumed
}
RUSH["motorway_link"], RUSH["trunk_link"] = RUSH["motorway"], RUSH["trunk"]
MATCH = {  # which ARC facility types a road type may take a corridor index from
    "motorway": {"Interstate Freeway", "Expressway"},
    "trunk": {"Expressway", "Parkway", "Principal arterial", "Interstate Freeway"},
    "primary": {"Principal arterial", "Minor arterial", "Parkway", "Expressway"},
    "secondary": {"Principal arterial", "Minor arterial", "Collector", "Parkway"},
    "tertiary": {"Minor arterial", "Collector"},
}


def local(lon, lat):  # metres east / north of downtown
    return ((lon - DOWNTOWN[0]) * 111320 * math.cos(math.radians(33.75)), (lat - DOWNTOWN[1]) * 111320)


def band_factor(ty, lon, lat):
    d = math.hypot(*local(lon, lat)) / 1609.34
    v = RUSH[ty]
    if d <= 5:
        return v[0]
    if d >= 35:
        return v[3]
    i = int((d - 5) // 10)
    u = (d - 5 - 10 * i) / 10
    return v[i] + u * (v[i + 1] - v[i])


class Lines:
    """Reference lines (ARC corridors, HPMS sections) split into straight pieces, for finding
    the one a road edge runs along: within 35 m of the edge's middle and roughly parallel."""

    def __init__(self, items):  # items: (lon/lat coordinate lists, info)
        from shapely import STRtree
        from shapely.geometry import LineString
        self.segs, self.info = [], []
        for parts, info in items:
            for part in parts:
                pts = [local(*c[:2]) for c in part]
                for a, b in zip(pts, pts[1:]):
                    if a != b:
                        self.segs.append(LineString([a, b]))
                        self.info.append(info)
        self.tree = STRtree(self.segs)

    def along(self, p0, p1, ok):
        """Info of the nearest parallel line that ok(info) accepts, or None."""
        from shapely.geometry import Point
        a, b = local(*p0), local(*p1)
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        if L < 1:
            return None
        mid = Point((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        best = None
        for k in self.tree.query(mid, predicate="dwithin", distance=35):
            if not ok(self.info[k]):
                continue
            (x0, y0), (x1, y1) = self.segs[k].coords
            cos = abs((b[0] - a[0]) * (x1 - x0) + (b[1] - a[1]) * (y1 - y0)) / (L * math.hypot(x1 - x0, y1 - y0))
            if cos < 0.85:
                continue  # a crossing street, not this line
            d = self.segs[k].distance(mid)
            if best is None or d < best[0]:
                best = (d, self.info[k])
        return best and best[1]


def parts_of(g):
    return g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]


def arc_corridors():
    import urllib.request
    gj = json.load(urllib.request.urlopen(ARC_URL, timeout=120))
    items = [(parts_of(f["geometry"]), (f["properties"]["TTI"], f["properties"]["FACTYPE"]))
             for f in gj["features"] if f["geometry"] and f["properties"].get("TTI") is not None
             and 1.0 <= f["properties"]["TTI"] <= 2.5 and "HOV" not in (f["properties"].get("FACTYPE") or "")]
    # HOV / express lanes and a few corridors with missing or broken values are left out
    print("ARC corridors used:", len(items), "of", len(gj["features"]))
    return Lines(items)


# Posted speed limits where OpenStreetMap has none: the Highway Performance Monitoring System
# data Georgia DOT reports to the Federal Highway Administration (2018 public release; public
# domain). It has limits on interstates, highways and many arterial and collector sections.
HPMS_URL = "https://geo.dot.gov/server/rest/services/Hosted/Georgia_2018_PR/FeatureServer/0/query"
FSYS = {  # which HPMS functional systems a road type may take a limit from
    "motorway": {1, 2}, "trunk": {1, 2, 3}, "primary": {2, 3, 4}, "secondary": {3, 4, 5},
    "tertiary": {4, 5, 6}, "unclassified": {5, 6, 7}, "residential": {6, 7},
}


def hpms_limits():
    import urllib.parse, urllib.request
    x0, y0, x1, y1 = BOX
    box = json.dumps({"xmin": x0, "ymin": y0, "xmax": x1, "ymax": y1, "spatialReference": {"wkid": 4326}})
    feats, off = [], 0
    while True:
        q = dict(where="speed_limit>0", geometry=box, geometryType="esriGeometryEnvelope", inSR=4326,
                 spatialRel="esriSpatialRelIntersects", outFields="speed_limit,f_system", outSR=4326,
                 f="geojson", resultOffset=off, resultRecordCount=2000, orderByFields="objectid")
        page = json.load(urllib.request.urlopen(HPMS_URL + "?" + urllib.parse.urlencode(q), timeout=120))["features"]
        feats += page
        off += len(page)
        if len(page) < 2000:
            break
    print("HPMS sections with a speed limit:", len(feats))
    return Lines([(parts_of(f["geometry"]), (f["properties"]["speed_limit"], f["properties"]["f_system"]))
                  for f in feats if f["geometry"]])


CLASSES = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified",
           "residential", "living_street"}


def fetch():
    import pyarrow as pa, pyarrow.fs as fs
    from concurrent.futures import ThreadPoolExecutor
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
    base = f"overturemaps-us-west-2/release/{RELEASE}/theme=transportation/type=segment/"
    x0, y0, x1, y1 = BOX
    cols = ["id", "class", "subclass", "connectors", "access_restrictions", "speed_limits", "geometry", "bbox"]

    def mm(rg, name):
        for i in range(rg.num_columns):
            c = rg.column(i)
            if c.path_in_schema == name and c.statistics and c.statistics.has_min_max:
                return c.statistics.min, c.statistics.max

    def one(path):
        f = pq.ParquetFile(path, filesystem=s3)
        keep = []
        for i in range(f.metadata.num_row_groups):
            rg = f.metadata.row_group(i)
            a, b, c, d = (mm(rg, f"bbox.{k}") for k in ("xmin", "xmax", "ymin", "ymax"))
            if a and b and c and d and not (a[0] > x1 or b[1] < x0 or c[0] > y1 or d[1] < y0):
                keep.append(i)
        if not keep:
            return None
        t = f.read_row_groups(keep, columns=cols)
        bb = t.column("bbox")
        m = pc.and_(pc.and_(pc.less_equal(pc.struct_field(bb, "xmin"), x1), pc.greater_equal(pc.struct_field(bb, "xmax"), x0)),
                    pc.and_(pc.less_equal(pc.struct_field(bb, "ymin"), y1), pc.greater_equal(pc.struct_field(bb, "ymax"), y0)))
        t = t.filter(m)
        return t.filter(pc.is_in(t.column("class"), pa.array(sorted(CLASSES)))) if t.num_rows else None

    files = [i.path for i in s3.get_file_info(fs.FileSelector(base))]
    with ThreadPoolExecutor(6) as ex:
        return pa.concat_tables([t for t in ex.map(one, files) if t is not None])


def miles(a, b):
    (x1, y1), (x2, y2) = a, b
    k = math.cos(math.radians((y1 + y2) / 2))
    return math.hypot((x2 - x1) * k, y2 - y1) * 69.17


def one_way(restr):
    """1 if cars may only drive with the line's direction, -1 only against it, 0 both, None not at all."""
    fwd = back = True
    for r in restr or []:
        w = r.get("when") or {}
        modes = w.get("mode")
        if modes and not set(modes) & {"motor_vehicle", "vehicle", "car"}:
            continue
        if w.get("during") or w.get("using") or w.get("recognized") or w.get("vehicle"):
            continue  # conditional (times, permits, private, vehicle size): ignore
        if r["access_type"] == "denied":
            h = w.get("heading")
            if h == "backward":
                back = False
            elif h == "forward":
                fwd = False
            elif not h:
                return None
    return None if not (fwd or back) else 0 if fwd and back else 1 if fwd else -1


def merge(raw):
    """Merge chains through nodes that just join two edges of the same type and direction."""
    raw = [list(e) for e in raw]
    inc = defaultdict(list)
    for i, e in enumerate(raw):
        inc[e[0]].append(i)
        inc[e[1]].append(i)
    dead = set()
    for n, es in list(inc.items()):
        es = [i for i in es if i not in dead]
        if len(es) != 2:
            continue
        i, j = es
        e, f = raw[i], raw[j]
        if e[3] != f[3] or e[4] != f[4] or {e[0], e[1]} == {f[0], f[1]}:
            continue
        if e[4] == 1:  # one-way: must be ... -> n -> ...
            if e[1] == n and f[0] == n:
                new = [e[0], f[1]]
            elif f[1] == n and e[0] == n:
                new = [f[0], e[1]]
            else:
                continue
        else:
            new = [e[0] if e[1] == n else e[1], f[0] if f[1] == n else f[1]]
        if new[0] == new[1]:
            continue
        raw[i] = [new[0], new[1], e[2] + f[2], e[3], e[4], e[5] + f[5]]
        dead.add(j)
        for m in (f[0], f[1]):
            if m != n:
                inc[m] = [i if k == j else k for k in inc[m]]
        inc[n] = []
    edges = [e for k, e in enumerate(raw) if k not in dead]
    return edges


def prune(edges):
    """Drop dead-end residential streets (cul-de-sacs), repeatedly: they never shorten a trip,
    and the page reaches homes on them from the nearest through street."""
    small = {TYPES.index("residential"), TYPES.index("unclassified")}
    while True:
        deg = defaultdict(int)
        for e in edges:
            deg[e[0]] += 1
            deg[e[1]] += 1
        keep = [e for e in edges if not (e[3] in small and (deg[e[0]] == 1 or deg[e[1]] == 1))]
        if len(keep) == len(edges):
            return edges
        edges = keep


def main(src=None):
    from shapely import wkb
    t = pq.read_table(src) if src else fetch()
    if src:
        t = t.filter(pc.is_in(t.column("class"), __import__("pyarrow").array(sorted(CLASSES))))
    rows = t.select(["class", "subclass", "connectors", "access_restrictions", "speed_limits", "geometry"]).to_pylist()
    print("segments", len(rows))

    nid, coords = {}, []
    def node(cid, xy):
        if cid not in nid:
            nid[cid] = len(coords)
            coords.append(xy)
        return nid[cid]

    arc, hpms = arc_corridors(), hpms_limits()
    lim_src, agree = {}, []
    matched, miles_by = {}, {}
    pending, seen = [], {}
    for r in rows:
        ow = one_way(r["access_restrictions"])
        if ow is None:
            continue
        cls = "residential" if r["class"] == "living_street" else r["class"]
        ty = cls + "_link" if r["subclass"] == "link" and cls in ("motorway", "trunk") else cls
        line = list(wkb.loads(r["geometry"]).coords)
        lim = None
        for s in r["speed_limits"] or []:
            if s.get("max_speed") and not s.get("when") and not s.get("between"):
                v = s["max_speed"]
                lim = v["value"] * (1 if v["unit"] == "mph" else 0.6214)
        cum = [0.0]
        for i in range(1, len(line)):
            cum.append(cum[-1] + miles(line[i - 1], line[i]))
        total = cum[-1] or 1e-9
        conns = sorted(r["connectors"] or [], key=lambda c: c["at"])
        for c0, c1 in zip(conns, conns[1:]):
            d = (c1["at"] - c0["at"]) * total
            if d <= 0:
                continue
            def at(f):
                x = f * total
                for i in range(1, len(cum)):
                    if cum[i] >= x:
                        u = (x - cum[i - 1]) / ((cum[i] - cum[i - 1]) or 1)
                        return (line[i - 1][0] + u * (line[i][0] - line[i - 1][0]), line[i - 1][1] + u * (line[i][1] - line[i - 1][1]))
                return line[-1]
            a, b = node(c0["connector_id"], at(c0["at"])), node(c1["connector_id"], at(c1["at"]))
            if a == b:
                continue
            p0, p1 = coords[a], coords[b]
            h = hpms.along(p0, p1, lambda i: i[1] in FSYS.get(ty, ())) if ty in FSYS else None
            if lim and h:
                agree.append((lim, h[0]))
            src = "osm" if lim else "hpms" if h else "default"
            lim_src.setdefault(ty, {}).setdefault(src, 0)
            lim_src[ty][src] += d
            known = lim or (h and h[0]) or None
            mid = ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2)
            band = min(3, int(math.hypot(*local(*mid)) / 1609.34 // 10))
            if known:
                seen.setdefault((ty, band), []).append((known, d))
            c = arc.along(p0, p1, lambda i: i[1] in MATCH[ty]) if ty in MATCH else None
            f = c and c[0]
            if f:
                matched[ty] = matched.get(ty, 0) + d
            else:
                f = band_factor(ty, *mid)
            miles_by[ty] = miles_by.get(ty, 0) + d
            pending.append(([a, b] if ow != -1 else [b, a], d, ty, band, known, f, 0 if ow == 0 else 1))
    # a road with no posted limit in either source gets the typical (median by miles) posted limit
    # of its road type at its distance from downtown, or the fixed typical limit if few are known
    typical = {}
    for key, v in seen.items():
        if key[0].endswith("_link"):
            continue  # ramps tagged with a limit mostly carry the highway's; keep a fixed ramp speed
        if sum(d for _, d in v) >= 5:
            v.sort()
            half, run = sum(d for _, d in v) / 2, 0
            for lim_, d in v:
                run += d
                if run >= half:
                    typical[key] = lim_
                    break
    print("typical posted limit (mph) where none is known, by distance band 0-10/10-20/20-30/30+ mi:")
    for ty in TYPES:
        print(f"  {ty}: " + " / ".join(str(round(typical.get((ty, k), SPEED[ty][0]))) for k in range(4)))
    raw = []
    for (a, b), d, ty, band, known, f, dr in pending:
        mph = (known or typical.get((ty, band), SPEED[ty][0])) * SPEED[ty][1]
        sec = d * 3600 / mph
        raw.append([a, b, sec, TYPES.index(ty), dr, sec * f])
    print("nodes", len(coords), "edges", len(raw))
    print("speed limit source (share of miles): OpenStreetMap / HPMS / typical for the road type")
    for ty in TYPES:
        m = lim_src.get(ty, {})
        tot = sum(m.values()) or 1
        print(f"  {ty}: " + " / ".join(f"{100 * m.get(k, 0) / tot:.0f}%" for k in ("osm", "hpms", "default")))
    if agree:
        same = sum(1 for o, h in agree if abs(o - h) < 2.5)
        print(f"  where both have a limit, they agree on {100 * same / len(agree):.0f}% of {len(agree)} pieces")
    for ty in TYPES:
        if miles_by.get(ty):
            print(f"  {ty}: {miles_by[ty]:.0f} mi, {100 * matched.get(ty, 0) / miles_by[ty]:.0f}% on an ARC corridor")

    edges = merge(raw)
    edges = prune(edges)
    edges = merge(edges)
    # keep the largest connected piece (drops islands such as gated private roads)
    adj = defaultdict(list)
    for e in edges:
        adj[e[0]].append(e[1])
        adj[e[1]].append(e[0])
    seen, best = {}, []
    for s in adj:
        if s in seen:
            continue
        comp, stack = [s], [s]
        seen[s] = 1
        while stack:
            for m in adj[stack.pop()]:
                if m not in seen:
                    seen[m] = 1
                    comp.append(m)
                    stack.append(m)
        if len(comp) > len(best):
            best = comp
    keep = {n: i for i, n in enumerate(sorted(best))}
    edges = [e for e in edges if e[0] in keep and e[1] in keep]
    nodes = [coords[n] for n in sorted(best)]
    print("after merging:", len(nodes), "nodes,", len(edges), "edges")

    N, E = len(nodes), len(edges)
    out = bytearray(struct.pack("<II", N, E))
    out += struct.pack(f"<{N}i", *[round(x * 1e5) for x, _ in nodes])
    out += struct.pack(f"<{N}i", *[round(y * 1e5) for _, y in nodes])
    out += struct.pack(f"<{E}I", *[keep[e[0]] for e in edges])
    out += struct.pack(f"<{E}I", *[keep[e[1]] for e in edges])
    out += struct.pack(f"<{E}H", *[min(65535, max(1, round(e[2]))) for e in edges])
    out += struct.pack(f"<{E}H", *[min(65535, max(1, round(e[5]))) for e in edges])
    out += bytes(e[3] for e in edges)
    out += bytes(e[4] for e in edges)
    import gzip
    (ROOT / "roads.bin.gz").write_bytes(gzip.compress(bytes(out), 9, mtime=0))  # the page unzips it itself
    print("roads.bin.gz", round((ROOT / "roads.bin.gz").stat().st_size / 1e6, 2), "MB;", N, "nodes,", E, "edges")


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else None))
