"""자주 나오는 물건의 완성 모형. object 장면의 parts에 한 조각처럼 적으면 비례가 맞는 조각 수십 개로 풀린다.

    {"shape":"car","style":"hatch","color":"#D9DCE0","inside":true,"roof":"sensors"}
    {"shape":"phone","ui":{"app":"복권","title":"1등 당첨","rows":[["실명 인증","완료"]],"button":"당첨금 받기"}}
    {"shape":"paper","ui":{"title":"로또 용지","rows":[["A 자동","○ ○ ○ ○ ○ ○"]],"code":true}}

2026-12-26 두 편의 첫 3D가 상자를 쌓은 택시와 모서리가 각진 휴대폰이라 그 물건으로 안 보였다. 그래서 여기 둔다.
푸는 곳은 shots.flatten 한 군데다. 렌더러 두 개와 미리보기(model_view.py)는 풀린 조각만 본다.
좌표는 object와 같다: 앞 +x, 위 +y, 카메라 +z, 바닥 y=0. 단위는 미터(차)나 마음대로(휴대폰·종이)이고 size로 바꾼다.
"""
import math

KITS = {"car", "phone", "paper"}
INK, DARK, TRIM = "#15181E", "#0E1014", "#23262D"


def _num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def _size(p, base):
    """적어 둔 크기. 빠진 칸과 틀린 칸은 기본값."""
    s = p.get("size") if isinstance(p.get("size"), list) else []
    return [float(s[i]) if i < len(s) and _num(s[i]) and s[i] > 0 else b for i, b in enumerate(base)]


def _curve(pts):
    """점들을 지나면서 넘치지 않는 매끈한 곡선 (단조 3차)."""
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    d = [(ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]) for i in range(len(xs) - 1)]
    m = [d[0]] + [0 if a * b <= 0 else 2 * a * b / (a + b) for a, b in zip(d, d[1:])] + [d[-1]]

    def at(x):
        if x <= xs[0]:
            return ys[0]
        if x >= xs[-1]:
            return ys[-1]
        i = max(k for k in range(len(xs) - 1) if xs[k] <= x)
        h, t = xs[i + 1] - xs[i], (x - xs[i]) / (xs[i + 1] - xs[i])
        return ((1 + 2 * t) * (1 - t) ** 2 * ys[i] + t * (1 - t) ** 2 * h * m[i] + t * t * (3 - 2 * t) * ys[i + 1] + t * t * (t - 1) * h * m[i + 1])
    return at


# 차 모양: 길이·높이·너비, 바퀴 [반지름, 앞바퀴 x, 뒷바퀴 x], 차체 [x, 아래, 위(어깨선), 반너비], 유리칸 [x, 지붕선, 지붕 반너비]
CARS = {
    "hatch": {"size": (4.6, 1.6, 1.88), "wheel": (0.37, 1.47, -1.5),
              "body": [(-2.3, .42, .95, .72), (-2.26, .34, 1.0, .82), (-2.12, .26, 1.04, .89), (-1.5, .22, 1.03, .935), (-.5, .2, 1.0, .94), (.5, .2, .985, .94),
                       (1.25, .21, .965, .935), (1.7, .22, .93, .925), (2.0, .24, .895, .9), (2.17, .27, .862, .86), (2.26, .32, .825, .8), (2.3, .39, .775, .72)],
              "top": [(-2.16, 1.03, .74), (-1.95, 1.24, .7), (-1.62, 1.49, .655), (-1.15, 1.57, .655), (-.45, 1.6, .665), (.05, 1.575, .675), (.4, 1.5, .69), (.75, 1.32, .73), (1.05, 1.12, .77), (1.33, .93, .8)],
              "roof": (-1.66, .38), "belt": .96, "pillars": ((-.2, -.3, .03, INK), (-1.3, -1.42, .05, None)), "doors": (.98, -.22, -1.12)},
    "sedan": {"size": (4.9, 1.46, 1.86), "wheel": (0.35, 1.5, -1.42),
              "body": [(-2.45, .42, .9, .7), (-2.4, .33, .955, .8), (-2.2, .25, .985, .87), (-1.5, .21, .97, .925), (-.5, .19, .93, .93), (.5, .19, .905, .93),
                       (1.2, .2, .88, .925), (1.75, .21, .835, .91), (2.12, .23, .795, .88), (2.32, .27, .757, .83), (2.41, .32, .72, .77), (2.45, .39, .67, .69)],
              "top": [(-2.0, .955, .72), (-1.7, 1.1, .69), (-1.3, 1.29, .655), (-.95, 1.39, .64), (-.4, 1.455, .645), (.02, 1.44, .65), (.35, 1.36, .665), (.7, 1.18, .705), (1.0, 1.0, .75), (1.22, .86, .79)],
              "roof": (-1.05, .3), "belt": .89, "pillars": ((-.28, -.36, .028, INK), (-1.38, -1.2, .045, None)), "doors": (.92, -.3, -1.2)},
    "suv": {"size": (4.75, 1.74, 1.92), "wheel": (0.39, 1.46, -1.42),
            "body": [(-2.37, .5, 1.02, .76), (-2.33, .4, 1.08, .86), (-2.2, .32, 1.12, .92), (-1.5, .27, 1.12, .955), (-.5, .25, 1.1, .96), (.5, .25, 1.09, .96),
                     (1.2, .26, 1.07, .955), (1.75, .28, 1.04, .945), (2.08, .3, 1.005, .92), (2.25, .34, .97, .88), (2.33, .4, .925, .82), (2.37, .48, .87, .75)],
            "top": [(-2.28, 1.1, .78), (-2.15, 1.33, .74), (-1.95, 1.58, .7), (-1.5, 1.69, .69), (-.5, 1.74, .7), (.1, 1.715, .705), (.45, 1.63, .72), (.78, 1.42, .75), (1.05, 1.2, .785), (1.28, 1.04, .82)],
            "roof": (-2.0, .42), "belt": 1.07, "pillars": ((-.22, -.3, .032, INK), (-1.22, -1.28, .05, None)), "doors": (.96, -.25, -1.15)},
}


def car(p):
    c = CARS.get(p.get("style"), CARS["hatch"])
    L, H, W = c["size"]
    paint, see = p.get("color") or "#D9DCE0", bool(p.get("inside"))
    fin = p.get("finish") or "gloss"
    r, xf, xb = c["wheel"]
    arch, body = r * 1.13, [_curve([(q[0], q[k]) for q in c["body"]]) for k in (1, 2, 3)]
    a, b = c["body"][0][0], c["body"][-1][0]
    xs = {round(a + (b - a) * k / 36, 4) for k in range(37)} | {q[0] for q in c["body"]}
    for x in (xf, xb):   # 바퀴 자리는 둥글게 파낸다
        xs = {q for q in xs if abs(q - x) > arch + .02} | {round(x + arch * math.cos(math.pi * k / 16), 4) for k in range(17)} | {round(x - arch - .006, 4), round(x + arch + .006, 4)}
    hull = []
    for x in sorted(xs):
        y0, y1, w = (f(x) for f in body)
        for q in (xf, xb):
            if abs(x - q) <= arch:
                y0 = max(y0, r + math.sqrt(max(0, arch * arch - (x - q) ** 2)))
        hull.append([x, round(y0, 4), round(y1, 4), round(w * .985, 4), round(w * .93, 4)])
    out = [{"shape": "loft", "size": [.1, .035, .025, .018], "sections": hull, "color": paint, "finish": fin, "shell": True}]

    def side(x, y):   # 차 옆면의 z (이음매·손잡이를 붙일 자리)
        y0, y1, w = (f(x) for f in body)
        t = min(1, max(0, (y - y0 - .035) / max(.05, y1 - .1 - y0 - .035)))
        return w * (.985 + (.93 - .985) * t) + .018 * math.sin(math.pi * t)

    # 유리칸과 지붕
    roof, wide = _curve([(q[0], q[1]) for q in c["top"]]), _curve([(q[0], q[2]) for q in c["top"]])
    lo, hi = c["top"][0][0], c["top"][-1][0]
    xs, belt = [lo + (hi - lo) * k / 40 for k in range(41)], c["belt"]
    base = lambda x: body[2](x) * .925 - .03
    cabin = [[round(x, 4), round(min(belt, roof(x)) - .05, 4), round(roof(x), 4), round(base(x), 4), round(wide(x), 4)] for x in xs]
    out.append({"shape": "loft", "size": [.13, .01, .03, .012], "sections": cabin, "color": "#5B6E7C" if see else "#0C1016", "finish": "glass" if see else "chrome", "shell": True})
    ra, rb = c["roof"]
    cap = [[round(x, 4), round(roof(x) - .06, 4), round(roof(x) + .012, 4), round(wide(x) + .012, 4), round(wide(x) + .008, 4)] for x in (ra + (rb - ra) * k / 24 for k in range(25))]
    out.append({"shape": "loft", "size": [.045, .02, .03, 0], "sections": cap, "color": paint, "finish": fin, "shell": True})
    edge = lambda x, s: [round(x, 4), round(roof(x) - .035, 4), round(s * (wide(x) - .02), 4)]
    for s in (1, -1):
        out.append({"shape": "tube", "size": [.034], "path": [edge(rb - .06 + (hi - .03 - rb + .06) * k / 8, s) for k in range(9)], "color": paint, "finish": fin})
        out.append({"shape": "tube", "size": [.036], "path": [edge(ra + .06 + (lo + .03 - ra - .06) * k / 8, s) for k in range(9)], "color": paint, "finish": fin})
        for x0, x1, t, col in c["pillars"]:
            out.append({"shape": "tube", "size": [t], "path": [[x0, belt - .03, s * (base(x0) + .004)], [(x0 + x1) / 2, (belt + roof(x1)) / 2, s * ((base(x0) + wide(x1)) / 2 + .012)], [x1, round(roof(x1) - .05, 4), s * (wide(x1) + .002)]],
                        "color": col or paint, "finish": "matte" if col else fin})
        out.append({"shape": "tube", "size": [.011], "path": [[x, belt + .004, round(s * (base(x) + .012), 4)] for x in (lo + .1 + (hi - .12 - lo - .1) * k / 12 for k in range(13))], "color": INK, "finish": "matte"})
        # 문 이음매, 손잡이, 거울, 아래 몰딩
        for x in c["doors"]:
            ys = [belt - .06 - (belt - .06 - .32) * k / 6 for k in range(7)]
            if min(abs(x - xf), abs(x - xb)) > arch:
                out.append({"shape": "tube", "size": [.006], "path": [[x, round(y, 4), round(s * (side(x, y) + .001), 4)] for y in ys], "color": DARK, "finish": "matte"})
        for x in (c["doors"][1] + .24, c["doors"][2] + .3):
            out.append({"shape": "round", "size": [.2, .035, .03], "pos": [x, belt - .17, round(s * (side(x, belt - .17) + .012), 4)], "color": paint, "finish": fin})
        out.append({"shape": "round", "size": [.13, .12, .2], "pos": [c["doors"][0] + .05, belt + .075, round(s * (base(c["doors"][0]) + .13), 4)], "color": paint, "finish": fin})
        out.append({"shape": "box", "size": [xf - xb - 2 * arch - .06, .09, .03], "pos": [(xf + xb) / 2, body[0](0) + .06, round(s * (side(0, body[0](0) + .06) + .004), 4)], "color": TRIM, "finish": "matte"})
        for x in (xf, xb):
            out.append({"shape": "wheel", "size": [r, .24], "pos": [x, r, round(s * (W / 2 - .135), 4)], "color": "#AEB4BD", "slick": True})
    out.append({"shape": "box", "size": [b - a - .55, .5, W * .66], "pos": [(a + b) / 2, .5, 0], "color": DARK, "finish": "matte"})   # 바퀴 안쪽 어두운 바닥
    # 앞뒤 얼굴: 검은 띠 위에 빛나는 등
    fy, ry = c["body"][-1][2] - .06, c["body"][0][2] - .08
    fw, rw = c["body"][-1][3], c["body"][0][3]
    out += [{"shape": "round", "size": [.07, .13, fw * 1.86], "pos": [b - .018, fy, 0], "color": DARK, "finish": "gloss"},
            {"shape": "box", "size": [.03, .05, fw * .5], "pos": [b + .012, fy, fw * .58], "color": "#F6FAFF", "finish": "glow"},
            {"shape": "box", "size": [.03, .05, fw * .5], "pos": [b + .012, fy, -fw * .58], "color": "#F6FAFF", "finish": "glow"},
            {"shape": "round", "size": [.07, .1, fw * 1.5], "pos": [b - .02, c["body"][-1][1] + .06, 0], "color": TRIM, "finish": "matte"},
            {"shape": "round", "size": [.07, .07, rw * 1.84], "pos": [a + .02, ry, 0], "color": "#E0322F", "finish": "glow"},
            {"shape": "round", "size": [.07, .16, rw * 1.7], "pos": [a + .02, c["body"][0][1] + .07, 0], "color": TRIM, "finish": "matte"},
            {"shape": "box", "size": [.02, .11, .5], "pos": [a - .004, ry - .2, 0], "color": "#EDEFF2", "finish": "matte"}]
    top = roof(-.4)
    if see:   # 속이 보이는 차: 앞자리 둘, 뒷자리, 운전대 (왼쪽 앞자리가 운전석 = 카메라에서 먼 쪽 z<0)
        seat, y = {"color": "#3B4049", "finish": "leather"}, belt - .1
        for z in (.36, -.36):
            out += [{"shape": "round", "size": [.5, .16, .5], "pos": [.28, y, z], **seat}, {"shape": "round", "size": [.15, .56, .48], "pos": [0, y + .3, z], "rot": [0, 0, 12], **seat},
                    {"shape": "round", "size": [.1, .17, .26], "pos": [-.08, y + .62 * min(1, (top - belt) / .62), z], **seat}]
        out += [{"shape": "round", "size": [.48, .16, 1.2], "pos": [-.85, y, 0], **seat}, {"shape": "round", "size": [.15, .5, 1.2], "pos": [-1.12, y + .26, 0], "rot": [0, 0, 14], **seat},
                {"shape": "round", "size": [.4, .2, 1.36], "pos": [.92, y + .08, 0], "color": "#23272F", "finish": "leather"},
                {"shape": "torus", "size": [.165, .02], "pos": [.62, y + .27, -.36], "rot": [0, 90, 22], "color": INK, "finish": "leather"},
                {"shape": "box", "size": [.02, .14, .4], "pos": [.76, y + .27, 0], "rot": [0, 0, 12], "color": "#0B1424", "finish": "gloss"}]
    if p.get("roof") == "sensors":   # 자율주행 센서: 지붕 받침, 가운데 라이다, 네 귀퉁이 작은 센서
        x0, x1 = ra + .35, rb - .25
        out += [{"shape": "round", "size": [x1 - x0, .07, wide(-.4) * 1.7], "pos": [(x0 + x1) / 2, top + .05, 0], "color": INK, "finish": "plastic"},
                {"shape": "cylinder", "size": [.13, .17], "pos": [(x0 + x1) / 2, top + .17, 0], "color": "#0D0F13", "finish": "gloss"},
                {"shape": "cylinder", "size": [.135, .025], "pos": [(x0 + x1) / 2, top + .265, 0], "color": "#C9CED6", "finish": "metal"}]
        out += [{"shape": "cylinder", "size": [.055, .12], "pos": [x, top + .12, z * wide(-.4) * .74], "color": "#0D0F13", "finish": "gloss"} for x in (x0 + .1, x1 - .1) for z in (1, -1)]
    if p.get("roof") == "taxi":
        out += [{"shape": "round", "size": [.2, .15, .62], "pos": [-.15, top + .09, 0], "color": "#FFD34D", "finish": "glow"},
                {"shape": "screen", "size": [.56, .13], "pos": [-.045, top + .09, 0], "rot": [0, 90, 0], "text": "TAXI", "color": "#FFD34D", "ink": INK}]
    return _fit(out, [v / w for v, w in zip(_size(p, c["size"]), c["size"])])


def _oval(w, h, r, n=8):
    """모서리가 둥근 네모의 윤곽."""
    r, pts = min(r, w / 2, h / 2), []
    for cx, cy, a in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        pts += [[round(cx + r * math.cos(math.radians(a + 90 * k / n)), 4), round(cy + r * math.sin(math.radians(a + 90 * k / n)), 4)] for k in range(n + 1)]
    return pts


def phone(p):
    """세워 둔 휴대폰. 바닥(y=0)에서 시작하고 화면이 카메라(+z)를 본다. ui는 화면에 그릴 내용."""
    w, h, d = _size(p, (.74, 1.56, .08))
    body, r, y = p.get("color") or "#2B2F37", w * .155, h / 2
    ui = p.get("ui") if isinstance(p.get("ui"), dict) else {"title": p["text"]} if p.get("text") else {}
    out = [{"shape": "extrude", "size": [d], "points": _oval(w, h, r), "pos": [0, y, 0], "color": body, "finish": "brushed"},
           {"shape": "extrude", "size": [d * .3], "points": _oval(w * .975, h * .988, r * .95), "pos": [0, y, d * .4], "color": "#07080B", "finish": "gloss"},
           {"shape": "extrude", "size": [d * .3], "points": _oval(w * .97, h * .985, r * .95), "pos": [0, y, -d * .4], "color": body, "finish": "gloss"},
           {"shape": "screen", "size": [w * .925, h * .963], "pos": [0, y, round(d * .555, 4)], "round": round(r * .82, 4), "ui": {"phone": True, **ui}, "color": p.get("screen") or "#0B1020"},
           {"shape": "round", "size": [w * .02, h * .11, d * .42], "pos": [w / 2 + w * .005, y + h * .17, 0], "color": body, "finish": "brushed"},
           {"shape": "round", "size": [w * .02, h * .07, d * .42], "pos": [-w / 2 - w * .005, y + h * .22, 0], "color": body, "finish": "brushed"},
           {"shape": "round", "size": [w * .02, h * .07, d * .42], "pos": [-w / 2 - w * .005, y + h * .13, 0], "color": body, "finish": "brushed"},
           {"shape": "extrude", "size": [d * .5], "points": _oval(w * .42, w * .42, w * .1), "pos": [w * .23, h - w * .29, -d * .66], "color": body, "finish": "gloss"}]
    for cx, cy in ((.13, .19), (.33, .19), (.23, .38)):
        out += [{"shape": "cylinder", "size": [w * .075, d * .5], "pos": [w * cx, h - w * cy, -d * .95], "rot": [90, 0, 0], "color": "#0B0D12", "finish": "gloss"},
                {"shape": "torus", "size": [w * .075, w * .008], "pos": [w * cx, h - w * cy, -d * 1.2], "color": "#8D949E", "finish": "steel"}]
    return out


def paper(p):
    """종이 한 장 (용지·영수증·통지서·계약서). 바닥에 누워 있고 글 위쪽이 카메라 반대쪽(-z). stand면 세운다."""
    w, h = _size(p, (1.0, 1.4))
    ui, col = p.get("ui") if isinstance(p.get("ui"), dict) else {"title": p.get("text") or ""}, p.get("color") or "#F7F4EC"
    up = bool(p.get("stand"))
    t = w * .006
    at, rot = ([0, h / 2, 0], [0, 0, 0]) if up else ([0, t / 2, 0], [-90, 0, 0])
    top = [0, h / 2, t * .75] if up else [0, t * 1.25, 0]
    return [{"shape": "box", "size": [w, h, t], "pos": at, "rot": rot, "color": col, "finish": "matte"},
            {"shape": "screen", "size": [w * .998, h * .998], "pos": top, "rot": rot, "ui": {"paper": True, **ui}, "color": col}]


def _fit(parts, k):
    """모형 전체를 가로·세로·깊이로 늘이거나 줄인다."""
    if all(abs(q - 1) < 1e-6 for q in k):
        return parts
    m = sum(k[:2]) / 2
    for p in parts:
        if p.get("pos"):
            p["pos"] = [a * b for a, b in zip(p["pos"], k)]
        if p["shape"] == "loft":
            p["sections"] = [[x * k[0], a * k[1], b * k[1], c * k[2], d * k[2]] for x, a, b, c, d in p["sections"]]
            p["size"] = [q * m for q in p["size"]]
        elif p["shape"] == "tube":
            p["path"], p["size"] = [[a * b for a, b in zip(q, k)] for q in p["path"]], [p["size"][0] * m]
        elif p["shape"] in ("box", "round"):
            p["size"] = [a * b for a, b in zip(p["size"], k)]
        elif p["shape"] == "wheel":
            p["size"] = [p["size"][0] * k[1], p["size"][1] * k[2]]
        else:
            p["size"] = [q * m for q in p["size"]]
    return parts


def _turn(r):
    a, b, c = (math.radians(q) for q in r)
    cx, sx, cy, sy, cz, sz = math.cos(a), math.sin(a), math.cos(b), math.sin(b), math.cos(c), math.sin(c)
    return [[cy * cz, -cy * sz, sy], [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy], [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy]]   # three.js의 XYZ 차례


def _mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)] for i in range(3)]


def _back(m):
    """회전 행렬 → XYZ 각도(도)."""
    y = math.asin(max(-1, min(1, m[0][2])))
    if abs(m[0][2]) < .99999:
        return [math.degrees(q) for q in (math.atan2(-m[1][2], m[2][2]), y, math.atan2(-m[0][1], m[0][0]))]
    return [math.degrees(math.atan2(m[2][1], m[1][1])), math.degrees(y), 0.0]


def expand(parts):
    """완성 모형을 조각들로 푼다. 나머지 조각은 그대로."""
    out = []
    for p in parts if isinstance(parts, list) else []:
        if not isinstance(p, dict) or p.get("shape") not in KITS:
            out.append(p)
            continue
        at = p["pos"] if isinstance(p.get("pos"), list) and len(p["pos"]) == 3 and all(map(_num, p["pos"])) else [0, 0, 0]
        r = p["rot"] if isinstance(p.get("rot"), list) and len(p["rot"]) == 3 and all(map(_num, p["rot"])) else [0, 0, 0]
        m = _turn(r)
        for q in {"car": car, "phone": phone, "paper": paper}[p["shape"]](p):
            c = q.get("pos") or [0, 0, 0]
            q["pos"] = [round(at[i] + sum(m[i][k] * c[k] for k in range(3)), 4) for i in range(3)]
            if any(r):
                q["rot"] = [round(x, 3) for x in _back(_mul(m, _turn(q.get("rot") or [0, 0, 0])))]
            if p.get("group"):
                q["group"] = p["group"]
            out.append(q)
    return out


def unpack(v):
    """object 장면의 완성 모형을 푼다 (제자리에서). 누워 있는 종이만 있으면 위에서 내려다본다."""
    parts = v.get("parts")
    kit = [p for p in parts if isinstance(p, dict) and p.get("shape") in KITS] if isinstance(parts, list) else []
    if not kit:
        return v
    if not v.get("view") and all(p["shape"] == "paper" and not p.get("stand") for p in kit) and len(kit) == len(parts):
        v["view"] = "top"
    v["kit"] = sorted({p["shape"] for p in kit})
    v["parts"] = expand(parts)
    return v
