#!/usr/bin/env python3
"""
Preprocess raw Overpass OpenStreetMap JSON for Surabaya (Tugu Pahlawan -> Jl. Tunjungan)
into a compact local-meter JSON file for Kota Kenzo.
Origin (0, 0) = Tugu Pahlawan (-7.2458594, 112.7378213).
+X = East, +Z = South, -Z = North.
Map data: (c) OpenStreetMap contributors (ODbL).
"""
import json, math, os, hashlib

RAW_PATH = "/tmp/surabaya_osm_raw.json"
OUT_PATH = "/workspace/kota-kenzo/public/data/surabaya-map.json"

LAT0, LON0 = -7.2458594, 112.7378213
M_LAT = 110540.0
M_LON = 111320.0 * math.cos(math.radians(LAT0))

# Playable bounds in local meters (1.5 km x 2.0 km)
MIN_X, MAX_X = -620.0, 880.0
MIN_Z, MAX_Z = -220.0, 1800.0

def to_xz(lat, lon):
    return (round((lon - LON0) * M_LON, 1), round(-(lat - LAT0) * M_LAT, 1))

def in_bounds(x, z, pad=60.0):
    return (MIN_X - pad) <= x <= (MAX_X + pad) and (MIN_Z - pad) <= z <= (MAX_Z + pad)

def poly_area(pts):
    a = 0.0
    n = len(pts)
    for i in range(n):
        x1, z1 = pts[i]
        x2, z2 = pts[(i + 1) % n]
        a += x1 * z2 - x2 * z1
    return 0.5 * a

def simplify_ring(pts, min_dist=0.8):
    if len(pts) < 3:
        return []
    if pts[0] == pts[-1]:
        pts = pts[:-1]
    out = [pts[0]]
    for p in pts[1:]:
        if math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) >= min_dist:
            out.append(p)
    if len(out) >= 3 and math.hypot(out[0][0] - out[-1][0], out[0][1] - out[-1][1]) < min_dist:
        out.pop()
    return out

def det_hash(val):
    return int(hashlib.md5(str(val).encode()).hexdigest()[:8], 16)

def road_width(hw, tags):
    defaults = {
        "motorway": 14.0,
        "trunk": 13.0,
        "primary": 11.5,
        "secondary": 9.5,
        "tertiary": 8.0,
        "unclassified": 6.5,
        "residential": 5.5,
        "living_street": 4.2,
        "service": 3.8,
        "pedestrian": 4.0,
    }
    base = defaults.get(hw, 5.5)
    lanes = None
    if "lanes" in tags:
        try:
            lanes = int(str(tags["lanes"]).split(";")[0].strip())
        except Exception:
            pass
    lane_w = min(18.0, lanes * 3.2) if (lanes and 1 <= lanes <= 6) else 0.0
    tag_w = 0.0
    if "width" in tags:
        try:
            w = float(str(tags["width"]).replace("m", "").strip().split()[0])
            if 3.0 <= w <= 24.0:
                tag_w = w
        except Exception:
            pass
    # Prevent bad OSM tags like lanes=4, width=4 from shrinking an arterial road
    min_floor = 10.5 if hw in ("motorway", "trunk", "primary") else (8.0 if hw == "secondary" else 3.6)
    return round(max(min_floor, tag_w, lane_w, base if not tag_w and not lane_w else 0.0), 1)

def road_tier(hw):
    if hw in ("motorway", "trunk", "primary"):
        return 0
    if hw in ("secondary", "tertiary"):
        return 1
    if hw in ("unclassified", "residential"):
        return 2
    return 3

def parse_building_height(tags, wid, area):
    if "height" in tags:
        try:
            h = float(str(tags["height"]).replace("m", "").strip().split()[0])
            if 2.5 <= h <= 140.0:
                return round(h, 1)
        except Exception:
            pass
    if "building:levels" in tags:
        try:
            lv = float(str(tags["building:levels"]).split(";")[0].strip())
            if 1 <= lv <= 40:
                return round(lv * 3.4 + 0.8, 1)
        except Exception:
            pass
    h = det_hash(wid)
    btype = tags.get("building", "yes")
    if btype in ("commercial", "retail", "office", "hotel"):
        floors = 3 + (h % 4)  # 3-6 floors
    elif btype in ("apartments",):
        floors = 4 + (h % 5)
    elif btype in ("house", "residential"):
        floors = 1 + (h % 2)
    elif area > 900:
        floors = 3 + (h % 4)
    elif area > 250:
        floors = 2 + (h % 3)
    else:
        # Typical Surabaya ruko / kampung houses: 2-3 floors
        floors = 2 + (h % 2)
    return round(floors * 3.3 + 0.6, 1)

def main():
    data = json.load(open(RAW_PATH))
    nodes = {e["id"]: (e["lat"], e["lon"]) for e in data["elements"] if e["type"] == "node"}
    ways = [e for e in data["elements"] if e["type"] == "way"]

    roads = []
    buildings = []
    parks = []
    waters = []

    for w in ways:
        t = w.get("tags", {})
        nids = w.get("nodes", [])
        if len(nids) < 2:
            continue
        raw_pts = [to_xz(*nodes[nid]) for nid in nids if nid in nodes]
        if len(raw_pts) < 2:
            continue

        # 1. Roads
        if "highway" in t:
            hw = t["highway"]
            # Skip super narrow alleys if outside core? Keep living_street/service if inside bounds
            pts = [p for p in raw_pts if in_bounds(p[0], p[1], 40.0)]
            if len(pts) < 2:
                continue
            # Flatten [x0, z0, x1, z1, ...]
            flat = []
            for p in pts:
                if not flat or math.hypot(p[0] - flat[-2], p[1] - flat[-1]) >= 0.8:
                    flat.extend([p[0], p[1]])
            if len(flat) >= 4:
                roads.append({
                    "p": flat,
                    "w": road_width(hw, t),
                    "t": road_tier(hw),
                    "n": t.get("name", ""),
                })
            continue

        # 2. Buildings
        if "building" in t:
            ring = simplify_ring(raw_pts, 0.7)
            if len(ring) < 3:
                continue
            # Centroid check
            cx = sum(p[0] for p in ring) / len(ring)
            cz = sum(p[1] for p in ring) / len(ring)
            if not in_bounds(cx, cz, 0.0):
                continue
            # Skip tiny noise buildings or Tugu Pahlawan's own monument footprint (we build a bespoke landmark!)
            area = abs(poly_area(ring))
            if area < 14.0 or area > 40000.0:
                continue
            if abs(cx) < 20 and abs(cz) < 20:
                # Don't cover the Tugu Pahlawan obelisk itself
                continue
            # Ensure CCW in (x, z) so extrusion normals face outward
            if poly_area(ring) < 0:
                ring.reverse()
            # Cap vertex count for extreme polygons
            if len(ring) > 24:
                ring = simplify_ring(ring, 2.2)
                if len(ring) < 3:
                    continue
            h = parse_building_height(t, w["id"], area)
            # Style index: 0=ruko plaster/warm, 1=brick/terracotta, 2=concrete/modern, 3=colonial cream, 4=glass office
            btype = t.get("building", "yes")
            hv = det_hash(w["id"])
            if h >= 18.0:
                style = 4 if (hv % 2 == 0) else 2
            elif btype in ("commercial", "retail") or (area > 120 and h >= 9.0):
                style = hv % 4
            else:
                style = hv % 3
            flat = []
            for p in ring:
                flat.extend([p[0], p[1]])
            buildings.append({
                "p": flat,
                "h": h,
                "s": style,
                "id": w["id"] % 9973,
            })
            continue

        # 3. Parks / Grass / Gardens
        if t.get("leisure") in ("park", "garden", "pitch", "playground") or t.get("landuse") in ("grass", "recreation_ground", "meadow", "village_green"):
            ring = simplify_ring(raw_pts, 1.5)
            if len(ring) >= 3:
                cx = sum(p[0] for p in ring) / len(ring)
                cz = sum(p[1] for p in ring) / len(ring)
                if in_bounds(cx, cz, 40.0) and abs(poly_area(ring)) >= 40.0:
                    if poly_area(ring) < 0:
                        ring.reverse()
                    flat = []
                    for p in ring:
                        flat.extend([p[0], p[1]])
                    parks.append({"p": flat, "n": t.get("name", "")})
            continue

        # 4. Water polygons
        if t.get("natural") == "water":
            ring = simplify_ring(raw_pts, 2.0)
            if len(ring) >= 3:
                # Clip points loosely
                if any(in_bounds(p[0], p[1], 100.0) for p in ring):
                    if poly_area(ring) < 0:
                        ring.reverse()
                    flat = []
                    for p in ring:
                        flat.extend([round(max(MIN_X - 80, min(MAX_X + 80, p[0])), 1),
                                     round(max(MIN_Z - 80, min(MAX_Z + 80, p[1])), 1)])
                    waters.append({"p": flat})

    out = {
        "meta": {
            "attribution": "© OpenStreetMap contributors (ODbL)",
            "origin": {"name": "Tugu Pahlawan, Surabaya", "lat": LAT0, "lon": LON0},
            "bounds": {"minX": MIN_X, "maxX": MAX_X, "minZ": MIN_Z, "maxZ": MAX_Z},
        },
        "roads": roads,
        "buildings": buildings,
        "parks": parks,
        "waters": waters,
    }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w") as f:
        json.dump(out, f, separators=(",", ":"))

    sz = os.path.getsize(OUT_PATH)
    print(f"Wrote {OUT_PATH}: {sz/1024:.1f} KB")
    print(f"Counts: roads={len(roads)}, buildings={len(buildings)}, parks={len(parks)}, waters={len(waters)}")

    # Print sample road coordinates near Tugu Pahlawan and on Jalan Tunjungan
    for name in ("Jalan Pahlawan", "Jalan Tunjungan"):
        segs = [r for r in roads if r["n"] == name]
        print(f"Road '{name}': {len(segs)} ways")
        for s in segs[:4]:
            print(f"  w={s['w']} start=({s['p'][0]}, {s['p'][1]}) end=({s['p'][-2]}, {s['p'][-1]})")

if __name__ == "__main__":
    main()
