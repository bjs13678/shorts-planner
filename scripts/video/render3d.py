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
import real_objects  # noqa: E402
import shots  # noqa: E402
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


def tidy(sc):
    """기획이 형식을 조금 틀려도 렌더가 멈추지 않게 다듬는다: sfx는 목록으로, 전술판은 쓸 수 있는 선수·움직임만."""
    sc = json.loads(json.dumps(sc))
    if "sfx" in sc:
        q = sc["sfx"] if isinstance(sc["sfx"], list) else [sc["sfx"]] if sc["sfx"] else []
        sc["sfx"] = [x for x in q if isinstance(x, str) or (isinstance(x, dict) and isinstance(x.get("name"), str))]
        if q and not sc["sfx"]:
            sc.pop("sfx")
    v = sc.get("visual") or {}
    if v.get("type") == "tactic":
        spot = lambda at: isinstance(at, str) or (isinstance(at, list) and len(at) == 2 and all(isinstance(n, (int, float)) for n in at))
        v["players"] = [{**p, "id": str(p["id"]), "team": 1 if p.get("team") == 1 else 0,
                         **({"number": str(p["number"])} if p.get("number") is not None else {})}
                        for p in v.get("players") or [] if isinstance(p, dict) and p.get("id") is not None and spot(p.get("at"))]
        ids = {p["id"] for p in v["players"]}
        v["moves"] = [{**m, "from": str(m["from"])} for m in v.get("moves") or []
                      if isinstance(m, dict) and str(m.get("from")) in ids and spot(m.get("to"))
                      and m.get("do") in ("pass", "cross", "through", "dribble", "run", "shot", "header")]
        if not v["moves"]:   # 그릴 길이 없으면 전술판 대신 글자 장면
            fb = v.get("fallback")
            sc["visual"] = fb if isinstance(fb, dict) else {"type": "message", "lines": [(v.get("title") or "")[:10]]}
    elif v.get("type") == "screen" and (v.get("kind") == "settings" or v.get("path")):
        v["path"] = [{**p, "title": str(p.get("title", "")), "items": [i for i in p.get("items") or [] if isinstance(i, str) or (isinstance(i, dict) and i.get("text"))]}
                     for p in v.get("path") or [] if isinstance(p, dict)]
        v["path"] = [p for p in v["path"] if p["items"]]
        if not v["path"]:
            fb = v.get("fallback")
            sc["visual"] = fb if isinstance(fb, dict) else {"type": "message", "lines": [(v.get("title") or "")[:10]]}
    elif v.get("type") == "object":   # 틀린 조각은 빼고 그린다
        fb = v.get("fallback")
        sc["visual"] = real_objects.clean(v) or (fb if isinstance(fb, dict) else {"type": "message", "lines": [(v.get("title") or "")[:10]]})
    return sc


def build_props(spec, audio_dir, theme, slug):
    spec = shots.flatten(spec)
    spec = {**spec, "scenes": [tidy(sc) for sc in spec["scenes"]]}
    groups = shots.groups(spec)
    w = words.build({**spec, "scenes": [g[0] for g in groups]}, audio_dir)   # 자막 시각은 말(장면)마다 한 번
    run = VIDEO / "public" / "runs" / slug
    run.mkdir(parents=True, exist_ok=True)
    shutil.copy(Path(audio_dir) / "voice.wav", run / "voice.wav")
    scenes = []
    for g, whole in zip(groups, w["scenes"]):
        for sc, tm in shots.split(whole, g):
            scenes.append({**tm, "n": sc["_of"] + 1, "shot": sc["_shot"] + 1, "caption": sc.get("caption", sc["say"]), "visual": sc["visual"],
                           **({"beat": sc["beat"]} if sc.get("beat") in ("answer", "twist") else {}), **({"sfx": sc["sfx"]} if "sfx" in sc else {})})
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
        "ending": (spec.get("story") or {}).get("ending") if isinstance(spec.get("story"), dict) else None,
        "glScale": float(os.environ.get("GL_SCALE", "1")),
    }


def timeline_of(scenes):
    """장면 시각표: 게시 뒤 성과 분석에서 이탈 곡선을 장면에 맞춰 보려고 남긴다 (scripts/analytics.py).
    n은 대본의 장면 번호, 같은 말에서 그림만 바뀐 것은 shot 2, 3…으로 적는다. beat는 이야기 자리(answer 답, twist 반전).
    사진·영상 장면은 실제로 쓰인 자료(asset: 어디의 몇 번, 제목, 찾은 말)를, 못 받은 장면은 이유(asset_failed)를 함께 적는다."""
    out = []
    for i, s in enumerate(scenes):
        v = s["visual"]
        row = {"n": s.get("n", i + 1), "start": round(0 if i == 0 else s["start"], 2), "end": round(s["end"], 2),
               "type": v.get("type"), "caption": s["caption"], **({"shot": s["shot"]} if s.get("shot", 1) > 1 else {}), **({"beat": s["beat"]} if s.get("beat") else {})}
        asset = (v.get("media") or {}).get("asset")
        if asset:
            row["asset"] = {k: x for k, x in asset.items() if x not in ("", None)}
        if v.get("asset_failed"):
            row["asset_failed"] = v["asset_failed"]
        pops = [p["t"] for p in s.get("pops") or [] if p and s["start"] - 0.05 <= s["words"][p["a"]]["s"] < s["end"]]
        if pops:
            row["pop"] = pops
        out.append(row)
    return out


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
    # 소리 크기를 쇼츠 표준(-14 LUFS)으로 맞추고, 튀는 순간은 한도(-3 dB)로 누른다.
    # 한도가 없으면 압축하고 난 뒤 최고점이 0을 넘어 찌그러질 수 있다 (2026-12-24: +0.3 dB → 인스타용으로 다시 압축해도 0 아래)
    subprocess.run([ffmpeg(), "-loglevel", "error", "-y", "-i", str(raw), "-c:v", "copy",
                    "-af", "loudnorm=I=-14:TP=-2:LRA=11,aresample=48000,alimiter=limit=0.7:attack=1:release=40:level=disabled", "-ar", "48000", "-c:a", "aac", "-b:a", "192k",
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
        cols = min(len(frames), 12)
        subprocess.run([ffmpeg(), "-loglevel", "error", "-y", "-i", str(out), "-vf",
                        f"select='{sel}',scale=270:480,tile={cols}x{-(-len(frames) // cols)}:padding=6:color=white",
                        "-frames:v", "1", "-fps_mode", "vfr", "-q:v", "3", str(sheet)], check=True)
    return {"duration": props["duration"], "timeline": timeline_of(props["scenes"])}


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
