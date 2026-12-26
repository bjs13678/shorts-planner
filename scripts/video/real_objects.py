"""실사풍 물건 장면(object, "look": "toy"만 빼고 전부)을 미리 굽는다. 깃허브 맥 서버(그래픽 장치 있음)에서 돈다.

    python3 scripts/video/real_objects.py need briefs/A.video.json …    # 구울 장면이 있으면 yes
    python3 scripts/video/real_objects.py make briefs/A.video.json …    # video/public/real/<기획>/s<장면>.mp4
    python3 scripts/video/real_objects.py late <실행 번호>              # 맥 서버 자리가 안 나거나 굽기에 실패했으면 yes
    python3 scripts/video/real_objects.py make --part 2/6 briefs/A.video.json …   # 그럴 때 리눅스 여섯 대가 나눠 굽는다 (s<장면>.p2.mp4)
    python3 scripts/video/real_objects.py wait <실행 번호> [briefs/A.video.json …]   # 영상 만드는 쪽: 굽기가 끝나기를 기다린다 (mac·linux·no)
    python3 scripts/video/real_objects.py join briefs/A.video.json …    # 나눠 구운 토막을 한 영상으로 잇는다

그래픽 장치가 없는 리눅스는 한 장에 8초쯤 걸려 혼자서는 늦지만, 나눠 구우면 3~8분이면 되고 화면도 맥에서 구운 것과 같다 (2026-12-24 비교).
한 장면이 실패해도 나머지는 계속하고, 못 구운 장면은 보통 3D 모형(ObjectStage)으로 만들어진다 (assets.prepare).
"""
import json
import os
import platform
import re
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import shots  # noqa: E402
from assets import VIDEO, visual_key  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
MAX_PER_VIDEO = 3
SHAPES = {"box", "round", "sphere", "capsule", "cylinder", "cone", "torus", "wheel", "screen", "lathe", "extrude", "tube", "loft"}


def num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def nums(v, n):
    return isinstance(v, list) and len(v) == n and all(num(x) for x in v)


def problems(v):
    """렌더가 멈출 만한 형식 잘못 (기획 비서가 고칠 수 있게 어느 조각인지 적는다)."""
    out, groups = [], set()
    parts = v.get("parts")
    if not isinstance(parts, list) or not parts:
        return ["parts가 비어 있음"]
    for i, p in enumerate(parts, 1):
        s = p.get("shape") if isinstance(p, dict) else None
        if s not in SHAPES:
            out.append(f"조각 {i}: 모르는 모양 {s}")
            continue
        size = p.get("size", [])
        if s in ("lathe", "tube", "extrude"):
            key, n = ("path", 3) if s == "tube" else ("points", 2)
            if not (isinstance(p.get(key), list) and len(p[key]) >= (2 if s != "extrude" else 3) and all(nums(q, n) for q in p[key])):
                out.append(f"조각 {i} ({s}): {key}가 [숫자 {n}개]의 목록이어야 함")
        if s == "loft" and not (isinstance(p.get("sections"), list) and len(p["sections"]) >= 2 and all(nums(q, 5) for q in p["sections"])):
            out.append(f"조각 {i} (loft): sections가 [x, 아래, 위, 아래 반너비, 위 반너비]의 목록이어야 함")
            continue
        if s not in ("lathe", "loft") and not (isinstance(size, list) and size and all(num(x) and x > 0 for x in size)):
            out.append(f"조각 {i} ({s}): size는 0보다 큰 숫자 목록이어야 함")
        for k in ("pos", "rot"):
            if p.get(k) is not None and not nums(p[k], 3):
                out.append(f"조각 {i}: {k}는 숫자 세 개")
        r = p.get("repeat")
        if r is not None and not (isinstance(r, dict) and num(r.get("n")) and (nums(r.get("step"), 3) or num(r.get("ring")))):
            out.append(f"조각 {i}: repeat는 n과 step [x,y,z] 또는 n과 ring(반지름)")
        if p.get("group"):
            groups.add(p["group"])
    for j in v.get("joints") or []:
        if not isinstance(j, dict) or j.get("group") not in groups:
            out.append(f"joints: '{j.get('group') if isinstance(j, dict) else j}' 묶음을 가진 조각이 없음")
        elif any(j.get(k) is not None and not nums(j[k], 3) for k in ("turn", "shift", "pivot")):
            out.append(f"joints '{j['group']}': turn·shift·pivot은 숫자 세 개")
    for c in v.get("callouts") or []:
        if not (isinstance(c, dict) and isinstance(c.get("text"), str) and nums(c.get("at"), 3)):
            out.append("callouts: text와 at [x,y,z]가 있어야 함")
    return out


def clean(v):
    """틀린 조각·움직임·꼬리표만 빼고 돌려준다 (보통 모형을 그릴 때 렌더가 멈추지 않게)."""
    v = json.loads(json.dumps(v))
    v["parts"] = [p for p in v.get("parts") or [] if not problems({"parts": [p]})]
    if not v["parts"]:
        return None
    ok = lambda k, x: not problems({"parts": v["parts"], k: [x]})
    for k in ("joints", "callouts"):
        if v.get(k) is not None:
            v[k] = [x for x in v[k] if ok(k, x)] if isinstance(v[k], list) else []
    return v


def scenes_of(spec):
    """구울 장면들: (편 장면 번호, 장면). 번호는 assets.prepare와 같아야 한다 (그림마다 한 장면으로 편 순서)."""
    if not spec.get("scenes"):
        return []
    flat = shots.flatten(spec)["scenes"]
    many = {}
    for sc in flat:
        many[sc["_of"]] = many.get(sc["_of"], 0) + 1
    flat = [{**sc, "_part": many[sc["_of"]]} for sc in flat]
    out = [(n, sc) for n, sc in enumerate(flat, 1)
           if (sc.get("visual") or {}).get("type") == "object" and sc["visual"].get("look") != "toy" and not sc["visual"].get("rewind")]   # 다시 트는 장면은 첫 장면 것을 쓴다
    return out[:MAX_PER_VIDEO]


def secs_of(say, part=1):
    """내레이션 글자 수로 어림한 장면 길이 (한 말에 그림이 여럿이면 나눈 만큼). 실제 길이와 조금 달라도 재생 빠르기로 맞춘다."""
    return round(min(9.0, max(2.4, (len(re.sub(r"\s", "", say or "")) / 7.6 + 0.4) / part)), 1)


def look_of(spec):
    cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
    acc = next((a for a in cfg.get("accounts", []) if a["id"] == spec.get("account")), {})
    vid = (acc.get("variants") or ["A"])[0]
    var = next((v for v in cfg["video"]["variants"] if v["id"] == vid), {})
    return var.get("theme", "neon"), spec.get("niche", "market")


def frames_of(secs, part):
    """한 대가 구울 토막: (첫 장, 끝 장). part는 (몇 번째, 모두 몇 대)."""
    total, (k, m) = round(secs * 30), part
    return total * (k - 1) // m, total * k // m - 1


def make(paths, part=None):
    linux, limit = platform.system() == "Linux", time.time() + float(os.environ.get("REAL_BUDGET", "660"))
    samples = int(os.environ.get("REAL_SAMPLES", "4" if linux else "24"))
    try:   # 영상 만드는 쪽이 기다리기를 그만두기 1분 전에는 멈춘다 (다 구운 장면이라도 넘겨주려고)
        r = room(paths)
        limit = limit if r is None else min(limit, time.time() + r - 60)
    except Exception as e:
        print("게시 시각을 못 읽음:", e)
    for path in paths:
        spec = json.loads(Path(path).read_text(encoding="utf-8"))
        slug = spec.get("slug") or Path(path).name.split(".")[0]
        theme, niche = look_of(spec)
        for n, sc in scenes_of(spec):
            v, out = sc["visual"], VIDEO / "public" / "real" / slug / (f"s{n}.p{part[0]}.mp4" if part else f"s{n}.mp4")
            bad = problems(v)
            if bad:
                print(f"::warning::{slug} {n}번 장면은 형식이 틀려 보통 모형으로 만듦: {' / '.join(bad[:4])}")
                continue
            left = limit - time.time()
            if left < 30:
                print(f"::warning::{slug} {n}번 장면: 시간이 모자라 보통 모형으로 만듦")
                continue
            out.parent.mkdir(parents=True, exist_ok=True)
            secs, t = secs_of(sc.get("say"), sc["_part"]), time.time()
            cut = [f"--frames={'-'.join(map(str, frames_of(secs, part)))}"] if part else []
            props = out.with_suffix(".props.json")
            props.write_text(json.dumps({"visual": v, "secs": secs, "samples": samples, "theme": theme, "niche": niche}, ensure_ascii=False), encoding="utf-8")
            try:
                subprocess.run(["npx", "remotion", "render", "src/real-index.tsx", "Object", str(out), f"--props={props}", f"--gl={'swangle' if linux else 'angle'}",
                                *cut, "--concurrency=2", "--crf=16", f"--timeout={300000 if linux else 120000}", "--log=error"], cwd=VIDEO, check=True, timeout=left)
                out.with_suffix(".json").write_text(json.dumps({"key": visual_key(v), "secs": secs, **({"of": part[1]} if part else {})}), encoding="utf-8")
                print(f"{slug} {n}번 장면{f' 토막 {part[0]}/{part[1]}' if part else ''}: {secs}초 영상, {time.time() - t:.0f}초 걸림", flush=True)
            except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as e:
                out.unlink(missing_ok=True)
                print(f"::warning::{slug} {n}번 장면 실사풍 굽기 실패 → 보통 모형으로 만듦 ({type(e).__name__})")
            finally:
                props.unlink(missing_ok=True)


def join(paths):
    """여러 대가 나눠 구운 토막(s6.p1.mp4 …)을 한 영상으로 잇는다. 한 토막이라도 없는 장면은 보통 모형으로 만들어진다."""
    from render3d import ffmpeg
    for path in paths:
        spec = json.loads(Path(path).read_text(encoding="utf-8"))
        slug = spec.get("slug") or Path(path).name.split(".")[0]
        for n, _ in scenes_of(spec):
            d = VIDEO / "public" / "real" / slug
            infos = [json.loads(f.read_text(encoding="utf-8")) for f in sorted(d.glob(f"s{n}.p*.json"))]
            names = [f"s{n}.p{k}.mp4" for k in range(1, (infos[0]["of"] if infos else 0) + 1)]
            if not names or len(infos) != len(names) or not all((d / x).exists() for x in names) or any(i != infos[0] for i in infos):
                print(f"::warning::{slug} {n}번 장면: 나눠 구운 토막이 모자라 보통 모형으로 만듦 ({len(infos)}/{len(names) or '?'})")
                continue
            lst, out = d / f"s{n}.txt", d / f"s{n}.mp4"
            lst.write_text("".join(f"file '{x}'\n" for x in names), encoding="utf-8")
            try:   # 토막마다 시각이 0부터라, 장 번호로 시각을 다시 매겨 이음새에서 빠지거나 겹치는 장이 없게 한다
                subprocess.run([ffmpeg(), "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-vf", "setpts=N/(30*TB)", "-r", "30",
                                "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-pix_fmt", "yuv420p", str(out)], check=True)
                out.with_suffix(".json").write_text(json.dumps({"key": infos[0]["key"], "secs": infos[0]["secs"]}), encoding="utf-8")
                print(f"{slug} {n}번 장면: 토막 {len(names)}개를 이음")
            except subprocess.CalledProcessError:
                out.unlink(missing_ok=True)
                print(f"::warning::{slug} {n}번 장면: 토막 잇기 실패 → 보통 모형으로 만듦")
            finally:
                lst.unlink(missing_ok=True)


def jobs(run):
    """같은 실행의 작업들: 이름 → (상태, 결과). 못 읽으면 빈 것."""
    r = subprocess.run(["gh", "api", f"repos/{os.environ['GITHUB_REPOSITORY']}/actions/runs/{run}/jobs?per_page=100", "-q",
                        '.jobs[]|[.name,.status,(.conclusion // "")]|@tsv'], capture_output=True, text=True)
    return {x[0]: (x[1], x[2]) for x in (line.split("\t") for line in r.stdout.splitlines()) if len(x) == 3}


def late(run, first=150, limit=15 * 60, step=20):
    """맥 서버를 지켜본다. 2분 30초가 지나도 자리가 안 났거나 굽다가 실패했으면 True (깃허브 맥 서버는 가끔 15분 넘게 자리가 없다)."""
    t = time.time()
    while time.time() - t < limit:
        st, end = jobs(run).get("real3d", ("", ""))
        if st == "completed":
            return end != "success"
        if st != "in_progress" and time.time() - t >= first:
            return True
        time.sleep(step)
    return True


def room(paths, need=16 * 60, more=7 * 60):
    """게시 시각까지 영상 만들 시간(한 편 16분, 한 편 더할 때마다 7분)을 남기고 더 기다려도 되는 초. 게시 시각이 지났거나 모르면 None."""
    sys.path.insert(0, str(ROOT / "scripts"))
    import publish
    c = publish.cfg()
    left = []
    for p in paths:
        slug = Path(p).name[:-len(".video.json")]
        acc = publish.acc_of(slug, c)
        if acc and re.match(r"\d{4}-\d\d-\d\d-", slug):
            s = publish.planned_at(slug, acc, c.get("publish", {})).timestamp() - time.time()
            if s > 0:
                left.append(s - need - more * (len(paths) - 1))
    return max(0, min(left)) if left else None


def wait(run, paths=(), limit=780, most=40 * 60, step=20):
    """굽기가 끝날 때까지 기다리고 누가 구웠는지 돌려준다: mac, linux(여러 대가 나눠 구움), no(보통 모형으로 만든다).
    게시 시각까지 여유가 있으면 40분까지, 게시 시각을 모르면 13분까지 기다린다."""
    try:
        r = room(paths)
        limit = limit if r is None else min(most, r)
    except Exception as e:
        print("게시 시각을 못 읽음:", e, file=sys.stderr)
    end = time.time() + limit
    while True:
        js = jobs(run)
        mac, lin = js.get("real3d", ("", "")), [x for k, x in js.items() if k.startswith("real3d_linux")]
        if mac == ("completed", "success"):
            return "mac"
        if lin and all(x[0] == "completed" for x in lin):
            if all(x[1] == "success" for x in lin):
                return "linux"
            if mac[0] == "completed":
                return "no"
        if time.time() + step > end:
            return "no"
        time.sleep(step)


def main():
    cmd, args = (sys.argv[1] if len(sys.argv) > 1 else ""), sys.argv[2:]
    if cmd == "need":
        print("yes" if any(scenes_of(json.loads(Path(p).read_text(encoding="utf-8"))) for p in args) else "no")
    elif cmd == "make":
        part = None
        if args[:1] == ["--part"]:
            part, args = tuple(int(x) for x in args[1].split("/")), args[2:]
        make(args, part)
    elif cmd == "join":
        join(args)
    elif cmd == "late" and args:
        print("yes" if late(args[0]) else "no")
    elif cmd == "wait" and args:
        print(wait(args[0], args[1:]))
    else:
        print(__doc__)


if __name__ == "__main__":
    main()
