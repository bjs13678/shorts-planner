"""영상 스펙 하나로 config.json의 예시안(A, B, C…)을 모두 만든다.

    python scripts/video/make_variants.py examples/kospi.video.json

결과: output/<slug>/A.mp4, A_sheet.jpg … 그리고 manifest.json
음성은 (엔진, 목소리, 속도) 조합마다 한 번만 만들어 예시안끼리 같이 쓴다.
엔진별 파이썬은 환경변수 OMNIVOICE_PYTHON, MELOTTS_PYTHON으로 바꿀 수 있다.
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

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_PY = {
    "omnivoice": Path.home() / ".cache/shorts-tts/omni/bin/python",
    "melotts": Path.home() / ".cache/shorts-tts/melo/bin/python",
}


def main():
    spec_path = Path(sys.argv[1])
    only = set(sys.argv[2].split(",")) if len(sys.argv) > 2 else None
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    variants = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))["video"]["variants"]
    if only:
        variants = [v for v in variants if v["id"] in only]
    slug = spec.get("slug") or spec_path.name.split(".")[0]
    out_dir, work = ROOT / "output" / slug, ROOT / "work" / slug
    out_dir.mkdir(parents=True, exist_ok=True)

    voices = {}
    for v in variants:
        key = (v["engine"], v["voice"], v.get("speed", 1.0))
        if key in voices:
            continue
        audio = work / f"{v['engine']}-{v['voice']}-{v.get('speed', 1.0)}"
        says = hashlib.sha1("\n".join(s["say"] for s in spec["scenes"]).encode()).hexdigest()[:12]
        stamp = audio / "say.sha1"
        if not (stamp.exists() and stamp.read_text() == says):  # 대본이 그대로면 음성 재사용
            py = os.environ.get(f"{v['engine'].upper()}_PYTHON") or str(DEFAULT_PY[v["engine"]])
            t = time.time()
            subprocess.run([py, str(ROOT / "scripts/video/tts.py"), "--spec", str(spec_path), "--engine",
                            v["engine"], "--voice", v["voice"], "--speed", str(v.get("speed", 1.0)),
                            "--out", str(audio)], check=True)
            stamp.write_text(says)
            print(f"  음성 {time.time() - t:.0f}초")
        voices[key] = audio

    results = []
    for v in variants:
        t = time.time()
        r = render(spec, voices[v["engine"], v["voice"], v.get("speed", 1.0)], v["template"],
                   out_dir / f"{v['id']}.mp4", out_dir / f"{v['id']}_sheet.jpg")
        print(f"{v['id']} ({v['name']}): {r['duration']}초 영상, 렌더 {time.time() - t:.0f}초")
        results.append({**v, "file": f"{v['id']}.mp4", "sheet": f"{v['id']}_sheet.jpg", "duration": r["duration"]})

    manifest = {"slug": slug, "topic": spec.get("topic"), "variants": results}
    (out_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    (ROOT / "output" / "LAST").write_text(str(out_dir.relative_to(ROOT)), encoding="utf-8")
    print(f"완료: {out_dir.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
