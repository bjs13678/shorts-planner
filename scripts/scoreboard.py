"""우리 성과표: 올린 영상끼리 견줘 무엇이 사람을 붙잡았고 무엇이 놓쳤는지, 교훈이 정말 효과가 있었는지 보여 준다.

    python3 scripts/scoreboard.py            # 모든 계정
    python3 scripts/scoreboard.py sports     # 한 계정

기획 비서가 실행마다 0.5단계에서 돌리고, 주제와 첫 문장을 고를 때 이 표를 쓴다. 저장된 기록만 읽는다 (인터넷 안 씀).
게시 하루 뒤 숫자부터 쓴다: 인스타 3초 넘김은 하루 뒤와 3일 뒤가 거의 같다 (2026-12 22편, 차이 최대 0.9%p).
인스타가 모르는 사람에게 보여 주지 않은 편(추천 못 받음)은 한두 명의 숫자라 뺀다.
"""
import json
import statistics as st
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "video"))
import lesson_checks  # noqa: E402

NAME = {"sports": "스포츠", "aitech": "AI·테크", "econ": "경제·시사"}
UNIT = {"skip": ("3초 넘김", "%", -1), "watch": ("인스타 평균 시청", "초", 1), "scene2_drop": ("둘째 장면에서 1초마다 나간 사람", "%", -1)}   # 이름, 단위, 좋은 쪽


def read(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def drop_of(retention, n):
    """n번째 장면에서 1초마다 그때 남은 사람의 몇 %가 나갔나."""
    g = [x for x in (retention or {}).get("scenes") or [] if x.get("n") == n]
    secs = max((x["end"] for x in g), default=0) - min((x["start"] for x in g), default=0)
    return round(100 * sum(x.get("drop") or 0 for x in g) / (g[0].get("watch_start") or 1) / secs, 1) if g and secs > 0.3 else None


def rows():
    out = []
    for f in sorted((ROOT / "data" / "analytics").glob("2*.json")):
        spec, cps = read(ROOT / "briefs" / f"{f.stem}.video.json"), read(f).get("checkpoints") or {}
        if not spec.get("scenes") or not cps:
            continue
        r = {"slug": f.stem, "account": spec.get("account"), "spec": spec, "skip": None, "watch": None, "scene2_drop": None, "yt": None, "yt_s": None, "shown": None}
        for c in (cps.get("d1") or {}, cps.get("d3") or {}):   # 3일 뒤 숫자가 있으면 그것으로 덮는다
            ig, yt = c.get("ig") or {}, c.get("yt") or {}
            i = ig.get("insights") or {}
            if i.get("reach") is not None:
                r["shown"] = ig.get("shown") == "보임" or i["reach"] >= 20
                if r["shown"]:
                    r["skip"], r["watch"] = i.get("reels_skip_rate", r["skip"]), i.get("avg_watch_s", r["watch"])
            r["yt"] = yt.get("views", r["yt"])
            if (r["yt"] or 0) >= 100:
                r["yt_s"] = (yt.get("analytics") or {}).get("averageViewDuration") or r["yt_s"]
                r["scene2_drop"] = drop_of(yt.get("retention"), 2) or r["scene2_drop"]
        out.append(r)
    return out


def mid(xs):
    xs = [x for x in xs if x is not None]
    return round(st.median(xs), 1) if xs else None


def trend(name, unit, good, xs, n=7):
    """최근 n편과 그 앞 n편의 가운데 값."""
    xs = [x for x in xs if x is not None]
    a, b = xs[-n:], xs[-2 * n:-n]
    if len(b) < 3:
        return f"  {name}: 최근 {len(a)}편 {mid(a)}{unit} (견줄 앞 편이 모자람)" if a else ""
    was, now = mid(b), mid(a)
    far = abs(now - was) >= max(0.1 * abs(was), 0.5)
    return f"  {name}: 최근 {len(a)}편 {now}{unit} ← 그 앞 {len(b)}편 {was}{unit} · {'비슷함' if not far else '좋아짐' if (now - was) * good > 0 else '나빠짐'}"


def opening(r):
    s = r["spec"]["scenes"][0]
    pics = []
    for v in (s.get("visual") or {}, *(s.get("shots") or [])):
        src = v.get("src") if isinstance(v.get("src"), dict) else {}
        what = src.get("cine") or src.get("commons") or src.get("commons_search") or src.get("stock") or v.get("do") or v.get("kind") or ""
        pics.append((v.get("type") or "") + (f"({str(what).replace('File:', '')[:30]})" if what else ""))
    return f"{r['skip']:.0f}% · {r['watch']}초 · {r['slug'][5:]} · {s.get('caption') or s.get('say')} · {' → '.join(pics)}"


def effect(c, mine):
    """교훈 하나: 어긴 편과 지킨 편의 숫자."""
    key = c.get("measure", "skip")
    name, unit, good = UNIT[key]
    did = [(r, lesson_checks.broken(c, r["spec"])) for r in mine]
    no, yes = [r[key] for r, w in did if w and r[key] is not None], [r[key] for r, w in did if w == "" and r[key] is not None]
    late = [r["slug"] for r, w in did if w and r["slug"][:10] >= c.get("since", "")]
    if len(no) >= 4 and len(yes) >= 4:
        a, b = mid(yes), mid(no)
        say = "효과 있음" if (a - b) * good >= 0.1 * abs(b) else "거꾸로 나옴: 검사를 지우고 교훈도 고친다" if (b - a) * good >= 0.1 * abs(b) else "차이 없음: 편이 더 쌓여도 같으면 지운다"
    else:
        say = "아직 편이 모자람 (양쪽 4편씩 있어야 판단)"
    num = lambda xs: f"{len(xs)}편" + (f" {mid(xs)}{unit}" if xs else "")  # noqa: E731
    return (f"  [{c.get('level', '가설')}] {c['id']}: {name} 지킨 {num(yes)} · 어긴 {num(no)} → {say}"
            + (f" · 검사가 생긴 뒤에도 어김: {', '.join(late)}" if late else ""))


def main():
    want = [a for a in sys.argv[1:] if a in NAME] or list(NAME)
    data, (checks, wrong) = rows(), lesson_checks.load()
    for w in wrong:
        print("고칠 것:", w)
    for acc in want:
        mine = [r for r in data if r["account"] == acc]
        seen = [r for r in mine if r["skip"] is not None and r["watch"] is not None]
        print(f"\n[{NAME[acc]}] 성과가 있는 {len(mine)}편 · 인스타가 모르는 사람에게 보여 준 {len(seen)}편 (최근 7편 중 {sum(bool(r['shown']) for r in mine[-7:])}편)")
        lines = [trend("3초 넘김", "%", -1, [r["skip"] for r in mine]), trend("인스타 평균 시청", "초", 1, [r["watch"] for r in mine])]
        if acc == "sports":   # 나머지 두 유튜브 채널은 추천을 못 받아 조회로 견주지 않는다
            lines += [trend("유튜브 조회", "회", 1, [r["yt"] for r in mine]), trend("유튜브 평균 시청", "초", 1, [r["yt_s"] for r in mine])]
        print("\n".join(x for x in lines if x))
        best = sorted(seen, key=lambda r: r["skip"])
        k = min(5, len(best) // 2)
        if k:
            print("  잘 붙잡은 시작 (3초 넘김 · 평균 시청 · 편 · 첫 문장 · 첫 장면 그림):")
            print("\n".join("    " + opening(r) for r in best[:k]))
            print("  놓친 시작:")
            print("\n".join("    " + opening(r) for r in best[-k:][::-1]))
        for c in checks:
            if lesson_checks.mine(c, acc):
                print(effect(c, mine))


if __name__ == "__main__":
    main()
