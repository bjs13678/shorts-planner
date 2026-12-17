#!/usr/bin/env python3
"""리서치 자료 모으기 (유튜브 말고 나머지): 해외·국내 뉴스 피드, 텔레그램 공개 채널, 인스타그램 릴스 아웃라이어,
사용자가 텔레그램 봇에게 보낸 자료.

매일 아침 기획 전에 GitHub Actions(research-sources.yml)가 돌려 data/sources/YYYY-MM-DD.json에 저장한다.
기획 비서는 이 파일을 읽는다 (`--show`). 파일이 없으면 직접 돌린다 (인스타그램은 토큰이 있는 곳에서만 돈다).

- 뉴스: config.json research.sources.news의 RSS (BBC·CNBC·NYT·Guardian·MarketWatch·연준·구글 뉴스 검색).
  제목·요약·주소만 모은다. 기획 비서가 고른 기사만 원문을 읽는다.
- 텔레그램: 공개 채널의 웹 미리보기(t.me/s/채널)에서 최근 글. 채널 목록은 config의
  research.sources.telegram_channels + 봇에게 전달한 글의 채널(data/sources/telegram_channels.json).
- 인스타그램: 비교 계정(config의 research.sources.instagram.accounts + 봇에게 보낸 계정)의 최근 릴스를
  Business Discovery API로 읽어, 그 계정 평소(중앙값)보다 훨씬 많이 본 릴스를 고른다. 통합 로그인 토큰(EAA…)과
  IG_USER_<계정>이 있어야 한다. 토큰은 출력하지 않는다.
- 받은 자료: 봇에게 전달·공유한 글과 링크(data/sources/inbox.json) 중 최근 3일 것.

사용:
    python3 scripts/research_sources.py              # 모아서 저장
    python3 scripts/research_sources.py --only news,telegram
    python3 scripts/research_sources.py --show       # 오늘 파일을 읽기 쉽게 출력 (기획 비서용)
    python3 scripts/research_sources.py --show --for market,politics   # 그 분야 뉴스·릴스만
"""
import argparse
import datetime as dt
import email.utils
import html
import json
import os
import re
import ssl
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "sources"
KST = dt.timezone(dt.timedelta(hours=9))
UA = "Mozilla/5.0 (compatible; shorts-research/1.0)"
KEEP_DAYS = 7
IG_SEEN = OUT / "instagram_seen.json"


def ssl_context():
    cafile = os.environ.get("SSL_CERT_FILE")
    if cafile and Path(cafile).exists():
        return ssl.create_default_context(cafile=cafile)
    ctx = ssl.create_default_context()
    if ctx.cert_store_stats().get("x509_ca", 0):
        return ctx
    if Path("/etc/ssl/cert.pem").exists():
        return ssl.create_default_context(cafile="/etc/ssl/cert.pem")
    return ctx


CTX = ssl_context()


def env(name):
    v = os.environ.get(name, "").strip()
    if v:
        return v
    f = ROOT / ".env"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            if line.strip().startswith(name + "="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    return ""


def fetch(url, timeout=25):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "ko,en;q=0.8"})
    with urllib.request.urlopen(req, timeout=timeout, context=CTX) as r:
        return r.read().decode("utf-8", "replace")


def load(p, default):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def clean(s, n=None):
    s = re.sub(r"<br\s*/?>", "\n", s or "", flags=re.I)
    s = html.unescape(re.sub(r"<[^>]+>", "", s))
    s = re.sub(r"[ \t ]+", " ", s)
    s = re.sub(r"\n{3,}", "\n\n", s).strip()
    return s[:n].rstrip() + "…" if n and len(s) > n else s


# ---------- 뉴스 피드 ----------

def parse_date(s):
    if not s:
        return None
    try:
        d = email.utils.parsedate_to_datetime(s)
    except (TypeError, ValueError):
        try:
            d = dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
        except ValueError:
            return None
    return d if d.tzinfo else d.replace(tzinfo=dt.timezone.utc)


def news_feed(feed, since, per_feed):
    root = ET.fromstring(fetch(feed["url"]))
    items = []
    for it in root.iter("item"):
        title = clean(it.findtext("title"))
        when = parse_date(it.findtext("pubDate"))
        if not title or (when and when < since):
            continue
        src = it.find("source")
        items.append({
            "title": title,
            "url": (it.findtext("link") or "").strip(),
            "at": when.astimezone(KST).strftime("%m-%d %H:%M") if when else "",
            "outlet": clean(src.text) if src is not None and src.text else feed["name"],
            "summary": clean(it.findtext("description"), 240) if "news.google.com" not in feed["url"] else "",
        })
        if len(items) >= per_feed:
            break
    return items


def collect_news(cfg, since):
    feeds, per = cfg.get("news", []), cfg.get("news_per_feed", 15)
    out, errors, seen = {}, [], set()

    def one(f):
        try:
            return f, news_feed(f, since, per), None
        except Exception as e:  # noqa: BLE001
            return f, [], f"뉴스 {f['name']}: {type(e).__name__} {e}"[:200]

    def google_one_by_one(fs):
        """구글 뉴스는 한꺼번에 여러 번 부르면 429(요청 너무 많음)를 돌려준다. 하나씩, 사이를 두고 부른다."""
        res = []
        for i, f in enumerate(fs):
            if i:
                time.sleep(2)
            r = one(f)
            if r[2] and "429" in r[2]:
                time.sleep(15)
                r = one(f)
            res.append(r)
        return res

    google = [f for f in feeds if "news.google.com" in f["url"]]
    with ThreadPoolExecutor(6) as ex:
        others = list(ex.map(one, [f for f in feeds if f not in google]))
    done = {r[0]["id"]: r for r in others + google_one_by_one(google)}
    if True:
        for f, items, err in (done[f["id"]] for f in feeds):
            if err:
                errors.append(err)
            uniq = []
            for x in items:   # 여러 피드에 같은 기사가 겹치면 처음 것만
                k = re.sub(r"\W+", "", x["title"].lower())[:60]
                if k not in seen:
                    seen.add(k)
                    uniq.append(x)
            out[f["id"]] = {"name": f["name"], "lang": f.get("lang", "en"), "for": f.get("for", []), "items": uniq}
    return out, errors


# ---------- 텔레그램 공개 채널 ----------

def tg_channels(cfg):
    chans = {c.lstrip("@").lower(): {"from": "config"} for c in cfg.get("telegram_channels", [])}
    for u, meta in load(OUT / "telegram_channels.json", {}).items():
        chans.setdefault(u.lower(), {"from": "bot", **meta})
    return chans


def tg_channel(user, since, per):
    page = fetch(f"https://t.me/s/{urllib.parse.quote(user)}")
    m = re.search(r'<meta property="og:title" content="([^"]*)"', page)
    title = html.unescape(m.group(1)) if m else user
    posts = []
    for chunk in page.split('data-post="')[1:]:
        pid = chunk.split('"', 1)[0]
        t = re.search(r'<time datetime="([^"]+)"', chunk)
        when = parse_date(t.group(1)) if t else None
        if when and when < since:
            continue
        body = re.search(r'class="tgme_widget_message_text[^"]*"[^>]*>(.*?)</div>', chunk, re.S)
        text = clean(body.group(1), 900) if body else ""
        if not text:
            continue
        v = re.search(r'class="tgme_widget_message_views">([^<]+)<', chunk)
        posts.append({"url": f"https://t.me/{pid}", "at": when.astimezone(KST).strftime("%m-%d %H:%M") if when else "",
                      "views": v.group(1) if v else "", "text": text})
    return title, posts[-per:][::-1]  # 새 글부터


def collect_telegram(cfg, since):
    chans, per = tg_channels(cfg), cfg.get("telegram_per_channel", 15)
    out, errors = {}, []

    def one(u):
        try:
            return u, tg_channel(u, since, per), None
        except Exception as e:  # noqa: BLE001
            return u, None, f"텔레그램 @{u}: {type(e).__name__} {e}"[:200]

    with ThreadPoolExecutor(6) as ex:
        for u, res, err in ex.map(one, list(chans)):
            if err:
                errors.append(err)
                continue
            title, posts = res
            out[u] = {"title": title, "items": posts}
    return out, errors


# ---------- 인스타그램 릴스 아웃라이어 ----------

def ig_auth():
    """Business Discovery에 쓸 토큰과 우리 인스타 계정 id. 통합 로그인 토큰(EAA…)만 된다."""
    try:
        accounts = [a["id"].upper() for a in json.loads((ROOT / "config.json").read_text(encoding="utf-8"))["accounts"]]
    except Exception:  # noqa: BLE001
        accounts = []
    for a in accounts:
        tok, uid = env(f"IG_TOKEN_{a}"), env(f"IG_USER_{a}")
        if tok.startswith("EAA") and uid:
            return tok, uid
    return None, None


def ig_targets(cfg):
    targets = {}
    for niche, users in cfg.get("instagram", {}).get("accounts", {}).items():
        for u in users:
            targets.setdefault(u.lstrip("@").lower(), niche)
    for u, meta in load(OUT / "instagram_accounts.json", {}).items():
        targets.setdefault(u.lower(), meta.get("niche") or "added")
    return targets


IG_USAGE = {"pct": 0}  # 메타 앱 사용량(%) — Business Discovery는 앱 전체 한도(한 시간 단위)를 쓴다


def note_usage(headers):
    try:
        u = json.loads(headers.get("x-app-usage") or "{}")
        IG_USAGE["pct"] = max([IG_USAGE["pct"]] + [int(v) for v in u.values() if isinstance(v, (int, float))])
    except Exception:  # noqa: BLE001
        pass


def ig_budget_left(cfg):
    return IG_USAGE["pct"] < cfg.get("instagram", {}).get("stop_at_usage", 85)


def ig_account(user, tok, uid, ver, limit):
    f = (f"business_discovery.username({user}){{username,name,followers_count,"
         f"media.limit({limit}){{media_product_type,view_count,like_count,comments_count,timestamp,permalink,caption}}}}")
    url = f"https://graph.facebook.com/{ver}/{uid}?" + urllib.parse.urlencode({"fields": f, "access_token": tok})
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=30, context=CTX) as r:
            note_usage(r.headers)
            return json.load(r)["business_discovery"]
    except urllib.error.HTTPError as e:
        note_usage(e.headers)
        try:
            err = json.load(e).get("error", {})
            msg = err.get("error_user_msg") or err.get("message", "")
        except Exception:  # noqa: BLE001
            msg = ""
        raise RuntimeError(f"HTTP {e.code} {msg}"[:160]) from None


def collect_instagram(cfg, now):
    ic = cfg.get("instagram", {})
    tok, uid = ig_auth()
    if not tok:
        return {}, ["인스타그램: 통합 로그인 토큰(EAA…)과 IG_USER_<계정>이 없어 건너뜀 (GitHub Actions에서만 돔)"], []
    ver = ig_version()
    thr, days, min_views = ic.get("threshold", 3), ic.get("window_days", 7), ic.get("min_views", 20000)
    top, limit = ic.get("top_per_niche", 8), ic.get("media_limit", 30)
    since = now - dt.timedelta(days=days)
    targets = ig_targets(cfg)
    seen = load(IG_SEEN, {})  # 계정 → 마지막으로 확인한 때. 오래 안 본 계정부터 확인해서, 한도로 중간에 멈춰도 며칠에 걸쳐 모두 돈다
    order = sorted(targets.items(), key=lambda kv: seen.get(kv[0], ""))
    out, errors, checked = {}, [], []
    for i, (user, niche) in enumerate(order):
        if not ig_budget_left(cfg):
            errors.append(f"인스타: 메타 앱 사용량 {IG_USAGE['pct']}%라 남은 {len(order) - i}개 계정은 다음 실행 때 먼저 확인")
            break
        try:
            bd = ig_account(user, tok, uid, ver, limit)
        except Exception as e:  # noqa: BLE001
            errors.append(f"인스타 @{user}: {e}"[:200])
            if "limit" in str(e).lower():
                errors.append(f"인스타: 요청 한도에 걸려 남은 {len(order) - i - 1}개 계정은 다음 실행 때 먼저 확인")
                break
            seen[user] = now.strftime("%Y-%m-%d %H:%M")  # 없는 계정 등은 다음에 맨 뒤로
            continue
        seen[user] = now.strftime("%Y-%m-%d %H:%M")
        reels = [m for m in bd.get("media", {}).get("data", []) if m.get("media_product_type") == "REELS" and m.get("view_count")]
        if len(reels) < 5:
            checked.append({"account": user, "niche": niche, "note": f"릴스 {len(reels)}개라 비교 못 함"})
            continue
        # 평소 수준 = 릴스 조회수 중앙값. 다만 시험용으로 올린 듯한 아주 작은 릴스(가장 많이 본 것의 2% 미만)는
        # 평소 수준을 지나치게 끌어내리므로 빼고 잰다 (남는 게 3개 미만이면 전부로 잰다).
        views = [m["view_count"] for m in reels]
        base = [v for v in views if v >= max(views) * 0.02]
        med = statistics.median(base if len(base) >= 3 else views)
        checked.append({"account": user, "niche": niche, "followers": bd.get("followers_count"), "median_views": int(med)})
        for m in reels:
            when = parse_date(m.get("timestamp", "").replace("+0000", "+00:00"))
            ratio = m["view_count"] / med if med else 0
            if not when or when < since or ratio < thr or m["view_count"] < min_views:
                continue
            cap = clean(m.get("caption") or "", 300)
            out.setdefault(niche, []).append({
                "account": user, "name": bd.get("name", ""), "followers": bd.get("followers_count"),
                "views": m["view_count"], "likes": m.get("like_count"), "comments": m.get("comments_count"),
                "median_views": int(med), "ratio": round(ratio, 1), "posted": when.astimezone(KST).strftime("%m-%d"),
                "url": m.get("permalink", ""), "hook": cap.split("\n", 1)[0][:120], "caption": cap})
    for niche in out:
        out[niche] = sorted(out[niche], key=lambda x: -x["ratio"])[:top]
    OUT.mkdir(parents=True, exist_ok=True)
    IG_SEEN.write_text(json.dumps(seen, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return out, errors, checked


# ---------- 인스타 비교 계정 자동으로 찾기 ----------
# 인스타 페이지는 robots.txt가 자동 접근을 막아 긁지 않는다. 대신 매일 기획 비서가 유튜브에서 찾은 "터진 쇼츠"
# (data/hook_bank.json)의 채널 핸들로 같은 핸들의 인스타 계정을 공식 API(Business Discovery)로 찾아 비교 목록에 넣는다.

YT_ID = re.compile(r"(?:shorts/|watch\?v=|youtu\.be/)([A-Za-z0-9_-]{11})")
IG_CANDS = OUT / "instagram_candidates.json"
IG_ACCS = OUT / "instagram_accounts.json"


def norm(s):
    return re.sub(r"[^0-9a-z가-힣]", "", (s or "").lower())


def yt_get(endpoint, key, **params):
    url = f"https://www.googleapis.com/youtube/v3/{endpoint}?" + urllib.parse.urlencode({**params, "key": key})
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=25, context=CTX) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:  # 주소에 키가 있으므로 주소는 출력하지 않는다
        raise RuntimeError(f"YouTube {endpoint} HTTP {e.code}") from None


def ig_version():
    try:
        return json.loads((ROOT / "config.json").read_text(encoding="utf-8")).get("publish", {}).get("ig_api_version", "v27.0")
    except Exception:  # noqa: BLE001
        return "v27.0"


def discover_instagram(cfg, now):
    dc = cfg.get("instagram", {}).get("discover", {})
    if not dc.get("enabled", True):
        return [], []
    per_day, hook_days, cap = dc.get("per_day", 8), dc.get("hook_days", 14), dc.get("max_auto", 30)
    min_med, recheck = dc.get("min_median_views", 3000), dc.get("recheck_days", 60)
    key = env("YOUTUBE_API_KEY")
    tok, uid = ig_auth()
    if not key or not tok:
        return [], ["인스타 계정 찾기: YOUTUBE_API_KEY나 인스타 토큰이 없어 건너뜀 (GitHub Actions에서만 돔)"]
    bank = load(ROOT / "data" / "hook_bank.json", [])
    cut = (now - dt.timedelta(days=hook_days)).strftime("%Y-%m-%d")
    vids = {}
    for h in bank if isinstance(bank, list) else []:
        m = YT_ID.search(h.get("url", ""))
        if m and (h.get("saved_at") or "")[:10] >= cut:
            vids.setdefault(m.group(1), h.get("niche") or "added")
    cands = load(IG_CANDS, {})  # 유튜브 채널 id → 확인 결과 (recheck_days 안에는 다시 묻지 않는다)
    old = (now - dt.timedelta(days=recheck)).strftime("%Y-%m-%d")
    ch_niche, chans = {}, {}
    try:
        ids = list(vids)
        for i in range(0, len(ids), 50):
            for v in yt_get("videos", key, part="snippet", id=",".join(ids[i:i + 50]), maxResults=50).get("items", []):
                cid = v["snippet"].get("channelId")
                if cid and cands.get(cid, {}).get("checked", "") < old:
                    ch_niche.setdefault(cid, vids[v["id"]])
        cl = list(ch_niche)
        for i in range(0, len(cl), 50):
            for c in yt_get("channels", key, part="snippet", id=",".join(cl[i:i + 50]), maxResults=50).get("items", []):
                chans[c["id"]] = (c["snippet"].get("customUrl", "").lstrip("@").lower(), c["snippet"].get("title", ""))
    except Exception as e:  # noqa: BLE001
        return [], [f"인스타 계정 찾기: {e}"]
    accs = load(IG_ACCS, {})
    known = set(ig_targets(cfg))
    ver, added, errors, tried = ig_version(), [], [], 0
    for cid, (handle, title) in chans.items():
        rec = {"checked": now.strftime("%Y-%m-%d"), "youtube": title, "handle": handle, "niche": ch_niche[cid]}
        if not re.fullmatch(r"[a-z0-9._]{2,30}", handle or ""):
            cands[cid] = {**rec, "result": "인스타 아이디로 쓸 수 없는 핸들"}
            continue
        if handle in known:
            cands[cid] = {**rec, "result": "이미 비교 중"}
            continue
        if tried >= per_day or not ig_budget_left(cfg):
            break  # 남은 채널은 다음 날
        tried += 1
        try:
            bd = ig_account(handle, tok, uid, ver, 30)
        except Exception as e:  # noqa: BLE001
            if "limit" in str(e).lower():
                errors.append("인스타 계정 찾기: 메타 요청 한도에 걸려 멈춤")
                break
            cands[cid] = {**rec, "result": f"같은 아이디의 비즈니스·크리에이터 계정 없음 ({str(e)[:50]})"}
            continue
        reels = [m["view_count"] for m in bd.get("media", {}).get("data", [])
                 if m.get("media_product_type") == "REELS" and m.get("view_count")]
        med = int(statistics.median(reels)) if reels else 0
        a, b = norm(title), norm(bd.get("name", ""))
        if not (a and b and (a == b or (min(len(a), len(b)) >= 2 and (a in b or b in a)))):
            cands[cid] = {**rec, "result": f"이름이 달라 다른 사람일 수 있음 (인스타 이름 '{bd.get('name', '')[:30]}')"}
            continue
        if len(reels) < 5 or med < min_med:
            cands[cid] = {**rec, "result": f"릴스가 적거나 조회가 낮음 (릴스 {len(reels)}개, 중앙값 {med:,})"}
            continue
        accs[handle] = {"added_at": now.strftime("%Y-%m-%d %H:%M"), "niche": ch_niche[cid], "auto": True,
                        "note": f"유튜브 '{title}' 채널과 같은 아이디 (자동으로 찾음)"}
        cands[cid] = {**rec, "result": "비교 목록에 추가"}
        known.add(handle)
        added.append(f"@{handle} ({ch_niche[cid]}) ← 유튜브 '{title}', 릴스 조회 중앙값 {med:,}")
    auto = sorted((u for u, m in accs.items() if m.get("auto")), key=lambda u: accs[u].get("added_at", ""))
    for u in auto[:max(0, len(auto) - cap)]:  # 자동으로 넣은 계정은 cap개까지, 오래된 것부터 뺀다
        del accs[u]
    OUT.mkdir(parents=True, exist_ok=True)
    IG_ACCS.write_text(json.dumps(accs, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    IG_CANDS.write_text(json.dumps(cands, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return added, errors


# ---------- 봇에게 보낸 자료 ----------

def collect_inbox(now, days=3):
    since = (now - dt.timedelta(days=days)).strftime("%Y-%m-%d %H:%M")
    return [x for x in load(OUT / "inbox.json", []) if x.get("at", "") >= since]


# ---------- 저장·출력 ----------

def prune():
    cut = (dt.datetime.now(KST) - dt.timedelta(days=KEEP_DAYS)).strftime("%Y-%m-%d")
    for f in OUT.glob("20*.json"):
        if f.stem < cut:
            f.unlink()


TG_SHOW_FOR = ("market", "politics", "ai", "tech")   # 지금 채널은 증권사·애널리스트라 스포츠 영상에는 보이지 않는다
TG_SHOW_PER, TG_SHOW_CHARS = 6, 200


def one_line(text, n):
    t = " ".join(text.split())
    return t if len(t) <= n else t[:n - 1] + "…"


def show(path, niches=None):
    d = load(path, None)
    if not d:
        sys.exit(f"{path.relative_to(ROOT)} 없음. 먼저 `python3 scripts/research_sources.py`를 돌린다.")
    print(f"# 리서치 자료 {path.stem} (모은 때 {d['generated_at']}, 최근 {d['hours']}시간)\n")
    for fid, f in d.get("news", {}).items():
        if f["items"] and (not niches or niches & set(f["for"])):
            print(f"## 뉴스 · {f['name']} ({'/'.join(f['for'])})")
            for x in f["items"]:
                print(f"- [{x['at']}] {x['title']} · {x['outlet']}\n  {x['url']}" + (f"\n  {x['summary'][:140]}" if x.get("summary") else ""))
            print()
    tg = {u: c for u, c in d.get("telegram", {}).items() if c["items"]}
    if tg and (not niches or niches & set(TG_SHOW_FOR)):
        print(f"## 텔레그램 채널 (채널마다 최근 {TG_SHOW_PER}개, 한 줄로 줄임. 전문은 링크를 WebFetch)")
        for u, c in tg.items():
            print(f"### {c['title']} (@{u}) · 최근 {len(c['items'])}개")
            for x in c["items"][:TG_SHOW_PER]:
                print(f"- [{x['at']} · 조회 {x['views']}] {one_line(x['text'], TG_SHOW_CHARS)} {x['url']}")
        print()
    for niche, xs in d.get("instagram", {}).items():
        if niches and niche not in niches and niche != "added":
            continue
        print(f"## 인스타 릴스 아웃라이어 · {niche}")
        for x in xs:
            print(f"- {x['ratio']}x {x['views']:,}회 (평소 {x['median_views']:,}) @{x['account']} {x['posted']} {x['url']}\n  {x['hook']}")
        print()
    if d.get("instagram_new"):
        print("## 오늘 새로 찾아 비교 목록에 넣은 인스타 계정 (유튜브에서 터진 채널과 같은 아이디)")
        print("\n".join(f"- {x}" for x in d["instagram_new"]) + "\n")
    if d.get("inbox"):
        print("## 사용자가 봇에게 보낸 자료")
        for x in d["inbox"]:
            print(f"- [{x['at']}] {x.get('from', '')} {x.get('link', '')}\n  {one_line(x.get('text') or '', 500)}")
        print()
    if d.get("errors"):
        print("## 못 모은 것\n" + "\n".join(f"- {e}" for e in d["errors"]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="news,telegram,discover,instagram,inbox")
    ap.add_argument("--hours", type=int)
    ap.add_argument("--show", action="store_true")
    ap.add_argument("--for", dest="niches", default="", help="--show와 함께: 이 분야(쉼표로)의 뉴스·릴스만 (텔레그램·받은 자료는 늘 보임)")
    a = ap.parse_args()
    now = dt.datetime.now(KST)
    path = OUT / f"{now:%Y-%m-%d}.json"
    if a.show:
        return show(path, set(filter(None, a.niches.split(","))) or None)
    cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8")).get("research", {}).get("sources", {})
    hours = a.hours or cfg.get("hours", 30)
    since = now - dt.timedelta(hours=hours)
    only = set(a.only.split(","))
    prev = load(path, {})  # 같은 날 다시 돌리면 이번에 안 모은 부분은 앞의 것을 남긴다
    res = {"generated_at": now.strftime("%Y-%m-%d %H:%M"), "hours": hours,
           "news": prev.get("news", {}), "telegram": prev.get("telegram", {}), "instagram": prev.get("instagram", {}),
           "instagram_checked": prev.get("instagram_checked", []), "instagram_new": prev.get("instagram_new", []),
           "inbox": prev.get("inbox", []), "errors": []}
    if "news" in only:
        res["news"], e = collect_news(cfg, since)
        res["errors"] += e
    if "telegram" in only:
        res["telegram"], e = collect_telegram(cfg, since)
        res["errors"] += e
    if "instagram" in only:
        ig, e, checked = collect_instagram(cfg, now)
        if ig or checked:
            res["instagram"], res["instagram_checked"] = ig, checked
        res["errors"] += e
    if "discover" in only:  # 남은 한도로 새 계정 찾기 (찾은 계정은 다음 실행 때 맨 먼저 확인된다)
        res["instagram_new"], e = discover_instagram(cfg, now)
        res["errors"] += e
    if "inbox" in only:
        res["inbox"] = collect_inbox(now)
    OUT.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(res, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    prune()
    n_news = sum(len(f["items"]) for f in res["news"].values())
    n_tg = sum(len(c["items"]) for c in res["telegram"].values())
    n_ig = sum(len(v) for v in res["instagram"].values())
    print(f"저장: {path.relative_to(ROOT)} · 뉴스 {n_news}건 ({len(res['news'])}곳) · 텔레그램 {n_tg}건 ({len(res['telegram'])}채널) · "
          f"인스타 아웃라이어 {n_ig}개 ({len(res['instagram_checked'])}계정 확인, 새 계정 {len(res['instagram_new'])}) · 받은 자료 {len(res['inbox'])}건 · 오류 {len(res['errors'])}")
    for e in res["errors"]:
        print("  -", e)


if __name__ == "__main__":
    main()
