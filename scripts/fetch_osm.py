cat > scripts/fetch_osm.py <<'EOF'
#!/usr/bin/env python3
import csv, json, sys, urllib.request, urllib.parse

OVERPASS = "https://overpass-api.de/api/interpreter"
KEEP = {"apartments", "school", "kindergarten", "dormitory",
        "retail", "commercial", "church", "public", "office"}

def main(csv_path):
    ids, attrs = [], {}
    with open(csv_path, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            b = (row.get("building") or "").strip()
            if b not in KEEP:
                continue
            otype = (row.get("osm_type") or "").strip()
            oid = (row.get("osm_id") or "").strip()
            if not oid:
                continue
            ids.append(f"{otype}/{oid}")
            attrs[(otype, oid)] = {
                "addr": f'{row.get("addr:street","")} {row.get("addr:housenumber","")}'.strip(),
                "levels": row.get("building:levels") or "",
                "year": row.get("building:year_built") or row.get("building:start_date") or "",
                "developer": row.get("developer") or "",
                "name": row.get("name") or row.get("building:name") or "",
                "building": b,
            }

    q = f"""
    [out:json][timeout:120];
    (
      {"".join(f"way({i.split('/')[1]});" for i in ids if i.startswith('way/'))}
      {"".join(f"relation({i.split('/')[1]});" for i in ids if i.startswith('relation/'))}
    );
    out geom;
    """
    data = urllib.parse.urlencode({"data": q}).encode()
    req = urllib.request.Request(OVERPASS, data=data,
                                 headers={"User-Agent": "shushary-karta/1.0"})
    with urllib.request.urlopen(req, timeout=180) as resp:
        osm = json.loads(resp.read().decode())

    features = []
    for el in osm.get("elements", []):
        otype = "way" if el["type"] == "way" else "relation"
        oid = str(el["id"])
        a = attrs.get((otype, oid), {})
        if el["type"] == "way":
            coords = [[p["lon"], p["lat"]] for p in el.get("geometry", [])]
            if coords and coords[0] != coords[-1]:
                coords.append(coords[0])
            geom = {"type": "Polygon", "coordinates": [coords]}
        else:
            rings = []
            for m in el.get("members", []):
                if m["type"] == "way" and "geometry" in m:
                    rings.append([[p["lon"], p["lat"]] for p in m["geometry"]])
            if not rings:
                continue
            geom = {"type": "MultiPolygon", "coordinates": [[r] for r in rings]}
        features.append({
            "type": "Feature",
            "properties": {**a, "osm_id": oid, "osm_type": otype},
            "geometry": geom
        })

    out = {"type": "FeatureCollection", "features": features}
    with open("data/buildings.geojson", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    print(f"Готово: {len(features)} контуров → data/buildings.geojson")

if __name__ == "__main__":
    main(sys.argv[1])
EOF
chmod +x scripts/fetch_osm.py
