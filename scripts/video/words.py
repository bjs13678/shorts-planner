"""내레이션(voice.wav + timing.json)과 대본으로 자막 단어마다 시작·끝 시각을 정한다.

음성 인식 없이 계산만으로 맞춘다:
1. 장면의 말(say)을 쉼표·마침표 단위 구절로 나누고, 실제 음성에서 쉬는 구간을 찾아 구절 경계에 맞춘다.
2. 구절 안에서는 자막 단어(caption)를 읽는 데 걸리는 음절 수 비율로 시간을 나눈다.
3. 자막 한 화면(page)은 구절 경계에서 끊고 글자 수가 넘치면 나눈다.
"""
import json
import re
import wave
from pathlib import Path

import numpy as np

CLAUSE = re.compile(r"(?<=[,.?!])\s+")
PAGE_CHARS = 16  # 자막 한 화면 최대 글자 수 (공백 제외)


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

    words, pages = [], []
    edges = [v0] + [b for p in bounds for b in p] + [v1]
    for c, text in enumerate(cap_cl):
        c0, c1 = edges[2 * c], edges[2 * c + 1]
        toks = text.split()
        w = np.array([_syllables_caption(t) for t in toks])
        cum = np.concatenate([[0], np.cumsum(w)]) / w.sum()
        first = len(words)
        for j, t in enumerate(toks):
            words.append({"t": t, "s": round(c0 + (c1 - c0) * cum[j], 3), "e": round(c0 + (c1 - c0) * cum[j + 1], 3)})
        # 자막 화면 나누기: 구절 단위, 넘치면 글자 수가 고르게 몇 화면으로
        idx = list(range(first, len(words)))
        total = sum(len(words[j]["t"]) for j in idx)
        k = max(1, -(-total // PAGE_CHARS))
        target = total / k
        page, count, made = [], 0, 0
        for j in idx:
            n = len(words[j]["t"])
            if page and made < k - 1 and count + n / 2 > target:
                pages.append(page)
                page, count, made = [], 0, made + 1
            page.append(j)
            count += n
        if page:
            pages.append(page)
    return words, pages


def build(spec, audio_dir):
    audio_dir = Path(audio_dir)
    timing = json.loads((audio_dir / "timing.json").read_text(encoding="utf-8"))
    rms, hop = _load_rms(audio_dir / "voice.wav")
    thr = max(float(np.percentile(rms, 95)) * 0.08, 0.004)
    scenes = []
    for sc, tm in zip(spec["scenes"], timing["scenes"]):
        words, pages = scene_words(sc, tm, rms, hop, thr)
        scenes.append({**tm, "words": words, "pages": pages})
    return {"duration": timing["duration"], "scenes": scenes}


if __name__ == "__main__":
    import sys
    spec = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    r = build(spec, sys.argv[2])
    for s in r["scenes"]:
        print(f"[{s['start']:.2f}-{s['speech_end']:.2f}]")
        for p in s["pages"]:
            print("   ", " ".join(f"{s['words'][i]['t']}({s['words'][i]['s']:.2f})" for i in p))
