#!/usr/bin/env python3
"""실사풍 3D 창고 영상 굽기 (그래픽 장치가 있는 맥에서만. 매일 영상 제작 때는 돌지 않는다).

  python3 scripts/video/make_cine.py              # 아직 없는 것만
  python3 scripts/video/make_cine.py coin phone   # 이름을 적은 것만 다시

장면 코드는 video/src/three/real/, 이름 목록은 shots.ts, 기획 비서가 보는 설명은 video/public/cine/cine.json.
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
VIDEO = ROOT / "video"
OUT = VIDEO / "public" / "cine"
SAMPLES = int(os.environ.get("CINE_SAMPLES", "36"))   # 한 화면을 몇 번 나눠 찍어 더할지 (그림자·초점 흐림의 고운 정도)


def names():
    body = (VIDEO / "src/three/real/shots.ts").read_text(encoding="utf-8").split("> = {", 1)[1]
    return re.findall(r"(\w+): (?:\w+Shot|[A-Z]\w+|\(p\))", body)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    want = sys.argv[1:] or [n for n in names() if not (OUT / f"{n}.mp4").exists()]
    bad = [n for n in want if n not in names()]
    if bad:
        sys.exit(f"없는 장면: {bad} / 있는 장면: {names()}")
    for n in want:
        raw = OUT / f".{n}.raw.mp4"
        subprocess.run(["npx", "remotion", "render", "src/real-index.tsx", "Real", str(raw), f"--props={json.dumps({'shot': n, 'samples': SAMPLES, 'scale': 1})}",
                        "--gl=angle", "--concurrency=2", "--crf=14", "--timeout=120000", "--log=error"], cwd=VIDEO, check=True)
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(raw), "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-maxrate", "9M", "-bufsize", "18M",
                        "-pix_fmt", "yuv420p", "-g", "15", "-movflags", "+faststart", str(OUT / f"{n}.mp4")], check=True)
        raw.unlink()
        print(f"{n}: {(OUT / f'{n}.mp4').stat().st_size / 1e6:.1f}MB", flush=True)


if __name__ == "__main__":
    main()
