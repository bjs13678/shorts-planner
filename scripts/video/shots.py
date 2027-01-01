"""한 장면(말 한 줄) 안에서 그림을 여러 번 바꾼다.

장면의 "visual"이 첫 그림이고, "shots"에 그다음 그림을 차례로 적는다 (장면마다 최대 3개 더).
    {"say": "...", "caption": "...", "visual": {첫 그림}, "shots": [{둘째 그림, "cue": "자막 속 말"}, {셋째 그림}]}
"cue"가 있으면 그 말을 하는 순간에, 없으면 시간을 고르게 나눠 가까운 말머리에서 바뀐다. 소리와 자막은 끊기지 않고 이어진다.

미러링(첫 장면을 마지막에 다시 보여 주기)은 {"type": "again"}으로 적는다. 첫 그림이 되감기와 함께 다시 나온다.
첫 장면의 둘째 그림(움직이는 그림 다음에 나온 주인공 사진)을 다시 보여 주려면 {"type": "again", "pic": 2}로 적는다.
장면의 "beat"는 이야기에서 맡은 자리다: "answer"(궁금증이 풀리는 장면), "twist"(풀린 바로 다음의 반전).

영상을 만들 때는 그림마다 한 장면으로 펴서(flatten) 자료를 받고, 말 시각을 알게 된 뒤 자막 시각을 나눠 준다(split).
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import kits  # noqa: E402

MAX_EXTRA = 3
MIN_SHOT = 0.7  # 이보다 짧은 그림은 뺀다 (초)
# 글자를 읽어야 하는 그림이 적어도 떠 있을 시간 (2026-12-26 로또 편의 알림 화면이 1.0초, 큰 글자가 1.4초 만에 지나감)
READ = {"flow": 2.2, "points": 2.0, "quote": 2.0, "screen": 1.7, "headline": 1.7, "compare": 1.7, "source": 1.7, "chart": 1.7, "stat": 1.4}


def read_time(v):
    """이 그림을 다 읽는 데 드는 시간(초). 점수가 차례로 바뀌는 점수판은 바뀌는 수만큼 더 든다."""
    steps = ((v or {}).get("score") or {}).get("steps") if isinstance((v or {}).get("score"), dict) else None
    return 1.2 + 0.7 * min(5, len(steps)) if isinstance(steps, list) and len(steps) > 1 else READ.get((v or {}).get("type"), 0)


KEEP = 0.9      # 그 시간을 내주는 앞 그림에 남겨 둘 시간
BEDS = {"crowd", "city", "factory", "room", "rain", "clock", "heartbeat", "관중", "거리", "공장", "웅성거림", "비", "시계", "심장"}


def again(spec):
    """{"type": "again"}을 첫 장면의 그림으로 바꾼다 (제자리에서). 큰 글자와 옛 표시는 빼고, 새로 적은 표시만 붙인다."""
    opening = spec["scenes"][0] if spec.get("scenes") else {}
    pics = json.loads(json.dumps([v for v in [opening.get("visual"), *(opening.get("shots") if isinstance(opening.get("shots"), list) else [])] if isinstance(v, dict)] or [{}]))
    for sc in spec.get("scenes") or []:
        for v in [sc.get("visual"), *(sc.get("shots") if isinstance(sc.get("shots"), list) else [])]:
            if not isinstance(v, dict) or v.get("type") != "again":
                continue
            mine = {k: v[k] for k in ("mark", "cue", "focus", "title") if k in v}
            n = v.get("pic")
            first = pics[n - 1] if isinstance(n, int) and 1 <= n <= len(pics) else pics[0]
            v.clear()
            if first.get("type") in (None, "again"):
                v.update({"type": "message", "lines": [(spec.get("title_bar") or spec.get("topic") or "").split("\n")[0][:10]], **mine})
                continue
            drop = {"mark", "cue", "title", *(("lines", "highlight") if first["type"] in ("photo", "clip") else ())}
            v.update({**{k: json.loads(json.dumps(x)) for k, x in first.items() if k not in drop}, **mine, "rewind": True})
    return spec


def flatten(spec):
    """그림마다 한 장면으로 편 사본. 이미 폈으면 그대로."""
    if any("_of" in sc for sc in spec["scenes"]):
        return spec
    out = again(json.loads(json.dumps(spec)))
    flat = []
    for i, sc in enumerate(out["scenes"]):
        extra = [v for v in (sc.pop("shots", None) or []) if isinstance(v, dict) and v.get("type")][:MAX_EXTRA]
        for k, v in enumerate([sc.get("visual") or {}, *extra]):
            cue = v.pop("cue", None)
            if v.get("type") == "object":   # 완성 모형(자동차·휴대폰·종이)을 조각으로 푼다
                kits.unpack(v)
            one = {**sc, "visual": v, "_of": i, "_shot": k, "_cue": cue}
            if k and one.get("sfx"):   # 짧은 소리는 첫 그림에만, 깔리는 소리는 끝까지
                keep = [x for x in one["sfx"] if (x if isinstance(x, str) else x.get("name")) in BEDS] if isinstance(one["sfx"], list) else []
                one.pop("sfx")
                if keep:
                    one["sfx"] = keep
            flat.append(one)
    out["scenes"] = flat
    return out


def groups(flat):
    """편 장면들을 원래 장면별로 묶는다."""
    out = {}
    for sc in flat["scenes"]:
        out.setdefault(sc["_of"], []).append(sc)
    return [out[k] for k in sorted(out)]


def _flat(x):
    return re.sub(r"[\s'\"‘’“”.,?!]", "", str(x))


def word_at(words, say):
    """자막에서 그 말이 시작하는 때(초)."""
    key = _flat(say)
    if not key:
        return None
    for i in range(len(words)):
        if _flat("".join(w["t"] for w in words[i:i + 6])).startswith(key):
            return words[i]["s"]
    return next((w["s"] for w in words if key in _flat(w["t"])), None)


def split(tm, group):
    """원래 장면의 시각표(words 포함)를 그림 수만큼 나눈다 → [(장면, 시각표)]. 너무 짧은 그림은 뺀다."""
    if len(group) == 1:
        return [(group[0], tm)]
    a, b, words = tm["start"], tm["end"], tm["words"]
    cuts = [(a, group[0])]
    for k, sc in enumerate(group[1:], 1):
        want = a + (b - a) * k / len(group)
        cue = sc.get("_cue")
        t = a + cue if isinstance(cue, (int, float)) else word_at(words, cue) if cue else None
        if t is None:
            t = min((w["s"] for w in words), key=lambda s: abs(s - want), default=want)
        t = round(t - 0.04, 3)
        if t - cuts[-1][0] >= MIN_SHOT and b - t >= MIN_SHOT:
            cuts.append((t, sc))
    for k in range(len(cuts) - 1, 0, -1):   # 글자 화면이 읽기 전에 지나가면 조금 앞 말머리에서 바꾼다
        t, sc = cuts[k]
        end = cuts[k + 1][0] if k + 1 < len(cuts) else b
        need = read_time(sc.get("visual"))
        if end - t < need:
            low = cuts[k - 1][0] + max(KEEP, read_time(cuts[k - 1][1].get("visual")))
            heads = [round(w["s"] - 0.04, 3) for w in words if low <= w["s"] - 0.04 < t]
            cuts[k] = (max((h for h in heads if end - h >= need), default=min(heads, default=t)), sc)
    out = []
    for k, (t, sc) in enumerate(cuts):
        end = cuts[k + 1][0] if k + 1 < len(cuts) else b
        out.append((sc, {**tm, "start": t, "end": end, "speech_end": min(tm["speech_end"], end), **({"cut": True} if k else {})}))
    return out
