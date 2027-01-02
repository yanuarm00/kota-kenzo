"""Finds the closed street loop for "Keliling Tanpa Ujung" and writes src/rideRoute.ts.

Follows real OSM streets (Jl. Bubutan, Jl. Tembaan, Jl. Pahlawan, Jl. Penghela), keeps left,
rounds the corners and stays clear of every building.
"""
import heapq
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAP = json.loads((ROOT / "public/data/surabaya-map.json").read_text())
MUST_PASS = (-43, 241)  # centre of the block the loop goes around
STEP = 2.0
CLEAR = 2.0  # metres to the nearest wall


def graph():
    g, width = {}, {}
    for r in MAP["roads"]:
        if r["t"] > 2:
            continue
        p = [(round(r["p"][i], 1), round(r["p"][i + 1], 1)) for i in range(0, len(r["p"]), 2)]
        for a, b in zip(p, p[1:]):
            if a != b:
                g.setdefault(a, {})[b] = g.setdefault(b, {})[a] = math.dist(a, b)
                width[a, b] = width[b, a] = r["w"]
    return g, width


def shortest(g, s, t):
    """Shortest way from s to t without the direct edge between them."""
    queue, dist, prev = [(0, s)], {s: 0}, {}
    while queue:
        d, u = heapq.heappop(queue)
        if u == t:
            way = [t]
            while way[-1] != s:
                way.append(prev[way[-1]])
            return way
        for v, length in g[u].items():
            if {u, v} == {s, t} or d + length > 1000:
                continue
            if d + length < dist.get(v, 1e9):
                dist[v], prev[v] = d + length, u
                heapq.heappush(queue, (d + length, v))
    return None


def perimeter(c):
    return sum(math.dist(c[i], c[i - 1]) for i in range(len(c)))


def find_loop(g):
    best = None
    for a in g:
        if math.dist(a, MUST_PASS) > 220:
            continue
        for b in g[a]:
            c = shortest(g, a, b) if a < b else None
            if not c or not 750 < perimeter(c) < 900:
                continue
            cx, cz = sum(p[0] for p in c) / len(c), sum(p[1] for p in c) / len(c)
            d = math.dist((cx, cz), MUST_PASS)
            if best is None or d < best[0]:
                best = (d, c)
    return best[1]


def resample(c, step):
    n = max(8, round(perimeter(c) / step))
    total, out, i, done = perimeter(c), [], 0, 0.0
    for k in range(n):
        want = total * k / n
        while done + math.dist(c[i], c[(i + 1) % len(c)]) < want:
            done += math.dist(c[i], c[(i + 1) % len(c)])
            i = (i + 1) % len(c)
        a, b = c[i], c[(i + 1) % len(c)]
        t = (want - done) / (math.dist(a, b) or 1)
        out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


def smooth(c, rounds):
    for _ in range(rounds):
        n = len(c)
        c = [tuple(c[i][k] * 0.5 + (c[i - 1][k] + c[(i + 1) % n][k]) * 0.25 for k in (0, 1)) for i in range(n)]
    return c


def walls(c):
    xs, zs = [p[0] for p in c], [p[1] for p in c]
    out = []
    for b in MAP["buildings"]:
        p = b["p"]
        if min(xs) - 60 < p[0] < max(xs) + 60 and min(zs) - 60 < p[1] < max(zs) + 60:
            out += [(p[i], p[i + 1], p[(i + 2) % len(p)], p[(i + 3) % len(p)]) for i in range(0, len(p), 2)]
    return out


def nearest(p, segs):
    best = (1e9, 0, 0)
    for ax, az, bx, bz in segs:
        dx, dz = bx - ax, bz - az
        t = max(0, min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz or 1)))
        x, z = ax + dx * t, az + dz * t
        best = min(best, (math.dist(p, (x, z)), x, z))
    return best


def inside(p, segs):
    hit = False
    for ax, az, bx, bz in segs:
        if (az > p[1]) != (bz > p[1]) and p[0] < ax + (p[1] - az) / (bz - az) * (bx - ax):
            hit = not hit
    return hit


def main():
    g, width = graph()
    c = find_loop(g)
    # Only left turns: with x to the right and z downwards that is a negative signed area
    area = sum(c[i - 1][0] * c[i][1] - c[i][0] * c[i - 1][1] for i in range(len(c)))
    if area > 0:
        c.reverse()
    lanes = []
    for a, b in zip(c, c[1:] + c[:1]):
        length = math.dist(a, b)
        off = min(2.4, width[a, b] * 0.2)
        left = ((b[1] - a[1]) / length * off, -(b[0] - a[0]) / length * off)
        lanes += [(a[0] + left[0], a[1] + left[1]), (b[0] + left[0], b[1] + left[1])]
    path = smooth(resample(lanes, STEP), 30)
    segs = walls(path)
    for _ in range(300):
        moved = False
        out = []
        for p in path:
            d, x, z = nearest(p, segs)
            if inside(p, segs):
                # Out through the nearest wall, never deeper in
                k = -(CLEAR + 1.0 + d) / max(d, 0.01)
                p = (p[0] + (p[0] - x) * k, p[1] + (p[1] - z) * k)
                moved = True
            elif 0.01 < d < CLEAR:
                k = (CLEAR + 1.0 - d) / d
                p = (p[0] + (p[0] - x) * k, p[1] + (p[1] - z) * k)
                moved = True
            out.append(p)
        path = smooth(out, 1)
        if not moved:
            break
    path = resample(path, STEP)
    clear = min(-1 if inside(p, segs) else nearest(p, segs)[0] for p in resample(path, 0.5))
    assert clear > 1.0, f"route touches a wall ({clear:.2f} m)"
    length = perimeter(path)
    print(f"{len(path)} points, {length:.0f} m, nearest wall {clear:.2f} m")
    flat = ", ".join(f"{v:.1f}" for p in path for v in p)
    (ROOT / "src/rideRoute.ts").write_text(
        "// Generated by scripts/build_ride_route.py: x, z pairs about 2 m apart, closing on themselves\n"
        f"export const RIDE_LENGTH = {length:.0f}; // metres\n"
        f"export const RIDE_ROUTE: readonly number[] = [{flat}];\n"
    )


main()
