"""실제 자료(사진·영상)를 이용 조건을 확인하고 내려받는다. 영상 만들기 전에 한 번 (make_variants.py).

    python scripts/video/assets.py find "Bank of Korea" "제롬 파월"         # 기획 때: 쓸 수 있는 위키미디어 사진 고르기 (이름 6개까지 한 번에)
    python scripts/video/assets.py photos [국회]                             # 눈으로 확인해 둔 진짜 사진 목록 (위키미디어 횟수를 쓰지 않음)
    python scripts/video/assets.py clips [휴대폰 충전]                        # 눈으로 확인해 둔 무료 영상 목록 (번호·보이는 것. 키 없이도 됨)
    python scripts/video/assets.py find "stadium crowd" --stock-video       # 위 목록에서 찾고, 키가 있으면 Pixabay에서도 새로 찾기
    python scripts/video/assets.py look "File:이름.jpg" 130137              # 고른 사진·스톡 번호를 output/preview/look-1.jpg …에 받아 눈으로 보기
    python scripts/video/assets.py look "Category:IPhone Duo"               # 그 분류에서 쓸 만한 사진·영상 12개를 한꺼번에 보기
    python scripts/video/assets.py check briefs/2026-12-18-econ.video.json  # 스펙의 자료를 실제로 받아 보고 출처 보기

장면 visual에 "src"(photo·clip) 또는 "bg"(숫자·기사·발언·글자 장면 뒤에 까는 사진)가 있으면 여기서 찾아 받아 "media"를 붙인다. 쓸 수 있는 곳:
  {"commons": "File:이름.jpg"}            위키미디어 공용 사진 한 장 (이용 조건을 API로 다시 확인)
  {"commons": "File:이름.webm", "from": 4}  위키미디어 공용 영상 (clip 장면). from은 몇 초부터 쓸지 (8초까지 잘라 쓴다)
  {"commons_search": "Bank of Korea"}     렌더 때 찾아서 고른다: 백과사전 대표 사진 → 이름이 설명에 있는 사진 (사람·회사·건물의 정확한 이름만)
  {"stock": "stadium crowd night", "id": 103462}   무료 스톡 (clip 장면이면 영상). Pixabay 먼저, 없으면 Pexels. AI로 만든 것은 뺀다.
                                          id는 clips 목록에서 고른 Pixabay 번호 (없으면 목록에서 맞는 것 → 검색해서 가장 맞는 것)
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
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import shots  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
VIDEO = ROOT / "video"
UA = "shorts-asset-fetcher/1.0 (license-checked news visuals)"
COMMONS = "https://commons.wikimedia.org/w/api.php"
COMMONS_SEARCH = "https://commons.wikimedia.org/w/rest.php/v1/search/page"
PHOTO_FILE = re.compile(r"^File:.+\.(jpe?g|png|webp|tiff?)$", re.I)
FILM_FILE = re.compile(r"^File:.+\.(webm|ogv|mp4|mov|mpe?g)$", re.I)
DULL_FILE = re.compile(r"logo|icon|vector|diagram|signature|screenshot|coat of arms|\bflag\b|\bmap\b|wikipedia|\.png$", re.I)   # 뒤로 미룰 파일 이름
FILM_MB, FILM_SECS = 60, 8    # 위키미디어 영상: 원본이 이보다 크면 작은 판을 받고, 한 장면에 쓸 만큼만 자른다
HANGUL = re.compile(r"[가-힣]")
FIND_SECS = 35    # 기획 때 사진 찾기 한 번에 쓰는 시간. 기획 비서는 40초쯤에서 기다리기를 멈춘다
FIND_NAMES = 6    # 한 번에 찾는 이름 수. 위키미디어는 1분에 10번까지만 받아 준다 (백과 2 + 분류 있는지 1 + 이름마다 분류나 검색 6 + 이용 조건 1)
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
                time.sleep(max(3 * (k + 1) ** 2, _pause(e, k) if e.headers.get("Retry-After") else 0))
                continue
            raise AssetError(f"HTTP {e.code} {_bare(url)}") from None
        except (urllib.error.URLError, TimeoutError) as e:
            last = e
            time.sleep(3 * (k + 1))
    raise AssetError(f"받기 실패 ({_bare(url)}): {type(last).__name__}")


def _plain(s, n=40):
    s = re.sub(r"<[^>]*(>|$)", "", html.unescape(re.sub(r"<[^>]+>", "", s or ""))).strip()   # 두 번 감싼 꼬리표도 뺀다
    s = re.sub(r"\s+", " ", s)
    return s[:n] + ("…" if len(s) > n else "")


# ---------- 위키미디어 공용 ----------
# 이름만 밝힌 프로그램은 1분에 10번까지 (mediawiki.org/wiki/Wikimedia_APIs/Rate_limits). 넘으면 429와 함께 몇 초 뒤에 오라고 알려 준다.
# 글자 검색은 자주 "너무 바쁨"으로 거절되고, 사람들이 모아 둔 사진은 이름이 같은 분류에 있다. 그래서 분류를 먼저 뒤지고 없을 때만 검색한다.
# (2026-12-25 접는 아이폰: 검색은 외국어 화면이 찍힌 3장뿐이었는데, 분류에는 제품 사진 40여 장과 손으로 접었다 펴는 영상 4편이 있었다)

def _pause(e, k):
    """막혔을 때 쉬는 시간: 서버가 알려 준 초(Retry-After), 없으면 조금씩 길게."""
    try:
        return min(60, int(e.headers.get("Retry-After"))) + 1
    except (AttributeError, TypeError, ValueError):
        return 5 if getattr(e, "code", 0) == 429 else 2 * (k + 1)


def _wiki(url, params, until, tries=8):
    """위키미디어에 묻고 답(json)을 받는다. until(시각)까지만 기다린다."""
    why = "시간 초과"
    for k in range(tries):
        left = until - time.time()
        if left < 1:
            break
        try:
            req = urllib.request.Request(url + "?" + urllib.parse.urlencode(params), headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=min(20, left), context=CTX) as r:
                d = json.loads(r.read())
            err = (d.get("error") or {}).get("code", "") if isinstance(d, dict) else "이상한 답"
            if not err:
                return d
            if "busy" not in err and "ratelimit" not in err and "maxlag" not in err:
                raise AssetError(f"위키미디어 오류: {err}")
            why, wait = "검색이 너무 바쁨", 2 * (k + 1)
        except urllib.error.HTTPError as e:
            if e.code != 429 and e.code < 500:
                raise AssetError(f"HTTP {e.code} {_bare(url)}") from None
            why, wait = ("1분에 물을 수 있는 횟수를 넘김" if e.code == 429 else "검색이 너무 바쁨"), _pause(e, k)
        except (urllib.error.URLError, TimeoutError, ConnectionError, ValueError) as e:
            why, wait = f"연결 안 됨 ({type(e).__name__})", 1
        if k + 1 >= tries or time.time() + wait > until - 1:
            break
        time.sleep(wait)
    raise AssetError(f"위키미디어: {why}")


_INFO = {}   # 파일 이름 → 이용 조건까지 담긴 정보. 같은 사진을 두 번 묻지 않는다
_ASK = {"iiprop": "url|size|mime|extmetadata", "iiurlwidth": 1600,
        "iiextmetadatafilter": "LicenseShortName|Artist|Credit|UsageTerms|NonFree|LicenseUrl|ImageDescription|DateTimeOriginal"}


def _commons_info(titles, until=None):
    """파일들의 크기·이용 조건. 50개씩 묶어 한 번에 묻는다."""
    until = until or time.time() + 240
    ask = [t for t in dict.fromkeys(titles) if t not in _INFO]
    for i in range(0, len(ask), 50):
        d = _wiki(COMMONS, {
            "format": "json", "action": "query", "titles": "|".join(ask[i:i + 50]), "prop": "imageinfo", **_ASK}, until)
        q = d.get("query") or {}
        got = {p.get("title"): p for p in (q.get("pages") or {}).values()}
        to = {x["from"]: x["to"] for x in q.get("normalized") or []}
        for t in ask[i:i + 50]:
            _INFO[t] = got.get(to.get(t, t)) or {"title": t, "missing": ""}
    return [_INFO.get(t) or {"title": t, "missing": ""} for t in titles]


def _leads(names, until):
    """이름이 백과사전 문서 제목과 같으면 그 문서의 대표 사진과 영어 이름. {이름: (파일 이름, 영어 이름, 같은 이름이 여럿인가, 영어 문서 제목 그대로)}"""
    out = {}
    for lang, group in (("ko", [n for n in names if HANGUL.search(n)]), ("en", [n for n in names if not HANGUL.search(n)])):
        if not group:
            continue
        try:
            q = _wiki(f"https://{lang}.wikipedia.org/w/api.php", {
                "format": "json", "formatversion": 2, "action": "query", "titles": "|".join(group), "redirects": 1,
                "prop": "pageimages|pageprops" + ("|langlinks" if lang == "ko" else ""), "piprop": "name", "pilimit": 50, "ppprop": "disambiguation",
                **({"lllang": "en", "lllimit": 50} if lang == "ko" else {})}, until, tries=2).get("query") or {}
        except AssetError:   # 백과사전 주소가 막혀 있어도 공용 검색은 계속한다
            continue
        to = {x["from"]: x["to"] for k in ("normalized", "redirects") for x in q.get(k) or []}
        pages = {p.get("title"): p for p in q.get("pages") or []}
        for n in group:
            t = to.get(n, n)
            p = pages.get(to.get(t, t)) or {}
            f = "File:" + p["pageimage"].replace("_", " ") if p.get("pageimage") else ""
            many = "disambiguation" in (p.get("pageprops") or {})   # 동음이의어 문서: 누구인지 이름만으로는 모른다
            en = "" if many else (p.get("langlinks") or [{}])[0].get("title", "")
            full = en if lang == "ko" else "" if many or p.get("missing") or not p else p.get("title", "")
            out[n] = (f if PHOTO_FILE.search(f) and not many else "", re.sub(r"\s*\(.*\)$", "", en), many, full)
    return out


def _cats(names, until):
    """이름과 같은 위키미디어 분류가 있는지 한 번에 묻는다. {이름: 분류 제목} (파일이 하나도 없는 분류는 뺀다)"""
    if not names:
        return {}
    d = _wiki(COMMONS, {"format": "json", "formatversion": 2, "action": "query", "prop": "categoryinfo",
                        "titles": "|".join("Category:" + n for n in dict.fromkeys(names.values()))}, until, tries=2).get("query") or {}
    to = {x["from"]: x["to"] for x in d.get("normalized") or []}
    has = {p.get("title"): (p.get("categoryinfo") or {}).get("files", 0) for p in d.get("pages") or []}
    out = {}
    for q, n in names.items():
        t = to.get("Category:" + n, "Category:" + n)
        if has.get(t):
            out[q] = t
    return out


def _cat_files(cat, until, tries=2):
    """분류에 든 사진·영상 (새로 올라온 것 먼저 50개). 이용 조건까지 한 번에 받아 _INFO에 넣는다."""
    d = _wiki(COMMONS, {"format": "json", "action": "query", "generator": "categorymembers", "gcmtitle": cat, "gcmtype": "file", "gcmlimit": 50,
                        "gcmsort": "timestamp", "gcmdir": "desc", "prop": "imageinfo", **_ASK}, until, tries)
    pages = [p for p in ((d.get("query") or {}).get("pages") or {}).values() if p.get("imageinfo") and (PHOTO_FILE.search(p["title"]) or FILM_FILE.search(p["title"]))]
    _INFO.update({p["title"]: p for p in pages})

    def order(p):   # 세로·정사각 사진 먼저, 로고·도표·화면 갈무리는 뒤로
        ii = p["imageinfo"][0]
        return bool(DULL_FILE.search(p["title"])), ii.get("height", 0) < ii.get("width", 1) * 0.95, p.get("index", 0)
    return [p["title"] for p in sorted(pages, key=order)]


def _commons_titles(q, until, tries=2):
    """글자 검색으로 사진 파일 이름 찾기 (같은 이름의 분류가 없거나 사진이 몇 장 없을 때)."""
    d = _wiki(COMMONS_SEARCH, {"q": q, "limit": 40}, until, tries)
    return [p["title"] for p in d.get("pages") or [] if PHOTO_FILE.search(p.get("title", ""))]


def _named(q, f):
    """찾는 말의 낱말이 사진 제목이나 설명에 모두 있는가."""
    text = re.sub(r"[\W_]+", " ", f"{f['asset']['id']} {f['asset']['title']} {f['about']}".lower())
    return all(w in text for w in re.sub(r"[\W_]+", " ", q.lower()).split())


def _commons_pick(page, film=False):
    """쓸 수 있는 사진(film이면 영상)인지 이용 조건·크기를 보고 받을 주소와 출처를 돌려준다."""
    ii = (page.get("imageinfo") or [{}])[0]
    m = {k: (v or {}).get("value", "") for k, v in (ii.get("extmetadata") or {}).items()}
    lic = _plain(m.get("LicenseShortName", ""), 60)
    if not ii or "missing" in page:
        raise AssetError(f"{page.get('title')}: 위키미디어 공용에 없음")
    if str(m.get("NonFree", "")).lower() in ("true", "1") or BAD_LICENSE.search(lic) or not OK_LICENSE.search(lic):
        raise AssetError(f"{page.get('title')}: 이용 조건이 맞지 않음 ({lic or '표시 없음'})")
    if film != bool(FILM_FILE.search(page.get("title", ""))) or not (film or ii.get("mime", "").startswith("image/")):
        raise AssetError(f"{page.get('title')}: {'영상' if film else '사진'}이 아님 ({ii.get('mime')})")
    if min(ii.get("width", 0), ii.get("height", 0)) < 600:
        raise AssetError(f"{page.get('title')}: {'영상' if film else '사진'}이 너무 작음 ({ii.get('width')}×{ii.get('height')})")
    if film and (ii.get("duration") or 0) < 1.5:
        raise AssetError(f"{page.get('title')}: 영상이 너무 짧음")
    artist = _plain(m.get("Artist") or m.get("Credit") or "작가 미상", 36)
    got = ({"url": ii["url"], "w": ii["width"], "h": ii["height"], "duration": round(ii["duration"], 1), "bytes": ii.get("size", 0), "film": True} if film else
           {"url": ii.get("thumburl") or ii["url"], "w": ii.get("thumbwidth") or ii["width"], "h": ii.get("thumbheight") or ii["height"]})
    return {**got, "still": ii.get("thumburl") or ii["url"],
            "credit": f"{'영상' if film else '사진'}: {artist} / {lic} / 위키미디어 공용", "page": ii.get("descriptionurl", ""),
            "license": lic, "license_url": m.get("LicenseUrl", ""),
            "about": _plain(m.get("ImageDescription", ""), 90), "taken": _plain(m.get("DateTimeOriginal", ""), 20),
            "asset": {"from": "commons", "id": page.get("title", ""), "title": _plain(m.get("ImageDescription", ""), 120) or page.get("title", "")}}


def commons(title):
    title = title if title.startswith("File:") else "File:" + title
    return _commons_pick(_commons_info([title])[0], bool(FILM_FILE.search(title)))


def commons_find(names, n=6, secs=FIND_SECS, tries=2, films=0):
    """이름마다 쓸 수 있는 사진 n장까지: 백과사전 대표 사진 → 같은 이름의 분류에 든 사진 → 이름이 제목·설명에 있는 사진 → 나머지 검색 결과.
    films이면 그 분류의 영상도 그 수까지 뒤에 붙인다. {이름: 목록 또는 못 찾은 까닭(글자)}. secs초 안에 끝낸다.
    사진마다 lead(대표 사진)·cat(그 이름의 분류)·named(이름이 적혀 있음)·many(같은 이름이 여럿)."""
    names = list(dict.fromkeys(x.strip() for x in names if x.strip()))[:FIND_NAMES]
    end = time.time() + secs
    leads = _leads(names, time.time() + secs * 0.4)
    found, why, words, incat, cat = {}, {}, {}, {}, {}
    full = {q: leads.get(q, ("", "", False, ""))[3] or ("" if HANGUL.search(q) else q) for q in names}
    try:   # 같은 이름의 분류가 있는 것 (한글 이름은 영어 문서 제목을 알 때만)
        cat = _cats({q: t for q, t in full.items() if t}, end - secs * 0.3)
    except AssetError:
        pass
    for q in names:
        lead, en, _, _ = leads.get(q, ("", "", False, ""))
        words[q] = en or q
        found[q], incat[q] = [lead] if lead else [], []
        if q in cat:
            try:
                incat[q] = _cat_files(cat[q], end - secs * 0.2, tries)
            except AssetError as e:
                why[q] = str(e)
        if sum(bool(PHOTO_FILE.search(t)) for t in incat[q]) < 4:
            try:
                found[q] += _commons_titles(words[q], end - secs * 0.2, tries)[:16]
            except AssetError as e:
                why[q] = str(e)
    try:
        _commons_info([t for ts in found.values() for t in ts], end)
    except AssetError as e:
        why = {q: str(e) for q in names}
    out = {}
    for q in names:
        lead, _, many, _ = leads.get(q, ("", "", False, ""))
        ok, reel = [], []
        for t in dict.fromkeys(found[q][:1 if lead else 0] + incat[q] + found[q]):
            film = bool(FILM_FILE.search(t))
            try:
                f = _commons_pick(_INFO.get(t) or {"title": t, "missing": ""}, film)
            except AssetError:
                continue
            (reel if film else ok).append({"title": t, "lead": t == lead, "cat": cat.get(q, "") if t in incat[q] else "", "many": many,
                                           "named": t in incat[q] or _named(words[q], f) or _named(q, f), **f})
        ok.sort(key=lambda f: (not f["lead"], not f["cat"], not f["named"]))
        out[q] = ok[:n] + reel[:films] or why.get(q) or []
    return out


def commons_search(q):
    """렌더 때 찾아서 한 장 고르기 (넉넉히 기다린다). 사람이 보고 고르는 것이 아니라서, 맞는 것이 확실할 때만 쓴다."""
    got = commons_find([q], 1, secs=240, tries=5).get(q.strip())
    if not got or isinstance(got, str):
        raise AssetError(f"'{q}': {got or '이용 조건이 맞는 사진 없음'}")
    if got[0]["many"]:
        raise AssetError(f"'{q}': 같은 이름이 여럿이라 누구인지 알 수 없음")
    if not got[0]["lead"] and not got[0]["cat"] and (HANGUL.search(q) or not got[0]["named"]):   # 한글 이름은 동명이인이 많아 대표 사진이나 그 문서의 분류일 때만
        raise AssetError(f"'{q}': 그 이름의 사진인지 확실하지 않음 (엉뚱한 사진일 수 있음)")
    return got[0]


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


# ---------- 눈으로 확인해 둔 무료 영상 목록 (clips.json) ----------
# 클라우드 기획에는 Pixabay 열쇠가 없다 (열쇠는 GitHub에만). 그래서 2026-12-18~25에 스톡 영상 50개를 모두 말로만 골랐고,
# 말로만 고르면 '야구 타격'에 팬케이크가, '교도소'에 칵테일이 나온다. 실제 화면을 보고 고른 영상의 번호와 보이는 것을 적어 두고,
# 기획은 열쇠 없이 번호를 고르고, 만들 때 GitHub에서 그 번호로 받는다.

CLIPS = Path(__file__).with_name("clips.json")
PHOTOS = Path(__file__).with_name("photos.json")   # 같은 방식의 사진 목록 (위키미디어 공용. 2026-12-26: 정치·시장 편은 진짜 사진이 0~1장이었고, 기획 때 검색이 자주 막혔다)
CLIP_CDN = "https://cdn.pixabay.com/video/"
_CLIPS, _PHOTOS = {}, {}


def clips():
    """{번호(글자): {group, see(보이는 것), en·ko(찾는 말), secs, by(만든 이), th(대표 그림), focus?, from?}}"""
    if not _CLIPS and CLIPS.exists():
        _CLIPS.update(json.loads(CLIPS.read_text(encoding="utf-8"))["clips"])
    return _CLIPS


def photos():
    """{파일 이름: {group, see(보이는 것), en·ko(찾는 말), taken?(찍은 해), focus?(가운데로 둘 곳)}}"""
    if not _PHOTOS and PHOTOS.exists():
        _PHOTOS.update(json.loads(PHOTOS.read_text(encoding="utf-8"))["photos"])
    return _PHOTOS


# 그림을 고를 때 빠져도 되는 말. 이 밖의 낱말이 하나라도 없으면 다른 것을 찍은 영상이다 (야구장 → 축구장)
SOFT = set("night day dark light close up macro slow motion hand hands finger screen view aerial desk table video footage city street crowd people person "
           "background scene big large small 밤 낮 손 화면 사람 사람들 모습 장면 영상 가까이 도시 거리".split())


def _ask_words(q):
    return _words(re.sub(r"[^\x00-\x7f]+", " ", q)) + re.findall(r"[가-힣]+", q)


def _clip_has(c, w):
    """영어는 낱말이 같으면, 한글은 앞부분이 같으면 (휴대폰을 → 휴대폰) 맞은 것. 한 글자(쌀·빵)는 똑같아야 한다."""
    if w.isascii():
        return any(w == h or (min(len(w), len(h)) > 4 and (h.startswith(w) or w.startswith(h))) for h in _words(c["en"]))
    have = re.findall(r"[가-힣]+", f"{c['ko']} {c['see']}")
    return w in have if len(w) < 2 else any(len(h) > 1 and (h.startswith(w) or w.startswith(h)) for h in have)


def _model_nos(s):
    """제품 이름의 숫자 (아이폰 18 → 18, K-9 → k9). 찍은 해와 달(2026년 9월)은 뺀다."""
    return set(re.findall(r"[a-z]*\d+(?!\d*[년월])", re.sub(r"(?<=[a-z])-(?=\d)", "", s.lower())))


def clip_find(q, shelf=None):
    """목록에서 낱말이 많이 맞는 것부터 [(맞은 낱말 수, 번호, 항목)]. 어디에나 맞는 말(밤·손·화면)만 맞은 것은 뒤로 보낸다."""
    ws = _ask_words(q)
    nos = _model_nos(q) - set(ws)
    out = [(sum(_clip_has(c, w) for w in ws) + len(nos & _model_nos(f"{c['ko']} {c['en']} {c['see']}")), any(w not in SOFT and _clip_has(c, w) for w in ws), i, c)
           for i, c in (clips() if shelf is None else shelf).items()]
    return [(hit, i, c) for hit, _, i, c in sorted(out, key=lambda x: (-x[1], -x[0])) if hit]


def clip_pick(q, skip=()):
    """기획이 번호 없이 검색어만 적었을 때 쓸 목록의 영상. 무엇을 찍었는지 말하는 낱말이 모두 맞아야 한다 (없으면 None)."""
    key = [w for w in _ask_words(q) if w not in SOFT]
    return next((int(i) for _, i, c in clip_find(q) if key and int(i) not in skip and all(_clip_has(c, w) for w in key)), None)


def _lately(days=7, what=r'"stock"[^{}]*?"id":\s*(\d+)'):
    """최근 며칠 스펙에서 쓴 스톡 번호(what이 사진이면 파일 이름) → 그 영상 이름."""
    out, day = {}, None
    for f in sorted((ROOT / "briefs").glob("20*.video.json"), reverse=True):
        d = date.fromisoformat(f.name[:10])
        day = day or max(d, date.today())
        if (day - d).days > days:
            break
        for m in re.finditer(what, f.read_text(encoding="utf-8")):
            out.setdefault(m.group(1), f.name[5:-len(".video.json")])
    return out


def _clips(ask):
    """목록 보기: 낱말을 주면 맞는 것만. 적어 넣을 src를 같이 보여 준다."""
    q = " ".join(ask)
    lately = _lately()
    rows = [(i, c) for _, i, c in clip_find(q)[:12]] if q else list(clips().items())
    if not rows:
        print(f"목록에 '{q}'에 맞는 영상이 없어요. 스톡 대신 위키미디어 사진·영상(find), 창고 영상(cine), object로 보여 주세요.")
        return
    group = ""
    for i, c in rows:
        if not q and c["group"] != group:
            group = c["group"]
            print(f"## {group}")
        old = f" · 최근 씀({lately[i]})" if i in lately else ""
        print(f"{i} {c['see']} · {c['secs']}초{old}" + (f" → \"src\": {json.dumps({'stock': c['en'], 'id': int(i)}, ensure_ascii=False)}" if q else ""))
    if not q:
        print("적는 법: \"src\": {\"stock\": \"영어 낱말\", \"id\": 번호} · 눈으로 보려면: assets.py look 번호 번호 …")


def _photos(ask, few=0):
    """확인해 둔 사진 보기: 낱말을 주면 맞는 것만. few면 그 수까지만, 없으면 조용히 넘어간다 (find가 먼저 부른다)."""
    q = " ".join(ask)
    lately = _lately(what=r'"commons":\s*"(File:[^"]+)"')
    rows = [(t, c) for _, t, c in clip_find(q, photos())[:few or 14]] if q else list(photos().items())
    if not rows:
        if not few:
            print(f"확인해 둔 사진에 '{q}'가 없어요. find로 위키미디어에서 찾아 주세요.")
        return
    group = ""
    for t, c in rows:
        if not q and c["group"] != group:
            group = c["group"]
            print(f"## {group}")
        old = f" · 최근 씀({lately[t]})" if t in lately else ""
        year = f" · {c['taken']}년" if c.get("taken") and c["taken"] not in c["see"] else ""
        look = f", \"focus\": {json.dumps(c['focus'])}" if c.get("focus") else ""
        print(f"{c['see']}{year}{old} → \"src\": {json.dumps({'commons': t}, ensure_ascii=False)}{look}" if q else f"{c['see']}{year}{old} · {t}")
    if not q:
        print("적는 법: \"src\": {\"commons\": \"File:…\"} · 눈으로 보려면: assets.py look \"File:…\" …")


# ---------- Pixabay (무료 사진·영상, Pixabay Content License: 상업 이용 가능, 출처 표기 요청) ----------
# API 규칙: 결과를 쓰려면 내려받아 써야 하고(바로 링크 금지), 어디서 왔는지 보여 줘야 한다 → 내려받고 출처를 적는다.

BRANDS = re.compile(r"\b(logo|logos|brand|trademark|facebook|instagram|youtube|twitter|tiktok|whatsapp|google|apple|iphone|"
                    r"samsung|microsoft|amazon|netflix|nike|adidas|coca|pepsi|mcdonald|starbucks|tesla)\b", re.I)


FILLER = {"the", "and", "with", "for", "from", "into", "close", "closeup", "shot", "view", "background", "concept", "using", "person", "people", "man", "woman"}


def _words(q):
    """검색어에서 뜻이 있는 낱말만 (복수형 s는 떼어 꼬리말의 단수형과도 맞게)."""
    w = [x for x in re.split(r"\W+", q.lower()) if len(x) > 2]
    return [re.sub(r"(?<=[a-z]{3})s$", "", x) for x in ([x for x in w if x not in FILLER] or w)]


def _rank(hits, q, need_s=0, least=0):
    """검색 순서를 기본으로, 꼬리말(tags)에 검색어 낱말이 많은 것 먼저. 상표·로고 꼬리말과 AI로 만든 것은 뺀다.
    least: 꼬리말에 맞는 낱말이 이만큼도 없으면 뺀다 (말과 상관없는 그림이 붙지 않게)."""
    words = _words(q)
    out = []
    for n, h in enumerate(hits):
        tags = (h.get("tags") or "").lower()
        if BRANDS.search(tags) or h.get("isAiGenerated"):   # AI로 만든 것은 "자료화면"이라고 할 수 없다
            continue
        score = sum(w in tags for w in words)
        if score < least:
            continue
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


def pixabay_candidates(q, kind, need_s=0, pin=None, n=3, skip=(), least=0):
    out = []
    hits = _pixabay(kind, q, pin)   # 눈으로 확인한 목록의 번호는 꼬리말로 다시 거르지 않는다
    for h in hits if str(pin) in clips() else _rank(hits, q, need_s, 0 if pin else least):
        if h["id"] in skip:
            continue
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


def pixabay_one(q, kind, need_s=0, pin=None, skip=()):
    """한 개 고르기. 번호(pin)가 없으면 검색어 낱말의 반 넘게 꼬리말에 있는 것만 쓴다."""
    least = len(_words(q)) // 2 + 1   # 과반: "phone repair hands"에 휴대폰 든 손만 맞는 영상은 쓰지 않는다
    c = pixabay_candidates(q, kind, need_s, pin, n=1, skip=skip, least=least)
    if not c:
        what = "영상" if kind == "clip" else "사진"
        raise AssetError(f"'{q}': Pixabay에 꼬리말이 맞는 {what} 없음" + (" (맞는 것은 이 영상에서 이미 씀)" if skip and pixabay_candidates(q, kind, need_s, None, n=1, least=least) else ""))
    return c[0]


def stock(q, kind, need_s=0, pin=None, skip=()):
    """무료 스톡: 키가 있는 곳에서 찾는다 (Pixabay 먼저, 그다음 Pexels). pin은 기획 때 고른 Pixabay 번호.
    skip: 이 영상에서 이미 쓴 번호. 같은 그림이 두 번 나오면 성의 없어 보인다 (2026-12-25 테크 영상)."""
    why = []
    pin = None if pin in skip else pin
    mine = clip_pick(q, {*skip, pin}) if kind == "clip" else None   # 번호가 없거나 그 영상이 내려갔으면, 눈으로 확인한 목록에서 같은 것
    for n in [n for n in (pin, mine) if n] + ([] if pin else [None]):   # 번호도 목록도 없을 때만 말로 찾는다
        try:
            return pixabay_one(q, kind, need_s, n, skip)
        except AssetError as e:
            why.append(str(e))
    try:
        got = pexels_video(q, need_s) if kind == "clip" else pexels_photo(q)
        if got["asset"].get("id") in skip:
            raise AssetError(f"'{q}': Pexels도 이미 쓴 것뿐")
        return got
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

def resolve(src, kind, need_s=0, skip=()):
    if not isinstance(src, dict):
        raise AssetError("src 형식이 아님")
    if src.get("commons"):
        return commons(src["commons"])
    if src.get("commons_search"):
        return commons_search(src["commons_search"])
    if src.get("stock") or src.get("pexels") or src.get("pixabay"):
        return stock(src.get("stock") or src.get("pexels") or src.get("pixabay") or "", kind, need_s, src.get("id"), skip)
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


def _small_film(title, secs):
    """원본이 너무 클 때 위키미디어가 만들어 둔 작은 판의 주소."""
    d = _wiki(COMMONS, {"format": "json", "action": "query", "titles": title, "prop": "videoinfo", "viprop": "derivatives"}, time.time() + 120)
    vi = next(iter((d.get("query") or {}).get("pages", {}).values()), {}).get("videoinfo") or [{}]
    ok = [x for x in vi[0].get("derivatives", []) if "webm" in x.get("type", "") and min(x.get("width", 0), x.get("height", 0)) >= 600
          and (x.get("bandwidth") or 9e9) * secs / 8 <= FILM_MB * 1e6]
    if not ok:
        raise AssetError(f"{title}: 영상 파일이 너무 큼")
    return max(ok, key=lambda x: x["height"])["src"]


def _film(info, dest, start=0.0):
    """위키미디어 영상을 받아 한 장면에 쓸 만큼만 잘라 mp4로 바꾼다. (너비, 높이, 초)를 돌려준다."""
    import subprocess
    from render3d import ffmpeg
    try:
        exe = ffmpeg()
    except ImportError:
        raise AssetError("영상 바꾸는 도구(ffmpeg)가 여기에 없음 (만들 때 GitHub에는 있다)") from None
    raw = dest.with_suffix(".src")
    _download(info["url"] if info["bytes"] <= FILM_MB * 1e6 else _small_film(info["asset"]["id"], info["duration"]), raw)
    start = min(max(0.0, start), max(0.0, info["duration"] - 2))
    secs = round(min(FILM_SECS, info["duration"] - start), 2)
    w, h = (1080, round(info["h"] * 540 / info["w"]) * 2) if info["h"] >= info["w"] else (round(info["w"] * 540 / info["h"]) * 2, 1080)
    try:
        subprocess.run([exe, "-loglevel", "error", "-y", "-ss", str(start), "-t", str(secs), "-i", str(raw), "-an", "-vf", f"scale={w}:{h},fps=30",
                        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(dest)], check=True, timeout=240)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as e:
        raise AssetError(f"{info['asset']['id']}: 영상을 바꾸지 못함 ({type(e).__name__})") from None
    finally:
        raw.unlink(missing_ok=True)
    return w, h, secs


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
            **{k: items[name][k] for k in ("hit", "shift") if k in items[name]},   # hit 사건이 일어나는 때, shift 제목 띠에 가리는 동안 그림을 내릴 값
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
    used = set()   # 이 영상에서 이미 쓴 스톡 번호
    want = [str(x["commons"]) for sc in out["scenes"] for x in [(sc.get("visual") or {}).get(k) for k in ("src", "bg", "photo")] if isinstance(x, dict) and x.get("commons")]
    try:   # 사진 여러 장의 이용 조건을 한 번에 묻는다 (위키미디어는 1분에 10번까지)
        _commons_info([t if t.startswith("File:") else "File:" + t for t in want])
    except AssetError:
        pass   # 아래에서 한 장씩 다시 묻는다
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
            info = resolve(src, kind, (scene_secs or {}).get(n, 0), used)
            if info["asset"].get("from") in ("pixabay", "pexels"):
                used.add(info["asset"].get("id"))
            if info.get("film") and kind == "photo":   # 사진 장면이나 배경에 영상 파일을 적었다: 그대로 영상으로
                kind = "clip"
                v["type"] = v["type"] if behind else "clip"
            elif kind == "clip" and info["asset"].get("from") in ("commons", "kogl") and not info.get("film"):   # 영상 장면에 사진을 적었다
                kind = "photo"
                v["type"] = v["type"] if behind else "photo"
            ext = ".mp4" if kind == "clip" else ".jpg"
            dest = run / f"s{n}{ext}"
            known = clips().get(str(info["asset"].get("id")), {}) if kind == "clip" and info["asset"].get("from") == "pixabay" else {}
            start = src.get("from", known.get("from"))
            start = float(start) if isinstance(start, (int, float)) else 0.0
            if known.get("focus") and not v.get("focus"):   # 볼 것이 한쪽에 있는 영상은 목록에 적어 둔 곳을 가운데로
                v["focus"] = known["focus"]
            if info.get("film") or (kind == "clip" and start > 0):
                w, h, info["duration"] = _film({"bytes": 0, **info}, dest, start)
            else:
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
            credits.append({"scene": n, "type": "source", "credit": f"{'공식 안내' if v.get('official') else '기사 인용'}: {v['outlet']} {v.get('date', '')} 「{v.get('headline', '')}」".strip(),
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


def _look(asks):
    """고르기 전에 눈으로 보기: 파일 이름·스톡 번호·분류("Category:…")를 작은 그림으로 받는다. 여러 장이면 번호를 붙여 한 장에 모은다."""
    out = ROOT / "output" / "preview"
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob("look*.jpg"):
        old.unlink()
    items = []   # (이름, 그림 주소, 설명)
    small = lambda u: re.sub(r"/\d+px-", "/500px-", u)  # noqa: E731
    try:   # 파일 여러 장은 한 번에 묻는다 (1분에 10번까지라 하나씩 물으면 금방 막힌다)
        _commons_info([x for x in asks if x.startswith("File:")])
    except AssetError as e:
        print(f"한 번에 못 물어봄 ({e}). 하나씩 다시 해 봄")
    for x in asks:
        try:
            if x.startswith("Category:"):
                until, got = time.time() + FIND_SECS, []
                for t in _cat_files(x, until):
                    try:
                        got.append((t, _commons_pick(_INFO[t], bool(FILM_FILE.search(t)))))
                    except AssetError:
                        continue
                films = [g for g in got if g[1].get("film")]
                got = [g for g in got if not g[1].get("film")][:12 - len(films[:4])] + films[:4]
                if not got:
                    print(f"{x}: 쓸 수 있는 사진이 없음")
                items += [(t, small(f["still"]), f) for t, f in got]
            elif x in clips():   # 눈으로 확인해 둔 목록의 번호 (열쇠가 없어도 됨)
                items.append((f"{x} {clips()[x]['see']}", CLIP_CDN + clips()[x]["th"], {}))
            elif x.isdigit():   # 그 밖의 스톡 영상 번호는 대표 그림
                h = _pixabay("clip", "", int(x))
                url = next((f["thumbnail"] for f in ((h[0].get("videos") or {}) if h else {}).values() if f.get("thumbnail")), "")
                if not url:
                    raise AssetError("그 번호의 영상이 없음")
                items.append((x, url, {}))
            else:
                f = commons(x)
                items.append((x, small(f["still"]) if len(asks) > 1 else f["still"], f))
        except AssetError as e:
            print(f"{x} → 못 받음 ({e})")
    files, viewed = [], []
    for name, url, f in items[:12]:
        dest = out / f"look-{len(files) + 1}.jpg"
        try:
            _download(url, dest)
        except AssetError as e:
            print(f"{name} → 못 받음 ({e})")
            dest.unlink(missing_ok=True)
            continue
        files.append(dest)
        if name.startswith("File:"):
            viewed.append(name)
        size = f" · {'영상 ' + str(f['duration']) + '초 · ' if f.get('film') else ''}{'세로' if f['h'] > f['w'] * 1.15 else '가로'} · {f['license']} · {f.get('taken') or ''} {f.get('about') or ''}" if f else ""
        print(f"{len(files)}. {name}{size}")
        time.sleep(0.2)
    log = out / "seen.json"   # 눈으로 본 사진 이름 (story_check.py가 안 본 사진을 짚을 때 읽는다)
    past = json.loads(log.read_text(encoding="utf-8")) if log.exists() else []
    log.write_text(json.dumps(sorted({*past, *viewed}), ensure_ascii=False), encoding="utf-8")
    try:
        from PIL import Image, ImageDraw
    except ImportError:
        print("→ " + ", ".join(str(d.relative_to(ROOT)) for d in files))
        return
    if len(files) < 2:
        print("→ " + ", ".join(str(d.relative_to(ROOT)) for d in files))
        return
    ims = []
    for d in files:
        im = Image.open(d).convert("RGB")
        im.thumbnail((380, 380))
        ims.append(im)
    cols = min(4, len(ims))
    sheet = Image.new("RGB", (cols * 390, (len(ims) + cols - 1) // cols * 390), "white")
    pen = ImageDraw.Draw(sheet)
    for i, im in enumerate(ims):
        x, y = i % cols * 390, i // cols * 390
        sheet.paste(im, (x, y))
        pen.rectangle([x, y, x + 34, y + 22], fill="black")
        pen.text((x + 8, y + 4), str(i + 1), fill="white")
    sheet.save(out / "look.jpg", quality=85)
    print(f"→ 한 장으로 모은 그림: {(out / 'look.jpg').relative_to(ROOT)}")


def _cli():
    if len(sys.argv) >= 3 and sys.argv[1] == "find":
        q = sys.argv[2]
        flags = {"--stock", "--stock-video", "--pexels", "--pexels-video"}
        if flags & set(sys.argv):
            kind = "clip" if {"--stock-video", "--pexels-video"} & set(sys.argv) else "photo"
            if kind == "clip":
                print("# 눈으로 확인해 둔 목록에서")
                _clips([q])
            try:
                found = pixabay_candidates(q, kind)
            except AssetError as e:
                print(f"# 새로 찾기는 여기서 안 돼요 ({e}). 위 목록에 맞는 것이 없으면 스톡을 쓰지 말고 다른 그림으로 보여 주세요." if kind == "clip" else f"없음: {e}")
                return
            if kind == "clip":
                print("# Pixabay에서 새로 찾은 것 (look으로 꼭 눈으로 보고 쓰기)")
            if not found:
                print("맞는 스톡이 없어요 (상표·로고가 붙은 것은 뺐어요). 다른 영어 검색어로 찾아 보세요.")
            for r in found:   # 꼬리말을 보고 주제에 맞는 것의 id를 src에 넣는다
                print(json.dumps({"src": {"stock": q, "id": r["id"]}, "tags": r["tags"][:160], "credit": r["credit"],
                                  **({"size": f"{r['w']}x{r['h']}", "seconds": r["duration"]} if kind == "clip" else {})},
                                 ensure_ascii=False))
            return
        names = [x for x in sys.argv[2:] if not x.startswith("--")]
        for name in names[:FIND_NAMES]:
            if clip_find(name, photos()):
                print(f"# {name}: 눈으로 확인해 둔 사진")
                _photos([name], 6)
        if len(names) > FIND_NAMES:
            print(f"# 한 번에 {FIND_NAMES}개까지 찾아요. 나머지는 1분 뒤에: {', '.join(names[FIND_NAMES:])}")
        for name, found in commons_find(names, 10 if len(names) == 1 else 6, films=3).items():
            if len(names) > 1:
                print(f"# {name}")
            if isinstance(found, str):
                print(f"못 찾음 ({found}). 1분 뒤에 다시 하거나, WebFetch로 https://commons.wikimedia.org/wiki/Category:영어_이름 을 열어 파일 이름을 고르거나, "
                      f"src에 {{\"commons_search\": \"정확한 이름\"}}을 적어 두세요 (만들 때 GitHub에서 찾아요).")
                continue
            if not found:
                print("이용 조건이 맞는 사진이 없어요. 다른 검색어(영어)로 찾거나 3D 장면으로 만드세요.")
            elif next((f["cat"] for f in found if f["cat"]), ""):
                print(f"# 같은 이름의 분류가 있어요. 한눈에 보고 고르기: python3 scripts/video/assets.py look \"{next(f['cat'] for f in found if f['cat'])}\"")
            elif found[0]["many"]:
                print("⚠️ 이 이름을 쓰는 사람·물건이 여럿이에요. about을 읽고 맞는 사진만 고르세요. 없으면 영어 이름에 직업을 붙여 다시 찾으세요.")
            for f in found:
                orient = "세로" if f["h"] > f["w"] * 1.15 else "가로"
                print(json.dumps({"src": {"commons": f["title"]}, **({"kind": "영상 (clip 장면에)", "seconds": f["duration"]} if f.get("film") else {}),
                                  "license": f["license"], "credit": f["credit"],
                                  "size": f"{f['w']}x{f['h']} {orient}", "taken": f.get("taken", ""), "about": f.get("about", ""),
                                  **({"note": "백과사전 대표 사진"} if f["lead"] else {} if f["named"] else {"note": "이름이 제목·설명에 없음"})}, ensure_ascii=False))
        return
    if len(sys.argv) >= 2 and sys.argv[1] in ("clips", "photos"):
        (_clips if sys.argv[1] == "clips" else _photos)(sys.argv[2:])
        return
    if len(sys.argv) >= 3 and sys.argv[1] == "look":
        _look(sys.argv[2:14])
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
