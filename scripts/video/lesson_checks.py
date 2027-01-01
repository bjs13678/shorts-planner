"""교훈을 '지켜야 통과되는 검사'로 바꾸는 표 (data/lesson_checks.json) 읽기.

기획 비서가 교훈을 얻은 그 자리에서 이 표에 한 칸을 넣으면, 바로 다음 편부터 story_check.py가 걸러 내고
scoreboard.py가 그 교훈이 정말 효과가 있었는지 잰다. 코드를 고칠 필요가 없다.

    {"id": "sports-scene2-numbers",      영어 이름표
     "account": "sports",                sports · econ · aitech · all
     "where": "scene2",                  first(맨 첫 그림·첫 문장) · scene2 · answer · twist · end · any
     "ban": ["stat", "screen:score"],    이 자리에 있으면 안 되는 그림 ("종류" 또는 "종류:세부")
     "need": ["photo", "clip"],          이 중 하나는 있어야 하는 그림
     "ban_say": "혼자|저절로",            이 자리의 말에 있으면 안 되는 말 (정규식)
     "need_say": "…",                    있어야 하는 말 (정규식)
     "level": "규칙",                     규칙이면 '고칠 것', 가설이면 '살펴볼 것'
     "why": "…",                         왜 그런지와 대신 무엇을 넣을지
     "from": "…",                        우리 숫자
     "since": "2027-01-01",              이 날짜 영상부터 본다
     "measure": "scene2_drop"}           효과를 잴 숫자: skip(3초 넘김) · watch(인스타 평균 초) · scene2_drop(둘째 장면에서 1초마다 나간 %)
ban·need·ban_say·need_say 중 하나는 있어야 한다.
"""
import json
import re
from pathlib import Path

FILE = Path(__file__).resolve().parents[2] / "data" / "lesson_checks.json"
WHERE = ("first", "scene2", "answer", "twist", "end", "any")
MEASURES = ("skip", "watch", "scene2_drop")
SPOT = {"first": "첫 장면", "scene2": "둘째 장면", "answer": "답 장면", "twist": "반전 장면", "end": "마지막 장면", "any": "영상"}


def load(path=FILE):
    """(쓸 수 있는 검사, 잘못 적힌 줄 설명)."""
    if not Path(path).exists():
        return [], []
    try:
        rows = json.loads(Path(path).read_text(encoding="utf-8"))["checks"]
    except (ValueError, KeyError, TypeError) as e:
        return [], [f"data/lesson_checks.json을 읽을 수 없다 ({e}). 형식을 고친다"]
    good, wrong = [], []
    for c in rows:
        name, why = c.get("id", "이름 없음") if isinstance(c, dict) else "?", ""
        if not isinstance(c, dict) or not c.get("id") or not c.get("why"):
            why = "id와 why가 있어야 한다"
        elif c.get("where") not in WHERE:
            why = f"where는 {'·'.join(WHERE)} 중 하나다"
        elif not any(c.get(k) for k in ("ban", "need", "ban_say", "need_say")):
            why = "ban·need·ban_say·need_say 중 하나는 있어야 한다"
        elif c.get("measure", "skip") not in MEASURES:
            why = f"measure는 {'·'.join(MEASURES)} 중 하나다"
        else:
            try:
                for k in ("ban_say", "need_say"):
                    re.compile(c.get(k) or "")
            except re.error as e:
                why = f"{k} 정규식이 잘못됐다 ({e})"
        if why:
            wrong.append(f"data/lesson_checks.json의 '{name}': {why}")
        else:
            good.append(c)
    return good, wrong


def tags(v):
    """그림 하나의 이름표: {'screen', 'screen:score'} 처럼."""
    t, src = v.get("type") or "", v.get("src") if isinstance(v.get("src"), dict) else {}
    more = [v.get("kind"), v.get("do"), v.get("who"), src.get("cine"), "stock" if "stock" in src else None, "commons" if src.get("commons") or src.get("commons_search") else None,
            *(k for k in ("score", "settings", "ticker", "calendar") if v.get(k))]
    return {t} | {f"{t}:{x}" for x in more if isinstance(x, str) and x}


def spots(spec, where):
    """검사할 자리의 (말, [그림 …]) 목록."""
    scenes = spec.get("scenes") or []
    full = lambda s: (s.get("caption") or s.get("say") or "", [x for x in (s.get("visual") or {}, *(s.get("shots") or [])) if isinstance(x, dict)])  # noqa: E731
    if where == "first":
        return [(full(s)[0], full(s)[1][:1]) for s in scenes[:1]]
    if where == "scene2":
        return [full(s) for s in scenes[1:2]]
    if where in ("answer", "twist"):
        return [full(s) for s in scenes if s.get("beat") == where]
    if where == "end":
        return [full(s) for s in scenes[-1:]]
    return [full(s) for s in scenes]


def mine(c, account):
    a = c.get("account") or "all"
    return account in a if isinstance(a, list) else a in ("all", account)


def broken(c, spec):
    """이 영상이 검사를 어겼으면 무엇 때문인지 한 줄, 지켰으면 ''. 해당 없는 영상은 None."""
    at = spots(spec, c["where"])
    if not mine(c, spec.get("account")) or not at:
        return None
    words, seen = " ".join(w for w, _ in at), [tags(v) for _, vs in at for v in vs]
    had = sorted({b for b in c.get("ban") or [] for t in seen if b in t})
    if had:
        return f"{', '.join(had)} 그림이 있다"
    if c.get("need") and not any(n in t for n in c["need"] for t in seen):
        return f"{', '.join(c['need'])} 중 하나가 없다"
    m = re.search(c["ban_say"], words) if c.get("ban_say") else None
    if m:
        return f"\"{m.group(0)}\"라고 말한다"
    if c.get("need_say") and not re.search(c["need_say"], words):
        return f"\"{c['need_say']}\"에 맞는 말이 없다"
    return ""
