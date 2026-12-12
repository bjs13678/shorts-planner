#!/usr/bin/env python3
"""유튜브 쇼츠 아웃라이어 리서치.

config.json의 분야별 검색어로 최근 쇼츠를 찾고, 각 채널의 최근 쇼츠 조회수 중앙값(평소 수준)과
비교해 평소보다 훨씬 잘된 영상(아웃라이어)을 골라 data/research/YYYY-MM-DD.json에 저장한다.

표준 라이브러리만 사용. YouTube Data API v3 키는 환경변수 또는 프로젝트의 .env에서 읽는다.

사용:  python3 scripts/research_youtube.py [--days 7] [--threshold 5] [--niche ai]
"""
import argparse
import datetime as dt
import json
import os
import ssl
import statistics
import sys
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API = "https://www.googleapis.com/youtube/v3/"
KST = dt.timezone(dt.timedelta(hours=9))
COST = {"search": 100}  # 나머지 호출은 1 unit
quota_used = 0


def ssl_context():
    # 시스템 기본 인증서를 쓰되, 인증서 없이 설치된 python.org 파이썬(Mac)에서는 대체 파일을 쓴다
    cafile = os.environ.get("SSL_CERT_FILE")
    if cafile and Path(cafile).exists():
        return ssl.create_default_context(cafile=cafile)
    ctx = ssl.create_default_context()
    if ctx.cert_store_stats().get("x509_ca", 0):
        return ctx
    try:
        import certifi  # type: ignore
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        if Path("/etc/ssl/cert.pem").exists():
            return ssl.create_default_context(cafile="/etc/ssl/cert.pem")
    return ctx


CTX = ssl_context()


def load_key():
    key = os.environ.get("YOUTUBE_API_KEY", "").strip()
    env = ROOT / ".env"
    if not key and env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line.startswith("YOUTUBE_API_KEY="):
                key = line.split("=", 1)[1].strip().strip('"').strip("'")
    return key


class ApiError(Exception):
    pass


def call(endpoint, key, **params):
    global quota_used
    url = API + endpoint + "?" + urllib.parse.urlencode(params)
    # 키는 URL이 아니라 헤더로 보낸다. 클라우드에서는 키 없이 보내고, 네트워크 비밀값이 이 헤더를 붙인다.
    req = urllib.request.Request(url, headers={"X-goog-api-key": key} if key else {})
    try:
        with urllib.request.urlopen(req, timeout=30, context=CTX) as r:
            data = json.load(r)
    except urllib.error.HTTPError as e:
        try:
            err = json.load(e).get("error", {})
            reason = (err.get("errors") or [{}])[0].get("reason", "")
            msg = f"{e.code} {reason}: {err.get('message', '')}"
        except Exception:
            msg = f"HTTP {e.code}"
        raise ApiError(msg) from None
    except urllib.error.URLError as e:
        raise ApiError(f"네트워크 오류: {e.reason}") from None
    quota_used += COST.get(endpoint, 1)
    return data


def seconds(iso):
    """ISO 8601 기간(PT1M5S)을 초로."""
    n, total, in_time = "", 0, False
    units = {"H": 3600, "M": 60, "S": 1}
    for ch in iso or "":
        if ch == "T":
            in_time = True
        elif ch.isdigit():
            n += ch
        elif in_time and ch in units and n:
            total += int(n) * units[ch]
            n = ""
        else:
            n = ""
    return total


def chunks(seq, size=50):
    seq = list(seq)
    for i in range(0, len(seq), size):
        yield seq[i:i + size]


def videos_info(ids, key):
    out = {}
    for part in chunks(ids):
        data = call("videos", key, part="snippet,statistics,contentDetails", id=",".join(part), maxResults=50)
        for v in data.get("items", []):
            st = v.get("statistics", {})
            out[v["id"]] = {
                "video_id": v["id"],
                "title": v["snippet"].get("title", ""),
                "description": (v["snippet"].get("description") or "")[:300],
                "channel_id": v["snippet"].get("channelId"),
                "channel": v["snippet"].get("channelTitle", ""),
                "published_at": v["snippet"].get("publishedAt"),
                "duration_s": seconds(v.get("contentDetails", {}).get("duration")),
                "views": int(st.get("viewCount", 0)),
                "likes": int(st.get("likeCount", 0)) if "likeCount" in st else None,
                "comments": int(st.get("commentCount", 0)) if "commentCount" in st else None,
            }
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--days", type=int)
    ap.add_argument("--threshold", type=float)
    ap.add_argument("--niche", help="이 분야 id만 조사 (예: ai)")
    args = ap.parse_args()

    cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
    rc = cfg["research"]
    days = args.days or rc["window_days"]
    threshold = args.threshold or rc["outlier_threshold"]
    max_s = rc["max_short_seconds"]

    key = load_key()
    if not key and os.environ.get("CLAUDE_CODE_REMOTE") != "true":
        print("YOUTUBE_API_KEY가 없습니다. 프로젝트의 .env 파일에 키를 넣어 주세요.", file=sys.stderr)
        return 2

    niches = [n for n in cfg["niches"] if (not args.niche and n.get("enabled", True)) or n["id"] == args.niche]
    after = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")

    # 1) 분야별 검색: 최근 N일, 4분 미만, 조회수순
    found = {}  # video_id -> {niche, query}
    for n in niches:
        for q in n["queries"]:
            data = call("search", key, part="snippet", type="video", q=q["q"], videoDuration="short",
                        order="viewCount", publishedAfter=after, maxResults=rc["results_per_query"],
                        regionCode=q.get("region", rc["default_region"]),
                        relevanceLanguage=q.get("lang", rc["default_lang"]))
            for it in data.get("items", []):
                vid = it["id"].get("videoId")
                if vid and vid not in found:
                    found[vid] = {"niche": n["id"], "query": q["q"], "lang": q.get("lang", rc["default_lang"])}
    cands = videos_info(found, key)
    min_views = rc.get("min_views", 0)
    blocked = [w.lower() for w in rc.get("exclude_channel_keywords", [])]

    def keep(vid, v):
        if not 0 < v["duration_s"] <= max_s or v["views"] < min_views:
            return False
        if any(w in v["channel"].lower() for w in blocked):
            return False
        # 한국어 검색어로 찾은 영상은 제목에 한글이 있어야 한다
        if found[vid]["lang"] == "ko" and not any("가" <= ch <= "힣" for ch in v["title"]):
            return False
        return True

    cands = {k: v for k, v in cands.items() if keep(k, v)}

    # 2) 채널별 평소 수준: 최근 업로드 중 쇼츠 길이 영상의 조회수 중앙값
    channel_ids = sorted({v["channel_id"] for v in cands.values() if v["channel_id"]})
    channels = {}
    for part in chunks(channel_ids):
        data = call("channels", key, part="contentDetails,statistics", id=",".join(part), maxResults=50)
        for c in data.get("items", []):
            channels[c["id"]] = {
                "uploads": c["contentDetails"]["relatedPlaylists"]["uploads"],
                "subscribers": None if c["statistics"].get("hiddenSubscriberCount") else int(c["statistics"].get("subscriberCount", 0)),
            }

    def recent_ids(cid):
        try:
            data = call("playlistItems", key, part="contentDetails", playlistId=channels[cid]["uploads"],
                        maxResults=rc["baseline_videos"])
            return cid, [i["contentDetails"]["videoId"] for i in data.get("items", [])]
        except ApiError:
            return cid, []

    with ThreadPoolExecutor(max_workers=8) as pool:
        recent = dict(pool.map(recent_ids, list(channels)))
    all_recent = {v for ids in recent.values() for v in ids}
    recent_info = videos_info(all_recent, key)
    for cid, ids in recent.items():
        views = [recent_info[v]["views"] for v in ids if v in recent_info and 0 < recent_info[v]["duration_s"] <= max_s]
        channels[cid]["baseline_n"] = len(views)
        channels[cid]["baseline"] = statistics.median(views) if len(views) >= rc["min_baseline_shorts"] else None

    # 3) 아웃라이어 판정
    by_niche = {n["id"]: [] for n in niches}
    for vid, v in cands.items():
        ch = channels.get(v["channel_id"], {})
        base = ch.get("baseline")
        if not base:
            continue
        ratio = v["views"] / base if base else 0
        v.update({k: found[vid][k] for k in ("niche", "query")}, url=f"https://www.youtube.com/shorts/{vid}", subscribers=ch.get("subscribers"),
                 baseline_median=round(base), baseline_n=ch.get("baseline_n"), ratio=round(ratio, 1))
        if ratio >= threshold:
            by_niche[v["niche"]].append(v)
    for k in by_niche:
        by_niche[k].sort(key=lambda x: (x["ratio"], x["views"]), reverse=True)
        by_niche[k] = by_niche[k][: rc["top_per_niche"]]

    today = dt.datetime.now(KST).strftime("%Y-%m-%d")
    out = {
        "generated_at": dt.datetime.now(KST).isoformat(timespec="seconds"),
        "window_days": days,
        "threshold": threshold,
        "quota_used": quota_used,
        "candidates_checked": len(cands),
        "channels_checked": len(channels),
        "outliers": by_niche,
    }
    path = ROOT / "data" / "research" / f"{today}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")

    names = {n["id"]: n["name"] for n in cfg["niches"]}
    print(f"저장: {path.relative_to(ROOT)}  (후보 {len(cands)}개, 채널 {len(channels)}개, 쿼터 {quota_used} unit)")
    for k, items in by_niche.items():
        print(f"\n[{names.get(k, k)}] 아웃라이어 {len(items)}개")
        for v in items[:5]:
            print(f"  {v['ratio']:>5}x  {v['views']:>9,}회  {v['channel']} | {v['title'][:60]}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except ApiError as e:
        print(f"YouTube API 오류: {e}", file=sys.stderr)
        print(f"(지금까지 쓴 쿼터: {quota_used} unit)", file=sys.stderr)
        sys.exit(1)
