"""실제 자료(사진·영상)를 이용 조건을 확인하고 내려받는다. 영상 만들기 전에 한 번 (make_variants.py).

    python scripts/video/assets.py find "Bank of Korea"                    # 기획 때: 쓸 수 있는 위키미디어 사진 고르기
    python scripts/video/assets.py find "stadium crowd" --stock-video       # 무료 스톡 영상 후보 (Pixabay·Pexels 키 필요)
    python scripts/video/assets.py check briefs/2026-12-18-econ.video.json  # 스펙의 자료를 실제로 받아 보고 출처 보기

장면 visual에 "src"(photo·clip) 또는 "bg"(숫자·기사·발언·글자 장면 뒤에 까는 사진)가 있으면 여기서 찾아 받아 "media"를 붙인다. 쓸 수 있는 곳:
  {"commons": "File:이름.jpg"}            위키미디어 공용 사진 한 장 (이용 조건을 API로 다시 확인)
  {"commons_search": "Bank of Korea"}     위키미디어 공용에서 검색해 조건 맞는 첫 사진
  {"stock": "stadium crowd night", "id": 103462}   무료 스톡 (clip 장면이면 영상). Pixabay 먼저, 없으면 Pexels.
                                          id는 find로 꼬리말을 보고 고른 Pixabay 번호 (없으면 검색해서 가장 맞는 것)
                                          ("pexels"도 같은 뜻으로 받는다)
  {"kogl": "정부 페이지 주소", "img": "그 페이지의 사진 주소"}   공공누리 제1유형 표시가 있는 정부 사진
  {"cine": "coin"}                        우리가 코드로 만들어 둔 실사풍 3D 영상 (video/public/cine/cine.json에 목록, clip 장면에서만)
object 장면은 real_objects.py가 미리 구운 실사풍 영상으로 바꾼다 ("look": "toy"이거나 구운 것이 없으면 보통 3D 모형 그대로).
고른 자료의 번호·제목(꼬리말)·검색어는 media["asset"]에 남기고, 렌더 기록(timeline)과 성과 분석(data/analytics)까지 따라간다.
쓸 수 있는 이용 조건: 퍼블릭 도메인·CC0·CC BY·CC BY-SA (위키미디어), Pixabay·Pexels 라이선스, 공공누리 제1유형.
비영리(NC)·변경 금지(ND)·공정 이용(fair use)·그 밖의 조건은 받지 않는다. 못 받으면 그 장면은 visual["fallback"](3D 장면)로 바꾼다.
출처는 화면 구석(media.credit)과 게시 글(manifest의 credits)에 들어간다.
"""
import hashlib
import html
import json
import os
import re
import shutil
import ssl
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import shots  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
VIDEO = ROOT / "video"
UA = "shorts-asset-fetcher/1.0 (license-checked news visuals)"
COMMONS = "https://commons.wikimedia.org/w/api.php"
MEDIA_TYPES = {"photo", "clip"}  # 화면 전체가 사진·영상인 장면
BG_TYPES = {"source", "quote", "stat", "headline", "message", "hook"}  # 뒤에 실제 사진·영상을 깔 수 있는 글자 장면 ("bg")
CODE_SCENES = {"map", "place", "screen", "swarm", "scale", "tactic"}  # 3D 렌더러에만 있는 장면 (2D에선 fallback)
OK_LICENSE = re.compile(r"^(public domain|pd\b|cc0|cc[- ]by(-sa)?[- ]?\d|cc[- ]by(-sa)?$|attribution$|attribution[- ]sharealike)", re.I)
BAD_LICENSE = re.compile(r"\bnc\b|non-?commercial|\bnd\b|no ?deriv|fair use|non-?free|all rights reserved", re.I)


def _ctx():
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except Exception:  # noqa: BLE001
        return ssl.create_default_context()


CTX = _ctx()


class AssetError(Exception):
    pass


def _bare(url):
    """오류 메시지용 주소: 물음표 뒤(검색어·키)는 뺀다."""
    return urllib.parse.urlsplit(url)._replace(query="").geturl()[:80]


def _get(url, headers=None, binary=False, tries=4):
    last = None
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=60, context=CTX) as r:
                data = r.read()
            return data if binary else json.loads(data)
        except urllib.error.HTTPError as e:
            last = e
            if e.code in (429, 500, 502, 503, 504):
                time.sleep(3 * (k + 1) ** 2)
                continue
            raise AssetError(f"HTTP {e.code} {_bare(url)}") from None
        except (urllib.error.URLError, TimeoutError) as e:
            last = e
            time.sleep(3 * (k + 1))
    raise AssetError(f"받기 실패 ({_bare(url)}): {type(last).__name__}")


def _plain(s, n=40):
    s = html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()
    s = re.sub(r"\s+", " ", s)
    return s[:n] + ("…" if len(s) > n else "")


# ---------- 위키미디어 공용 ----------

def _commons_api(params, tries=5):
    """검색이 바쁘면(cirrussearch-too-busy) 잠깐 쉬고 다시."""
    for k in range(tries):
        d = _get(COMMONS + "?" + urllib.parse.urlencode({"format": "json", **params}))
        err = (d.get("error") or {}).get("code", "")
        if not err:
            return d
        if "busy" in err or "ratelimit" in err:
            time.sleep(4 * (k + 1))
            continue
        raise AssetError(f"위키미디어 공용 오류: {err}")
    raise AssetError("위키미디어 공용 검색이 계속 바쁨")


def _commons_info(titles):
    d = _commons_api({
        "action": "query", "titles": "|".join(titles), "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata", "iiurlwidth": 1600,
        "iiextmetadatafilter": "LicenseShortName|Artist|Credit|UsageTerms|NonFree|LicenseUrl|ImageDescription|DateTimeOriginal"})
    return list((d.get("query") or {}).get("pages", {}).values())


def _commons_pick(page, need_photo=True):
    ii = (page.get("imageinfo") or [{}])[0]
    m = {k: (v or {}).get("value", "") for k, v in (ii.get("extmetadata") or {}).items()}
    lic = _plain(m.get("LicenseShortName", ""), 60)
    if not ii or "missing" in page:
        raise AssetError(f"{page.get('title')}: 위키미디어 공용에 없음")
    if str(m.get("NonFree", "")).lower() in ("true", "1") or BAD_LICENSE.search(lic) or not OK_LICENSE.search(lic):
        raise AssetError(f"{page.get('title')}: 이용 조건이 맞지 않음 ({lic or '표시 없음'})")
    if need_photo and not ii.get("mime", "").startswith("image/"):
        raise AssetError(f"{page.get('title')}: 사진이 아님 ({ii.get('mime')})")
    if min(ii.get("width", 0), ii.get("height", 0)) < 600:
        raise AssetError(f"{page.get('title')}: 사진이 너무 작음 ({ii.get('width')}×{ii.get('height')})")
    artist = _plain(m.get("Artist") or m.get("Credit") or "작가 미상", 36)
    return {"url": ii.get("thumburl") or ii["url"], "w": ii.get("thumbwidth") or ii["width"], "h": ii.get("thumbheight") or ii["height"],
            "credit": f"사진: {artist} / {lic} / 위키미디어 공용", "page": ii.get("descriptionurl", ""),
            "license": lic, "license_url": m.get("LicenseUrl", ""),
            "about": _plain(m.get("ImageDescription", ""), 90), "taken": _plain(m.get("DateTimeOriginal", ""), 20),
            "asset": {"from": "commons", "id": page.get("title", ""), "title": _plain(m.get("ImageDescription", ""), 120) or page.get("title", "")}}


def commons(title):
    title = title if title.startswith("File:") else "File:" + title
    pages = _commons_info([title])
    if not pages:
        raise AssetError(f"{title}: 찾지 못함")
    return _commons_pick(pages[0])


def commons_search(q):
    d = _commons_api({"action": "query", "list": "search", "srsearch": f"{q} filetype:bitmap", "srnamespace": 6, "srlimit": 10})
    titles = [h["title"] for h in (d.get("query") or {}).get("search", [])]
    if not titles:
        raise AssetError(f"'{q}': 위키미디어 공용 검색 결과 없음")
    why = []
    by = {p.get("title"): p for p in _commons_info(titles)}
    for t in titles:   # 검색 순서대로 조건 맞는 첫 사진
        try:
            return _commons_pick(by.get(t, {"title": t}))
        except AssetError as e:
            why.append(str(e))
    raise AssetError(f"'{q}': 조건 맞는 사진 없음 ({'; '.join(why[:2])})")


def commons_find(q, n=6):
    d = _commons_api({"action": "query", "list": "search", "srsearch": f"{q} filetype:bitmap", "srnamespace": 6, "srlimit": 20})
    titles = [h["title"] for h in (d.get("query") or {}).get("search", [])]
    out = []
    by = {p.get("title"): p for p in _commons_info(titles)} if titles else {}
    for t in titles:
        try:
            out.append({"title": t, **_commons_pick(by.get(t, {"title": t}))})
        except AssetError:
            continue
        if len(out) >= n:
            break
    return out


# ---------- Pexels (무료 사진·영상, 출처 표기는 의무가 아니지만 적는다. 2026-12 기준 새 키 발급이 멈춰 있음) ----------

def _key(name):
    k = os.environ.get(name, "").strip()
    if not k and (ROOT / ".env").exists():   # 이 컴퓨터에서 시험할 때
        for line in (ROOT / ".env").read_text(encoding="utf-8", errors="ignore").splitlines():
            if line.startswith(name + "="):
                k = line.split("=", 1)[1].strip().strip('"').strip("'")
    if not k:
        raise AssetError(f"{name} 없음")
    return k


def _slug_title(url):
    """제목이 따로 없는 스톡은 주소 끝말이 곧 제목이다: …/video/people-in-a-stadium-12345/ → people in a stadium"""
    last = urllib.parse.urlsplit(url or "").path.rstrip("/").split("/")[-1]
    return re.sub(r"-?\d+$", "", last).replace("-", " ").strip()[:120]


def _pexels_key():
    return _key("PEXELS_API_KEY")


def pexels_photo(q):
    d = _get("https://api.pexels.com/v1/search?" + urllib.parse.urlencode({"query": q, "orientation": "portrait", "per_page": 8}),
             headers={"Authorization": _pexels_key()})
    for p in d.get("photos", []):
        if min(p["width"], p["height"]) >= 1000:
            return {"url": p["src"].get("large2x") or p["src"]["original"], "w": p["width"], "h": p["height"],
                    "credit": f"사진: {_plain(p.get('photographer'), 30)} / Pexels", "page": p.get("url", ""), "license": "Pexels License",
                    "asset": {"from": "pexels", "id": p.get("id"), "title": _plain(p.get("alt"), 120) or _slug_title(p.get("url"))}}
    raise AssetError(f"'{q}': Pexels 사진 없음")


def pexels_video(q, need_s=0):
    d = _get("https://api.pexels.com/videos/search?" + urllib.parse.urlencode({"query": q, "orientation": "portrait", "per_page": 10}),
             headers={"Authorization": _pexels_key()})
    vids = sorted(d.get("videos", []), key=lambda v: (v.get("duration", 0) < need_s, 0))  # 장면보다 긴 영상 먼저
    for v in vids:
        files = [f for f in v.get("video_files", []) if f.get("file_type") == "video/mp4" and f.get("height") and f.get("width")]
        files = [f for f in files if 1280 <= max(f["width"], f["height"]) <= 2560] or files
        if not files:
            continue
        f = min(files, key=lambda f: abs(max(f["width"], f["height"]) - 1920))
        return {"url": f["link"], "w": f["width"], "h": f["height"], "duration": v.get("duration", 0),
                "credit": f"영상: {_plain((v.get('user') or {}).get('name'), 30)} / Pexels", "page": v.get("url", ""), "license": "Pexels License",
                "asset": {"from": "pexels", "id": v.get("id"), "title": _slug_title(v.get("url"))}}
    raise AssetError(f"'{q}': Pexels 영상 없음")


# ---------- Pixabay (무료 사진·영상, Pixabay Content License: 상업 이용 가능, 출처 표기 요청) ----------
# API 규칙: 결과를 쓰려면 내려받아 써야 하고(바로 링크 금지), 어디서 왔는지 보여 줘야 한다 → 내려받고 출처를 적는다.

BRANDS = re.compile(r"\b(logo|logos|brand|trademark|facebook|instagram|youtube|twitter|tiktok|whatsapp|google|apple|iphone|"
                    r"samsung|microsoft|amazon|netflix|nike|adidas|coca|pepsi|mcdonald|starbucks|tesla)\b", re.I)


def _rank(hits, q, need_s=0):
    """검색 순서를 기본으로, 꼬리말(tags)에 검색어 낱말이 많은 것 먼저. 상표·로고 꼬리말은 뺀다."""
    words = [w for w in re.split(r"\W+", q.lower()) if len(w) > 2]
    out = []
    for n, h in enumerate(hits):
        tags = (h.get("tags") or "").lower()
        if BRANDS.search(tags):
            continue
        score = sum(w in tags for w in words)
        out.append((-score, (h.get("duration") or 99) < need_s, n, h))
    return [x[-1] for x in sorted(out, key=lambda x: x[:3])]


def _pixabay(kind, q, pin=None):
    base = "https://pixabay.com/api/videos/?" if kind == "clip" else "https://pixabay.com/api/?"
    params = {"id": pin} if pin else {"q": q[:100], "safesearch": "true", "per_page": 20,
                                      **({"video_type": "film"} if kind == "clip" else {"image_type": "photo", "orientation": "vertical", "min_height": 1200})}
    return _get(base + urllib.parse.urlencode({**params, "key": _key("PIXABAY_API_KEY")})).get("hits", [])


def _pixabay_video_file(v):
    sizes = [f for f in (v.get("videos") or {}).values() if f.get("url") and f.get("width") and f.get("height")]
    good = [f for f in sizes if 1000 <= max(f["width"], f["height"]) <= 2560] or sizes
    return min(good, key=lambda f: abs(max(f["width"], f["height"]) - 1920)) if good else None


def _pixabay_asset(h):
    tags = _plain(h.get("tags"), 160)
    title = _slug_title(h.get("pageURL"))
    if len(title) < 4:   # 주소에 제목이 없으면(id-103462) 꼬리말 앞부분
        title = ", ".join(tags.split(", ")[:4])
    return {"from": "pixabay", "id": h["id"], "title": title, "tags": tags}


def pixabay_candidates(q, kind, need_s=0, pin=None, n=3):
    out = []
    for h in _rank(_pixabay(kind, q, pin), q, need_s):
        if kind == "clip":
            f = _pixabay_video_file(h)
            if not f:
                continue
            out.append({"id": h["id"], "url": f["url"], "w": f["width"], "h": f["height"], "duration": h.get("duration", 0),
                        "credit": f"영상: {_plain(h.get('user'), 30)} / Pixabay", "page": h.get("pageURL", ""),
                        "license": "Pixabay Content License", "tags": h.get("tags", ""), "asset": _pixabay_asset(h)})
        else:
            url = h.get("largeImageURL") or h.get("webformatURL")
            if not url:
                continue
            out.append({"id": h["id"], "url": url, "w": 0, "h": 0, "credit": f"사진: {_plain(h.get('user'), 30)} / Pixabay",
                        "page": h.get("pageURL", ""), "license": "Pixabay Content License", "tags": h.get("tags", ""),
                        "asset": _pixabay_asset(h)})
        if len(out) >= n:
            break
    return out


def pixabay_photo(q, pin=None):
    c = pixabay_candidates(q, "photo", pin=pin, n=1)
    if not c:
        raise AssetError(f"'{q}': Pixabay 사진 없음")
    return c[0]


def pixabay_video(q, need_s=0, pin=None):
    c = pixabay_candidates(q, "clip", need_s, pin, n=1)
    if not c:
        raise AssetError(f"'{q}': Pixabay 영상 없음")
    return c[0]


def stock(q, kind, need_s=0, pin=None):
    """무료 스톡: 키가 있는 곳에서 찾는다 (Pixabay 먼저, 그다음 Pexels). pin은 기획 때 고른 Pixabay 번호."""
    why = []
    try:
        return pixabay_video(q, need_s, pin) if kind == "clip" else pixabay_photo(q, pin)
    except AssetError as e:
        why.append(str(e))
    try:
        return pexels_video(q, need_s) if kind == "clip" else pexels_photo(q)
    except AssetError as e:
        why.append(str(e))
    raise AssetError(" / ".join(why))


# ---------- 공공누리 제1유형 (정부 사진) ----------

KOGL1 = re.compile(r"opentype01|제\s*1\s*유형|1유형\s*[:：]?\s*출처표시", re.I)
KOGL_OTHER = re.compile(r"opentype0[234]|제\s*[234]\s*유형")


def kogl(page, img):
    pu, iu = urllib.parse.urlparse(page), urllib.parse.urlparse(img)
    if pu.scheme != "https" or not pu.hostname or not iu.hostname:
        raise AssetError("공공누리: 주소가 이상함")
    gov = lambda h: h.endswith(".go.kr") or h.endswith("korea.kr")  # noqa: E731
    if not (gov(pu.hostname) and gov(iu.hostname)):
        raise AssetError(f"공공누리: 정부 사이트가 아님 ({pu.hostname})")
    text = _get(page, binary=True).decode("utf-8", "ignore")
    if not KOGL1.search(text) or KOGL_OTHER.search(text):
        raise AssetError("공공누리: 페이지에 제1유형 표시가 없음 (다른 유형이거나 표시 없음)")
    org = _plain(re.sub(r"^www\.", "", pu.hostname), 30)
    return {"url": img, "w": 0, "h": 0, "credit": f"사진: {org} / 공공누리 제1유형", "page": page, "license": "KOGL Type 1",
            "asset": {"from": "kogl", "id": img.rsplit("/", 1)[-1][:80], "title": org}}


# ---------- 받기 ----------

def resolve(src, kind, need_s=0):
    if not isinstance(src, dict):
        raise AssetError("src 형식이 아님")
    if src.get("commons"):
        return commons(src["commons"])
    if src.get("commons_search"):
        return commons_search(src["commons_search"])
    if src.get("stock") or src.get("pexels") or src.get("pixabay"):
        return stock(src.get("stock") or src.get("pexels") or src.get("pixabay") or "", kind, need_s, src.get("id"))
    if src.get("kogl") and src.get("img"):
        return kogl(src["kogl"], src["img"])
    raise AssetError(f"알 수 없는 src: {list(src)}")


def _query(src):
    """기획이 적은 찾는 말 (검색어나 파일 이름)."""
    return str(next((src[k] for k in ("cine", "stock", "pexels", "pixabay", "commons_search", "commons", "kogl") if src.get(k)), ""))[:160]


def _download(url, dest):
    data = _get(url, binary=True)
    if len(data) < 2000:
        raise AssetError("받은 파일이 너무 작음")
    dest.write_bytes(data)
    if dest.suffix == ".jpg" and not data[:3] == b"\xff\xd8\xff" and not data[:8] == b"\x89PNG\r\n\x1a\n" and data[:4] != b"RIFF":
        raise AssetError("사진 파일이 아님")


def _size(path):
    try:
        from PIL import Image
        with Image.open(path) as im:
            return im.size
    except Exception:  # noqa: BLE001
        return 0, 0


def fallback_visual(v):
    fb = v.get("fallback")
    if isinstance(fb, dict) and fb.get("type"):
        if fb["type"] not in MEDIA_TYPES:
            return fb
        name = fb["src"].get("cine") if isinstance(fb.get("src"), dict) else None
        if name:   # 만들어 둔 3D 영상은 내려받을 것이 없어 언제나 대신 쓸 수 있다
            try:
                return {**fb, "type": "clip", "media": cine_media(str(name))}
            except AssetError:
                pass
    return {"type": "message", "lines": [(v.get("title") or "")[:10] or "현장"], "prop": "globe"}


CINE = VIDEO / "public" / "cine"


def cine_media(name):
    """만들어 둔 실사풍 3D 영상 (저작권 표기 없음, 화면에는 '3D 그래픽'으로 표시)."""
    items = json.loads((CINE / "cine.json").read_text(encoding="utf-8")) if (CINE / "cine.json").exists() else {}
    if name not in items or not (CINE / f"{name}.mp4").exists():
        raise AssetError(f"3D 창고에 '{name}'이 없음 (있는 것: {', '.join(sorted(items))})")
    return {"file": f"cine/{name}.mp4", "kind": "video", "w": 1080, "h": 1920, "credit": "", "cine": True, "duration": items[name].get("secs", 6),
            **({"hit": items[name]["hit"]} if "hit" in items[name] else {}),
            "asset": {"from": "cine", "id": name, "title": items[name].get("what", ""), "query": name, "picked": "기획"}}


def visual_key(v):
    """물건 장면이 구울 때와 같은 것인지 확인하는 지문 (다시 트는 장면도 첫 장면과 같은 지문)."""
    v = {k: x for k, x in v.items() if k not in ("rewind", "mark", "title", "cue")}
    return hashlib.sha1(json.dumps(v, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]


def real_media(slug, n, v):
    """real_objects.py가 구워 둔 이 장면의 실사풍 영상. 없거나 다른 내용이면 None."""
    f = VIDEO / "public" / "real" / slug / f"s{n}.mp4"
    try:
        info = json.loads(f.with_suffix(".json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not f.exists() or info.get("key") != visual_key(v):
        return None
    return {"file": f"real/{slug}/{f.name}", "kind": "video", "w": 1080, "h": 1920, "credit": "", "cine": True, "duration": info["secs"],
            "asset": {"from": "real3d", "id": f"s{n}", "title": v.get("title", ""), "picked": "기획"}}


def prepare(spec, slug, scene_secs=None):
    """spec을 받아 자료를 내려받고 media를 붙인 새 spec과 출처 목록을 돌려준다. 실패한 장면은 fallback으로."""
    run = VIDEO / "public" / "runs" / slug / "assets"
    shutil.rmtree(run, ignore_errors=True)
    run.mkdir(parents=True, exist_ok=True)
    out = json.loads(json.dumps(shots.flatten(spec)))   # 그림마다 한 장면으로 편다 (번호 n은 편 순서)
    credits, notes = [], []
    for n, sc in enumerate(out["scenes"], 1):
        v = sc.get("visual") or {}
        tag = f"{sc['_of'] + 1}번 장면" + (f" {sc['_shot'] + 1}번째 그림" if sc["_shot"] else "")
        if v.get("type") == "object" and v.get("look") != "toy":
            media = real_media(slug, 1 if v.get("rewind") else n, v)
            if media:
                sc["visual"] = {"type": "clip", "media": media, **{k: v[k] for k in ("title", "mark", "rewind") if v.get(k)}}
            else:
                notes.append(f"{tag}: 실사풍으로 구운 영상이 없어 보통 3D 모형으로 만듦")
            continue
        behind = v.get("type") in BG_TYPES   # 글자 장면 뒤에 까는 사진·영상 ("bg", 발언은 "photo"도 같은 뜻)
        src = v.get("src") if v.get("type") in MEDIA_TYPES else ((v.get("bg") or v.get("photo")) if behind else None)
        if not src:
            if v.get("type") in MEDIA_TYPES:
                notes.append(f"{tag}: src가 없어 3D 장면으로 바꿈")
                sc["visual"] = fallback_visual(v)
            continue
        kind = "clip" if v.get("type") == "clip" or (behind and isinstance(src, dict) and src.get("video")) else "photo"
        try:
            if isinstance(src, dict) and src.get("cine"):
                if v.get("type") == "quote":
                    raise AssetError("3D 창고 영상은 발언 카드에 쓸 수 없음")
                v["media"] = cine_media(str(src["cine"]))
                if not behind:
                    v["type"] = "clip"
                continue
            info = resolve(src, kind, (scene_secs or {}).get(n, 0))
            ext = ".mp4" if kind == "clip" else ".jpg"
            dest = run / f"s{n}{ext}"
            _download(info["url"], dest)
            w, h = (info["w"], info["h"]) if kind == "clip" else _size(dest)
            media = {"file": f"runs/{slug}/assets/{dest.name}", "kind": "video" if kind == "clip" else "photo",
                     "w": w or info.get("w", 0), "h": h or info.get("h", 0), "credit": info["credit"],
                     **({"duration": info["duration"]} if info.get("duration") else {}),
                     "asset": {**info.get("asset", {}), "query": _query(src), "picked": "기획" if src.get("id") or src.get("commons") or src.get("kogl") else "자동",
                               "page": info.get("page", "")}}
            v["media"] = media
            credits.append({"scene": n, "type": v["type"], "credit": info["credit"], "page": info.get("page", ""),
                            "license": info.get("license", "")})
        except AssetError as e:
            notes.append(f"{tag} 자료 못 씀: {e}")
            if v.get("type") in MEDIA_TYPES:
                sc["visual"] = {**fallback_visual(v), "asset_failed": {"query": _query(src), "why": str(e)[:160]}}
            else:   # 뒤에 깔 사진이 없으면 글자 장면은 원래 모습으로
                v.pop("photo", None)
                v.pop("bg", None)
                v["asset_failed"] = {"query": _query(src), "why": str(e)[:160]}
    # 사진·영상이 아닌 실제 자료(기사·발언·데이터)도 출처 목록에
    for n, sc in enumerate(out["scenes"], 1):
        v = sc.get("visual") or {}
        if v.get("type") == "source" and v.get("outlet"):
            credits.append({"scene": n, "type": "source", "credit": f"기사 인용: {v['outlet']} {v.get('date', '')} 「{v.get('headline', '')}」".strip(),
                            "page": v.get("url", "")})
        elif v.get("type") == "quote" and v.get("speaker"):
            credits.append({"scene": n, "type": "quote", "credit": f"발언: {v['speaker']} ({' · '.join(x for x in (v.get('platform'), v.get('date')) if x)})",
                            "page": v.get("url", "")})
        elif v.get("type") == "chart" and v.get("source"):
            credits.append({"scene": n, "type": "chart", "credit": f"데이터: {v['source']}", "page": v.get("url", "")})
    credits.sort(key=lambda c: c["scene"])
    once = {}
    for c in credits:   # 같은 사진·기사를 여러 번 보여 줘도 게시 글의 출처는 한 번만
        once.setdefault((c["credit"], c.get("page", "")), c)
    return out, list(once.values()), notes


def fallback_spec(spec):
    """2D 렌더러용: 실제 자료 장면을 3D 대신 장면(fallback)으로 바꾼 사본."""
    out = shots.again(json.loads(json.dumps(spec)))
    for n, sc in enumerate(out["scenes"]):
        v = sc.get("visual") or {}
        while v.get("type") in MEDIA_TYPES | {"source", "quote", "chart"} | CODE_SCENES:   # 대신 장면도 자료 장면이면 한 번 더
            if isinstance(v.get("fallback"), dict):
                v = v["fallback"]
                continue
            word = (v.get("title") or v.get("outlet") or v.get("speaker") or "")[:10]
            v = {"type": "message", "lines": [word] if word or n else (spec.get("title_bar") or "").split("\n")[:2]}
        sc["visual"] = v
    return out


def credit_text(credits):
    """게시 글에 붙일 출처 몇 줄."""
    if not credits:
        return ""
    lines = []
    for c in credits:
        line = f"· {c['credit']}"
        if c.get("page"):
            line += f" {c['page']}"
        lines.append(line)
    return "자료 출처\n" + "\n".join(lines)


def _cli():
    if len(sys.argv) >= 3 and sys.argv[1] == "find":
        q = sys.argv[2]
        flags = {"--stock", "--stock-video", "--pexels", "--pexels-video"}
        if flags & set(sys.argv):
            kind = "clip" if {"--stock-video", "--pexels-video"} & set(sys.argv) else "photo"
            try:
                found = pixabay_candidates(q, kind)
            except AssetError as e:
                print(f"없음: {e}")
                return
            if not found:
                print("맞는 스톡이 없어요 (상표·로고가 붙은 것은 뺐어요). 다른 영어 검색어로 찾아 보세요.")
            for r in found:   # 꼬리말을 보고 주제에 맞는 것의 id를 src에 넣는다
                print(json.dumps({"src": {"stock": q, "id": r["id"]}, "tags": r["tags"][:160], "credit": r["credit"],
                                  **({"size": f"{r['w']}x{r['h']}", "seconds": r["duration"]} if kind == "clip" else {})},
                                 ensure_ascii=False))
            return
        try:
            found = commons_find(q)
        except AssetError as e:
            print(f"없음: {e}")
            return
        if not found:
            print("이용 조건이 맞는 사진이 없어요. 다른 검색어(영어)로 찾거나 3D 장면으로 만드세요.")
        for f in found:
            orient = "세로" if f["h"] > f["w"] * 1.15 else "가로"
            print(json.dumps({"src": {"commons": f["title"]}, "license": f["license"], "credit": f["credit"],
                              "size": f"{f['w']}x{f['h']} {orient}", "taken": f.get("taken", ""), "about": f.get("about", "")},
                             ensure_ascii=False))
        return
    if len(sys.argv) >= 3 and sys.argv[1] == "check":
        sp = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
        new, cr, nt = prepare(sp, (sp.get("slug") or "test") + "-assetcheck")
        for x in nt:
            print("⚠️", x)
        print(credit_text(cr) or "(출처 없음)")
        for sc in new["scenes"]:
            m = (sc.get("visual") or {}).get("media")
            if m:
                a = m.get("asset", {})
                tag = f"{sc['_of'] + 1}번 장면" + (f" {sc['_shot'] + 1}번째 그림" if sc["_shot"] else "")
                print(f"{tag}: {m['file']} {m['w']}×{m['h']} · {a.get('from')} {a.get('id')} 「{a.get('title')}」 {a.get('tags', '')} (찾은 말: {a.get('query')}, {a.get('picked')})")
        shutil.rmtree(VIDEO / "public" / "runs" / ((sp.get("slug") or "test") + "-assetcheck"), ignore_errors=True)
        return
    print(__doc__)


if __name__ == "__main__":
    _cli()
