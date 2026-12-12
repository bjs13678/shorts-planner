"""영상 스펙(JSON) + 내레이션(voice.wav, timing.json) → 9:16 mp4.

    python render.py --spec examples/kospi.video.json --audio work/omnivoice-female --template dark --out out/A.mp4

화면 요소는 전부 코드로 그린다 (그림 생성 비용 0원). 템플릿: dark, card, news.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
from datetime import date
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
FONTS = ROOT / "assets" / "fonts"
W, H, FPS = 1080, 1920, 30
CX = W // 2
STATIC_AFTER = 3.2  # 장면 시작 후 이 시간이 지나면 애니메이션 없음 → 프레임 재사용

# 분야별 강조색 (어두운 배경용, 밝은 배경용)
ACCENTS = {
    "ai": ("#A78BFA", "#6D28D9"),
    "tech": ("#38BDF8", "#0369A1"),
    "market": ("#FFC53D", "#B7791F"),
    "politics": ("#2DD4BF", "#0D9488"),
    "sports": ("#FB923C", "#EA580C"),
    "leisure": ("#4ADE80", "#15803D"),
}
UP, DOWN = "#F04452", "#3182F6"  # 한국 증시 관례: 상승 빨강, 하락 파랑
WEEKDAYS = "월화수목금토일"


# ---------- 기본 도구 ----------
_fonts = {}


def font(weight, size):
    size = int(size)
    if (weight, size) not in _fonts:
        _fonts[weight, size] = ImageFont.truetype(str(FONTS / f"Pretendard-{weight}.otf"), size)
    return _fonts[weight, size]


def rgb(c):
    if isinstance(c, tuple):
        return c
    c = c.lstrip("#")
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))


def mix(a, b, p):
    a, b = rgb(a), rgb(b)
    return tuple(round(x + (y - x) * p) for x, y in zip(a, b))


def prog(lt, delay, dur):
    p = max(0.0, min(1.0, (lt - delay) / dur))
    return 1 - (1 - p) ** 3


def wrap(text, f, maxw):
    lines, cur = [], ""
    for w in text.split():
        t = f"{cur} {w}".strip()
        if not cur or f.getlength(t) <= maxw:
            cur = t
        else:
            lines.append(cur)
            cur = w
    return lines + ([cur] if cur else [])


def fit(lines, weight, size, maxw, minimum=44):
    while size > minimum and max(font(weight, size).getlength(l) for l in lines) > maxw:
        size -= 4
    return font(weight, size)


def rich(d, cx, y, line, f, color, hi_color, highlight):
    """가운데 정렬로 한 줄을 그리되 highlight 부분만 강조색으로."""
    segs = [(line, False)]
    if highlight and highlight in line:
        a, b = line.split(highlight, 1)
        segs = [(a, False), (highlight, True), (b, False)]
    x = cx - f.getlength(line) / 2
    for s, h in segs:
        if s:
            d.text((x, y), s, font=f, fill=hi_color if h else color)
            x += f.getlength(s)


def parse_num(s):
    m = re.match(r"^([+\-−]?)([\d,]*\.?\d+)$", s.strip())
    if not m:
        return None
    sign, num = m.groups()
    return sign, float(num.replace(",", "")), len(num.split(".")[1]) if "." in num else 0, "," in num


def count_up(s, p):
    n = parse_num(s)
    if not n:
        return s
    sign, val, dec, comma = n
    v = val * (0.9 + 0.1 * p) if val >= 100 else val * p  # 큰 수(지수 등)는 엉뚱한 값이 보이지 않게 90%부터
    return sign + (f"{v:,.{dec}f}" if comma else f"{v:.{dec}f}")


def triangle(d, x, y, size, up, color):
    if up:
        d.polygon([(x, y + size), (x + size, y + size), (x + size / 2, y)], fill=color)
    else:
        d.polygon([(x, y), (x + size, y), (x + size / 2, y + size)], fill=color)


def gradient(top, bottom, radial=False):
    t, b = np.array(rgb(top), float), np.array(rgb(bottom), float)
    if radial:
        yy, xx = np.mgrid[0:H, 0:W]
        r = np.clip(np.hypot((xx - CX) / W, (yy - 820) / H) / 0.75, 0, 1)[..., None]
    else:
        r = np.linspace(0, 1, H)[:, None, None].repeat(W, 1)
    return Image.fromarray((t + (b - t) * r).astype(np.uint8), "RGB")


# ---------- 템플릿 ----------
class Template:
    content = (90, 330, 990, 1130)  # 화면 요소 영역 (릴스·쇼츠 UI에 가리지 않는 곳)
    caption_y = 1245
    footnote_y = 1372

    def __init__(self, spec):
        self.spec = spec
        dark, light = ACCENTS.get(spec.get("niche"), ACCENTS["ai"])
        self.accent = rgb(light if self.light else dark)

    def background(self):
        raise NotImplementedError

    def header(self, d):
        pass

    def caption(self, d, text, lt):
        raise NotImplementedError

    def footnote(self, d):
        if self.spec.get("footnote"):
            f = font("Medium", 30)
            d.text((CX, self.footnote_y), self.spec["footnote"], font=f, fill=self.sub, anchor="mm")


class Dark(Template):
    light = False
    base, fg, sub = (20, 20, 26), (255, 255, 255), (150, 150, 165)

    def background(self):
        return gradient("#1E1E28", "#08080B", radial=True)

    def header(self, d):
        label = self.spec.get("label")
        if label:
            f = font("Bold", 38)
            w = f.getlength(label) + 56
            d.rounded_rectangle((CX - w / 2, 230, CX + w / 2, 292), 31, outline=self.accent, width=3)
            d.text((CX, 261), label, font=f, fill=self.accent, anchor="mm")

    def caption(self, d, text, lt):
        f = font("ExtraBold", 66)
        lines = wrap(text, f, 860)[:2]
        y = self.caption_y - (len(lines) - 1) * 42 + (1 - prog(lt, 0, 0.12)) * 10
        for i, line in enumerate(lines):
            d.text((CX, y + i * 84), line, font=f, fill="white", anchor="mm", stroke_width=7, stroke_fill="black")


class Card(Template):
    light = True
    base, fg, sub = (255, 255, 255), (24, 24, 27), (113, 113, 122)
    content = (120, 470, 960, 1110)
    caption_y = 1250

    def background(self):
        img = Image.new("RGB", (W, H), "#F2EFE8")
        shadow = Image.new("L", (W, H), 0)
        ImageDraw.Draw(shadow).rounded_rectangle((76, 452, 1004, 1140), 44, fill=70)
        shadow = shadow.filter(ImageFilter.GaussianBlur(18))
        img.paste((180, 175, 165), (0, 0), shadow)
        d = ImageDraw.Draw(img)
        d.rounded_rectangle((70, 440, 1010, 1130), 44, fill="white")
        return img

    def header(self, d):
        title = self.spec.get("title_bar") or self.spec.get("topic", "")
        d.rectangle((0, 220, W, 410), fill=self.accent)
        lines = title.split("\n")
        f = fit(lines, "Black", 66, 940)
        y = 315 - (len(lines) - 1) * f.size * 0.62
        for i, line in enumerate(lines):
            d.text((CX, y + i * f.size * 1.24), line, font=f, fill="white", anchor="mm")

    def caption(self, d, text, lt):
        f = font("Bold", 58)
        lines = wrap(text, f, 820)[:2]
        lh = 76
        h = lh * len(lines) + 40
        w = max(f.getlength(l) for l in lines) + 70
        top = self.caption_y - h / 2
        d.rounded_rectangle((CX - w / 2, top, CX + w / 2, top + h), 26, fill=(24, 24, 27))
        for i, line in enumerate(lines):
            d.text((CX, top + 20 + lh * i + lh / 2), line, font=f, fill="white", anchor="mm")


class News(Template):
    light = False
    base, fg, sub = (11, 21, 48), (255, 255, 255), (140, 155, 190)
    caption_y = 1235

    def background(self):
        img = gradient("#0D1A3A", "#050A18")
        d = ImageDraw.Draw(img)
        for x in range(0, W, 90):
            d.line((x, 0, x, H), fill=(22, 34, 66), width=1)
        for y in range(0, H, 90):
            d.line((0, y, W, y), fill=(22, 34, 66), width=1)
        return img

    def header(self, d):
        label = self.spec.get("label") or "오늘의 이슈"
        f = font("ExtraBold", 38)
        w = f.getlength(label) + 44
        d.rectangle((70, 228, 70 + w, 290), fill=self.accent)
        d.text((70 + w / 2, 259), label, font=f, fill=(10, 15, 30), anchor="mm")
        try:
            dt = date.fromisoformat(self.spec["date"])
            stamp = f"{dt.month}.{dt.day} ({WEEKDAYS[dt.weekday()]})"
        except (KeyError, ValueError):
            stamp = ""
        d.text((70 + w + 24, 259), stamp, font=font("Bold", 38), fill=self.sub, anchor="lm")
        d.line((70, 312, 1010, 312), fill=(40, 56, 100), width=2)

    def caption(self, d, text, lt):
        f = font("Bold", 56)
        lines = wrap(text, f, 820)[:2]
        lh = 72
        h = lh * len(lines) + 44
        top = self.caption_y - h / 2
        d.rectangle((60, top, 1020, top + h), fill=(4, 8, 20))
        d.rectangle((60, top, 72, top + h), fill=self.accent)
        for i, line in enumerate(lines):
            d.text((104, top + 22 + lh * i + lh / 2), line, font=f, fill="white", anchor="lm")


TEMPLATES = {"dark": Dark, "card": Card, "news": News}


# ---------- 장면 요소 ----------
def trend_color(v, tpl):
    return rgb({"up": UP, "down": DOWN}.get(v.get("trend"), tpl.fg))


def v_hook(d, tpl, v, lt, box, size=124, hook=True):
    lines = v["lines"]
    f = fit(lines, "Black", v.get("size", size), box[2] - box[0])
    lh = f.size * 1.28
    y0 = (box[1] + box[3]) / 2 - lh * len(lines) / 2
    for i, line in enumerate(lines):
        p = prog(lt, (-0.12 if hook else 0.05) + i * 0.12, 0.3)
        rich(d, CX, y0 + i * lh + (1 - p) * 36, line, f,
             mix(tpl.base, tpl.fg, p), mix(tpl.base, tpl.accent, p), v.get("highlight"))
        if not hook and v.get("highlight") and v["highlight"] in line:
            u = prog(lt, 0.5, 0.5)
            w = f.getlength(line) * u
            y = y0 + i * lh + f.size * 1.12
            d.rectangle((CX - f.getlength(line) / 2, y, CX - f.getlength(line) / 2 + w, y + 10), fill=tpl.accent)


def v_message(d, tpl, v, lt, box):
    v_hook(d, tpl, v, lt, box, size=104, hook=False)


def v_stat(d, tpl, v, lt, box):
    color = trend_color(v, tpl)
    label = v.get("label", "")
    p = prog(lt, 0.0, 0.3)
    big = fit([v["value"] + v.get("unit", "")], "Black", 200, (box[2] - box[0]) - 140)
    small = font("Black", big.size * 0.42)
    lab_f, note_f, delta_f = font("Bold", 54), font("Medium", 40), font("ExtraBold", 54)
    blocks = [lab_f.size + 40, big.size * 1.2]
    if v.get("delta"):
        blocks.append(110)
    note_lines = wrap(v.get("note", ""), note_f, box[2] - box[0]) if v.get("note") else []
    if note_lines:
        blocks.append(30 + 54 * len(note_lines))
    y = (box[1] + box[3]) / 2 - sum(blocks) / 2

    d.text((CX, y + (1 - p) * 20), label, font=lab_f, fill=mix(tpl.base, tpl.sub, p), anchor="mt")
    y += blocks[0]

    cp = prog(lt, 0.15, 0.9)
    num = count_up(v["value"], cp)
    unit = v.get("unit", "")
    final_w = big.getlength(v["value"]) + small.getlength(unit)
    tri = big.size * 0.34 if v.get("trend") in ("up", "down") else 0
    x = CX - (final_w + (tri + 24 if tri else 0)) / 2
    c = mix(tpl.base, color, prog(lt, 0.1, 0.3))
    if tri:
        triangle(d, x, y + big.size * 0.42, tri, v["trend"] == "up", c)
        x += tri + 24
    d.text((x, y), num, font=big, fill=c)
    d.text((x + big.getlength(v["value"]), y + big.size - small.size * 1.05), unit, font=small, fill=c)
    y += blocks[1]

    if v.get("delta"):
        dp = prog(lt, 0.9, 0.3)
        w = delta_f.getlength(v["delta"]) + 60
        d.rounded_rectangle((CX - w / 2, y + 10, CX + w / 2, y + 96), 43, fill=mix(tpl.base, color, dp))
        d.text((CX, y + 53), v["delta"], font=delta_f, fill=mix(tpl.base, (255, 255, 255), dp), anchor="mm")
        y += 110
    if note_lines:
        np_ = prog(lt, 1.2, 0.4)
        for i, line in enumerate(note_lines):
            d.text((CX, y + 30 + i * 54), line, font=note_f, fill=mix(tpl.base, tpl.sub, np_), anchor="mt")


def v_compare(d, tpl, v, lt, box):
    color = trend_color(v, tpl)
    items = v["items"]
    title_f, lab_f, val_f, note_f = font("ExtraBold", 60), font("Bold", 44), font("Black", 56), font("Medium", 40)
    note_lines = wrap(v["note"], note_f, box[2] - box[0]) if v.get("note") else []
    height = 120 + 210 * len(items) + (54 * len(note_lines) if note_lines else -50)
    top = max(box[1] + 20, (box[1] + box[3]) / 2 - height / 2)
    d.text((CX, top), v.get("title", ""), font=title_f, fill=mix(tpl.base, tpl.fg, prog(lt, 0, 0.3)), anchor="mt")
    x0, maxw = box[0] + 20, (box[2] - box[0]) - 240
    vmax = max(abs(i["value"]) for i in items) or 1
    hi = v.get("highlight_index", len(items) - 1)
    y = top + 120
    for k, it in enumerate(items):
        p = prog(lt, 0.25 + k * 0.35, 0.8)
        c = color if k == hi else mix(tpl.base, color, 0.45)
        d.text((x0, y), it["label"], font=lab_f, fill=mix(tpl.base, tpl.sub, prog(lt, 0.2 + k * 0.35, 0.3)))
        by = y + 64
        w = max(8, maxw * abs(it["value"]) / vmax * p)
        d.rounded_rectangle((x0, by, x0 + w, by + 76), 38, fill=c)
        d.text((x0 + w + 24, by + 38), it.get("text", str(it["value"])), font=val_f,
               fill=mix(tpl.base, c if k == hi else tpl.fg, p), anchor="lm")
        y = by + 76 + 70
    np_ = prog(lt, 1.4, 0.4)
    for i, line in enumerate(note_lines):
        d.text((CX, y - 10 + i * 54), line, font=note_f, fill=mix(tpl.base, tpl.sub, np_), anchor="mt")


def v_points(d, tpl, v, lt, box):
    title_f, item_f = font("ExtraBold", 62), font("Bold", 52)
    wrapped = [wrap(item, item_f, (box[2] - box[0]) - 140) for item in v["items"]]
    height = (140 if v.get("title") else 0) + sum(max(96, 66 * len(w) + 30) + 24 for w in wrapped)
    y = max(box[1] + 20, (box[1] + box[3]) / 2 - height / 2)
    if v.get("title"):
        d.text((CX, y), v["title"], font=title_f, fill=mix(tpl.base, tpl.fg, prog(lt, 0, 0.3)), anchor="mt")
        y += 140
    x0 = box[0] + 20
    for k, item in enumerate(v["items"]):
        p = prog(lt, 0.3 + k * 0.5, 0.35)
        lines = wrapped[k]
        off = (1 - p) * 40
        d.ellipse((x0 + off, y, x0 + 76 + off, y + 76), fill=mix(tpl.base, tpl.accent, p))
        d.text((x0 + 38 + off, y + 38), str(k + 1), font=font("Black", 44),
               fill=mix(tpl.base, (16, 16, 20), p), anchor="mm")
        for i, line in enumerate(lines):
            d.text((x0 + 110 + off, y + 8 + i * 66), line, font=item_f, fill=mix(tpl.base, tpl.fg, p))
        y += max(96, 66 * len(lines) + 30) + 24


VISUALS = {"hook": v_hook, "message": v_message, "stat": v_stat, "compare": v_compare, "points": v_points}


# ---------- 자막 ----------
def chunks(text, maxlen=17):
    """자막을 짧은 덩어리로 나눈다: 문장 끝에서 먼저 끊고, 문장 안에서는 글자 수로 끊는다 (따옴표 안은 안 끊음)."""
    out = []
    for sent in re.split(r"(?<=[.?!])\s+", text.strip()):
        cur = ""
        for w in sent.split():
            t = f"{cur} {w}".strip()
            in_quote = sum(cur.count(q) for q in "'\"‘“") % 2 == 1
            if cur and len(t) > maxlen and not in_quote:
                out.append(cur)
                cur = w
            else:
                cur = t
            if cur.endswith(",") and len(cur) >= 6:
                out.append(cur)
                cur = ""
        if cur:
            out.append(cur)
    return [re.sub(r"[.,]$", "", c) for c in out]


def caption_track(spec, timing):
    track = []
    for s, tm in zip(spec["scenes"], timing["scenes"]):
        parts = chunks(s.get("caption") or s["say"])
        weights = [max(1, len(p.replace(" ", ""))) for p in parts]
        t, span = tm["start"], tm["speech_end"] - tm["start"]
        for i, (p, w) in enumerate(zip(parts, weights)):
            end = t + span * w / sum(weights)
            track.append((t, end if i < len(parts) - 1 else tm["end"], p))
            t = end
    return track


# ---------- 렌더링 ----------
def ffmpeg_bin():
    exe = os.environ.get("FFMPEG") or shutil.which("ffmpeg")
    if exe:
        return exe
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def render(spec, audio_dir, template, out, sheet=None):
    audio_dir = Path(audio_dir)
    timing = json.loads((audio_dir / "timing.json").read_text(encoding="utf-8"))
    timing["scenes"][0]["start"] = 0.0
    tpl = TEMPLATES[template](spec)
    bg = tpl.background()
    tpl.header(ImageDraw.Draw(bg))
    tpl.footnote(ImageDraw.Draw(bg))
    caps = caption_track(spec, timing)
    total = timing["duration"]
    n = int(total * FPS)

    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = [ffmpeg_bin(), "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
           "-r", str(FPS), "-i", "-", "-i", str(audio_dir / "voice.wav"), "-c:v", "libx264", "-preset", "medium",
           "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-shortest",
           "-movflags", "+faststart", str(out)]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    cache_key, cache_img, snaps = None, None, []
    for fr in range(n):
        t = fr / FPS
        si = max(i for i, s in enumerate(timing["scenes"]) if s["start"] <= t)
        sc, lt = spec["scenes"][si], t - timing["scenes"][si]["start"]
        ci = next((i for i, c in enumerate(caps) if c[0] <= t < c[1]), None)
        key = (si, ci)
        if lt > STATIC_AFTER and key == cache_key and cache_img is not None:
            img = cache_img.copy()
        else:
            img = bg.copy()
            d = ImageDraw.Draw(img)
            draw = VISUALS.get(sc["visual"]["type"])  # 2D에 없는 유형(chat·act)은 배경과 자막만 그린다
            if draw:
                draw(d, tpl, sc["visual"], lt, tpl.content)
            if ci is not None:
                tpl.caption(d, caps[ci][2], t - caps[ci][0])
            if lt > STATIC_AFTER:
                cache_key, cache_img = key, img.copy()
        ImageDraw.Draw(img).rectangle((0, 0, W * (t / total), 9), fill=tpl.accent)
        proc.stdin.write(img.tobytes())
        if sheet and abs(lt - min(2.6, (timing["scenes"][si]["end"] - timing["scenes"][si]["start"]) * 0.8)) < 0.5 / FPS:
            snaps.append(img.resize((W // 3, H // 3)))
    proc.stdin.close()
    if proc.wait() != 0:
        raise RuntimeError("ffmpeg 인코딩 실패")
    if sheet and snaps:
        board = Image.new("RGB", (len(snaps) * (W // 3 + 12) - 12, H // 3), "white")
        for i, s in enumerate(snaps):
            board.paste(s, (i * (W // 3 + 12), 0))
        board.save(sheet, quality=85)
    return {"file": str(out), "duration": round(total, 1)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--audio", required=True, help="tts.py 결과 폴더")
    ap.add_argument("--template", choices=TEMPLATES, default="dark")
    ap.add_argument("--out", required=True)
    ap.add_argument("--sheet", help="장면별 캡처를 한 장으로 모은 jpg 경로")
    a = ap.parse_args()
    spec = json.loads(Path(a.spec).read_text(encoding="utf-8"))
    print(render(spec, a.audio, a.template, a.out, a.sheet))


if __name__ == "__main__":
    main()
