"""물건 모형(object)을 올리기 전에 그림으로 확인한다. 설치할 것 없이 파이썬만으로 돈다.

    python3 scripts/video/model_view.py briefs/2026-12-25-aitech.video.json [장면 번호]

장면마다 output/preview/<기획>-s<장면>.png 한 장: 왼쪽부터 처음 모습(비스듬히) · 옆(카메라 쪽) · 앞(+x에서) · 위 · 다 움직인 뒤.
노란 점은 꼬리표(callouts)가 가리키는 곳. 형식이 틀린 조각과 떠 있는 조각은 글로 알려 준다.
색과 모양·자리만 보는 간단한 그림이다. 진짜 재질과 조명은 영상을 만들 때 들어간다.
"""
import json
import math
import struct
import sys
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import shots as pictures  # noqa: E402
from real_objects import problems  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
N = 20   # 둥근 것을 몇 조각으로 나눌지
COLORS = {"steel": "#AEB6BF", "chrome": "#D8DEE6", "brushed": "#B4BAC2", "gold": "#E0A93C", "copper": "#C0703F", "wood": "#8A5A33",
          "concrete": "#9A9A95", "rubber": "#22242A", "carbon": "#23262D", "metal": "#C4CAD3", "leather": "#6B4028"}


def mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)] for i in range(3)]


def rot(axis, deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return {"x": [[1, 0, 0], [0, c, -s], [0, s, c]], "y": [[c, 0, s], [0, 1, 0], [-s, 0, c]], "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis]


def euler(r):   # three.js의 XYZ 차례
    return mul(mul(rot("x", r[0]), rot("y", r[1])), rot("z", r[2]))


def app(m, p):
    return tuple(m[i][0] * p[0] + m[i][1] * p[1] + m[i][2] * p[2] for i in range(3))


def add(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def turned(prof, n=N):
    """옆모습 [반지름, 높이]를 y축으로 돌린 면들."""
    ring = [[(r * math.sin(2 * math.pi * k / n), y, r * math.cos(2 * math.pi * k / n)) for k in range(n)] for r, y in prof]
    out = []
    for a, b in zip(ring, ring[1:]):
        for k in range(n):
            j = (k + 1) % n
            out += [(a[k], a[j], b[j]), (a[k], b[j], b[k])]
    return out


def box(w, h, d):
    c = [(x * w / 2, y * h / 2, z * d / 2) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    q = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return [t for a, b, e, f in q for t in ((c[a], c[b], c[e]), (c[a], c[e], c[f]))]


def ears(pts):
    """오목한 윤곽도 세모로 나누기."""
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1]))
    idx = list(range(len(pts))) if area > 0 else list(range(len(pts)))[::-1]
    side = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    out = []
    while len(idx) > 3:
        for i in range(len(idx)):
            a, b, c = pts[idx[i - 1]], pts[idx[i]], pts[idx[(i + 1) % len(idx)]]
            if side(a, b, c) > 0 and not any(side(a, b, pts[k]) >= 0 and side(b, c, pts[k]) >= 0 and side(c, a, pts[k]) >= 0
                                             for k in idx if pts[k] not in (a, b, c)):
                out.append((a, b, c))
                idx.pop(i)
                break
        else:
            break
    if len(idx) >= 3:
        out.append(tuple(pts[k] for k in idx[:3]))
    return out


def faces(p):
    s, sh = p.get("size") or [1, 1, 1], p["shape"]
    g = lambda i, d: s[i] if len(s) > i else d
    if sh == "sphere":
        return turned([(s[0] * math.sin(math.pi * k / 12), -s[0] * math.cos(math.pi * k / 12)) for k in range(13)])
    if sh == "capsule":
        r, h = s[0], g(1, 1) / 2
        return turned([(r * math.sin(math.pi * k / 12), -h - r * math.cos(math.pi * k / 12)) for k in range(7)] +
                      [(r * math.cos(math.pi * k / 12), h + r * math.sin(math.pi * k / 12)) for k in range(7)])
    if sh == "cylinder":
        r, h = s[0], g(1, 1) / 2
        return turned([(0, -h), (r, -h), (r, h), (0, h)])
    if sh == "cone":
        h = g(1, 1) / 2
        return turned([(0, -h), (s[0], -h), (0, h)])
    if sh == "wheel":
        w, m = g(1, s[0] * 0.6) / 2, rot("x", 90)
        return [tuple(app(m, q) for q in t) for t in turned([(0, -w), (s[0], -w), (s[0], w), (0, w)])]
    if sh == "torus":
        r, k, m = s[0], g(1, 0.1), rot("x", 90)
        return [tuple(app(m, q) for q in t) for t in turned([(r + k * math.cos(math.pi * a / 4), k * math.sin(math.pi * a / 4)) for a in range(9)])]
    if sh == "lathe":
        return turned([(max(0, a), b) for a, b in p["points"]])
    if sh == "extrude":
        d, pts = s[0] / 2, [tuple(q) for q in p["points"]]
        out = [tuple((x, y, z) for x, y in t) for t in ears(pts) for z in (-d, d)]
        for a, b in zip(pts, pts[1:] + pts[:1]):
            out += [((*a, -d), (*b, -d), (*b, d)), ((*a, -d), (*b, d), (*a, d))]
        return out
    if sh == "loft":
        rt0, rb0, _, belly = [g(i, 0) for i in range(4)]
        rings = []
        for x, y0, y1, w0, w1 in p["sections"]:
            h = max(1e-4, y1 - y0)
            rt, rb = min(rt0, h * .6), min(rb0, h * .3)
            half = [(0, y0), (w0 - rb, y0)] + [(w0 + (w1 - w0) * t + belly * math.sin(math.pi * t), y0 + rb + (h - rt - rb) * t) for t in (0, .33, .67, 1)] + [(w1 - rt * .3, y1 - rt * .3), (w1 - rt, y1), (0, y1)]
            rings.append([(x, y, z) for z, y in half + [(-z, y) for z, y in half[-2:0:-1]]])
        out = []
        for a, b in zip(rings, rings[1:]):
            for k in range(len(a)):
                j = (k + 1) % len(a)
                out += [(a[k], b[k], b[j]), (a[k], b[j], a[j])]
        for q in (rings[0], rings[-1]):
            out += [(q[0], q[k], q[k + 1]) for k in range(1, len(q) - 1)]
        return out
    if sh == "tube":
        r, pts, out = s[0], p["path"], []
        for a, b in zip(pts, pts[1:]):
            v = [b[i] - a[i] for i in range(3)]
            L = math.sqrt(sum(x * x for x in v)) or 1e-6
            v = [x / L for x in v]
            u = [v[1], -v[0], 0] if abs(v[2]) < 0.9 else [0, v[2], -v[1]]
            l = math.sqrt(sum(x * x for x in u)) or 1
            u = [x / l for x in u]
            w = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]]
            c = [[r * (math.cos(math.pi * k / 3) * u[i] + math.sin(math.pi * k / 3) * w[i]) for i in range(3)] for k in range(6)]
            for k in range(6):
                j = (k + 1) % 6
                out += [(add(a, c[k]), add(a, c[j]), add(b, c[j])), (add(a, c[k]), add(b, c[j]), add(b, c[k]))]
        return out
    return box(g(0, 1), g(1, 1), 0.02 if sh == "screen" else g(2, 1))


def expand(parts):
    """repeat를 풀어 (조각 번호, 조각, 회전, 자리)로."""
    for i, p in enumerate(parts, 1):
        r, c, m = p.get("repeat") or {}, p.get("pos") or [0, 0, 0], euler(p.get("rot") or [0, 0, 0])
        n = max(1, min(200, round(r.get("n", 1))))
        for k in range(n):
            if n > 1 and r.get("ring"):
                ax = r.get("axis", "y")
                q = rot(ax, 360 * k / n)
                yield i, p, mul(q, m), add(c, app(q, (0, r["ring"], 0) if ax == "x" else (r["ring"], 0, 0)))
            else:
                st = r.get("step") or [1, 0, 0]
                yield i, p, m, add(c, (st[0] * k, st[1] * k, st[2] * k))


def color(p):
    c = p.get("color") or COLORS.get(p.get("finish")) or ("#22242A" if p["shape"] == "wheel" else "#0E1426" if p["shape"] == "screen" else "#F2F4F7")
    try:
        return tuple(int(c.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
    except ValueError:
        return (240, 240, 240)


def bounds(tris):
    pts = [q for t in tris for q in t]
    return [min(q[i] for q in pts) for i in range(3)], [max(q[i] for q in pts) for i in range(3)]


def build(v):
    parts = [p for p in v["parts"]]
    items = []
    for i, p, m, c in expand(parts):
        tris = [tuple(add(app(m, q), c) for q in t) for t in faces(p)]
        items.append({"i": i, "p": p, "tris": tris, "box": bounds(tris)})
    cs = {}
    for it in items:
        g = it["p"].get("group")
        if g:
            lo, hi = cs.get(g, ([1e9] * 3, [-1e9] * 3))
            cs[g] = [min(a, b) for a, b in zip(lo, it["box"][0])], [max(a, b) for a, b in zip(hi, it["box"][1])]
    centers = {g: [(a + b) / 2 for a, b in zip(lo, hi)] for g, (lo, hi) in cs.items()}

    def moved(g, q):
        for j in v.get("joints") or []:
            if j.get("group") == g:
                pv = j.get("pivot") or centers[g]
                q = add(app(euler(j.get("turn") or [0, 0, 0]), (q[0] - pv[0], q[1] - pv[1], q[2] - pv[2])), add(pv, j.get("shift") or [0, 0, 0]))
        return q
    return items, moved


def floating(items):
    """어느 조각과도 닿지 않는 조각 (만들다 자리를 잘못 적은 경우가 많다)."""
    lo, hi = bounds([t for it in items for t in it["tris"]])
    gap = max(b - a for a, b in zip(lo, hi)) * 0.015
    near = lambda a, b: all(a["box"][0][k] - gap <= b["box"][1][k] and b["box"][0][k] - gap <= a["box"][1][k] for k in range(3))
    seen, todo = {0}, [0]
    big = max(range(len(items)), key=lambda k: math.prod(b - a + 1e-6 for a, b in zip(*items[k]["box"])))
    seen, todo = {big}, [big]
    while todo:
        a = todo.pop()
        for k in range(len(items)):
            if k not in seen and near(items[a], items[k]):
                seen.add(k)
                todo.append(k)
    return sorted({items[k]["i"] for k in range(len(items)) if k not in seen})


def draw(tris, dots, yaw, pitch, w=330, h=360):
    """세모들을 한 화면에: tris는 (세 점, 색)."""
    m = mul(rot("x", pitch), rot("y", yaw))
    P = [(tuple(app(m, q) for q in t), c) for t, c in tris]
    pts = [q for t, _ in P for q in t]
    lo, hi = [min(q[i] for q in pts) for i in (0, 1)], [max(q[i] for q in pts) for i in (0, 1)]
    k = min((w - 30) / max(1e-6, hi[0] - lo[0]), (h - 30) / max(1e-6, hi[1] - lo[1]))
    ox, oy = w / 2 - k * (lo[0] + hi[0]) / 2, h / 2 + k * (lo[1] + hi[1]) / 2
    img, z = [[(38, 42, 52)] * w for _ in range(h)], [[-1e9] * w for _ in range(h)]
    for t, c in P:
        (ax, ay, az), (bx, by, bz), (cx, cy, cz) = [(ox + k * q[0], oy - k * q[1], q[2]) for q in t]
        area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        if abs(area) < 1e-9:
            continue
        u, v = [t[1][i] - t[0][i] for i in range(3)], [t[2][i] - t[0][i] for i in range(3)]
        n = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        L = math.sqrt(sum(x * x for x in n)) or 1
        s = -1 if n[2] < 0 else 1
        lit = 0.34 + 0.66 * max(0, s * (n[0] * -0.42 + n[1] * 0.62 + n[2] * 0.66) / L)
        col = tuple(int(x * lit) for x in c)
        for y in range(max(0, math.ceil(min(ay, by, cy))), min(h - 1, math.floor(max(ay, by, cy))) + 1):
            xs = []
            for (x1, y1), (x2, y2) in (((ax, ay), (bx, by)), ((bx, by), (cx, cy)), ((cx, cy), (ax, ay))):
                if (y1 <= y <= y2 or y2 <= y <= y1) and y1 != y2:
                    xs.append(x1 + (x2 - x1) * (y - y1) / (y2 - y1))
            if len(xs) < 2:
                continue
            row, zr = img[y], z[y]
            for x in range(max(0, math.ceil(min(xs) - 0.5)), min(w - 1, math.floor(max(xs) + 0.5)) + 1):
                e = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area
                f = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area
                d = az + f * (bz - az) + e * (cz - az)
                if d > zr[x]:
                    zr[x], row[x] = d, col
    for q in dots:
        q = app(m, q)
        x0, y0 = ox + k * q[0], oy - k * q[1]
        for y in range(int(y0) - 5, int(y0) + 6):
            for x in range(int(x0) - 5, int(x0) + 6):
                d = math.hypot(x - x0, y - y0)
                if d < 5.5 and 0 <= x < w and 0 <= y < h:
                    img[y][x] = (255, 210, 40) if d < 4 else (20, 20, 20)
    return img


def png(path, rows):
    raw = b"".join(b"\0" + bytes(x for px in r for x in px) for r in rows)
    ch = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", len(rows[0]), len(rows), 8, 2, 0, 0, 0)) + ch(b"IDAT", zlib.compress(raw, 6)) + ch(b"IEND", b""))


def view(v, out):
    items, moved = build(v)
    first = [(t, color(it["p"])) for it in items for t in it["tris"]]
    cut = v.get("reveal") == "cut"   # 속 보여 주기: 겉껍데기의 카메라 쪽 절반을 걷어 낸다
    zmid = sum(b[2] for b in (bounds([t for t, _ in first]))) / 2
    last = [(tuple(moved(it["p"].get("group"), q) for q in t), color(it["p"])) for it in items for t in it["tris"]
            if not (cut and it["p"].get("shell") and sum(q[2] for q in t) / 3 > zmid)]
    d0 = [tuple(c["at"]) for c in v.get("callouts") or []]
    d1 = [tuple(moved(c.get("group"), c["at"])) if c.get("group") else tuple(c["at"]) for c in v.get("callouts") or []]
    shots = [draw(first, d0, -45, 16), draw(first, d0, 0, 0), draw(first, d0, -90, 0), draw(first, d0, 0, 90), draw(last, d1, -35, 14)]
    out.parent.mkdir(parents=True, exist_ok=True)
    png(out, [sum((s[y] + [(255, 255, 255)] * 4 for s in shots), []) for y in range(len(shots[0]))])
    lo, hi = bounds([t for t, _ in first + last])
    return floating(items), (hi[0] - lo[0]) / max(1e-6, hi[1] - lo[1])


def main():
    spec = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    slug, only, bad = spec.get("slug") or Path(sys.argv[1]).name.split(".")[0], set(map(int, sys.argv[2:])), 0
    for sc in pictures.flatten(spec)["scenes"]:   # 한 말 안에서 바뀌는 그림(shots)도 본다
        v, n, k = sc.get("visual") or {}, sc["_of"] + 1, sc["_shot"] + 1
        if v.get("type") != "object" or v.get("rewind") or (only and n not in only):
            continue
        name = f"{n}번 장면" + (f" {k}번째 그림" if k > 1 else "")
        why = problems(v)
        if why:
            bad = 1
            print(f"{name} 고칠 것:\n- " + "\n- ".join(why))
            continue
        out = ROOT / "output" / "preview" / f"{slug}-s{n}{f'-{k}' if k > 1 else ''}.png"
        loose, wide = view(v, out)
        print(f"{name}: {out.relative_to(ROOT)}" + (f"\n- 다른 조각과 떨어져 있는 조각 번호: {loose} (일부러 띄운 것이 아니면 pos를 고친다)" if loose else "")
              + (f"\n- 가로가 세로의 {wide:.1f}배라 세로 화면에서는 작은 띠로 보인다 (단면·부품이면 세워서 짓거나 보여 줄 부분만 남긴다)" if wide > 1.8 and v.get("motion") not in ("drive", "fly") and not v.get("kit") else ""))
    sys.exit(bad)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main()
