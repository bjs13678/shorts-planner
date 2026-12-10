"""장면별 내레이션 음성을 만든다.

음성 엔진의 가상환경 파이썬으로 실행한다 (엔진마다 의존성이 달라 환경을 나눈다).

    python tts.py --spec briefs/X.video.json --engine omnivoice --voice female --out work/A

결과:
    out/voice.wav    장면 음성을 이어 붙인 전체 내레이션
    out/timing.json  {"duration": 초, "scenes": [{"start": 초, "end": 초}, ...]}
"""
import argparse
import json
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[2]
VOICES = ROOT / "assets" / "voices"

LEAD, GAP, TAIL = 0.15, 0.22, 0.5  # 앞 여백, 장면 사이 쉼, 끝 여백 (초)

# 목소리 기준 문장: 처음 한 번 이 문장으로 목소리를 만들어 저장하고, 이후엔 그 목소리를 복제해
# 장면마다, 날마다 같은 목소리가 나오게 한다.
ANCHOR_TEXT = "안녕하세요. 오늘도 핵심만 짧고 정확하게 정리해 드릴게요."
OMNI_VOICES = {
    "female": "female, young adult",
    "male": "male, middle-aged",
}


def omnivoice(lines, voice, speed):
    import torch
    from omnivoice import OmniVoice

    device = "mps" if torch.backends.mps.is_available() else ("cuda" if torch.cuda.is_available() else "cpu")
    model = OmniVoice.from_pretrained("k2-fsa/OmniVoice", device_map=device, dtype=torch.float32)
    ref = VOICES / f"omnivoice_{voice}.wav"
    if not ref.exists():
        ref.parent.mkdir(parents=True, exist_ok=True)
        anchor = model.generate(text=ANCHOR_TEXT, language="ko", instruct=OMNI_VOICES.get(voice, voice))[0]
        sf.write(ref, anchor, 24000)
        print(f"목소리 기준 파일 생성: {ref.relative_to(ROOT)}")
    prompt = model.create_voice_clone_prompt(ref_audio=str(ref), ref_text=ANCHOR_TEXT)
    out = []
    for line in lines:
        out.append(model.generate(text=line, language="ko", voice_clone_prompt=prompt, speed=speed)[0])
    return out, 24000


def melotts(lines, voice, speed):
    from melo.api import TTS

    model = TTS(language="KR", device="cpu")
    sid = model.hps.data.spk2id["KR"]
    out = [model.tts_to_file(line, sid, None, speed=speed, quiet=True) for line in lines]
    return out, model.hps.data.sampling_rate


ENGINES = {"omnivoice": omnivoice, "melotts": melotts}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--engine", choices=ENGINES, required=True)
    ap.add_argument("--voice", default="female")
    ap.add_argument("--speed", type=float, default=1.0)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    spec = json.loads(Path(a.spec).read_text(encoding="utf-8"))
    lines = [s["say"].strip() for s in spec["scenes"]]
    clips, sr = ENGINES[a.engine](lines, a.voice, a.speed)

    parts, scenes, t = [np.zeros(int(sr * LEAD), dtype=np.float32)], [], LEAD
    for i, clip in enumerate(clips):
        clip = np.asarray(clip, dtype=np.float32).reshape(-1)
        peak = float(np.max(np.abs(clip))) or 1.0
        clip = clip * min(1.0, 0.89 / peak)
        start = t
        t += len(clip) / sr
        pad = GAP if i < len(clips) - 1 else TAIL
        parts += [clip, np.zeros(int(sr * pad), dtype=np.float32)]
        t += pad
        scenes.append({"start": round(start, 3), "speech_end": round(start + len(clip) / sr, 3)})
    for i, s in enumerate(scenes):
        s["end"] = scenes[i + 1]["start"] if i + 1 < len(scenes) else round(t, 3)

    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    sf.write(out / "voice.wav", np.concatenate(parts), sr)
    timing = {"engine": a.engine, "voice": a.voice, "duration": round(t, 3), "scenes": scenes}
    (out / "timing.json").write_text(json.dumps(timing, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{a.engine}/{a.voice}: {len(scenes)}장면, {t:.1f}초")


if __name__ == "__main__":
    main()
