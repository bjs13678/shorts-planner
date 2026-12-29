"""올린 영상의 성과를 모은다 (게시 1일·3일 뒤). 기획 비서가 다음 날 아침 이걸 읽고 분석 노트와 교훈을 쓴다.

    python scripts/analytics.py due                 # 때가 된 영상의 성과를 모음 (승인 확인 워크플로가 부름)
    python scripts/analytics.py now <slug> [d1|d3]  # 시각과 상관없이 지금 모아 저장 (기본 d3)
    python scripts/analytics.py dry <slug>          # 저장·알림 없이 모은 결과만 보여 줌 (시험용, Gemini는 --gemini 붙일 때만)
    python scripts/analytics.py next                # 다음 수집까지 남은 초 (없으면 빈 줄)
    python scripts/analytics.py check               # 권한 확인: 유튜브 분석(조회가 어디서·어느 나라에서 왔는지도)·인스타 인사이트·Gemini (아무것도 저장 안 함)

모으는 것 (data/analytics/<slug>.json):
    timeline     영상의 장면별 시각·종류·자막 (게시할 때 렌더 기록에서, 없으면 대본 길이로 추정)
    checkpoints  d1·d3: 유튜브 조회·좋아요·댓글 수, 평균 시청·공유·구독, 이탈 곡선(장면별로 몇 % 나갔는지)
                        인스타 조회·도달·저장·공유·평균 시청 시간·3초 안에 넘긴 비율
                        계정 평소(이전 영상 중앙값) 대비 몇 배인지
                        yt.state·ig.state 게시 상태 ("정상" 또는 비공개·처리 중·연령 제한·저작권·지워짐 같은 문제). 문제면 하루 소식의 '클로드에 맡길 일'에도 넣는다
                        ig.shown 인스타가 모르는 사람에게 보여 줬나 ("보임" / "추천 못 받음"). 추천 못 받은 편은 '평소' 계산에서 뺀다
    comments     유튜브·인스타 댓글 (최신 수집 때 것)
    reference    기획안 '왜 이 주제인가'에 링크된 참고(인기) 영상의 숫자·길이·인기 댓글
    gemini       Gemini가 참고 영상과 우리 영상을 직접 보고 쓴 비교 (영상적 부분·내용적 부분)
    missing      권한이 없어 못 읽은 것 (설정하면 다음 수집부터 채워짐)

비밀값: 게시와 같은 IG_TOKEN_<ID>, IG_USER_<ID>, YT_CLIENT_ID/SECRET, YT_REFRESH_TOKEN_<ID>.
    유튜브 이탈 곡선은 yt-analytics.readonly 권한, 인스타 조회·시청 시간은 instagram_manage_insights 권한이 필요하다.
    GEMINI_API_KEY (선택) 참고 영상·우리 영상 화면 비교. YOUTUBE_API_KEY (선택) 있으면 공개 숫자를 이 키로 읽음.
토큰은 출력하지 않는다.
"""
import json
import time
import re
import statistics
import sys
import urllib.parse
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from publish import (KST, POSTS, ROOT, PublishError, acc_of, cfg, env, http, ig_base, load,  # noqa: E402
                     notify, pub_cfg, save, scrub, yt_access)

DIR = ROOT / "data" / "analytics"
CHECKPOINTS = {"d1": 24, "d3": 72}   # 게시 뒤 몇 시간에 모을지
EARLY = 1                            # 18시 게시 확인 때 같이 모으도록 한 시간 일찍
MAX_TRIES = 3
YT = "https://www.googleapis.com/youtube/v3"
YTA = "https://youtubeanalytics.googleapis.com/v2/reports"
STARTED = time.time()
GEMINI_BUDGET_S = 15 * 60   # 한 번 실행에서 이만큼 지나면 Gemini 비교는 다음 수집으로 미룬다 (게시가 밀리지 않게)
GEMINI = "https://generativelanguage.googleapis.com/v1beta/models"
DEFAULTS = {"enabled": True, "gemini": True, "gemini_models": ["gemini-flash-latest", "gemini-3.8-flash"],
            "comments": 40, "ref_comments": 20}
IG_CORE = ["views", "reach", "saved", "shares", "likes", "comments", "total_interactions",
           "ig_reels_avg_watch_time", "ig_reels_video_view_total_time"]
IG_EXTRA = ["reels_skip_rate", "follows", "profile_visits"]   # 새로 생겼거나 릴스에 없을 수 있는 것: 따로 묻고 안 되면 넘어감
IG_LOOK = ["media_product_type", "media_url", "is_shared_to_feed", "copyright_check_information", "boost_eligibility_info"]   # 게시 상태를 보는 항목
IG_SEEN = 20   # 하루가 지나도 도달이 이보다 적으면 추천을 못 받은 것 (2026-12에 올린 55편: 0~9명 아니면 99명 이상이고 그 사이는 없었다)
YT_ID = re.compile(r"(?:youtube\.com/(?:shorts/|watch\?v=|live/)|youtu\.be/)([A-Za-z0-9_-]{11})")


def a_cfg(c=None):
    return {**DEFAULTS, **(c or cfg()).get("analytics", {})}


def path_of(slug):
    return DIR / f"{slug}.json"


def now_kst():
    return datetime.now(KST)


def ts(dt):
    return dt.strftime("%Y-%m-%d %H:%M")


def parse_ts(s):
    return datetime.strptime(s, "%Y-%m-%d %H:%M").replace(tzinfo=KST)


def posted_at(prec):
    """게시 기록에서 가장 먼저 올라간 시각."""
    times = [parse_ts(prec[p]["at"]) for p in ("ig", "yt") if isinstance(prec.get(p), dict) and prec[p].get("at")]
    return min(times) if times else None


# ---------- 장면 시각표 ----------

def save_timeline(slug, variant):
    """게시할 때 부른다: 렌더 기록(manifest의 안 하나)에서 장면 시각표를 남긴다. 영상 보관 파일은 14일 뒤 사라지므로."""
    tl = variant.get("timeline")
    if not tl:
        return
    rec = load(path_of(slug))
    rec.setdefault("slug", slug)
    rec["timeline"] = {"source": "render", "variant": variant.get("id"), "duration": variant.get("duration"),
                       "scenes": tl}
    if spec_of(slug).get("story"):
        rec["story"] = spec_of(slug)["story"]   # 시작·답·반전·결말 설계 (어떤 방식이 통했는지 견주려고)
    DIR.mkdir(parents=True, exist_ok=True)
    save(path_of(slug), rec)


def spec_of(slug):
    f = ROOT / "briefs" / f"{slug}.video.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}


def estimate_timeline(slug, duration):
    """렌더 기록이 없을 때: 장면 내레이션 길이에 비례해 나눈다 (대략)."""
    scenes = spec_of(slug).get("scenes", [])
    if not scenes or not duration:
        return None
    lens = [max(1, len(s.get("say", ""))) for s in scenes]
    tot, t, out = sum(lens), 0.0, []
    for i, (s, n) in enumerate(zip(scenes, lens)):
        d = duration * n / tot
        out.append({"n": i + 1, "start": round(t, 2), "end": round(t + d, 2), "type": s.get("visual", {}).get("type"),
                    "caption": s.get("caption", s.get("say", ""))})
        t += d
    return {"source": "estimate", "duration": duration, "scenes": out}


def iso_seconds(d):
    m = re.fullmatch(r"P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", d or "")
    return (int(m[1] or 0) * 3600 + int(m[2] or 0) * 60 + int(m[3] or 0)) if m else None


# ---------- 유튜브 ----------

class YTClient:
    def __init__(self, aid):
        self.aid, self._tok = aid, None

    def _bearer(self):
        if self._tok is None:
            self._tok = yt_access(self.aid)
        return {"Authorization": f"Bearer {self._tok}"}

    def can(self):
        return bool(env("YOUTUBE_API_KEY") or (env("YT_CLIENT_ID") and env(f"YT_REFRESH_TOKEN_{self.aid.upper()}")))

    def data(self, path, params):
        """공개 데이터 (영상 숫자·댓글). API 키가 있으면 키로, 없으면 채널 토큰으로."""
        key = env("YOUTUBE_API_KEY")
        q = dict(params, **({"key": key} if key else {}))
        _, r = http("GET", f"{YT}/{path}?{urllib.parse.urlencode(q)}", headers={} if key else self._bearer())
        return r

    def report(self, params):
        """유튜브 분석 (채널 주인만). 권한이 없으면 PublishError."""
        q = {"ids": "channel==MINE", **params}
        _, r = http("GET", f"{YTA}?{urllib.parse.urlencode(q)}", headers=self._bearer())
        heads = [h["name"] for h in r.get("columnHeaders", [])]
        return [dict(zip(heads, row)) for row in r.get("rows", [])]


def api_off(e):
    s = str(e).lower()
    return "has not been used" in s or "is disabled" in s or "service_disabled" in s


def scope_missing(e):
    s = str(e)
    return not api_off(e) and ("insufficient" in s.lower() or "scope" in s.lower() or "HTTP 403" in s)


YT_OFF = "Google Cloud 프로젝트에서 'YouTube Analytics API'를 켜야 함"
NO_KEY = "유튜브 댓글: 채널 토큰으로는 못 읽음 → 공개 데이터용 YOUTUBE_API_KEY를 GitHub 비밀값에 넣어야 함"


def comment_note(e, what="유튜브 댓글"):
    return NO_KEY if scope_missing(e) and not env("YOUTUBE_API_KEY") else f"{what} 읽기 실패: {scrub(str(e))[:150]}"


def yt_state(it):
    """영상이 사람들에게 보일 수 있는 상태인가. 조회가 0일 때 게시 문제인지, 추천이 안 된 것인지 가른다."""
    st, cd = it.get("status") or {}, it.get("contentDetails") or {}
    bad = []
    if st.get("privacyStatus", "public") != "public":
        bad.append({"private": "비공개", "unlisted": "일부 공개"}.get(st["privacyStatus"], st["privacyStatus"]))
    if st.get("uploadStatus", "processed") != "processed":
        why = st.get("rejectionReason") or st.get("failureReason") or ""
        bad.append({"uploaded": "아직 처리 중", "rejected": "유튜브가 거절함", "failed": "처리 실패", "deleted": "지워짐"}.get(st["uploadStatus"], st["uploadStatus"])
                   + (f" ({why})" if why else ""))
    if (cd.get("contentRating") or {}).get("ytRating"):
        bad.append("연령 제한")
    if cd.get("regionRestriction"):
        bad.append("나라 제한")
    return " · ".join(bad) or "정상"


def yt_video(cl, vid):
    items = cl.data("videos", {"part": "snippet,statistics,contentDetails,status", "id": vid}).get("items", [])
    if not items:
        return None
    it = items[0]
    st = it.get("statistics", {})
    return {"id": vid, "title": it["snippet"].get("title"), "channel": it["snippet"].get("channelTitle"),
            "published": it["snippet"].get("publishedAt", "")[:10],
            "duration_s": iso_seconds(it.get("contentDetails", {}).get("duration")),
            "views": int(st.get("viewCount", 0)), "likes": int(st.get("likeCount", 0)),
            "comments": int(st.get("commentCount", 0)), "state": yt_state(it)}


def yt_comments(cl, vid, n):
    try:
        r = cl.data("commentThreads", {"part": "snippet", "videoId": vid, "maxResults": min(n, 100),
                                       "order": "relevance", "textFormat": "plainText"})
    except PublishError as e:
        if "disabled" in str(e).lower():
            return []
        raise
    out = []
    for it in r.get("items", []):
        s = it["snippet"]["topLevelComment"]["snippet"]
        out.append({"text": s.get("textOriginal", "")[:500], "likes": s.get("likeCount", 0),
                    "at": s.get("publishedAt", "")[:16].replace("T", " "), "replies": it["snippet"].get("totalReplyCount", 0)})
    return out


def retention_by_scene(curve, timeline):
    """이탈 곡선(영상 진행률 → 남아 보는 비율)을 장면별로 나눈다. drop = 장면 시작 때보다 끝날 때 줄어든 몫."""
    if not curve or not timeline or not timeline.get("duration"):
        return None
    pts = sorted((r["elapsedVideoTimeRatio"], r["audienceWatchRatio"]) for r in curve)
    dur = timeline["duration"]

    def at(t):
        x = max(0.0, min(1.0, t / dur))
        if x <= pts[0][0]:
            return pts[0][1]
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            if x0 <= x <= x1:
                return y0 + (y1 - y0) * ((x - x0) / (x1 - x0) if x1 > x0 else 0)
        return pts[-1][1]

    scenes = []
    for s in timeline["scenes"]:
        a, b = at(s["start"]), at(s["end"])
        scenes.append({"n": s.get("n"), "type": s.get("type"), **{k: s[k] for k in ("shot", "beat") if s.get(k)},
                       "start": s["start"], "end": s["end"],
                       "watch_start": round(a, 3), "watch_end": round(b, 3), "drop": round(a - b, 3)})
    lost = {}   # 한 장면 안에서 그림이 여러 번 바뀌면 장면 단위로 더한다
    for s in scenes:
        lost[s["n"]] = lost.get(s["n"], 0) + s["drop"]
    return {"at_3s": round(at(3.0), 3), "at_end": round(pts[-1][1], 3), "scenes": scenes,
            "worst_scene": max(lost, key=lost.get) if lost else None}


def collect_yt(cl, prec, rec, missing):
    vid = prec["yt"]["id"]
    out = {"url": prec["yt"].get("url")}
    v = yt_video(cl, vid)
    if v:
        out.update({k: v[k] for k in ("views", "likes", "comments", "duration_s", "state")})
    else:
        out["state"] = "유튜브에서 찾을 수 없음 (지워졌거나 비공개)"
    day0 = prec["yt"]["at"][:10]
    if not (env("YT_CLIENT_ID") and env(f"YT_REFRESH_TOKEN_{cl.aid.upper()}")):
        missing.append("유튜브 평균 시청·이탈 곡선: 이 계정의 채널 토큰이 없음")
        return out
    try:
        rows = cl.report({"startDate": day0, "endDate": now_kst().strftime("%Y-%m-%d"), "filters": f"video=={vid}",
                          "metrics": "views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,"
                                     "likes,shares,subscribersGained,subscribersLost"})
        if rows:
            out["analytics"] = rows[0]
        curve = cl.report({"startDate": day0, "endDate": now_kst().strftime("%Y-%m-%d"), "filters": f"video=={vid}",
                           "dimensions": "elapsedVideoTimeRatio", "metrics": "audienceWatchRatio,relativeRetentionPerformance"})
        if curve:
            out["retention_curve"] = [{k: round(r[k], 4) if isinstance(r[k], float) else r[k] for k in r} for r in curve]
            tl = rec.get("timeline") or estimate_timeline(rec["slug"], out.get("duration_s"))
            out["retention"] = retention_by_scene(curve, tl)
        else:
            out["retention_note"] = "이탈 곡선 데이터가 아직 없음 (조회가 적으면 유튜브가 만들지 않음)"
        src = cl.report({"startDate": day0, "endDate": now_kst().strftime("%Y-%m-%d"), "filters": f"video=={vid}",
                         "dimensions": "insightTrafficSourceType", "metrics": "views"})   # 조회가 어디서 왔나 (SHORTS = 쇼츠 피드)
        if src:
            out["traffic"] = {r["insightTrafficSourceType"]: r["views"] for r in sorted(src, key=lambda r: -r["views"])}
        if (out.get("traffic") or {}).get("YT_SEARCH"):
            out["searches"] = yt_searches(cl, day0, vid, 15)   # 무슨 말을 검색해 들어왔나
    except PublishError as e:
        if api_off(e):
            missing.append(f"유튜브 평균 시청·공유·이탈 곡선: {YT_OFF}")
        elif scope_missing(e):
            missing.append("유튜브 평균 시청·공유·이탈 곡선: 채널 연결에 분석 권한(yt-analytics.readonly)이 없음")
        else:
            missing.append(f"유튜브 분석 읽기 실패: {scrub(str(e))[:150]}")
    return out


# ---------- 인스타 ----------

def ig_headers(aid):
    return {"Authorization": f"Bearer {env(f'IG_TOKEN_{aid.upper()}')}"}


def ig_val(d):
    if d.get("values"):
        return d["values"][0].get("value")
    return (d.get("total_value") or {}).get("value")


def ig_insights(aid, media, metrics, pc):
    tok = env(f"IG_TOKEN_{aid.upper()}")
    _, r = http("GET", f"{ig_base(pc, tok)}/{media}/insights?metric={','.join(metrics)}", headers=ig_headers(aid))
    return {d["name"]: ig_val(d) for d in r.get("data", [])}


def no_permission(e):
    s = str(e)
    return "(#10)" in s or "permission" in s.lower() or "(#200)" in s


def ig_check(m):
    """인스타가 알려 주는 상태 값만 추린다. 저작권 답은 {"status": {"status": "complete", "matches_found": false}}처럼 한 겹 더 싸여 온다."""
    c = m.get("copyright_check_information") or {}
    c = c["status"] if isinstance(c.get("status"), dict) else c
    return {"kind": m.get("media_product_type"), "feed": m.get("is_shared_to_feed"), "file": bool(m.get("media_url")),
            "copyright": c.get("status"), "copyright_hit": c.get("matches_found"),
            "boost": (m.get("boost_eligibility_info") or {}).get("eligible_to_boost")}


def ig_state(m):
    """릴스가 사람들에게 보일 수 있는 상태인가. '추천에서 뺐는지'는 인스타가 알려 주지 않아 ig_shown이 도달로 가른다."""
    k, bad = ig_check(m), []
    if k["kind"] not in (None, "REELS"):
        bad.append(f"릴스가 아니라 {k['kind']}로 올라감")
    if k["feed"] is False:
        bad.append("피드에 안 나가고 릴스 탭에만 있음")
    if k["copyright_hit"]:
        t = json.dumps(m.get("copyright_check_information"))
        bad.append("저작권에 걸림" + (" (막힌 나라가 있음)" if "BLOCK" in t else " (소리가 꺼진 나라가 있음)" if "MUTE" in t else ""))
    elif not k["file"]:   # 인스타는 저작권 표시가 붙은 영상의 주소를 빼고 준다
        bad.append("영상 주소가 비어 있음 (저작권 표시가 붙었을 수 있음)")
    return " · ".join(bad) or "정상"


def ig_shown(ins, hours):
    """인스타가 모르는 사람에게 보여 줬나. 하루가 안 지났거나 도달을 못 읽었으면 None.
    추천 못 받은 편에도 시청 시간이 찍히는 것은 조회·도달로 안 세는 재생 한두 번 때문이라(올린 계정이 직접 본 것 등, 추정) 그 편의 3초 넘김·평균 시청은 쓸 수 없다."""
    reach = (ins or {}).get("reach")
    if not isinstance(reach, int) or hours is None or hours < 20:
        return None
    return "보임" if reach >= IG_SEEN else "추천 못 받음"


def ig_media(aid, media, pc):
    """좋아요·댓글 수와 상태 항목. 지워졌으면 None, 상태 항목을 안 받아 주는 접속이면 숫자만."""
    url = f"{ig_base(pc, env(f'IG_TOKEN_{aid.upper()}'))}/{media}?fields=like_count,comments_count"
    try:
        return http("GET", ",".join([url, *IG_LOOK]), headers=ig_headers(aid))[1]
    except PublishError as e:
        if "does not exist" in str(e):
            return None
        if "field" not in str(e).lower():
            raise
    return {**http("GET", url, headers=ig_headers(aid))[1], "no_state": True}


def collect_ig(aid, prec, missing, pc, hours=None):
    media = prec["ig"]["id"]
    out = {"url": prec["ig"].get("url")}
    m = ig_media(aid, media, pc)
    if m is None:
        return {**out, "state": "인스타에서 찾을 수 없음 (지워졌거나 볼 권한이 없음)"}
    out.update({"likes": m.get("like_count"), "comments": m.get("comments_count")})
    if m.get("no_state"):
        missing.append("인스타 게시 상태: 이 접속 방식에서는 상태 항목을 주지 않음")
    else:
        out.update({"state": ig_state(m), "check": ig_check(m)})
    ins = {}
    try:
        ins = ig_insights(aid, media, IG_CORE, pc)
    except PublishError as e:
        if no_permission(e):
            missing.append("인스타 조회·도달·저장·공유·시청 시간: 토큰에 인사이트 권한(instagram_manage_insights)이 없음")
        else:   # 이름이 바뀐 지표가 섞였을 수 있어 하나씩 다시 묻는다
            for k in IG_CORE:
                try:
                    ins.update(ig_insights(aid, media, [k], pc))
                except PublishError:
                    pass
    if ins:
        for k in IG_EXTRA:
            try:
                ins.update(ig_insights(aid, media, [k], pc))
            except PublishError:
                pass
        if ins.get("ig_reels_avg_watch_time") is not None:   # 밀리초 → 초
            ins["avg_watch_s"] = round(ins["ig_reels_avg_watch_time"] / 1000, 1)
    out["insights"] = ins
    if ig_shown(ins, hours):
        out["shown"] = ig_shown(ins, hours)
    return out


def ig_comments(aid, media, n, pc):
    tok = env(f"IG_TOKEN_{aid.upper()}")
    _, r = http("GET", f"{ig_base(pc, tok)}/{media}/comments?fields=text,like_count,timestamp&limit={min(n, 50)}",
                headers=ig_headers(aid))
    return [{"text": c.get("text", "")[:500], "likes": c.get("like_count", 0), "at": c.get("timestamp", "")[:16].replace("T", " ")}
            for c in r.get("data", [])]


# ---------- 참고 영상 ----------

def reference_ids(slug, own):
    """기획안 '왜 이 주제인가'에 링크된 유튜브 영상 (없으면 기획안 전체에서). 최대 2개."""
    f = ROOT / "briefs" / f"{slug}.md"
    if not f.exists():
        return []
    text = f.read_text(encoding="utf-8")
    m = re.search(r"## 왜 이 주제인가(.*?)(?:\n## |\Z)", text, re.S)
    ids = []
    for src in ([m.group(1)] if m else []) + [text]:
        for v in YT_ID.findall(src):
            if v not in ids and v not in own:
                ids.append(v)
        if ids:
            break
    return ids[:2]


def collect_refs(cl, slug, own, ac):
    out = []
    for vid in reference_ids(slug, own):
        try:
            v = yt_video(cl, vid)
        except PublishError as e:
            out.append({"id": vid, "note": f"읽기 실패: {scrub(str(e))[:120]}"})
            continue
        if not v:
            out.append({"id": vid, "note": "참고 영상이 지워졌거나 비공개"})
            continue
        v["url"] = f"https://www.youtube.com/watch?v={vid}"
        try:
            v["top_comments"] = yt_comments(cl, vid, ac["ref_comments"])
        except PublishError as e:
            v["top_comments"], v["note"] = [], comment_note(e, "참고 영상 댓글")
        out.append(v)
    return out


# ---------- Gemini: 참고 영상과 우리 영상을 직접 보고 비교 ----------

PROMPT = """너는 한국어 쇼츠(유튜브 쇼츠·인스타 릴스) 편집 감독이자 기획 분석가다.
첫 번째 영상은 같은 주제로 조회수가 높았던 참고 영상, 두 번째 영상은 우리 영상이다.
두 영상을 직접 보고 들은 것만 근거로 비교하라. 추측은 '추정'이라고 밝혀라. 반드시 한국어로, 아래 JSON 형식으로만 답하라.

우리 영상의 장면 시각표(초, 종류, 자막):
{timeline}

{{
  "ref": {{"hook_0_3s": "첫 3초에 화면·소리·글자로 무엇을 했나", "pace": "컷 전환 빈도와 속도감 (대략 몇 초마다 화면이 바뀌나)",
          "visuals": "주로 보여 준 화면 (실사·그래픽·인물·자막 크기 등)", "text_on_screen": "화면 글자 방식",
          "narration": "말투·속도·감정", "structure": ["0~5초: …", "…"], "ending": "마무리·행동 유도",
          "why_it_works": ["사람들이 끝까지 본/반응한 이유 추정"]}},
  "ours": {{"hook_0_3s": "", "pace": "", "visuals": "", "text_on_screen": "", "narration": "", "structure": [], "ending": "",
           "weak_points": [{{"at": "0:12", "scene": 3, "what": "지루하거나 이탈할 만한 지점과 이유"}}]}},
  "diff": {{"visual": ["영상적 차이 (화면·속도·볼거리·자막·길이)"], "content": ["내용적 차이 (주제 각도·첫 문장·정보량·이야기 흐름·감정·마무리)"]}},
  "fixes": {{"visual": ["다음 영상에서 바꿀 구체적인 연출 (우리가 쓸 수 있는 것: 코드로 만든 3D·블록 캐릭터·키네틱 글자, 그리고 실제 자료 장면 = 이용 조건이 맞는 사진(위키미디어 공용·공공누리)과 무료 스톡 영상(Pixabay·Pexels), 기사 제목 인용 카드, 공인 발언 카드, 실제 숫자 선 그래프. 못 쓰는 것: 방송·중계 화면, 경기 하이라이트, 언론사 사진, 다른 채널 영상)"],
            "content": ["다음 영상에서 바꿀 구체적인 대본·구성"]}}
}}"""


def asset_note(s):
    """장면에 쓴 사진·영상이 무엇이었는지 한마디 (렌더 기록의 asset)."""
    a = s.get("asset") or {}
    what = a.get("tags") or a.get("title")
    return f" (쓴 자료: {what[:80]}, 찾은 말: {a.get('query', '')[:60]})" if what else ""


def gemini_compare(rec, ref, ours_vid, ac):
    key = env("GEMINI_API_KEY")
    tl = rec.get("timeline") or {}
    lines = "\n".join(f"- 장면 {s.get('n', i + 1)} {s['start']:.1f}~{s['end']:.1f}초 [{s.get('type')}] {s.get('caption', '')}{asset_note(s)}"
                      for i, s in enumerate(tl.get("scenes", []))) or "(없음)"
    body = {"contents": [{"parts": [
        {"file_data": {"file_uri": f"https://www.youtube.com/watch?v={ref}"}},
        {"file_data": {"file_uri": f"https://www.youtube.com/watch?v={ours_vid}"}},
        {"text": PROMPT.format(timeline=lines)}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.4}}
    last = None
    for model in ac["gemini_models"]:
        r = None
        for wait in (0, 30, 90):   # 붐빔(503)·일시 오류면 잠깐 쉬고 다시, 그래도 안 되면 다음 후보
            time.sleep(wait)
            try:
                _, r = http("POST", f"{GEMINI}/{model}:generateContent", data=json.dumps(body).encode(),
                            headers={"x-goog-api-key": key, "Content-Type": "application/json"}, timeout=600)
                break
            except PublishError as e:
                last = e
                if any(k in str(e) for k in ("HTTP 500", "HTTP 502", "HTTP 503", "HTTP 504", "UNAVAILABLE")):
                    continue
                if any(k in str(e) for k in ("HTTP 404", "HTTP 429", "RESOURCE_EXHAUSTED")) or "not found" in str(e).lower():
                    break   # 모델이 없거나 무료 한도가 없음/다 씀 → 다음 후보
                raise
        if r is None:
            continue
        text = "".join(p.get("text", "") for p in r.get("candidates", [{}])[0].get("content", {}).get("parts", []))
        try:
            result = json.loads(text)
        except json.JSONDecodeError:
            result = {"raw": text[:4000]}
        return {"model": model, "at": ts(now_kst()), "ref": ref, "ours": ours_vid, "result": result}
    raise last or PublishError("Gemini 모델 후보가 없어요")


# ---------- 평소 대비 ----------

def views_of(cp):
    yt = (cp.get("yt") or {}).get("views")
    ig = ((cp.get("ig") or {}).get("insights") or {}).get("views")
    return yt, ig


def baseline(slug, aid, name):
    """같은 계정의 다른 영상들이 같은 시점(d1/d3)에 낸 조회 중앙값. 3편 이상일 때만.
    추천을 못 받은 릴스는 뺀다 (넣으면 평소가 2회가 되어, 보통으로 보인 편이 평소의 70배로 찍힌다)."""
    ys, gs = [], []
    for f in DIR.glob("*.json"):
        if f.stem == slug:
            continue
        r = load(f)
        if r.get("account") != aid or name not in r.get("checkpoints", {}):
            continue
        cp = r["checkpoints"][name]
        y, g = views_of(cp)
        if y is not None:
            ys.append(y)
        if g is not None and ig_shown((cp.get("ig") or {}).get("insights"), cp.get("hours_after", 24)) != "추천 못 받음":
            gs.append(g)
    out = {}
    for k, xs in (("yt_views", ys), ("ig_views", gs)):
        if len(xs) >= 3:
            out[k] = {"median": statistics.median(xs), "n": len(xs)}
    return out


def ratio(x, base):
    if x is None or not base or not base.get("median"):
        return None
    return round(x / base["median"], 2)


# ---------- 모으기 ----------

def collect(slug, name, prec, c, gemini=True):
    """영상 하나의 성과를 모아 기록(dict)을 돌려준다. 저장은 부른 쪽에서."""
    acc = acc_of(slug, c)
    aid = acc["id"]
    pc, ac = pub_cfg(c), a_cfg(c)
    rec = load(path_of(slug))
    spec = spec_of(slug)
    rec.update({"slug": slug, "account": aid, "account_name": acc["name"], "topic": spec.get("topic"),
                "variant": prec.get("variant"), "posted": {p: prec[p]["at"] for p in ("ig", "yt") if isinstance(prec.get(p), dict)}})
    missing, cp = [], {"at": ts(now_kst())}
    t0 = posted_at(prec)
    if t0:
        cp["hours_after"] = round((now_kst() - t0).total_seconds() / 3600, 1)
    cl = YTClient(aid)
    comments = rec.get("comments", {})
    own = [prec[p]["id"] for p in ("yt",) if isinstance(prec.get(p), dict)]
    if isinstance(prec.get("yt"), dict):
        if cl.can():
            try:
                cp["yt"] = collect_yt(cl, prec, rec, missing)
            except PublishError as e:
                missing.append(f"유튜브 읽기 실패: {scrub(str(e))[:150]}")
            if not rec.get("timeline") and (cp.get("yt") or {}).get("duration_s"):
                rec["timeline"] = estimate_timeline(slug, cp["yt"]["duration_s"])
            try:
                comments["yt"] = yt_comments(cl, prec["yt"]["id"], ac["comments"])
            except PublishError as e:
                missing.append(comment_note(e))
        else:
            missing.append("유튜브: 이 계정의 채널 토큰이 없음")
    if isinstance(prec.get("ig"), dict):
        if env(f"IG_TOKEN_{aid.upper()}"):
            try:
                cp["ig"] = collect_ig(aid, prec, missing, pc, cp.get("hours_after"))
            except PublishError as e:
                missing.append(f"인스타 읽기 실패: {scrub(str(e))[:150]}")
            try:
                comments["ig"] = ig_comments(aid, prec["ig"]["id"], ac["comments"], pc)
            except PublishError as e:
                missing.append(f"인스타 댓글 읽기 실패: {scrub(str(e))[:150]}")
        else:
            missing.append("인스타: 이 계정의 토큰이 없음")
    if cl.can():
        rec["reference"] = collect_refs(cl, slug, own, ac)
    base = baseline(slug, aid, name)
    y, g = views_of(cp)
    cp["vs_usual"] = {"yt": ratio(y, base.get("yt_views")), "ig": ratio(g, base.get("ig_views")), "base": base} if base else \
        {"note": "평소와 비교하려면 이 계정 영상이 3편 이상 쌓여야 함"}
    rec.setdefault("checkpoints", {})[name] = cp
    rec["comments"] = comments
    # Gemini: 참고 영상과 우리 영상(유튜브)을 직접 보고 비교. 한 번 성공하면 다시 하지 않는다.
    refs = [r["id"] for r in rec.get("reference", []) if r.get("views") is not None]
    g_done = (rec.get("gemini") or {}).get("result")
    if gemini and ac["gemini"] and not g_done and own and refs and time.time() - STARTED > GEMINI_BUDGET_S:
        missing.append("Gemini 비교: 이번 실행 시간이 모자라 다음 수집 때 다시")
    elif gemini and ac["gemini"] and not g_done and own and refs:
        if env("GEMINI_API_KEY"):
            try:
                rec["gemini"] = gemini_compare(rec, refs[0], own[0], ac)
            except PublishError as e:
                rec["gemini"] = {"error": scrub(str(e))[:300], "at": ts(now_kst())}
                missing.append(f"Gemini 비교 실패: {scrub(str(e))[:150]}")
        else:
            missing.append("참고 영상 화면 비교: GEMINI_API_KEY가 없음")
    elif own and not refs:
        missing.append("참고 영상: 기획안에 유튜브 링크가 없거나 읽지 못함")
    for r in rec.get("reference", []):
        if r.get("note") and r["note"] not in missing:
            missing.append(r["note"])
    rec["missing"] = missing
    rec.get("fail", {}).pop(name, None)
    return rec


def summary(rec, name):
    """로그에 남길 짧은 요약."""
    cp = rec["checkpoints"][name]
    label = {"d1": "1일", "d3": "3일"}.get(name, name)
    lines = [f"📊 [{rec.get('account_name')}] {label} 성과 · {rec.get('topic') or rec['slug']}"]
    vs = cp.get("vs_usual", {})
    yt = cp.get("yt") or {}
    if yt:
        s = f"유튜브 조회 {yt.get('views', '?'):,}" if isinstance(yt.get("views"), int) else "유튜브 조회 ?"
        if vs.get("yt"):
            s += f" (평소의 {vs['yt']}배)"
        a = yt.get("analytics") or {}
        if a.get("averageViewPercentage") is not None:
            s += f" · 평균 {a['averageViewPercentage']:.0f}% 시청"
        r = yt.get("retention") or {}
        if r.get("worst_scene"):
            sc = [x for x in r["scenes"] if x["n"] == r["worst_scene"]] or [{}]
            s += f" · 가장 많이 나간 곳: 장면 {r['worst_scene']} ({sc[0].get('type')}, {sc[0].get('start', 0):.0f}~{sc[-1].get('end', 0):.0f}초)"
        lines.append(s)
    ig = cp.get("ig") or {}
    if ig:
        ins = ig.get("insights") or {}
        s = f"인스타 조회 {ins['views']:,}" if isinstance(ins.get("views"), int) else f"인스타 좋아요 {ig.get('likes', '?')}"
        if ig.get("state", "정상") != "정상":
            s += f" · 게시 상태: {ig['state']}"
        if ig.get("shown") == "추천 못 받음":   # 한두 번 재생의 넘김·시청은 숫자로서 뜻이 없다
            s += " · 추천을 못 받음"
        else:
            if vs.get("ig"):
                s += f" (평소의 {vs['ig']}배)"
            if ins.get("reels_skip_rate") is not None:
                s += f" · 3초 안에 넘김 {ins['reels_skip_rate']}%"
            if ins.get("avg_watch_s") is not None:
                s += f" · 평균 {ins['avg_watch_s']}초 시청"
        lines.append(s)
    n_c = sum(len(v) for v in rec.get("comments", {}).values())
    refs = [r for r in rec.get("reference", []) if r.get("views") is not None]
    tail = [f"댓글 {n_c}개"]
    if refs:
        tail.append(f"참고 영상 조회 {refs[0]['views']:,}")
    if (rec.get("gemini") or {}).get("result"):
        tail.append("Gemini 비교 완료")
    lines.append(" · ".join(tail))
    if name == "d3":
        lines.append("내일 아침 기획 때 왜 이런 결과가 나왔는지 분석하고, 고칠 점을 다음 영상에 반영해요.")
    if rec.get("missing"):
        lines.append("⚠️ 못 읽은 것: " + " / ".join(rec["missing"][:3]))
    return "\n".join(lines)


def due_list(now=None):
    """(slug, 수집 이름, 때) 중 아직 안 모은 것. 실패한 건 한 시간 뒤 다시 (최대 MAX_TRIES번)."""
    now = now or now_kst()
    c = cfg()
    out = []
    for slug, prec in load(POSTS).items():
        t0 = posted_at(prec)
        if not t0 or not acc_of(slug, c) or (now - t0).days > 10:
            continue
        rec = load(path_of(slug))
        for name, h in CHECKPOINTS.items():
            if name in rec.get("checkpoints", {}):
                continue
            if name == "d1" and (now - t0) >= timedelta(hours=CHECKPOINTS["d3"] - EARLY):
                continue   # 늦게 돌았으면 1일 치는 건너뛰고 3일 치만
            fail = rec.get("fail", {}).get(name)
            if fail and fail["n"] >= MAX_TRIES:
                continue
            at = t0 + timedelta(hours=h - EARLY)
            if fail:
                at = max(at, parse_ts(fail["at"]) + timedelta(hours=1))
            out.append((slug, name, at))
    return out


def next_wake(now=None):
    now = now or now_kst()
    if not a_cfg()["enabled"]:
        return None
    ts_ = [at for _, _, at in due_list(now)]
    if not ts_:
        return None
    return max(0, int((min(ts_) - now).total_seconds()))


def run_due(force=None, name="d3"):
    c = cfg()
    if not a_cfg(c)["enabled"] and not force:
        print("성과 수집이 꺼져 있어요 (config analytics.enabled).")
        return
    posts = load(POSTS)
    now = now_kst()
    todo = [(force, name)] if force else [(s, n) for s, n, at in due_list(now) if at <= now]
    msgs = []
    DIR.mkdir(parents=True, exist_ok=True)
    for slug, cp_name in todo:
        if slug not in posts or not acc_of(slug, c):
            print(f"{slug}: 게시 기록이 없어요")
            continue
        try:
            rec = collect(slug, cp_name, posts[slug], c)
            save(path_of(slug), rec)
            cp = rec["checkpoints"][cp_name]
            states = {n: (cp.get(k) or {}).get("state") for k, n in (("yt", "유튜브"), ("ig", "인스타"))}
            print(f"{slug} {cp_name}: 모음 (못 읽은 것 {len(rec['missing'])}개, 유튜브 상태 {states['유튜브']}, 인스타 상태 {states['인스타']}"
                  f"{', ' + cp['ig']['shown'] if (cp.get('ig') or {}).get('shown') else ''})")
            for where, state in states.items():
                if state and state != "정상":   # 조회가 적은 까닭이 내용이 아니라 게시 문제인 경우: 사람이 알아야 한다
                    notify([f"{where}에 올린 {slug} 영상이 제대로 보이지 않아요: {state}"])
            if cp_name == "d3":
                msgs.append(summary(rec, cp_name))
        except Exception as e:  # noqa: BLE001 — 한 영상이 실패해도 다른 영상은 계속
            rec = load(path_of(slug))
            f = rec.setdefault("fail", {}).get(cp_name, {"n": 0})
            rec["fail"][cp_name] = {"n": f["n"] + 1, "at": ts(now), "error": scrub(str(e))[:300]}
            rec.setdefault("slug", slug)
            save(path_of(slug), rec)
            print(f"{slug} {cp_name}: 실패 ({f['n'] + 1}/{MAX_TRIES}) {scrub(str(e))[:200]}")
    if msgs:   # 로그에만 남긴다. 사용자에게는 하루 한 번 소식(daily_report.py)의 '배운 점'으로 간다
        print("\n\n".join(msgs))


def dry(slug, gemini=False):
    c = cfg()
    posts = load(POSTS)
    if slug not in posts:
        sys.exit(f"{slug}: 게시 기록이 없어요")
    rec = collect(slug, "dry", posts[slug], c, gemini=gemini)
    cp = rec["checkpoints"]["dry"]
    show = {"timeline": rec.get("timeline"), "checkpoint": cp,
            "comments": {k: len(v) for k, v in rec.get("comments", {}).items()},
            "reference": [{k: r.get(k) for k in ("id", "title", "views", "likes", "comments", "duration_s", "note")}
                          | {"top_comments": len(r.get("top_comments", []))} for r in rec.get("reference", [])],
            "gemini": {k: v for k, v in (rec.get("gemini") or {}).items() if k != "result"} | (
                {"result_keys": list(rec["gemini"]["result"])} if (rec.get("gemini") or {}).get("result") else {}),
            "missing": rec["missing"]}
    print(json.dumps(show, ensure_ascii=False, indent=1)[:6000])
    if (rec.get("gemini") or {}).get("result"):
        print(f"\n--- Gemini 비교 ({rec['gemini']['model']}) ---")
        print(json.dumps(rec["gemini"]["result"], ensure_ascii=False, indent=1)[:12000])
    print("\n--- 요약 미리보기 ---")
    rec["checkpoints"]["d3"] = cp
    print(summary(rec, "d3"))


def yt_searches(cl, since, vid=None, n=25):
    """유튜브에서 사람들이 무슨 말을 검색해 들어왔는지 (많은 순). 쇼츠 피드가 안 보여 주는 계정은 검색이 거의 유일한 문이다."""
    rows = cl.report({"startDate": since, "endDate": now_kst().strftime("%Y-%m-%d"), "metrics": "views", "sort": "-views", "maxResults": n,
                      "dimensions": "insightTrafficSourceDetail",
                      "filters": "insightTrafficSourceType==YT_SEARCH" + (f";video=={vid}" if vid else "")})
    return {r["insightTrafficSourceDetail"]: r["views"] for r in rows if r["views"]}


def yt_reach(cl, since):
    """채널 조회가 어디서(쇼츠 피드·검색…), 어느 나라에서, 며칠에 왔는지. 조회가 0에 가까운 계정이 추천을 못 받는 것인지, 엉뚱한 나라에 보이는 것인지 가른다."""
    span = {"startDate": since, "endDate": now_kst().strftime("%Y-%m-%d"), "metrics": "views"}
    pair = lambda dim, more={}: {r[dim]: r["views"] for r in cl.report({**span, "dimensions": dim, "sort": "-views", **more}) if r["views"]}  # noqa: E731
    days = {}
    for r in cl.report({**span, "dimensions": "day,insightTrafficSourceType"}):
        if r["views"]:
            days.setdefault(r["day"][5:], {})[r["insightTrafficSourceType"]] = r["views"]
    return {"어디서": pair("insightTrafficSourceType"), "나라": pair("country", {"maxResults": 12}), "날짜별": dict(sorted(days.items())),
            "검색어": yt_searches(cl, since)}


def yt_owner(cl):
    """채널 주인에게만 보이는 상태. 세 계정을 나란히 견주려고 본다."""
    _, r = http("GET", f"{YT}/channels?part=status,snippet&mine=true", headers=cl._bearer())
    it = (r.get("items") or [{}])[0]
    st = it.get("status", {})
    return {"긴 영상": st.get("longUploadsStatus"), "아동용": st.get("madeForKids"), "나라": it.get("snippet", {}).get("country")}


def check():
    """권한만 확인한다. 아무것도 저장하지 않는다."""
    c = cfg()
    pc = pub_cfg(c)
    posts = load(POSTS)
    today = now_kst().strftime("%Y-%m-%d")
    week = (now_kst() - timedelta(days=7)).strftime("%Y-%m-%d")
    for a in c.get("accounts", []):
        aid = a["id"]
        print(f"- {a['name']} ({aid})")
        cl = YTClient(aid)
        if env("YT_CLIENT_ID") and env(f"YT_REFRESH_TOKEN_{aid.upper()}"):
            try:
                cl.report({"startDate": week, "endDate": today, "metrics": "views"})
                print("    유튜브 분석(평균 시청·이탈 곡선): ✅ 읽을 수 있음")
                first = min((p["yt"]["at"][:10] for p in posts.values() if isinstance(p.get("yt"), dict) and p.get("account") == aid), default=week)
                for k, v in {"채널 상태": yt_owner(cl), **yt_reach(cl, first)}.items():
                    print(f"      {k}: {json.dumps(v, ensure_ascii=False)}")
            except PublishError as e:
                why = YT_OFF if api_off(e) else "분석 권한 없음 → connect.py yt로 다시 연결" if scope_missing(e) else scrub(str(e))[:150]
                print("    유튜브 분석: ⬜ " + why)
        else:
            print("    유튜브: ⬜ 채널 토큰 없음")
        tok = env(f"IG_TOKEN_{aid.upper()}")
        media = next((p["ig"]["id"] for s, p in sorted(posts.items(), reverse=True)
                      if isinstance(p.get("ig"), dict) and p.get("account") == aid), None)
        if tok and media:
            try:
                ins = ig_insights(aid, media, ["views"], pc)
                print(f"    인스타 인사이트(조회·시청 시간·넘김 비율): ✅ 읽을 수 있음 (최근 영상 조회 {ins.get('views')})")
            except PublishError as e:
                print("    인스타 인사이트: ⬜ " + ("권한 없음 → instagram_manage_insights를 넣어 토큰 다시 발급" if no_permission(e) else scrub(str(e))[:150]))
        elif tok:
            print("    인스타 인사이트: (아직 올린 영상이 없어 확인 못 함)")
        else:
            print("    인스타: ⬜ 토큰 없음")
    print(f"- 댓글·참고 영상(공개 데이터): {'✅ YOUTUBE_API_KEY 있음' if env('YOUTUBE_API_KEY') else '⬜ YOUTUBE_API_KEY 없음 (채널 토큰으로는 댓글을 못 읽음)'}")
    key = env("GEMINI_API_KEY")
    if key:
        try:
            _, r = http("GET", f"{GEMINI}?pageSize=50", headers={"x-goog-api-key": key})
            names = {m["name"].split("/")[-1] for m in r.get("models", [])}
            ok = [m for m in a_cfg(c)["gemini_models"] if m in names]
            print(f"- Gemini: ✅ 키 확인 (쓸 모델: {ok[0] if ok else a_cfg(c)['gemini_models'][0] + ' (목록에 없어 시도해 봄)'})")
        except PublishError as e:
            print(f"- Gemini: ⬜ 키 확인 실패 {scrub(str(e))[:150]}")
    else:
        print("- Gemini: ⬜ GEMINI_API_KEY 없음 (참고 영상 화면 비교를 건너뜀)")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "due":
        run_due()
    elif cmd == "now" and len(sys.argv) > 2:
        run_due(force=sys.argv[2], name=sys.argv[3] if len(sys.argv) > 3 else "d3")
    elif cmd == "dry" and len(sys.argv) > 2:
        dry(sys.argv[2], gemini="--gemini" in sys.argv)
    elif cmd == "next":
        w = next_wake()
        print("" if w is None else w)
    elif cmd == "check":
        check()
    else:
        sys.exit(__doc__)
