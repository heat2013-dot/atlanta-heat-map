"""Add drive times to everyday places to tracts.json: the Conveniences factor.

For each tract, the off-peak drive time (minutes) from its center to the nearest:
  g  full-service grocery store (supermarket chains and large international markets)
  p  park
  h  hospital (Medicare-certified general, critical-access and children's hospitals)
  u  urgent care clinic
  m  MARTA rail station
Stored as t["am"] = {"g": .., "p": .., "h": .., "u": .., "m": ..}, and t["cv"], the Conveniences
measure: the average of grocery, park, and the nearer of hospital and urgent care.

Sources
  Overture Maps places (grocery stores, urgent care, parks), release RELEASE, CDLA-Permissive 2.0 /
    ODbL / Apache: read straight from Overture's public S3 bucket
  Hospitals: CMS Provider of Services file as published by the Atlanta Regional Commission
    ("Georgia Health Care Facilities", CC BY 4.0)
  MARTA rail stations: Atlanta Regional Commission ("MARTA Rail Stations")
Drive times use roads.bin.gz (scripts/build_roads.py), off-peak, with the same 15 mph allowance
the page uses to reach the nearest road.

Usage: pip install pyarrow shapely && python3 scripts/add_amenities.py [places.parquet]
"""
import gzip, heapq, json, math, re, struct, sys, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RELEASE = "2026-12-16.0"
BOX = (-85.25, 33.15, -83.6, 34.5)
ARC = "https://services1.arcgis.com/Ug5xGQbHsD8zuZzM/arcgis/rest/services/"
ACCESS_MPS = 6.7  # 15 mph from a point to the nearest road, as on the page

GROCERY_CATS = {"grocery_store", "supermarket", "wholesale_grocer", "organic_grocery_store",
                "international_grocery_store", "asian_grocery_store", "mexican_grocery_store"}
GROCERY = re.compile(
    r"publix|kroger|ingles|food depot|\baldi\b|lidl|whole foods|sprouts|trader joe|fresh market|"
    r"harris teeter|food lion|piggly wiggly|save ?a ?lot|wayfield|costco|bj'?s wholesale|sam'?s club|"
    r"walmart (supercenter|neighborhood)|^walmart$|h ?mart|super h|patel brothers|farmers market|"
    r"\bsupermarket\b|supermercado|\biga\b|food city|shoprite|sedano|aldi|assi|hong kong|99 ranch|"
    r"buford highway farmers|dekalb farmers", re.I)
NOT_GROCERY = re.compile(r"pickup|coffee|pharmacy|gas|fuel|liquor|vape|cbd|bakery only", re.I)
PARK_CATS = {"park", "state_park", "national_park", "dog_park", "playground"}
URGENT_CATS = {"urgent_care_clinic", "emergency_or_urgent_care_facility"}
URGENT = re.compile(r"urgent|minuteclinic|immediate|express care|walk-?in|emergency|ambulatory|"
                    r"american family care|piedmont urgentcare|wellstar urgent|carenow|patient first", re.I)
NOT_URGENT = re.compile(r"\bdds\b|dental|dentist|vet|animal|pet\b|mobile|virtual|telehealth|plumb|"
                        r"towing|roadside|hvac|lock", re.I)


def overture_places():
    import pyarrow as pa, pyarrow.compute as pc, pyarrow.fs as fs, pyarrow.parquet as pq
    from concurrent.futures import ThreadPoolExecutor
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
    base = f"overturemaps-us-west-2/release/{RELEASE}/theme=places/type=place/"
    x0, y0, x1, y1 = BOX
    cols = ["geometry", "confidence", "names", "taxonomy", "operating_status", "brand", "bbox"]

    def mm(rg, name):
        for i in range(rg.num_columns):
            c = rg.column(i)
            if c.path_in_schema == name and c.statistics and c.statistics.has_min_max:
                return c.statistics.min, c.statistics.max

    def one(path):
        f = pq.ParquetFile(path, filesystem=s3)
        keep = [i for i in range(f.metadata.num_row_groups)
                if all(mm(f.metadata.row_group(i), "bbox." + k) for k in ("xmin", "xmax", "ymin", "ymax"))
                and not (mm(f.metadata.row_group(i), "bbox.xmin")[0] > x1 or mm(f.metadata.row_group(i), "bbox.xmax")[1] < x0
                         or mm(f.metadata.row_group(i), "bbox.ymin")[0] > y1 or mm(f.metadata.row_group(i), "bbox.ymax")[1] < y0)]
        if not keep:
            return None
        t = f.read_row_groups(keep, columns=cols)
        b = t.column("bbox")
        m = pc.and_(pc.and_(pc.less_equal(pc.struct_field(b, "xmin"), x1), pc.greater_equal(pc.struct_field(b, "xmax"), x0)),
                    pc.and_(pc.less_equal(pc.struct_field(b, "ymin"), y1), pc.greater_equal(pc.struct_field(b, "ymax"), y0)))
        t = t.filter(m)
        return t if t.num_rows else None

    files = [i.path for i in s3.get_file_info(fs.FileSelector(base))]
    with ThreadPoolExecutor(6) as ex:
        return pa.concat_tables([t for t in ex.map(one, files) if t is not None])


def classify(table):
    from shapely import wkb
    out = {"g": [], "p": [], "u": []}
    for r in table.to_pylist():
        if r["operating_status"] in ("permanently_closed", "temporarily_closed"):
            continue
        cat = (r["taxonomy"] or {}).get("primary")
        name = (r["names"] or {}).get("primary") or ""
        brand = ((r["brand"] or {}).get("names") or {}).get("primary") if r["brand"] else None
        conf = r["confidence"] or 0
        label = brand or name
        if cat in GROCERY_CATS and conf >= 0.5 and GROCERY.search(label) and not NOT_GROCERY.search(name):
            k = "g"
        elif cat in PARK_CATS and conf >= 0.7 and name:
            k = "p"
        elif cat in URGENT_CATS and conf >= 0.6 and URGENT.search(name) and not NOT_URGENT.search(name):
            k = "u"
        else:
            continue
        pt = wkb.loads(r["geometry"]).representative_point()
        out[k].append((pt.x, pt.y, name))
    return out


def arc_points(service, where, xf, yf, name):
    q = dict(where=where, outFields="*", returnGeometry="true", outSR=4326, f="json")
    feats = json.load(urllib.request.urlopen(ARC + service + "/FeatureServer/0/query?" + urllib.parse.urlencode(q), timeout=120))["features"]
    pts = []
    for f in feats:
        a, g = f["attributes"], f.get("geometry") or {}
        x, y = (a.get(xf), a.get(yf)) if xf else (g.get("x"), g.get("y"))
        if x and y and BOX[0] <= x <= BOX[2] and BOX[1] <= y <= BOX[3]:
            pts.append((x, y, a.get(name)))
    return pts


def dedupe(pts, metres=150):
    keep, seen = [], set()
    for x, y, n in pts:
        key = (round(x * 111320 * 0.83 / metres), round(y * 111320 / metres))
        if key not in seen:
            seen.add(key)
            keep.append((x, y, n))
    return keep


def load_roads():
    b = gzip.decompress((ROOT / "roads.bin.gz").read_bytes())
    N, E = struct.unpack_from("<II", b, 0)
    o = 8
    lon = struct.unpack_from(f"<{N}i", b, o); o += 4 * N
    lat = struct.unpack_from(f"<{N}i", b, o); o += 4 * N
    fr = struct.unpack_from(f"<{E}I", b, o); o += 4 * E
    to = struct.unpack_from(f"<{E}I", b, o); o += 4 * E
    sec = struct.unpack_from(f"<{E}H", b, o); o += 4 * E  # off-peak, then rush (skipped)
    o += E
    dr = b[o:o + E]
    # reversed graph: time from a node TO the nearest place = search outward from the places
    # along edges driven backwards
    radj = [[] for _ in range(N)]
    for i in range(E):
        radj[to[i]].append((fr[i], sec[i]))
        if not dr[i]:
            radj[fr[i]].append((to[i], sec[i]))
    return [x / 1e5 for x in lon], [y / 1e5 for y in lat], radj


class Snap:
    """Nearest road nodes to a point, via a coarse grid."""

    def __init__(self, lon, lat):
        self.lon, self.lat, self.cells = lon, lat, {}
        for i, (x, y) in enumerate(zip(lon, lat)):
            self.cells.setdefault((int(x / .01), int(y / .01)), []).append(i)

    def near(self, x, y, k=6):
        cx, cy, found, r = int(x / .01), int(y / .01), [], 0
        while len(found) < k and r < 30:
            for i in range(cx - r, cx + r + 1):
                for j in range(cy - r, cy + r + 1):
                    if max(abs(i - cx), abs(j - cy)) == r:
                        found += self.cells.get((i, j), [])
            r += 1
        c = math.cos(math.radians(y))
        d = sorted((math.hypot((self.lon[n] - x) * c, self.lat[n] - y) * 111320, n) for n in found)
        return d[:k]


def nearest_minutes(pts, snap, radj):
    D = [math.inf] * len(radj)
    h = []
    for x, y, _ in pts:
        for d, n in snap.near(x, y, 3):
            t = d / ACCESS_MPS
            if t < D[n]:
                D[n] = t
                heapq.heappush(h, (t, n))
    while h:
        d, u = heapq.heappop(h)
        if d > D[u] or d > 7200:
            continue
        for v, w in radj[u]:
            nd = d + w
            if nd < D[v]:
                D[v] = nd
                heapq.heappush(h, (nd, v))
    return D


def amenities(rows, src=None):
    """Set am and cv on each row (anything with la and lo): tracts here, hexagons in build_hex.py."""
    import pyarrow.parquet as pq
    table = pq.read_table(src) if src else overture_places()
    P = classify(table)
    P["h"] = arc_points("Health_Care_Facilities", "Site_Category='Hospital' AND Type IN ('Short - Term','Critical Access Hospitals','Childrens')",
                        "Longitude", "Latitude", "Site_Name")
    P["m"] = arc_points("MARTA_Rail_Stations", "1=1", None, None, "STATION")
    for k in P:
        P[k] = dedupe(P[k])
    print({k: len(v) for k, v in P.items()})

    lon, lat, radj = load_roads()
    snap = Snap(lon, lat)
    D = {k: nearest_minutes(v, snap, radj) for k, v in P.items()}
    for t in rows:
        am = {}
        for k in P:
            best = math.inf
            for many in (20, 200):  # a few areas sit on roads that only lead out one way; look wider
                best = min((dd / ACCESS_MPS + D[k][n] for dd, n in snap.near(t["lo"], t["la"], many)), default=math.inf)
                if best < math.inf:
                    break
            am[k] = round(best / 60, 1) if best <= 7200 else None
        t["am"] = am
        med = [v for v in (am["h"], am["u"]) if v is not None]
        parts = [am["g"], am["p"], min(med) if med else None]
        t["cv"] = round(sum(parts) / 3, 1) if all(v is not None for v in parts) else None
    import statistics as st
    for k in list(P) + ["cv"]:
        vals = [t["am"][k] if k != "cv" else t["cv"] for t in rows]
        vals = [v for v in vals if v is not None]
        print(k, "median", st.median(vals), "90th pct", sorted(vals)[int(.9 * len(vals))], "max", max(vals), "missing", len(rows) - len(vals))


def main(src=None):
    tp = ROOT / "tracts.json"
    T = json.loads(tp.read_text())
    amenities(T if isinstance(T, list) else T["tracts"], src)
    tp.write_text(json.dumps(T, separators=(",", ":")))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)
