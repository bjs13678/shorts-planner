"""영상을 인스타그램 릴스·유튜브 쇼츠에 올린다. config publish.approval이 false면(지금) 승인 없이, 자동 검사만 통과하면 올린다.

    python scripts/publish.py due           # 승인됐고 올릴 시각이 된 영상을 올림 (승인 확인 워크플로가 매시간 부름)
    python scripts/publish.py now <slug>    # 시각과 상관없이 지금 올림 (승인된 것만)
    python scripts/publish.py precheck <slug>   # 자동 검사 결과 보기 (기획 비서가 푸시하기 전에 돌려, 걸리면 고친다)
    python scripts/publish.py check         # 계정마다 어느 플랫폼이 연결됐는지 (값은 안 보여 줌)
    python scripts/publish.py check --live  # 위 + 토큰으로 인스타 계정 이름·유튜브 채널 이름까지 확인 (아무것도 올리지 않음)
    python scripts/publish.py refresh-ig    # 인스타 토큰 연장 (due가 7일에 한 번 알아서 부름)
    python scripts/publish.py next          # 승인 확인을 다시 깨울 때까지 남은 초 (기다릴 것이 없으면 빈 줄, 성과 수집 시각 포함)
                                            # GitHub 예약 실행이 자주 건너뛰어서, 게시 대기 워크플로가 이 시각까지 자다가 승인 확인을 부른다

비밀값 (계정 id를 대문자로: AITECH, ECON, SPORTS). 없으면 .env에서 찾는다.
    IG_TOKEN_<ID>                    인스타 토큰. 두 가지를 다 받는다:
                                     - 'EAA…' 통합 로그인(Unified login) 시스템 사용자 토큰: 만료 없음, graph.facebook.com
                                     - 'IG…' Instagram 로그인 토큰: 60일짜리, graph.instagram.com (2026-10 전에 만든 앱)
    IG_USER_<ID>                     통합 로그인 토큰일 때 그 계정의 인스타 프로페셔널 계정 id (1784…)
    YT_CLIENT_ID, YT_CLIENT_SECRET   구글 OAuth 클라이언트 (계정 공통)
    YT_REFRESH_TOKEN_<ID>            유튜브 채널 토큰 (scripts/connect.py yt <계정id>로 만듦)
    GH_SECRETS_TOKEN                 (선택) 연장한 인스타 토큰을 GitHub 비밀값에 다시 넣을 때 쓰는 GitHub 토큰

비밀값이 없는 플랫폼은 건너뛴다 (그 계정은 예전처럼 꾸러미를 받아 손으로 올림).
토큰은 출력하지 않는다. 기록은 data/posts.json, data/publish_state.json.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from telegram_bot import CTX, KST, ROOT, Bot, env, post_texts  # noqa: E402

APPROVALS = ROOT / "data" / "approvals.json"
POSTS = ROOT / "data" / "posts.json"
STATE = ROOT / "data" / "publish_state.json"
RELEASE = "posting"   # 인스타가 영상을 가져가도록 잠깐 올려 두는 GitHub 릴리스 (올린 뒤 바로 지움)
MAX_TRIES = 3
NAMES = {"ig": "인스타", "yt": "유튜브"}
DEFAULTS = {"enabled": True, "approval": True, "post_time": "18:00", "ai_label": True, "max_age_days": 2,
            "platforms": ["ig", "yt"], "ig_api_version": "v27.0"}


class PublishError(Exception):
    pass


# ---------- 설정·기록 ----------

def cfg():
    return json.loads((ROOT / "config.json").read_text(encoding="utf-8"))


def pub_cfg(c):
    return {**DEFAULTS, **c.get("publish", {})}


def load(p):
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def save(p, data):
    p.parent.mkdir(exist_ok=True)
    p.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def acc_of(slug, c):
    parts = slug.split("-")
    for a in c.get("accounts", []):
        if a["id"] in parts[3:]:
            return a
    return None


def ready(aid, pc=None):
    """이 계정에서 자동으로 올릴 수 있는 플랫폼 (비밀값이 있는 것만)."""
    pc = pc or pub_cfg(cfg())
    up, out = aid.upper(), []
    tok = env(f"IG_TOKEN_{up}")
    if tok and (not unified(tok) or env(f"IG_USER_{up}")):
        out.append("ig")
    if env("YT_CLIENT_ID") and env("YT_CLIENT_SECRET") and env(f"YT_REFRESH_TOKEN_{up}"):
        out.append("yt")
    return [p for p in out if p in pc["platforms"]]


def slot_of(slug, acc):
    """config 계정 daily 중 이 slug의 편 (econ: '' 미국 주식 07:00 자동, '-kr' 한국 주식, '-pol' 정치). 없으면 {}.
    다시 만든 기획은 끝에 번호가 붙는다 (econ-2, econ-kr-2): 번호를 떼고 찾는다."""
    if not acc:
        return {}
    rest = slug[len(f"{slug[:10]}-{acc['id']}"):]
    for r in (rest, re.sub(r"-\d+$", "", rest)):
        for d in acc.get("daily", []):
            if d.get("slug_suffix", "") == r:
                return d
    return {}


def post_time(slug, acc, pc):
    """이 영상을 올릴 시각(HH:MM). 영상 스펙의 post_time → 그 편(daily)의 post_time → 계정의 post_time → 기본값 순.
    (경제·시사의 미국 주식 편은 07:00, 나머지는 18:00)"""
    try:
        t = json.loads((ROOT / "briefs" / f"{slug}.video.json").read_text(encoding="utf-8")).get("post_time") or ""
    except (FileNotFoundError, json.JSONDecodeError):
        t = ""
    for cand in (t, slot_of(slug, acc).get("post_time"), acc.get("post_time"), pc["post_time"]):
        if cand and re.fullmatch(r"\d{1,2}:\d{2}", str(cand)):
            return str(cand)
    return "18:00"


def due_at(slug, approved_at, acc, pc):
    """올릴 시각 = 기획 날짜의 게시 시각. 그 뒤에 승인했으면 승인한 때 (다음 확인 때 바로)."""
    hh, mm = map(int, post_time(slug, acc, pc).split(":"))
    t = datetime.strptime(slug[:10], "%Y-%m-%d").replace(hour=hh, minute=mm, tzinfo=KST)
    return max(t, approved_at)


# ---------- 승인 없이 올리는 편 (config의 "approval": false. 편(daily) → 계정 → publish 순으로 본다) ----------
# 2026-12-24부터 모든 영상이 승인 없이 올라간다 (사용자 요청). 사람이 보지 않고 올라가므로, 기획 비서의 표시(auto_publish)와
# 아래 자동 검사를 모두 통과해야 한다. 걸리면 올리지 않고 하루 한 번 보내는 소식(scripts/daily_report.py)에 이유를 적는다.
AUTO_FLAG_FROM = "2026-12-25"   # 이날 기획부터 모든 편이 auto_publish 표시를 한다 (그전 18:00 편은 표시 없이 내용 검사만)
AUTO_LATE_HOURS = 3   # 게시 시각보다 이만큼 늦게 영상이 준비되면 자동으로 올리지 않는다 (아침 소식이 낡음)
BANNED = ["매수 추천", "매도 추천", "추천 종목", "사세요", "파세요", "담으세요", "매수하세요", "매도하세요", "목표주가",
          "수익 보장", "무조건 오", "무조건 수익", "확실한 수익", "따라 사", "지금 사야", "놓치면 손해"]
FACT_BAD = ["❌", "미확인", "확인 못 함", "확인 안 됨", "확인되지 않"]


def is_auto(slug, c=None):
    c = c or cfg()
    acc = acc_of(slug, c)
    if not acc:
        return False
    return slot_of(slug, acc).get("approval", acc.get("approval", pub_cfg(c)["approval"])) is False


def newest(slug):
    """같은 편을 다시 만든 기획(-2, -3 …)이 있으면 마지막 것의 이름."""
    return same_slot(slug)[-1]


def auto_check(slug, c=None):
    """승인 없이 올려도 되는지 자동 검사. (통과 여부, 걸린 이유 목록)"""
    c = c or cfg()
    why = []
    if not is_auto(slug, c):
        return False, ["승인 없이 올리는 편이 아님"]
    try:
        spec = json.loads((ROOT / "briefs" / f"{slug}.video.json").read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return False, ["영상 스펙을 읽지 못함"]
    flag = spec.get("auto_publish")
    if flag is False or (flag is not True and slug[:10] >= AUTO_FLAG_FROM):
        why.append("기획 비서가 자동 게시 표시를 하지 않음 (팩트체크에서 확인 못 한 것이 있다는 뜻)")
    scenes = spec.get("scenes", [])
    said = " ".join(str(x.get("say", "")) for x in scenes)
    shown = " ".join(str(x.get("caption", "")) for x in scenes)
    ig_cap, yt_title, yt_desc = texts(slug)
    allt = " ".join([said, shown, spec.get("topic", ""), spec.get("title_bar", ""), ig_cap, yt_title, yt_desc])
    hit = sorted({w for w in BANNED if w in allt})
    if hit:
        why.append("투자 권유처럼 들리는 표현: " + ", ".join(hit))
    if spec.get("niche") in ("market", None) and "투자 권유" not in (spec.get("footnote", "") + ig_cap + yt_desc):
        why.append("'투자 권유가 아닌 정보 제공 목적' 고지가 없음")
    most = int((c.get("script") or {}).get("max_chars", 1300)) + 50
    if len(said) > most:
        why.append(f"내레이션이 너무 김 ({len(said)}자, 3분을 넘어 유튜브 쇼츠가 아니게 될 수 있음)")
    if not ig_cap or not yt_title:
        why.append("기획안에서 인스타 캡션이나 유튜브 제목을 찾지 못함")
    brief = ROOT / "briefs" / f"{slug}.md"
    fc = ""
    if brief.exists():
        m = re.search(r"^## 팩트체크\s*$(.*?)(?=^## |\Z)", brief.read_text(encoding="utf-8"), re.S | re.M)
        fc = m.group(1) if m else ""
    # 표의 줄마다: 최종 대본에 남은 주장 하나, 결과 ✅, 출처 주소. (고치거나 뺀 주장은 표 아래 '고친 것:' 줄에 적는다)
    rows = [ln.strip() for ln in fc.splitlines() if ln.strip().startswith("|")]
    rows = [r for r in rows if not re.fullmatch(r"\|[\s:\-|]+\|?", r) and not ("주장" in r and "결과" in r)]
    if len(rows) < 3:
        why.append(f"팩트체크 표에 확인한 주장이 {len(rows)}개뿐임 (3개 이상이어야 함)")
    bad = [r for r in rows if "✅" not in r or any(w in r for w in FACT_BAD)]
    if bad:
        why.append(f"팩트체크 표에 확인 못 한 주장 {len(bad)}개: " + bad[0][:80])
    linked = [r for r in rows if "http" in r]   # '위 자료'처럼 앞줄 출처를 가리키는 줄이 있을 수 있다
    if len(rows) >= 3 and (len(linked) < 3 or len(linked) * 2 < len(rows)):
        why.append(f"팩트체크 표에 출처 주소가 있는 줄이 {len(linked)}/{len(rows)}개뿐임")
    return not why, why


def slot_exact(slug, acc):
    """번호가 붙지 않은 원래 기획 이름인가 (계정·편 이름으로 끝남)."""
    rest = slug[len(f"{slug[:10]}-{acc['id']}"):]
    return rest in {d.get("slug_suffix", "") for d in acc.get("daily") or [{}]}


def same_slot(base):
    """이 편의 기획 이름 전부 (다시 만든 것 포함)."""
    out, n = [base], 2
    while (ROOT / "briefs" / f"{base}-{n}.video.json").exists():
        out.append(f"{base}-{n}")
        n += 1
    return out


def planned_at(slug, acc, pc):
    return due_at(slug, datetime(2000, 1, 1, tzinfo=KST), acc, pc)


def auto_approve(approvals, now, c, pc):
    """오늘 기획 중 승인 없이 올리는 편을 검사해 통과하면 승인 기록을 대신 남긴다. 로그에 남길 말 목록을 돌려준다."""
    msgs, changed, posts = [], False, load(POSTS)
    for f in sorted((ROOT / "briefs").glob(f"{now:%Y-%m-%d}-*.video.json")):
        slug = f.name[:-len(".video.json")]
        acc = acc_of(slug, c)
        if slug in approvals or not acc or not is_auto(slug, c):
            continue   # 이미 승인·취소·만료 기록이 있으면 건드리지 않는다
        base = slug if slot_exact(slug, acc) else re.sub(r"-\d+$", "", slug)
        if slug != newest(base) or any(p in posts.get(s, {}) for s in same_slot(base) for p in ("ig", "yt")):
            continue   # 같은 편을 다시 만들었으면 마지막 것 하나만, 이미 하나 올렸으면 더 올리지 않는다
        tag = f"[{acc['name']}] {slug}"
        if now > planned_at(slug, acc, pc) + timedelta(hours=AUTO_LATE_HOURS):
            approvals[slug] = {"status": "expired", "at": now.strftime("%Y-%m-%d %H:%M"), "by": "auto",
                               "why": auto_check(slug, c)[1]}   # 늦은 것이 아니라 검사에 걸린 것이면 그 이유
            msgs.append(f"⏭ {tag}: 게시 시각보다 {AUTO_LATE_HOURS}시간 넘게 늦어 올리지 않았어요.")
            changed = True
            continue
        ok, why = auto_check(slug, c)
        if ok:
            v0 = (acc.get("variants") or ["A"])[0]   # 계정 예시안 (지금은 계정마다 1개)
            vid = v0.get("id", "A") if isinstance(v0, dict) else str(v0)
            approvals[slug] = {"status": "approved", "variant": vid, "at": now.strftime("%Y-%m-%d %H:%M"), "by": "auto"}
            changed = True
        else:
            print(f"{tag}: 자동 검사에 걸려 올리지 않아요: " + " / ".join(why))
    if changed:
        save(APPROVALS, approvals)
    return msgs


def next_wake(now=None):
    """승인 확인을 다시 깨울 때까지 남은 초. 기다릴 것이 없으면 None.
    - 승인했지만 아직 안 올린 영상: 올릴 시각 (실패한 적이 있으면 한 시간 뒤 다시, 최대 MAX_TRIES번)
    - 승인 없이 올리는 편(07:00 미국 주식)인데 영상이 아직 준비 중이면 10분 뒤 (게시 시각 3시간 뒤까지)
    - 오늘 기획인데 아직 승인·거절이 없는 영상: 한 시간 뒤 (06~23시 사이에만, 승인을 빨리 기록하려고).
      올릴 시각이 앞뒤 두 시간 안인 영상이면 15분 뒤
    비밀값을 보지 않으므로 게시 대기 워크플로처럼 토큰 없는 곳에서도 돈다."""
    c = cfg()
    pc = pub_cfg(c)
    if not pc["enabled"]:
        return None
    now = now or datetime.now(KST)
    approvals, posts = load(APPROVALS), load(POSTS)
    wakes = []
    for slug, ap in approvals.items():
        if ap.get("status") != "approved" or not ap.get("variant"):
            continue
        acc = acc_of(slug, c)
        rec = posts.get(slug, {})
        if not acc or rec.get("skipped"):
            continue
        if (now.date() - datetime.strptime(slug[:10], "%Y-%m-%d").date()).days > pc["max_age_days"]:
            continue
        left = [p for p in pc["platforms"] if p not in rec and rec.get("fail", {}).get(p, 0) < MAX_TRIES]
        if not left:
            continue
        t = due_at(slug, datetime.strptime(ap["at"], "%Y-%m-%d %H:%M").replace(tzinfo=KST), acc, pc)
        if t > now:
            wakes.append(t)
        elif ap.get("by") == "auto" and now < planned_at(slug, acc, pc) + timedelta(hours=AUTO_LATE_HOURS):
            wakes.append(now + timedelta(minutes=10))   # 자동 게시 편인데 영상이 아직 준비 중
        elif any(rec.get("fail", {}).get(p) for p in left):
            wakes.append(now + timedelta(hours=1))
    if 6 <= now.hour < 23:
        for f in sorted((ROOT / "briefs").glob(f"{now:%Y-%m-%d}-*.video.json")):
            slug = f.name[:-len(".video.json")]
            acc = acc_of(slug, c)
            if slug not in approvals and acc:
                planned = due_at(slug, datetime(2000, 1, 1, tzinfo=KST), acc, pc)   # 승인 시각과 상관없는 원래 게시 시각
                soon = abs(planned - now) <= timedelta(hours=2)   # 게시 시각 앞뒤 2시간은 승인을 15분마다 확인
                wakes.append(now + timedelta(minutes=15 if soon else 60))
    try:   # 성과 수집(게시 1일·3일 뒤)도 같은 타이머로 깨운다
        import analytics
        a = analytics.next_wake(now)
        if a is not None:
            wakes.append(now + timedelta(seconds=a))
    except Exception as e:  # noqa: BLE001
        print(f"성과 수집 시각 계산 실패: {e}", file=sys.stderr)
    try:   # 하루 한 번 보내는 소식도 같은 타이머로 깨운다
        import daily_report
        r = daily_report.next_wake(now)
        if r is not None:
            wakes.append(now + timedelta(seconds=r))
    except Exception as e:  # noqa: BLE001
        print(f"소식 보낼 시각 계산 실패: {e}", file=sys.stderr)
    if not wakes:
        return None
    return max(0, int((min(wakes) - now).total_seconds()))


def when_text(slug, acc, approved_at=None):
    """텔레그램 꾸러미에 쓸 '언제 올리는지' 한 줄."""
    pc = pub_cfg(cfg())
    now = datetime.now(KST)
    t = due_at(slug, approved_at or now, acc, pc)
    if t <= now + timedelta(minutes=5):
        return "바로(몇 분 안에)"
    day = "오늘" if t.date() == now.date() else ("내일" if t.date() == (now + timedelta(days=1)).date() else t.strftime("%m/%d"))
    return f"{day} {t:%H:%M} 이후 첫 확인 때"


# ---------- HTTP ----------

def _secrets():
    ids = [a["id"].upper() for a in cfg().get("accounts", [])]
    names = ["YT_CLIENT_SECRET", "GH_SECRETS_TOKEN", "TELEGRAM_BOT_TOKEN"] + \
        [f"{k}_{i}" for i in ids for k in ("IG_TOKEN", "YT_REFRESH_TOKEN")]
    return [v for v in (env(n) for n in names) if v and len(v) > 8]


def scrub(text):
    """오류 문구에 혹시 토큰이 섞여 있으면 가린다."""
    for s in _secrets():
        text = text.replace(s, "***")
    return text


def err_text(body):
    try:
        e = json.loads(body).get("error", {})
        if isinstance(e, dict):
            msg = e.get("error_user_msg") or e.get("message") or json.dumps(e, ensure_ascii=False)
        else:
            msg = str(e) + " " + str(json.loads(body).get("error_description", ""))
    except Exception:
        msg = body.decode("utf-8", "replace") if isinstance(body, bytes) else str(body)
    return scrub(msg.strip())[:300]


def http(method, url, data=None, headers=None, timeout=120):
    """JSON 요청. 돌려주는 것: (응답 헤더, JSON). 실패하면 PublishError (주소·토큰은 담지 않음)."""
    headers = dict(headers or {})
    body = data
    if isinstance(data, dict):
        body = urllib.parse.urlencode(data).encode()
        headers.setdefault("Content-Type", "application/x-www-form-urlencoded")
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=timeout, context=CTX) as r:
                raw = r.read()
                return r.headers, (json.loads(raw) if raw.strip() else {})
        except urllib.error.HTTPError as e:
            msg = err_text(e.read())
            if e.code >= 500 and attempt < 3:
                time.sleep(15 * (attempt + 1))
                continue
            raise PublishError(f"HTTP {e.code}: {msg}") from None
        except (urllib.error.URLError, ConnectionError, TimeoutError) as e:
            if attempt == 3:
                raise PublishError(f"연결 실패 ({e.__class__.__name__})") from None
            time.sleep(15 * (attempt + 1))


# ---------- GitHub (영상 파일 찾기, 임시 공개 주소) ----------

def gh(*args, token=None, inp=None, check=True):
    exe = shutil.which("gh") or str(Path.home() / ".local/bin/gh")
    e = dict(os.environ)
    if token:
        e["GH_TOKEN"] = token
    r = subprocess.run([exe, *args], capture_output=True, text=True, input=inp, env=e)
    if check and r.returncode:
        raise PublishError(f"gh {args[0]} {args[1] if len(args) > 1 else ''} 실패: {scrub(r.stderr.strip())[:200]}")
    return r


def repo():
    r = os.environ.get("GITHUB_REPOSITORY")
    if r:
        return r
    out = gh("repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner", check=False)
    return out.stdout.strip() or "bjs13678/shorts-planner"


def fetch_video(slug, vid, work):
    """승인한 안의 mp4. 이 컴퓨터의 output/에 없으면 GitHub 영상 보관 파일(14일)에서 받는다."""
    local = ROOT / "output" / slug / f"{vid}.mp4"
    if local.exists():
        return local
    r = repo()
    day = datetime.strptime(slug[:10], "%Y-%m-%d").replace(tzinfo=KST)
    arts = json.loads(gh("api", f"repos/{r}/actions/artifacts?name=videos&per_page=50").stdout)["artifacts"]
    arts.sort(key=lambda a: a["created_at"], reverse=True)   # 다시 만든 영상이 있으면 가장 최근 것
    for a in arts:
        made = datetime.fromisoformat(a["created_at"].replace("Z", "+00:00"))
        if a.get("expired") or not (day - timedelta(days=1) <= made <= day + timedelta(days=6)):
            continue
        run = str(a["workflow_run"]["id"])
        d = work / run
        if not d.exists():
            gh("run", "download", run, "-n", "videos", "-D", str(d), "-R", r, check=False)
        f = d / slug / f"{vid}.mp4"
        if f.exists():
            return f
    raise PublishError("GitHub 영상 보관 파일(14일)에서 이 영상을 찾지 못했어요")


def for_instagram(src, work, slug, vid):
    """인스타 권장 형식으로 소리만 다시 맞춘다 (AAC 128kbps·48kHz, 앞부분 색인). ffmpeg 없으면 그대로."""
    out = work / f"{slug}-{vid}.mp4"
    ff = shutil.which("ffmpeg")
    if not ff:
        shutil.copy(src, out)
        return out
    subprocess.run([ff, "-y", "-loglevel", "error", "-i", str(src), "-c:v", "copy", "-c:a", "aac", "-b:a", "128k",
                    "-ar", "48000", "-movflags", "+faststart", str(out)], check=True)
    return out


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


def public_urls(path):
    """영상을 공개 릴리스에 잠깐 올리고, 인스타가 가져갈 주소들을 돌려준다 (최종 주소, 원래 주소)."""
    r = repo()
    if gh("release", "view", RELEASE, "-R", r, check=False).returncode:
        gh("release", "create", RELEASE, "-R", r, "--prerelease", "--title", "게시용 임시 파일",
           "--notes", "인스타그램이 영상을 가져가도록 잠깐 올려 두는 곳이에요. 올린 뒤 바로 지워요.")
    gh("release", "upload", RELEASE, str(path), "--clobber", "-R", r)
    url = f"https://github.com/{r}/releases/download/{RELEASE}/{path.name}"
    opener = urllib.request.build_opener(_NoRedirect, urllib.request.HTTPSHandler(context=CTX))
    for _ in range(6):   # 올린 직후엔 잠깐 404일 수 있다
        try:
            opener.open(urllib.request.Request(url, method="HEAD"), timeout=30)
            return [url]
        except urllib.error.HTTPError as e:
            if e.code in (301, 302, 303, 307, 308) and e.headers.get("Location"):
                return [e.headers["Location"], url]
            time.sleep(5)
        except (urllib.error.URLError, TimeoutError):
            time.sleep(5)
    return [url]


def drop_public(path):
    gh("release", "delete-asset", RELEASE, path.name, "-y", "-R", repo(), check=False)


# ---------- 인스타그램 ----------

def unified(token):
    """통합 로그인(비즈니스용 Facebook 로그인) 시스템 사용자 토큰인지. 이건 페이스북 토큰이라 EAA로 시작한다."""
    return token.startswith("EAA")


def ig_base(pc, token=""):
    host = "graph.facebook.com" if unified(token) else "graph.instagram.com"
    return f"https://{host}/{pc['ig_api_version']}"


def ig_me(token, pc, aid=None):
    """토큰이 가리키는 인스타 계정: {"user_id", "username"}.
    통합 로그인 토큰은 /me가 시스템 사용자라서, IG_USER_<ID>에 적어 둔 계정 id로 묻는다."""
    H = {"Authorization": f"Bearer {token}"}
    if unified(token):
        uid = env(f"IG_USER_{(aid or '').upper()}")
        if not uid:
            raise PublishError(f"IG_USER_{(aid or '?').upper()}(인스타 계정 id)가 없어요")
        _, me = http("GET", f"{ig_base(pc, token)}/{uid}?fields=id,username", headers=H)
        return {"user_id": me["id"], "username": me.get("username", "")}
    _, me = http("GET", f"{ig_base(pc, token)}/me?fields=user_id,username", headers=H)
    return me


def limit_tags(caption, n=5):
    """인스타는 2025년 12월부터 게시물 하나에 해시태그를 5개까지만 받는다. 앞의 5개만 남긴다."""
    seen = 0

    def keep(m):
        nonlocal seen
        seen += 1
        return m.group(0) if seen <= n else ""
    out = re.sub(r"#[^\s#]+", keep, caption)
    return re.sub(r"[ \t]+\n", "\n", re.sub(r"[ \t]{2,}", " ", out)).strip()


def ig_publish(aid, path, caption, pc):
    token = env(f"IG_TOKEN_{aid.upper()}")
    H = {"Authorization": f"Bearer {token}"}
    base = ig_base(pc, token)
    me = ig_me(token, pc, aid)
    uid = me.get("user_id") or me["id"]
    fields = {"media_type": "REELS", "caption": limit_tags(caption)[:2200], "share_to_feed": "true"}
    if pc["ai_label"]:
        fields["is_ai_generated"] = "true"
    errors, cid = [], None
    try:
        # 최종 주소(리디렉트를 푼 것)로 먼저, 안 되면 github.com 주소로 한 번 더
        for url in public_urls(path):
            try:
                _, c = http("POST", f"{base}/{uid}/media", data={**fields, "video_url": url}, headers=H)
            except PublishError as e:
                errors.append(str(e))
                continue
            status, detail = "", ""
            for _ in range(40):   # 최대 10분: 인스타가 영상을 가져가 처리할 때까지
                time.sleep(15)
                _, st = http("GET", f"{base}/{c['id']}?fields=status_code,status", headers=H)
                status, detail = st.get("status_code", ""), str(st.get("status", ""))
                if status in ("FINISHED", "ERROR", "EXPIRED"):
                    break
            if status == "FINISHED":
                cid = c["id"]
                break
            errors.append(f"{status or '10분 넘게 처리 중'} {scrub(detail)[:150]}".strip())
        if not cid:
            raise PublishError("인스타가 영상을 받지 못했어요: " + " / ".join(errors))
        _, p = http("POST", f"{base}/{uid}/media_publish", data={"creation_id": cid}, headers=H)
    finally:
        drop_public(path)
    mid = p["id"]
    try:
        _, info = http("GET", f"{base}/{mid}?fields=permalink", headers=H)
        link = info.get("permalink", "")
    except PublishError:
        link = ""
    return {"id": mid, "url": link or f"https://www.instagram.com/{me.get('username', '')}/", "who": me.get("username", "")}


def refresh_ig(force=False):
    """Instagram 로그인 토큰은 60일이면 끝난다. 7일마다 연장하고, 새 값이 나오면 GitHub 비밀값에 다시 넣는다.
    통합 로그인 시스템 사용자 토큰(EAA…)은 만료가 없어 건너뛴다."""
    c, state = cfg(), load(STATE)
    pc = pub_cfg(c)
    today = datetime.now(KST).date()
    done = state.setdefault("ig_refreshed", {})
    warns = []
    for a in c.get("accounts", []):
        aid = a["id"]
        token = env(f"IG_TOKEN_{aid.upper()}")
        if not token or unified(token):
            continue
        last = done.get(aid)
        if not force and last and (today - datetime.strptime(last, "%Y-%m-%d").date()).days < 7:
            continue
        try:
            q = urllib.parse.urlencode({"grant_type": "ig_refresh_token", "access_token": token})
            _, t = http("GET", f"https://graph.instagram.com/refresh_access_token?{q}")
        except PublishError as e:
            print(f"{aid} 인스타 토큰 연장 실패: {e}")
            if "190" in str(e) or "expired" in str(e).lower() or "Session has" in str(e):
                warns.append(f"⚠️ [{a['name']}] 인스타 토큰이 끝났어요. 새로 만들어 IG_TOKEN_{aid.upper()}에 넣어 주세요.")
            else:
                done[aid] = today.isoformat()   # 만든 지 하루가 안 된 토큰 등: 매시간 다시 묻지 않고 7일 뒤에
            continue
        new = t.get("access_token", "")
        expires = today + timedelta(seconds=int(t.get("expires_in", 0)))
        state.setdefault("ig_expires", {})[aid] = expires.isoformat()
        done[aid] = today.isoformat()
        if new and new != token:
            pat = env("GH_SECRETS_TOKEN")
            if pat and gh("secret", "set", f"IG_TOKEN_{aid.upper()}", "-R", repo(), token=pat, inp=new, check=False).returncode == 0:
                print(f"{aid} 인스타 토큰 연장, 새 값 저장 (만료 {expires})")
            else:
                warns.append(f"⚠️ [{a['name']}] 인스타 토큰을 연장했지만 새 값을 GitHub에 저장하지 못했어요. "
                             "지금 토큰은 처음 만든 날부터 60일 뒤에 끝나요. GH_SECRETS_TOKEN을 넣어 두면 알아서 연장돼요.")
        else:
            print(f"{aid} 인스타 토큰 연장 (만료 {expires})")
    save(STATE, state)
    return warns


# ---------- 유튜브 ----------

def yt_access(aid):
    _, t = http("POST", "https://oauth2.googleapis.com/token", data={
        "client_id": env("YT_CLIENT_ID"), "client_secret": env("YT_CLIENT_SECRET"),
        "refresh_token": env(f"YT_REFRESH_TOKEN_{aid.upper()}"), "grant_type": "refresh_token"})
    return t["access_token"]


def yt_clean(s):
    return re.sub(r"[<>]", "", s or "").strip()


def yt_publish(acc, path, title, desc, pc):
    tok = yt_access(acc["id"])
    meta = {
        "snippet": {"title": yt_clean(title)[:100], "description": yt_clean(desc)[:4900],
                    "categoryId": str(acc.get("yt_category", 22)), "defaultLanguage": "ko", "defaultAudioLanguage": "ko"},
        "status": {"privacyStatus": "public", "selfDeclaredMadeForKids": False,
                   "containsSyntheticMedia": bool(pc["ai_label"])},
    }
    size = path.stat().st_size
    hdrs, _ = http("POST", "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
                   data=json.dumps(meta, ensure_ascii=False).encode(),
                   headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json; charset=UTF-8",
                            "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": str(size)})
    loc = hdrs.get("Location")
    if not loc:
        raise PublishError("유튜브 업로드 주소를 받지 못했어요")
    _, v = http("PUT", loc, data=path.read_bytes(), headers={"Content-Type": "video/mp4"}, timeout=900)
    return {"id": v["id"], "url": f"https://youtube.com/shorts/{v['id']}"}


def keep_timeline(slug, vid, src):
    """렌더 기록(manifest.json)의 장면 시각표를 성과 분석용으로 남긴다. 실패해도 게시는 계속."""
    try:
        m = json.loads((src.parent / "manifest.json").read_text(encoding="utf-8"))
        v = next((x for x in m.get("variants", []) if x.get("id") == vid), None)
        if v:
            import analytics
            analytics.save_timeline(slug, v)
    except Exception as e:  # noqa: BLE001
        print(f"장면 시각표 저장 건너뜀: {e}", file=sys.stderr)


def with_credits(text, src, limit):
    """영상에 넣은 실제 자료의 출처(manifest credits)를 게시 글 끝에 붙인다. 글자 수 제한을 넘으면 링크를 빼고 줄인다."""
    try:
        cr = json.loads((src.parent / "manifest.json").read_text(encoding="utf-8")).get("credits") or []
    except Exception:  # noqa: BLE001
        cr = []
    if not cr or not text:
        return text
    lines = [f"· {c['credit']}" + (f" {c['page']}" if c.get("page") else "") for c in cr]
    tail = "\n\n자료 출처\n" + "\n".join(lines)
    if len(text) + len(tail) > limit:
        tail = "\n\n자료 출처\n" + "\n".join(f"· {c['credit']}" for c in cr)
    return text + tail if len(text) + len(tail) <= limit else text


# ---------- 알림 ----------

def notify(lines):
    """사람이 손봐야 하는 일(토큰 만료 등)을 모아 둔다. 바로 보내지 않고 하루 한 번 보내는 소식의 '클로드에 맡길 일'에 넣는다."""
    if not lines:
        return
    print("\n\n".join(lines))
    f = ROOT / "data" / "report_state.json"
    st = load(f)
    st["alerts"] = st.get("alerts", []) + [x for x in lines if x not in st.get("alerts", [])]
    save(f, st)


VOICE_NOTE = "영상이 원래 목소리 대신 무료 목소리로 올라간 까닭 확인하기 (ElevenLabs 이번 달 이용량이 바닥났을 수 있어요)"


def voice_note(vid, src):
    """원래 목소리로 녹음하지 못해 무료 목소리로 올린 영상이면 그날 소식에 알린다 (일주일에 한 번만). 실패해도 게시는 계속."""
    try:
        m = json.loads((src.parent / "manifest.json").read_text(encoding="utf-8"))
        v = next((x for x in m.get("variants", []) if x.get("id") == vid), {})
        if "기본 목소리" not in v.get("name", ""):
            return
        f, today = ROOT / "data" / "report_state.json", datetime.now(KST).date()
        last = load(f).get("voice_note")
        if last and (today - datetime.strptime(last, "%Y-%m-%d").date()).days < 7:
            return
        notify([VOICE_NOTE])
        save(f, {**load(f), "voice_note": str(today)})
    except Exception as e:  # noqa: BLE001
        print(f"목소리 알림 건너뜀: {e}", file=sys.stderr)


# ---------- 본체 ----------

def texts(slug):
    """기획안 '## 캡션' 칸의 문구. 없으면 영상 스펙의 주제로 대신하고, 그것도 없으면 빈 값 (그 플랫폼은 실패 처리)."""
    t = post_texts(ROOT / "briefs" / f"{slug}.md")
    spec = ROOT / "briefs" / f"{slug}.video.json"
    topic = json.loads(spec.read_text(encoding="utf-8")).get("topic", "") if spec.exists() else ""
    return t.get("ig") or topic, t.get("yt_title") or topic, t.get("yt_desc", "")


def run(force=None):
    c = cfg()
    pc = pub_cfg(c)
    if not pc["enabled"] and not force:
        print("게시가 꺼져 있어요 (config publish.enabled).")
        return
    approvals, posts = load(APPROVALS), load(POSTS)
    now = datetime.now(KST)
    msgs = []   # 로그용. 텔레그램에는 하루 한 번 daily_report.py가 posts.json을 보고 모아서 알린다
    if not force:
        notify(refresh_ig())
        msgs += auto_approve(approvals, now, c, pc)
    elif force not in approvals and is_auto(force, c):   # 사람이 직접 '지금 올리기'를 부른 것
        ok, why = auto_check(force, c)
        if ok:
            v0 = (acc_of(force, c).get("variants") or ["A"])[0]
            approvals[force] = {"status": "approved", "variant": str(v0), "at": now.strftime("%Y-%m-%d %H:%M"), "by": "auto"}
            save(APPROVALS, approvals)
        else:
            print(f"{force}: 자동 검사에 걸려 올리지 않아요: " + " / ".join(why))
    work = Path(tempfile.mkdtemp(prefix="publish-"))
    try:
        for slug, ap in sorted(approvals.items()):
            if force and slug != force:
                continue
            if ap.get("status") != "approved" or not ap.get("variant"):
                continue
            acc = acc_of(slug, c)
            if not acc:
                continue   # 계정을 나누기 전 기획
            rec = posts.get(slug, {})
            plats = [p for p in ready(acc["id"], pc)
                     if p not in rec and rec.get("fail", {}).get(p, 0) < MAX_TRIES and not rec.get("skipped")]
            if not plats:
                continue
            tag = f"[{acc['name']}] {slug}"
            approved_at = datetime.strptime(ap["at"], "%Y-%m-%d %H:%M").replace(tzinfo=KST)
            if not force:
                if (now.date() - datetime.strptime(slug[:10], "%Y-%m-%d").date()).days > pc["max_age_days"]:
                    posts[slug] = {**rec, "account": acc["id"], "skipped": f"{pc['max_age_days']}일 넘게 지나 자동으로 안 올림"}
                    save(POSTS, posts)
                    msgs.append(f"⏭ {tag}: 기획한 지 {pc['max_age_days']}일이 넘어 자동으로 올리지 않았어요. 올리려면 손으로 올려 주세요.")
                    continue
                if now < due_at(slug, approved_at, acc, pc):
                    continue
            vid = rec.get("variant") if any(p in rec for p in ("ig", "yt")) else ap["variant"]
            rec.update({"account": acc["id"], "variant": vid})
            posts[slug] = rec
            ig_cap, yt_title, yt_desc = texts(slug)
            done, failed = [], []
            try:
                src = fetch_video(slug, vid, work)
            except PublishError as e:
                src, why = None, str(e)
            if src is None and ap.get("by") == "auto" and not force \
                    and now < planned_at(slug, acc, pc) + timedelta(hours=AUTO_LATE_HOURS):
                print(f"{tag}: 영상이 아직 준비 중이라 다음 확인 때 다시 봐요 ({why})")
                continue   # 실패로 세지 않는다
            if src is not None:
                keep_timeline(slug, vid, src)
            for p in plats:
                try:
                    if src is None:
                        raise PublishError(why)
                    if not (ig_cap if p == "ig" else yt_title):
                        raise PublishError(f"briefs/{slug}.md에서 {NAMES[p]} 문구를 찾지 못했어요")
                    if p == "ig":
                        res = ig_publish(acc["id"], for_instagram(src, work, slug, vid), with_credits(ig_cap, src, 2150), pc)
                    else:
                        res = yt_publish(acc, src, yt_title, with_credits(yt_desc, src, 4800) or with_credits(" ", src, 4800).strip(), pc)
                    rec[p] = {**res, "at": datetime.now(KST).strftime("%Y-%m-%d %H:%M")}
                    rec.get("error", {}).pop(p, None)
                    done.append(f"{NAMES[p]}: {res['url']}")
                except Exception as e:  # 한 플랫폼이 실패해도 다른 플랫폼·다른 계정은 계속
                    n = rec.setdefault("fail", {}).get(p, 0) + 1
                    rec["fail"][p] = n
                    rec.setdefault("error", {})[p] = scrub(str(e))[:300]
                    more = "다음 확인 때 다시 해 볼게요." if n < MAX_TRIES else "더는 시도하지 않을게요."
                    failed.append(f"{NAMES[p]} 실패 ({n}/{MAX_TRIES}번째): {scrub(str(e))[:200]}\n{more}")
                save(POSTS, posts)
            if done:
                voice_note(vid, src)
                msgs.append(f"🚀 {tag} · {vid}안을 올렸어요\n" + "\n".join(done))
            if failed:
                msgs.append(f"⚠️ {tag} · {vid}안\n" + "\n".join(failed))
        if force and force not in approvals:
            print(f"{force}: 올리기로 정해진 기록이 없어요.")
    finally:
        shutil.rmtree(work, ignore_errors=True)
        if msgs:
            print("\n\n".join(msgs))


def selftest(slug, vid):
    """토큰 없이 GitHub 쪽만 시험: 보관 파일에서 영상 찾기 → 공개 주소에 올리기 → 로그인 없이 받아지는지 → 지우기."""
    work = Path(tempfile.mkdtemp(prefix="publish-test-"))
    try:
        src = fetch_video(slug, vid, work)
        print(f"영상 찾음: {src.relative_to(work) if work in src.parents else src} ({src.stat().st_size:,} bytes)")
        path = for_instagram(src, work, slug, vid)
        urls = public_urls(path)
        print(f"공개 주소 {len(urls)}개 (리디렉트 {'있음' if len(urls) > 1 else '없음'})")
        for u in urls:
            req = urllib.request.Request(u, headers={"Range": "bytes=0-31", "User-Agent": "facebookexternalhit/1.1"})
            with urllib.request.urlopen(req, timeout=30, context=CTX) as r:
                head = r.read(32)
            print(f"- {u.split('?')[0][:70]}… → {'mp4 맞음' if b'ftyp' in head else '이상함'}")
    finally:
        drop_public(Path(f"{slug}-{vid}.mp4"))
        shutil.rmtree(work, ignore_errors=True)
    print("임시 공개 파일 지움")


def check(live=False):
    c = cfg()
    pc = pub_cfg(c)
    print(f"게시 {'켜짐' if pc['enabled'] else '꺼짐'} · 기본 시각 {pc['post_time']} · AI 표시 {'켬' if pc['ai_label'] else '끔'}")
    for a in c.get("accounts", []):
        aid = a["id"]
        r = ready(aid, pc)
        line = " · ".join(f"{NAMES[p]} {'연결됨' if p in r else '아직'}" for p in pc["platforms"])
        when = " / ".join(f"{d.get('label', d['niche'])} {d.get('post_time') or pc['post_time']}" for d in a.get("daily", [])) \
            or (a.get('post_time') or pc['post_time'])
        print(f"- {a['name']} ({aid}): {line} · {when}")
        if not live:
            continue
        if "ig" in r:
            try:
                me = ig_me(env(f"IG_TOKEN_{aid.upper()}"), pc, aid)
                print(f"    인스타 → @{me.get('username', '?')}")
            except (PublishError, KeyError) as e:
                print(f"    인스타 확인 실패: {scrub(str(e))[:200]}")
        if "yt" in r:
            try:
                _, ch = http("GET", "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
                             headers={"Authorization": f"Bearer {yt_access(aid)}"})
                names = [f"'{x['snippet']['title']}' {x['snippet'].get('customUrl', '')}".strip()
                         for x in ch.get("items", [])]
                print(f"    유튜브 → {', '.join(names) or '채널 없음'}")
            except (PublishError, KeyError) as e:
                print(f"    유튜브 확인 실패: {scrub(str(e))[:200]}")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "due":
        run()
    elif cmd == "now" and len(sys.argv) > 2:
        run(force=sys.argv[2])
    elif cmd == "precheck" and len(sys.argv) > 2:
        good, why = auto_check(sys.argv[2])
        print("통과: 승인 없이 올라가요" if good else "걸림 (고치지 않으면 올라가지 않아요):\n- " + "\n- ".join(why))
        sys.exit(0 if good else 1)
    elif cmd == "check":
        check(live="--live" in sys.argv)
    elif cmd == "selftest" and len(sys.argv) > 3:
        selftest(sys.argv[2], sys.argv[3])
    elif cmd == "next":
        w = next_wake()
        print("" if w is None else w)
    elif cmd == "refresh-ig":
        notify(refresh_ig(force=True))
    else:
        sys.exit(__doc__)
