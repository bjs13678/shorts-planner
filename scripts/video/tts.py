"""장면별 내레이션 음성을 만든다.

음성 엔진의 가상환경 파이썬으로 실행한다 (엔진마다 의존성이 달라 환경을 나눈다).

    python tts.py --spec briefs/X.video.json --engine omnivoice --voice female --out work/A
    python tts.py --spec briefs/X.video.json --engine elevenlabs --voice <목소리 id> [--model eleven_v4] --out work/E

ElevenLabs는 API 키(ELEVENLABS_API_KEY, 없으면 .env)를 쓴다. 키는 출력하지 않는다.
eleven_v4는 말 속도(--speed) 설정을 무시한다 (2026-12-13 확인). 그래서 빠르기는 녹음한 뒤 --tempo로 맞춘다 (높낮이는 그대로).

결과:
    out/voice.wav    장면 음성을 이어 붙인 전체 내레이션
    out/timing.json  {"duration": 초, "scenes": [{"start": 초, "end": 초}, ...]}
"""
import argparse
import json
import os
import shutil
import subprocess
import time
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[2]
VOICES = ROOT / "assets" / "voices"

LEAD, GAP, TAIL = 0.04, 0.13, 0.3  # 앞 여백, 장면 사이 쉼, 끝 여백 (초). 첫말은 바로 시작하고 끝은 처음으로 이어지게 짧게
TWIST_GAP = 0.46   # 반전(beat: twist) 장면 앞에서는 한 박자 쉰다. 그 사이 음악이 끊기고 화면이 어두워진다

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


def _env(name):
    if os.environ.get(name):
        return os.environ[name]
    f = ROOT / ".env"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            if line.startswith(name + "="):
                return line.split("=", 1)[1].strip().strip('"')
    return ""


def _eleven_call(voice, body, key, ctx, sr):
    import urllib.error
    import urllib.request
    req = urllib.request.Request(f"https://api.elevenlabs.io/v1/text-to-speech/{voice}?output_format=pcm_{sr}",
                                 data=json.dumps(body, ensure_ascii=False).encode(),
                                 headers={"xi-api-key": key, "Content-Type": "application/json"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=180, context=ctx) as r:
                return r.read(), None
        except urllib.error.HTTPError as e:
            msg = e.read().decode("utf-8", "replace")[:300]
            if e.code in (429, 500, 502, 503, 504) and attempt < 3:
                time.sleep(5 * (attempt + 1))
                continue
            return None, f"HTTP {e.code}: {msg}"
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if attempt == 3:
                return None, f"연결 실패 ({e.__class__.__name__})"
            time.sleep(5 * (attempt + 1))


def stretch(clip, sr, tempo):
    """높낮이는 그대로 두고 말만 빠르게 (ffmpeg atempo). eleven_v4가 속도 설정을 무시해서 녹음한 뒤에 당긴다."""
    if abs(tempo - 1) < 0.01:
        return clip
    exe = os.environ.get("FFMPEG") or shutil.which("ffmpeg")
    try:
        if not exe:
            import imageio_ffmpeg
            exe = imageio_ffmpeg.get_ffmpeg_exe()
        raw = ["-f", "f32le", "-ar", str(sr), "-ac", "1"]
        r = subprocess.run([exe, "-v", "error", *raw, "-i", "pipe:0", "-af", f"atempo={tempo}", *raw, "pipe:1"],
                           input=np.asarray(clip, dtype="<f4").reshape(-1).tobytes(), stdout=subprocess.PIPE, check=True)
        out = np.frombuffer(r.stdout, dtype="<f4")
        return out if len(out) > sr * 0.1 else clip
    except Exception as e:  # noqa: BLE001 — 속도를 못 바꿔도 녹음은 쓴다
        print(f"::warning::말 속도를 못 바꿈 ({type(e).__name__})")
        return clip


def _tighten(clip, sr, max_pause=0.24, edge=0.03):
    """문장 안의 긴 쉼을 max_pause초로 줄이고 앞뒤 무음을 자른다 (ElevenLabs는 쉼표마다 길게 쉰다)."""
    fr = int(sr * 0.02)
    n = len(clip) // fr
    if n < 3:
        return clip
    loud = np.sqrt((clip[:n * fr].reshape(n, fr) ** 2).mean(1)) >= 0.01
    if not loud.any():
        return clip
    first, last = int(np.argmax(loud)), n - 1 - int(np.argmax(loud[::-1]))
    keep, i, cap = [], first, int(round(max_pause / 0.02))
    while i <= last:
        j = i
        while j <= last and loud[j] == loud[i]:
            j += 1
        k = j - i if loud[i] else min(j - i, cap)
        if not loud[i] and k < j - i:  # 긴 쉼: 가운데를 들어내고 앞뒤를 남긴다
            h = k // 2
            keep.append(clip[i * fr:(i + h) * fr])
            keep.append(clip[(j - (k - h)) * fr:j * fr])
        else:
            keep.append(clip[i * fr:j * fr])
        i = j
    pad = int(sr * edge)
    head = clip[max(0, first * fr - pad):first * fr]
    tail = clip[(last + 1) * fr:(last + 1) * fr + pad]
    return np.concatenate([head, *keep, tail])


def elevenlabs(lines, voice, speed):
    """ElevenLabs API로 장면마다 만든다. 앞뒤 장면 문장을 같이 넘겨 장면 사이 억양이 이어지게 한다.
    모델은 ELEVENLABS_MODEL(--model), 기본 eleven_v4. 그 모델이 안 받는 설정이면 기본 설정으로 다시 한 번."""
    import ssl
    key = _env("ELEVENLABS_API_KEY")
    if not key:
        raise SystemExit("ELEVENLABS_API_KEY가 없습니다 (.env 또는 환경변수).")
    model = _env("ELEVENLABS_MODEL") or "eleven_v4"
    ca = next((c for c in (os.environ.get("SSL_CERT_FILE"), "/etc/ssl/cert.pem") if c and Path(c).exists()), None)
    ctx = ssl.create_default_context(cafile=ca) if ca else ssl.create_default_context()
    sr = 24000
    out = []
    for i, line in enumerate(lines):
        body = {"text": line, "model_id": model, "seed": 7,
                "voice_settings": {"stability": 0.5, "similarity_boost": 0.75, "speed": speed}}
        if i > 0:
            body["previous_text"] = lines[i - 1]
        if i + 1 < len(lines):
            body["next_text"] = lines[i + 1]
        if "flash" in model or "turbo" in model:
            body["language_code"] = "ko"
        pcm, err = _eleven_call(voice, body, key, ctx, sr)
        if pcm is None and err.startswith(("HTTP 400", "HTTP 422")):
            pcm, err = _eleven_call(voice, {"text": line, "model_id": model}, key, ctx, sr)
        if pcm is None:
            raise SystemExit(f"ElevenLabs 실패 ({model}, 장면 {i + 1}): {err}")
        out.append(_tighten(np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0, sr))
    return out, sr


ENGINES = {"omnivoice": omnivoice, "melotts": melotts, "elevenlabs": elevenlabs}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--engine", choices=ENGINES, required=True)
    ap.add_argument("--voice", default="female")
    ap.add_argument("--speed", type=float, default=1.0)
    ap.add_argument("--tempo", type=float, default=1.0, help="녹음한 뒤 높낮이는 그대로 두고 당기는 배율 (1.2 = 20%% 빠르게)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--model", default="", help="ElevenLabs 모델 id (예: eleven_v4, eleven_flash_v2_5)")
    a = ap.parse_args()
    if a.model:
        os.environ["ELEVENLABS_MODEL"] = a.model

    spec = json.loads(Path(a.spec).read_text(encoding="utf-8"))
    lines = [s["say"].strip() for s in spec["scenes"]]
    clips, sr = ENGINES[a.engine](lines, a.voice, a.speed)
    clips = [stretch(c, sr, a.tempo) for c in clips]

    parts, scenes, t = [np.zeros(int(sr * LEAD), dtype=np.float32)], [], LEAD
    for i, clip in enumerate(clips):
        clip = np.asarray(clip, dtype=np.float32).reshape(-1)
        peak = float(np.max(np.abs(clip))) or 1.0
        clip = clip * min(1.0, 0.89 / peak)
        start = t
        t += len(clip) / sr
        pad = TAIL if i == len(clips) - 1 else TWIST_GAP if spec["scenes"][i + 1].get("beat") == "twist" else GAP
        parts += [clip, np.zeros(int(sr * pad), dtype=np.float32)]
        t += pad
        scenes.append({"start": round(start, 3), "speech_end": round(start + len(clip) / sr, 3)})
    for i, s in enumerate(scenes):
        s["end"] = scenes[i + 1]["start"] if i + 1 < len(scenes) else round(t, 3)

    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    sf.write(out / "voice.wav", np.concatenate(parts), sr)
    timing = {"engine": a.engine, "voice": a.voice, "tempo": a.tempo, "duration": round(t, 3), "scenes": scenes}
    if a.engine == "elevenlabs":
        timing["model"] = os.environ.get("ELEVENLABS_MODEL") or "eleven_v4"
    (out / "timing.json").write_text(json.dumps(timing, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{a.engine}/{a.voice}: {len(scenes)}장면, {t:.1f}초")


if __name__ == "__main__":
    main()
