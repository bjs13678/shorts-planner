"""지도 장면용 나라 경계 데이터 만들기 (한 번만 돌리면 됨).

원본: Natural Earth 1:50m Admin-0 countries (퍼블릭 도메인, naturalearthdata.com)
  https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson
쓰는 법: python3 scripts/video/make_map.py <받은 geojson> video/src/three/mapdata.json

나라마다 코드(ADM0_A3)·한국어 이름·이름 자리·경계선(단순화, 경위도 소수 둘째 자리)만 남긴다.
"""
import json
import math
import sys

TOL = 0.06  # 단순화 허용 오차(도). 화면에서 1px 아래

# 화면에 쓰는 짧은 한국어 이름 (원본 NAME_KO는 정식 국호)
SHORT = {"KOR": "한국", "PRK": "북한", "CHN": "중국", "TWN": "대만", "USA": "미국", "GBR": "영국", "RUS": "러시아", "DEU": "독일",
         "FRA": "프랑스", "JPN": "일본", "VNM": "베트남", "IND": "인도", "SAU": "사우디", "ARE": "UAE", "AUS": "호주", "CAN": "캐나다",
         "MEX": "멕시코", "BRA": "브라질", "ITA": "이탈리아", "ESP": "스페인", "NLD": "네덜란드", "CHE": "스위스", "SGP": "싱가포르",
         "IDN": "인도네시아", "THA": "태국", "PHL": "필리핀", "MYS": "말레이시아", "TUR": "튀르키예", "UKR": "우크라이나", "ISR": "이스라엘",
         "IRN": "이란", "EGY": "이집트", "ZAF": "남아공", "ARG": "아르헨티나", "POL": "폴란드", "SWE": "스웨덴", "NOR": "노르웨이",
         "MNG": "몽골", "KAZ": "카자흐스탄", "QAT": "카타르", "KWT": "쿠웨이트", "IRQ": "이라크", "PAK": "파키스탄", "BGD": "방글라데시",
         "NZL": "뉴질랜드", "HKG": "홍콩"}


def simplify(pts, tol):
    if len(pts) < 4:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a]
        bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy) or 1e-12
        best, bi = -1.0, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            d = abs(dy * px - dx * py + bx * ay - by * ax) / L if (dx or dy) else math.hypot(px - ax, py - ay)
            if d > best:
                best, bi = d, i
        if best > tol and bi > 0:
            keep[bi] = True
            stack += [(a, bi), (bi, b)]
    return [p for p, k in zip(pts, keep) if k]


def ring(r):
    out = simplify([(round(x, 2), round(y, 2)) for x, y in r], TOL)
    # 연속 중복 제거, 닫는 점 제거
    dedup = [out[0]]
    for p in out[1:]:
        if p != dedup[-1]:
            dedup.append(p)
    if len(dedup) > 1 and dedup[0] == dedup[-1]:
        dedup.pop()
    return [c for p in dedup for c in p] if len(dedup) >= 3 else None


def area(r):
    return abs(sum(r[i] * r[(i + 3) % len(r)] - r[(i + 2) % len(r)] * r[i + 1] for i in range(0, len(r), 2))) / 2


def main(src, dst):
    gj = json.load(open(src, encoding="utf-8"))
    out = []
    for f in gj["features"]:
        p, g = f["properties"], f["geometry"]
        if not g:
            continue
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        shapes = []
        for poly in polys:
            rings = [ring(r) for r in poly]
            if not rings[0] or area(rings[0]) < 0.02:  # 아주 작은 섬은 뺀다
                continue
            shapes.append([r for r in rings if r])
        code = p.get("ADM0_A3") or p.get("ISO_A3")
        if not shapes:
            continue
        out.append({
            "c": code,
            "n": SHORT.get(code) or p.get("NAME_KO") or p.get("NAME"),
            "e": p.get("NAME"),
            "l": [round(p.get("LABEL_X", 0), 2), round(p.get("LABEL_Y", 0), 2)],
            "p": shapes,
        })
    out.sort(key=lambda x: x["c"])
    json.dump({"source": "Natural Earth 1:50m (public domain)", "countries": out}, open(dst, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    pts = sum(len(r) // 2 for c in out for s in c["p"] for r in s)
    print(f"{len(out)}개 나라, 점 {pts}개 → {dst}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
