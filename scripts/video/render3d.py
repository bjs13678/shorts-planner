"""영상 스펙 + 내레이션 → 3D 애니메이션 쇼츠 (Remotion + Three.js, video/ 폴더).

    python scripts/video/render3d.py --spec examples/kospi.video.json --audio work/<slug>/omnivoice-female-1.05 \
        --theme neon --out output/<slug>/A.mp4 [--sheet output/<slug>/A_sheet.jpg]
    python scripts/video/render3d.py --spec ... --audio ... --sample   # Remotion 미리보기용 sample.json만 갱신

필요한 것: Node 22 이상 (video/ 에서 npm ci), ffmpeg.
"""
import argparse
import json
import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import words  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
VIDEO = ROOT / "video"
MUSIC = {"leisure": "music/playful.flac"}  # 그 밖의 분야는 warm


def ffmpeg():
    exe = os.environ.get("FFMPEG") or shutil.which("ffmpeg")
    if not exe:
        import imageio_ffmpeg
        exe = imageio_ffmpeg.get_ffmpeg_exe()
    return exe


def build_props(spec, audio_dir, theme, slug):
    w = words.build(spec, audio_dir)
    run = VIDEO / "public" / "runs" / slug
    run.mkdir(parents=True, exist_ok=True)
    shutil.copy(Path(audio_dir) / "voice.wav", run / "voice.wav")
    scenes = []
    for sc, tm in zip(spec["scenes"], w["scenes"]):
        scenes.append({**tm, "caption": sc.get("caption", sc["say"]), "visual": sc["visual"]})
    return {
        "theme": theme,
        "niche": spec.get("niche", "market"),
        "label": spec.get("label", ""),
        "title_bar": spec.get("title_bar", spec.get("topic", "")),
        "footnote": spec.get("footnote", ""),
        "date": spec.get("date", ""),
        "duration": w["duration"],
        "voice": f"runs/{slug}/voice.wav",
        "music": MUSIC.get(spec.get("niche"), "music/warm.flac"),
        "scenes": scenes,
        "glScale": float(os.environ.get("GL_SCALE", "1")),
    }


def render(spec, audio_dir, theme, out, sheet=None, slug=None):
    slug = slug or spec.get("slug") or "run"
    props = build_props(spec, audio_dir, theme, slug)
    out = Path(out).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    props_file = VIDEO / "public" / "runs" / slug / f"props-{theme}.json"
    props_file.write_text(json.dumps(props, ensure_ascii=False), encoding="utf-8")
    raw = out.with_suffix(".raw.mp4")
    linux = platform.system() == "Linux"
    cmd = ["npx", "remotion", "render", "src/index.ts", "Short", str(raw), f"--props={props_file}",
           "--codec=h264", "--crf=18", "--log=error",
           f"--gl={'swangle' if linux else 'angle'}",
           f"--concurrency={min(int(os.environ.get('RENDER_CONCURRENCY', '6')), os.cpu_count() or 2)}"]
    subprocess.run(cmd, cwd=VIDEO, check=True)
    # 소리 크기를 쇼츠 표준(-14 LUFS)으로
    subprocess.run([ffmpeg(), "-loglevel", "error", "-y", "-i", str(raw), "-c:v", "copy",
                    "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000", "-c:a", "aac", "-b:a", "192k",
                    "-movflags", "+faststart", str(out)], check=True)
    raw.unlink()
    if sheet:
        fps = 30
        frames = []
        for i, s in enumerate(props["scenes"]):
            start = 0 if i == 0 else s["start"]
            end = s["end"]
            frames.append(int((start + 0.62 * (end - start)) * fps))
        sel = "+".join(f"eq(n\\,{f})" for f in frames)
        subprocess.run([ffmpeg(), "-loglevel", "error", "-y", "-i", str(out), "-vf",
                        f"select='{sel}',scale=270:480,tile={len(frames)}x1:padding=6:color=white",
                        "-frames:v", "1", "-fps_mode", "vfr", "-q:v", "3", str(sheet)], check=True)
    # 장면 시각표: 게시 뒤 성과 분석에서 이탈 곡선을 장면에 맞춰 보려고 남긴다 (scripts/analytics.py)
    timeline = [{"n": i + 1, "start": round(0 if i == 0 else s["start"], 2), "end": round(s["end"], 2),
                 "type": s["visual"].get("type"), "caption": s["caption"]} for i, s in enumerate(props["scenes"])]
    return {"duration": props["duration"], "timeline": timeline}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--audio", required=True)
    ap.add_argument("--theme", default="neon", choices=["neon", "clay", "news"])
    ap.add_argument("--out")
    ap.add_argument("--sheet")
    ap.add_argument("--sample", action="store_true", help="video/src/sample.json만 갱신")
    a = ap.parse_args()
    spec = json.loads(Path(a.spec).read_text(encoding="utf-8"))
    slug = spec.get("slug") or Path(a.spec).name.split(".")[0]
    if a.sample:
        props = build_props(spec, a.audio, a.theme, slug)
        (VIDEO / "src" / "sample.json").write_text(json.dumps(props, ensure_ascii=False, indent=1), encoding="utf-8")
        print("video/src/sample.json 갱신")
        return
    r = render(spec, a.audio, a.theme, a.out, a.sheet, slug)
    print(f"{a.out}: {r['duration']}초")


if __name__ == "__main__":
    main()
