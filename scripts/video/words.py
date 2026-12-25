"""내레이션(voice.wav + timing.json)과 대본으로 자막 단어마다 시작·끝 시각을 정한다.

음성 인식 없이 계산만으로 맞춘다:
1. 장면의 말(say)을 쉼표·마침표 단위 구절로 나누고, 실제 음성에서 쉬는 구간을 찾아 구절 경계에 맞춘다.
2. 구절 안에서는 자막 단어(caption)를 읽는 데 걸리는 음절 수 비율로 시간을 나눈다.
3. 자막 한 화면(page)은 구절 경계에서 끊고 글자 수가 넘치면 나눈다 (한 줄, 2~4단어).
4. 핵심 단어(pop)는 그 말을 하는 순간 큰 글자로 찍힌다. 장면의 "pop"에 적은 말(숫자·이름)을 쓰고,
   "pop"이 없으면 자막에서 가장 눈에 띄는 숫자를 하나 고른다 ("pop": []이면 쓰지 않음).
   화면에 이미 큰 글자로 나와 있는 말은 두 번 찍지 않는다.
   큰 글자로 뽑고 남은 말("항소하겠다고"의 "하겠다고")은 버리지 않고 같은 상자에 작게 붙인다 (pre·post).
"""
import json
import re
import wave
from pathlib import Path

import numpy as np

CLAUSE = re.compile(r"(?<=[,.?!])\s+")
PAGE_CHARS = 11  # 자막 한 화면 최대 글자 수 (공백 제외, 한 줄에 들어가게)
LAST_CHARS = 13  # 마지막 한 단어만 따로 남을 때는 여기까지 한 줄에 붙인다
SIDE_CHARS = 9  # 큰 글자 위나 아래에 작게 붙는 말의 최대 글자 수
TAIL_CHARS = 12  # 뒷말이 이만큼이면 따로 떼지 않고 큰 글자 아래에 통째로 붙인다 (따옴표·마침표 제외)
POP_CHARS = 12  # 큰 글자 최대 글자 수 (공백 제외)
POP_HOLD = 0.8  # 큰 글자가 떠 있어야 하는 최소 시간(초)
BIG_TEXT = {"hook", "stat", "headline", "message", "photo", "clip"}  # 화면에 이미 큰 글자가 있는 장면

# 숫자 뒤에 붙는 말: 큰 수(조·억·만·천)와 세는 말. '엔'은 "18일엔"의 조사와 헷갈리지 않게 숫자·큰 수 바로 뒤에서만 화폐로 본다
COUNT = (r"(?:%p|%|퍼센트|포인트|가구|켤레|마리|호|원|달러|센트|유로|위안|(?<=[\d조억만천백])엔|명|개월|개|배|곳|건|년|월|일|시간|시|분|초|위|점(?!슛)|골|경기|"
         r"연승|연패|승|패|세|살|층|회|번|차|주|대|장|석|표|편|척|종|단계|나노|kg|km|cm|mm|nm|GB|TB|MW|GW)")
UNIT = rf"(?:[조억만천백]|{COUNT})"
JOSA = r"(?:은|는|이|가|을|를|에|의|로|으로|과|와|도|만|까지|부터|보다|뿐|꼴|씩|나|이나|쯤|예|였|죠|어치|짜리).{0,4}"
NUMBER = re.compile(rf"^['\"‘“(]*((?:약|총)?[A-Za-z]*-?[+\-−]?\d[\d,.]*(?<![,.])(?:{UNIT})*(?:[~∼-]\d[\d,.]*(?<![,.])(?:{UNIT})*)?)")
UNIT_ONLY = re.compile(rf"^(?!위|주[^,.\s]|시|분|초)([조억만천백]*(?:{COUNT}|엔))(?:{JOSA})?[.,?!]*$")  # "1만 3천 위에서"의 '위'는 단위가 아님
STRONG = re.compile(r"%|퍼센트|포인트|가구|켤레|[조억만천]|원|달러|센트|유로|위안|명|배|위|점|골|연승|연패|나노|GB|TB|MW|GW")
DATE = re.compile(r"^\d[\d,.]*(?:개월|시간|년|월|일|시|분|초|주|회|번|차)$")
# 뒷말과 떨어지면 어색한 말 (여기서 자막을 끊지 않는다)
BIND_NEXT = re.compile(r"^(?:.|[\d,.]+[조억만천백]*|몇|어느|모든|다른|새로|아무|제일|가장|안쪽|바깥쪽|이런|그런|저런|어떤|무슨|원래|이미|아주|매우|너무|바로|직접|지난|이번|다음|여러)$")
BIND_PREV = re.compile(rf"^(?:수|것|게|건|걸|거|줄|채|뿐|만|중|치|등|때|데|적|셈|씩|쯤|새|간|안|밖|뒤|전|후|밤|날|번|{COUNT})(?:{JOSA})?[.,?!]*$")
# 앞말에 기대는 말: 떼면 뜻이 뒤집히거나("불법이 | 아닌") 동사가 갈라진다("붙어 | 있는")
LEAN_PREV = re.compile(r"^(?:아니|아닌|아닙|않|없|못|있|싶|했|했던|하는|한다|하게|됐|된다|되는|줬|준다|버렸|버린|보여요|거예요|거죠|셈이)")
# 말이 자연스럽게 쉬는 자리: 조사나 이음말로 끝난 단어 뒤 (이름씨 한가운데서 끊지 않는다)
REST_AT = re.compile(r"(?:[,.?!)]|[은는이가을를에로와과도만고며면서때게니데자려]|까지|부터|보다|처럼|마다|해|돼|지만|라)['\"’”]*$")
# 큰 글자 뒤에 이것만 남으면 떼어도 뜻이 같다 (나머지 끝말은 작게 붙여 보여 준다)
PLAIN_JOSA = re.compile(r"^(?:은|는|이|가|을|를)?$")
TRIM = "'\"‘’“”.,?!"


def _syllables_say(text):
    """말(say)은 숫자도 한글로 적혀 있으니 글자 수가 곧 음절 수."""
    return max(1, len(re.sub(r"[^가-힣A-Za-z0-9]", "", text)))


def _syllables_caption(tok):
    """자막 단어를 소리 내어 읽을 때의 음절 수 추정 (숫자·기호 포함)."""
    n = len(re.findall(r"[가-힣]", tok))
    n += 1.5 * len(re.findall(r"[A-Za-z]", tok))
    digits = re.sub(r"[^0-9]", "", tok)
    if digits:
        whole = tok.split(".")[0]
        n += 1.6 * len(re.sub(r"[^0-9]", "", whole))  # 오천삼백오십일: 자리마다 약 1.6음절
        n += 1.2 * (len(digits) - len(re.sub(r"[^0-9]", "", whole)))  # 소수점 아래는 한 자리씩
        n += tok.count(".")  # 점
    n += 3 * tok.count("%")  # 퍼센트
    n += 3 * len(re.findall(r"%p", tok))  # 포인트
    return max(0.6, n)


def _load_rms(wav_path, hop=0.02):
    with wave.open(str(wav_path)) as w:
        sr = w.getframerate()
        a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
        if w.getnchannels() > 1:
            a = a.reshape(-1, w.getnchannels()).mean(axis=1)
    n = int(sr * hop)
    frames = len(a) // n
    rms = np.sqrt((a[: frames * n].reshape(frames, n) ** 2).mean(axis=1) + 1e-12)
    return rms, hop


def _pauses(rms, hop, t0, t1, thr, min_len=0.09):
    """[t0, t1] 안에서 소리가 thr 아래로 min_len 이상 내려간 구간들."""
    i0, i1 = int(t0 / hop), min(len(rms), int(t1 / hop))
    quiet = rms[i0:i1] < thr
    out, run = [], None
    for k, q in enumerate(quiet):
        if q and run is None:
            run = k
        elif not q and run is not None:
            if (k - run) * hop >= min_len:
                out.append(((i0 + run) * hop, (i0 + k) * hop))
            run = None
    return out


def _voiced_span(rms, hop, t0, t1, thr):
    i0, i1 = int(t0 / hop), min(len(rms), int(t1 / hop))
    idx = np.where(rms[i0:i1] >= thr)[0]
    if len(idx) == 0:
        return t0, t1
    return (i0 + idx[0]) * hop, (i0 + idx[-1] + 1) * hop


def _flat(x):
    return re.sub(r"[\s'\"‘’“”.,?!]", "", x)


def _tokens(clause):
    """자막 구절을 단어로. 괄호는 앞말에서 떼어 따로 둔다 ("여덟(약 80%)은" → "여덟" "(약" "80%)은")."""
    return re.sub(r"(?<=[^\s(])\(", " (", clause).split()


def _unspoken(toks):
    """괄호 속 말은 소리 내어 읽지 않으므로 시간을 거의 주지 않는다: 단어마다 (괄호에 걸렸나, 괄호 뒤에 읽는 글자)."""
    out, depth = [], 0
    for t in toks:
        inside = depth > 0 or t.startswith("(")
        depth = max(0, depth + t.count("(") - t.count(")"))
        out.append((inside, t.rsplit(")", 1)[1] if inside and ")" in t else ""))
    return out


def _on_screen(visual):
    """장면 화면에 이미 큰 글자로 나오는 말 (큰 글자 장면이 아니면 빈 글)."""
    v = visual or {}
    if v.get("type") not in BIG_TEXT:
        return ""
    return _flat("".join([*(v.get("lines") or []), v.get("value") or "", v.get("unit") or "", v.get("delta") or ""]))


def _auto_pop(toks):
    """자막 단어들에서 가장 눈에 띄는 숫자 하나: (첫 단어, 마지막 단어, 큰 글자). 날짜·시각뿐이면 고르지 않는다."""
    best, i = None, 0
    while i < len(toks):
        m = NUMBER.match(toks[i])
        if not m:
            i += 1
            continue
        run = [(i, m.group(1))]
        while m and m.end() == len(toks[i]) and i + 1 < len(toks):  # "10년 310억 원"처럼 이어지는 숫자·단위
            m = NUMBER.match(toks[i + 1])
            unit = UNIT_ONLY.match(toks[i + 1]) if not m and re.search(r"[\d조억만천백]$", run[-1][1]) else None
            if m or unit:
                i += 1
                run.append((i, (m or unit).group(1)))
        i += 1
        while len(run) > 1 and DATE.match(run[0][1]) and re.search(r"월|일|시|분", run[0][1]):  # "18일 5,040억" → 5,040억
            run.pop(0)
        text = " ".join(t for _, t in run)
        if all(DATE.match(t) for _, t in run) or len(_flat(text)) > POP_CHARS:
            continue
        score = (2 if STRONG.search(text) else 0) + min(1.5, 0.3 * len(re.sub(r"\D", "", text)))
        if score >= 1 and (best is None or score >= best[0]):
            best = (score, run[0][0], run[-1][0], text)
    return best and best[1:]


def _rest(toks, a, b, text):
    """단어 a~b에서 큰 글자(text)를 빼고 남는 앞말·뒷말: "항소하겠다고"에서 "항소" → ("", "하겠다고")."""
    raw = [(j, i) for j in range(a, b + 1) for i, ch in enumerate(toks[j]) if _flat(ch)]
    key = _flat(text)
    at = "".join(toks[j][i] for j, i in raw).find(key)
    if at < 0:
        return "", ""
    (_, i0), (_, i1) = raw[at], raw[at + len(key) - 1]
    pre, post = toks[a][:i0].strip(TRIM), toks[b][i1 + 1:]
    end = re.search(r"[.?!]$", post)
    post = post.strip(TRIM)
    if PLAIN_JOSA.match(post):   # 은·는·을 같은 조사만 남으면 떼도 뜻이 같다
        post = ""
    return pre, post + (end.group(0) if post and end else "")


def find_pops(scene, clauses):
    """구절별 단어 목록 → [(첫 단어, 마지막 단어, 큰 글자)] (단어 번호는 장면 전체 기준)."""
    toks = [t for c in clauses for t in c]
    want = scene.get("pop")
    if want is None:
        got = _auto_pop(toks)
        found = [got] if got else []
    else:
        found = []
        for phrase in ([want] if isinstance(want, str) else want)[:2]:
            key = _flat(str(phrase))
            if not key or len(key) > POP_CHARS:
                continue
            flat, owner = "", []
            for j, t in enumerate(toks):
                f = _flat(t)
                flat += f
                owner += [j] * len(f)
            at = flat.find(key)
            if at >= 0:
                found.append((owner[at], owner[at + len(key) - 1], str(phrase).strip()))
    shown = _on_screen(scene.get("visual"))
    ends, n = [], 0
    for c in clauses:
        ends.append((n, n + len(c) - 1))
        n += len(c)
    out = []
    for a, b, text in sorted(found):
        if _flat(text) in shown or any(a <= y and x <= b for x, y, _ in out):
            continue
        if any(lo <= a and b <= hi for lo, hi in ends):  # 구절을 넘어가는 말은 쓰지 않는다
            out.append((a, b, text))
    return out


def _tear(here, nxt):
    """이 두 단어 사이에서 자막을 끊으면 얼마나 어색한가 (0이면 자연스러운 자리)."""
    if BIND_NEXT.match(here) or (BIND_PREV.match(nxt) and nxt != "세"):   # "세 배"의 '세'는 앞말의 단위가 아니다
        return 15
    if LEAN_PREV.match(nxt.lstrip(TRIM)):
        return 12
    return 0 if REST_AT.search(here) else 4


def _quoted(idx, words):
    """따옴표로 묶인 짧은 말('수신 끔')의 안쪽 자리들. 여기서 끊으면 메뉴 이름 같은 말이 두 화면으로 갈라진다."""
    inside, start = set(), None
    for k, j in enumerate(idx):
        t = words[j]["t"]
        if start is None and re.match(r"^\(?['\"‘“]", t):
            start = k
        if start is not None and re.search(r"[^(]['\"’”]", t):   # 닫는 따옴표
            if _chars(idx[start:k + 1], words) <= LAST_CHARS:
                inside |= set(range(start + 1, k + 1))
            start = None
    return inside


def _split(idx, words):
    """단어 번호들을 한 줄(PAGE_CHARS)에 들어가게 나눈다. 글자 수가 고르고, 붙어야 할 말이 갈라지지 않는 곳에서 끊는다."""
    if not idx:
        return []
    n = [len(words[j]["t"]) for j in idx]
    if len(idx) > 1 and PAGE_CHARS < sum(n) <= LAST_CHARS:   # 한두 글자 넘칠 뿐이면 한 줄로 ("연봉은 10억으로 뛰었어요.")
        return [list(idx)]
    target = sum(n) / max(1, -(-sum(n) // PAGE_CHARS))
    quoted = _quoted(idx, words)
    best = [(0.0, 0)] + [(float("inf"), 0)] * len(idx)
    for e in range(1, len(idx) + 1):
        for b in range(e):
            size = sum(n[b:e])
            over = max(0, size - PAGE_CHARS) if e - b > 1 else 0
            cost = best[b][0] + 3 + 0.12 * (size - target) ** 2 + 3 * min(over, LAST_CHARS - PAGE_CHARS) + 12 * max(0, over - (LAST_CHARS - PAGE_CHARS))
            if e < len(idx):
                cost += _tear(words[idx[e - 1]]["t"], words[idx[e]]["t"]) + (15 if e in quoted else 0)
            elif b and e - b == 1 and size <= 5:   # 마지막에 짧은 한 단어("했어요.")만 혼자 남지 않게
                cost += 6
            if cost < best[e][0]:
                best[e] = (cost, b)
    out, e = [], len(idx)
    while e:
        out.append(idx[best[e][1]:e])
        e = best[e][1]
    return out[::-1]


def _chars(idx, words):
    return sum(len(words[j]["t"]) for j in idx)


def _tail(b, stop, a, words, scene_end):
    """큰 글자(단어 a~b) 아래에 작게 붙일 뒷말. 짧게 남으면 통째로, 아니면 큰 글자가 읽힐 만큼만 (붙어야 할 말은 가르지 않는다)."""
    end = lambda j: words[j + 1]["s"] if j + 1 < len(words) else scene_end + 0.4  # noqa: E731
    rest = list(range(b + 1, stop))
    if not rest or sum(len(_flat(words[j]["t"])) for j in rest) <= TAIL_CHARS:
        return rest
    if end(b) - words[a]["s"] >= POP_HOLD:
        return []
    best = (float("inf"), [])
    for n in range(0, len(rest)):   # 여기까지 붙이고 끊었을 때의 어색함 + 너무 금방 지나가는 벌점
        got = rest[:n]
        if _chars(got, words) > TAIL_CHARS:
            break
        last = got[-1] if got else b
        cost = _tear(words[last]["t"], words[last + 1]["t"]) + 14 * max(0, POP_HOLD - (end(last) - words[a]["s"])) + 0.6 * n
        if cost < best[0]:
            best = (cost, got)
    return best[1]


def paginate(clause_idx, words, pops, scene_end):
    """구절마다 자막 화면을 만든다. 큰 글자(pop)가 있는 화면은 앞말이나 뒷말을 작게 한 줄만 붙인다."""
    pages, marks = [], []
    for idx in clause_idx:
        keys = [p for p in pops if idx and idx[0] <= p[0] <= idx[-1]]
        pos = idx[0] if idx else 0
        for a, b, text, *_ in keys:
            if a < pos:  # 앞의 큰 글자가 뒷말로 이미 가져감
                continue
            before = _split(list(range(pos, a)), words)
            stop = min([k[0] for k in keys if k[0] > b] + [idx[-1] + 1])
            tail = _tail(b, stop, a, words, scene_end)
            head = []
            if before and _chars(before[-1], words) <= SIDE_CHARS:
                shown = words[a]["s"] - words[before[-1][0]]["s"]
                if not tail or shown < 0.45:   # 뒷말이 있으면 앞말은 제 화면을 갖는다 (너무 짧으면 같이 둔다)
                    head = before.pop()
            pre, post = _rest([w["t"] for w in words], a, b, text)
            pages += before + [head + list(range(a, b + 1)) + tail]
            marks += [None] * len(before) + [{"a": a, "b": b, "t": text, **({"pre": pre} if pre else {}), **({"post": post} if post else {})}]
            pos = (tail or [b])[-1] + 1
        rest = _split(list(range(pos, idx[-1] + 1)), words) if idx else []
        pages += rest
        marks += [None] * len(rest)
    # 너무 짧게 번쩍이는 화면은 옆 화면과 합친다
    k = 0
    while k < len(pages) - 1:
        short = words[pages[k + 1][0]]["s"] - words[pages[k][0]]["s"] < 0.45
        if short and not marks[k] and not marks[k + 1] and _chars(pages[k] + pages[k + 1], words) <= PAGE_CHARS + 2:
            pages[k:k + 2] = [pages[k] + pages[k + 1]]
            marks[k:k + 2] = [None]
        else:
            k += 1
    return pages, marks


def scene_words(scene, tm, rms, hop, thr):
    say_cl = [c for c in CLAUSE.split(scene["say"].strip()) if c]
    cap_cl = [c for c in CLAUSE.split(scene.get("caption", scene["say"]).strip()) if c]
    if len(say_cl) != len(cap_cl):  # 구절 수가 다르면 한 덩어리로
        say_cl, cap_cl = [" ".join(say_cl)], [" ".join(cap_cl)]

    v0, v1 = _voiced_span(rms, hop, tm["start"], tm["speech_end"] + 0.1, thr)
    weights = np.array([_syllables_say(c) for c in say_cl], dtype=float)
    expect = v0 + (v1 - v0) * np.cumsum(weights)[:-1] / weights.sum()  # 구절 경계 예상 시각

    pauses = _pauses(rms, hop, v0, v1, thr)
    bounds, used = [], set()
    for k, e in enumerate(expect):  # 예상 시각 근처의 쉼을 순서대로 고른다
        lo = bounds[-1][1] if bounds else v0
        cand = [(abs((p[0] + p[1]) / 2 - e), i, p) for i, p in enumerate(pauses)
                if i not in used and p[0] > lo and abs((p[0] + p[1]) / 2 - e) < 0.3 * (v1 - v0)]
        if cand:
            _, i, p = min(cand)
            used.add(i)
            bounds.append(p)
        else:
            bounds.append((e, e))

    words, clause_idx = [], []
    edges = [v0] + [b for p in bounds for b in p] + [v1]
    toks_of = [_tokens(text) for text in cap_cl]
    for c, toks in enumerate(toks_of):
        c0, c1 = edges[2 * c], edges[2 * c + 1]
        # 자막에만 있는 괄호 속 말("(약 80%)은")은 읽지 않으니 뒤에 붙은 조사만큼만 시간을 준다
        silent = _unspoken(toks) if "(" not in say_cl[c] else [(False, "")] * len(toks)
        w = np.array([max(0.3, float(len(re.findall(r"[가-힣]", after)))) if quiet else _syllables_caption(t) for t, (quiet, after) in zip(toks, silent)])
        cum = np.concatenate([[0], np.cumsum(w)]) / w.sum()
        first = len(words)
        for j, t in enumerate(toks):
            words.append({"t": t, "s": round(c0 + (c1 - c0) * cum[j], 3), "e": round(c0 + (c1 - c0) * cum[j + 1], 3)})
        clause_idx.append(list(range(first, len(words))))
    pages, marks = paginate(clause_idx, words, find_pops(scene, toks_of), tm["speech_end"])
    return words, pages, marks


def build(spec, audio_dir):
    audio_dir = Path(audio_dir)
    timing = json.loads((audio_dir / "timing.json").read_text(encoding="utf-8"))
    rms, hop = _load_rms(audio_dir / "voice.wav")
    thr = max(float(np.percentile(rms, 95)) * 0.08, 0.004)
    scenes = []
    for sc, tm in zip(spec["scenes"], timing["scenes"]):
        words, pages, pops = scene_words(sc, tm, rms, hop, thr)
        scenes.append({**tm, "words": words, "pages": pages, "pops": pops})
    return {"duration": timing["duration"], "scenes": scenes}


if __name__ == "__main__":
    import sys
    spec = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    r = build(spec, sys.argv[2])
    for s in r["scenes"]:
        print(f"[{s['start']:.2f}-{s['speech_end']:.2f}]")
        for p, k in zip(s["pages"], s["pops"]):
            print("   ", " ".join(f"{s['words'][i]['t']}({s['words'][i]['s']:.2f})" for i in p), f"  ★ {k.get('pre', '')}[{k['t']}]{k.get('post', '')}" if k else "")
