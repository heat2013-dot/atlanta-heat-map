"""Give each tract a place name people recognize.

Rewrites tracts.json in place, adding
  pl  e.g. "Decatur", "Smyrna (part)", "Redan area", "Unincorporated Gwinnett"
  nm  a name for the area within that place, e.g. "Virginia-Highland" or
      "Summit Hill ES area 2", so "pl · nm" tells areas apart

Inside the city of Atlanta, nm is the official City of Atlanta neighborhood
(Department of City Planning) covering most of the tract, or two names joined
with "/" when a second covers at least 30%. Elsewhere it is the elementary
school zone covering most of the tract. Where two tracts in the same place
would still share a name, they are numbered north to south.

From Census TIGER/Line 2025 places for Georgia: incorporated cities and towns,
plus Census-designated places (named unincorporated communities). The city that
covers at least half the tract's land wins; a city covering 20-50% is marked
"(part)"; otherwise a Census-designated place covering half the tract is used
("... area"), else "Unincorporated <county>, near <nearest city>".

Usage: python3 scripts/update_places.py   (needs: pip install shapely pyshp)
"""
import io, json, re, tempfile, urllib.request, zipfile
from collections import defaultdict
from pathlib import Path

import shapefile  # pyshp
from shapely.geometry import shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parent.parent
TIGER = "https://www2.census.gov/geo/tiger/TIGER2025/PLACE/tl_2025_13_place.zip"
ATL_NBHD = ("https://gis.atlantaga.gov/dpcd/rest/services/AdministrativeArea/GeopoliticalArea/"
            "FeatureServer/1/query?where=1%3D1&outFields=NAME&outSR=4326&f=geojson")


def es_label(name):
    n = re.sub(r"^The ", "", name)
    n = re.sub(r" (Elementary|Primary)\b.*$| Elem\.?$", "", n)
    n = re.sub(r" \(Charter\)$", "", n)
    return f"{n} ES area"


def main():
    tracts = json.loads((ROOT / "tracts.json").read_text())
    req = urllib.request.Request(TIGER, headers={"User-Agent": "atlanta-heat-map-build"})
    with tempfile.TemporaryDirectory() as d:
        zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(req, timeout=600).read())).extractall(d)
        sf = shapefile.Reader(str(next(Path(d).glob("*.shp"))))
        fields = [f[0] for f in sf.fields[1:]]
        places = []
        for rec, shp in zip(sf.records(), sf.shapes()):
            r = dict(zip(fields, rec))
            places.append((r["NAME"], r["CLASSFP"].startswith("C"), shape(shp.__geo_interface__).buffer(0)))
    tree = STRtree([p[2] for p in places])
    for t in tracts:
        geom = unary_union([shape({"type": "Polygon", "coordinates": p}) for p in t["geo"]]).buffer(0)
        total = geom.area or 1
        best = {True: (0, None), False: (0, None)}
        for i in tree.query(geom):
            name, inc, g = places[i]
            share = g.intersection(geom).area / total
            if share > best[inc][0]:
                best[inc] = (share, name)
        (cs, cn), (ds, dn) = best[True], best[False]
        if cs >= 0.5:
            t["pl"] = cn
        elif cs >= 0.2:
            t["pl"] = f"{cn} (part)"
        elif ds >= 0.5:
            t["pl"] = f"{dn} area"
        else:
            # nearest city within about 5 miles, measured from the tract's middle
            c = geom.representative_point()
            near = min(((places[i][2].distance(c), places[i][0]) for i in tree.query(c.buffer(0.08))
                        if places[i][1]), default=(1, None))
            t["pl"] = f"Unincorporated {t['c']}" + (f", near {near[1]}" if near[0] < 0.08 else "")
    # names within each place
    req = urllib.request.Request(ATL_NBHD, headers={"User-Agent": "atlanta-heat-map-build"})
    nb = [(f["properties"]["NAME"], shape(f["geometry"]).buffer(0))
          for f in json.loads(urllib.request.urlopen(req, timeout=600).read())["features"] if f["geometry"]]
    ntree = STRtree([g for _, g in nb])
    for t in tracts:
        if t["pl"] == "Atlanta":
            geom = unary_union([shape({"type": "Polygon", "coordinates": p}) for p in t["geo"]]).buffer(0)
            sh = sorted(((nb[i][1].intersection(geom).area / (geom.area or 1), nb[i][0]) for i in ntree.query(geom)), reverse=True)
            t["nm"] = sh[0][1] + (f" / {sh[1][1]}" if len(sh) > 1 and sh[1][0] >= 0.3 else "") if sh else None
        else:
            e = (t.get("z") or {}).get("e") or []
            t["nm"] = es_label(max(e, key=lambda x: x[2])[0]) if e else None
    groups = defaultdict(list)
    for t in tracts:
        if t["nm"]:
            groups[(t["pl"], t["nm"])].append(t)
    for g in groups.values():
        if len(g) > 1:
            for i, t in enumerate(sorted(g, key=lambda t: -t["la"]), 1):
                t["nm"] += f" {i}"
    (ROOT / "tracts.json").write_text(json.dumps(tracts, separators=(",", ":"), ensure_ascii=False))
    from collections import Counter
    print(Counter(t["pl"] for t in tracts).most_common(10))
    labels = Counter((t["pl"], t["nm"]) for t in tracts)
    print("unique labels:", sum(1 for v in labels.values() if v == 1), "of", len(tracts))
    for t in tracts[::90]:
        print(" ", t["pl"], "·", t["nm"])


if __name__ == "__main__":
    main()
