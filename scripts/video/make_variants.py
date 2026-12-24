"""영상 스펙 하나로 config.json의 예시안(A, B, C…)을 만든다.

    python scripts/video/make_variants.py examples/kospi.video.json [A,B]
    python scripts/video/make_variants.py examples/kospi.video.json --voice-only    # 목소리만 녹음해 둔다 (다음에 만들 때 그대로 쓴다)

스펙에 account가 있으면 config의 그 계정 variants(예: ["B"])만 만든다. 안을 직접 적으면 그것만 만든다.

결과: output/<slug>/A.mp4, A_sheet.jpg … 그리고 manifest.json
음성은 (엔진, 목소리, 속도) 조합마다 한 번만 만들어 예시안끼리 같이 쓴다.
예시안에 "renderer": "3d"가 있으면 3D 렌더러(video/, Remotion + Three.js)로 만들고,
실패하면 그 예시안의 template로 기존 2D 렌더러가 대신 만든다.
엔진별 파이썬은 환경변수 OMNIVOICE_PYTHON, MELOTTS_PYTHON, ELEVENLABS_PYTHON으로 바꿀 수 있다.
예시안에 "fallback": {"engine": ..., "voice": ..., "speed": ...}이 있으면, 원래 엔진이 실패할 때
(예: ElevenLabs 키 없음·크레딧 부족·접속 거부) 그 엔진으로 대신 녹음하고 영상 이름에 표시한다.
"""
import hashlib
import json
import os
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from render import render  # noqa: E402
import render3d  # noqa: E402
import assets  # noqa: E402
import shots  # noqa: E402
import traceback  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
ENGINE_NAMES = {"elevenlabs": "ElevenLabs", "omnivoice": "OmniVoice", "melotts": "MeloTTS"}
DEFAULT_PY = {
    "omnivoice": Path.home() / ".cache/shorts-tts/omni/bin/python",
    "melotts": Path.home() / ".cache/shorts-tts/melo/bin/python",
    "elevenlabs": Path.home() / ".cache/shorts-tts/omni/bin/python",  # API만 부르니 numpy·soundfile 있는 환경이면 됨
}


def with_voice(v, account):
    """계정에 정해 둔 목소리(config accounts[].voice)가 있으면 예시안의 목소리 대신 쓴다."""
    o = (account or {}).get("voice")
    if not isinstance(o, dict) or not o.get("voice"):
        return v
    keep = {k: o[k] for k in ("engine", "voice", "speed", "model", "tempo", "fallback") if k in o}
    return {**v, **keep, "name": f"{v['name'].rsplit(' · ', 1)[0]} · {o.get('name', o['voice'])}"}


def voice_key(v):
    return v["engine"], v["voice"], v.get("speed", 1.0), v.get("model", ""), v.get("tempo", 1.0)


def main():
    args = [a for a in sys.argv[1:] if a != "--voice-only"]
    spec_path = Path(args[0])
    only = set(args[1].split(",")) if len(args) > 1 else None
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
    account = next((a for a in cfg.get("accounts", []) if a["id"] == spec.get("account")), None)
    if not only and account and account.get("variants"):
        only = set(account["variants"])
    variants = cfg["video"]["variants"]
    variants = [v for v in variants if v.get("enabled", True) or (only and v["id"] in only)]
    if only:
        variants = [v for v in variants if v["id"] in only]
    variants = [with_voice(v, account) for v in variants]
    slug = spec.get("slug") or spec_path.name.split(".")[0]
    out_dir, work = ROOT / "output" / slug, ROOT / "work" / slug
    out_dir.mkdir(parents=True, exist_ok=True)

    says = hashlib.sha1("\n".join(("⏸" if s.get("beat") == "twist" else "") + s["say"] for s in spec["scenes"]).encode()).hexdigest()[:12]   # 말과 쉬는 자리

    def record(e):
        """음성 하나를 녹음(또는 저장해 둔 것 재사용)하고 폴더를 돌려준다. 실패하면 None."""
        audio = work / f"{e['engine']}-{e['voice']}-{e.get('speed', 1.0)}{'-' + e['model'] if e.get('model') else ''}{'-x' + str(e['tempo']) if e.get('tempo', 1.0) != 1.0 else ''}"
        stamp = audio / "say.sha1"
        if stamp.exists() and stamp.read_text() == says:  # 대본이 그대로면 음성 재사용
            return audio
        py = os.environ.get(f"{e['engine'].upper()}_PYTHON") or str(DEFAULT_PY[e["engine"]])
        t = time.time()
        r = subprocess.run([py, str(ROOT / "scripts/video/tts.py"), "--spec", str(spec_path), "--engine",
                            e["engine"], "--voice", e["voice"], "--speed", str(e.get("speed", 1.0)),
                            "--tempo", str(e.get("tempo", 1.0)), "--out", str(audio), *(["--model", e["model"]] if e.get("model") else [])])
        if r.returncode != 0:
            return None
        stamp.write_text(says)
        print(f"  음성 {time.time() - t:.0f}초")
        return audio

    voices, fell_back = {}, set()
    for v in variants:
        key = voice_key(v)
        if key in voices:
            continue
        audio = record(v)
        if audio is None and v.get("fallback"):
            print(f"::warning::{v['engine']} 음성 실패 → {v['fallback']['engine']}로 대신 녹음합니다")
            audio = record(v["fallback"])
            fell_back.add(key)
        if audio is None:
            raise SystemExit(f"음성 만들기 실패: {v['engine']}/{v['voice']}")
        voices[key] = audio
    if "--voice-only" in sys.argv:
        return

    # 실제 자료(사진·영상·기사·발언·그래프): 이용 조건을 다시 확인하고 내려받는다. 못 쓰는 장면은 3D 장면으로 바뀐다
    credits, spec2d = [], assets.fallback_spec(spec)
    try:
        first = json.loads((next(iter(voices.values())) / "timing.json").read_text(encoding="utf-8"))
        spec = shots.flatten(spec)   # 한 말 안에서 그림이 바뀌면 그림마다 한 장면
        n_of = [len(g) for g in shots.groups(spec)]
        secs = {n: (lambda s: s["end"] - s["start"])(first["scenes"][sc["_of"]]) / n_of[sc["_of"]] for n, sc in enumerate(spec["scenes"], 1)}
        spec, credits, notes = assets.prepare(spec, slug, secs)
        for n in notes:
            print(f"::warning::{n}")
        if credits:
            print(assets.credit_text(credits))
    except Exception:  # noqa: BLE001 — 자료 단계가 통째로 실패하면 전부 3D 장면으로
        traceback.print_exc()
        print("::warning::실제 자료 받기 실패 → 그 장면들은 3D 장면으로 만듭니다")
        spec, credits = assets.fallback_spec(spec), []

    results = []
    for v in variants:
        t = time.time()
        key = voice_key(v)
        audio = voices[key]
        mp4, sheet = out_dir / f"{v['id']}.mp4", out_dir / f"{v['id']}_sheet.jpg"
        name = v["name"]
        if key in fell_back:  # 이름의 목소리 부분을 바꿔, 텔레그램에서 대신 녹음한 영상임을 알 수 있게
            name = f"{name.rsplit(' · ', 1)[0]} · 기본 목소리 ({ENGINE_NAMES.get(v['engine'], v['engine'])} 실패)"
        r = None
        if v.get("renderer") == "3d":
            try:
                r = render3d.render(spec, audio, v.get("theme", "neon"), mp4, sheet, slug)
            except Exception:  # noqa: BLE001 — 3D가 실패해도 예시안은 보낸다
                traceback.print_exc()
                print(f"::warning::{v['id']}안 3D 렌더 실패 → 기존 렌더러로 대신 만듭니다")
                name = f"{name} (3D 실패, 기본형)"
        if r is None:
            r = render(spec2d, audio, v["template"], mp4, sheet)
        print(f"{v['id']} ({name}): {r['duration']}초 영상, 렌더 {time.time() - t:.0f}초")
        results.append({**v, "name": name, "file": mp4.name, "sheet": sheet.name, "duration": r["duration"],
                        **({"timeline": r["timeline"]} if r.get("timeline") else {})})

    manifest = {"slug": slug, "topic": spec.get("topic"), "account": spec.get("account"),
                "account_name": account["name"] if account else None, "variants": results,
                **({"credits": credits} if credits else {})}
    (out_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    (ROOT / "output" / "LAST").write_text(str(out_dir.relative_to(ROOT)), encoding="utf-8")
    print(f"완료: {out_dir.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
