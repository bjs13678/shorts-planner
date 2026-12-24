"""하루 한 번, 쇼츠 비서(텔레그램)로 딱 세 가지만 보낸다: 올린 영상 · 배운 점 · 클로드에 맡길 일.

    python scripts/daily_report.py due            # 오늘 영상이 모두 올라갔으면(또는 21:10이 지났으면) 한 번만 보냄 (telegram-poll.yml이 부름)
    python scripts/daily_report.py show [날짜]    # 보내지 않고 내용만 보기

- 올린 영상: data/posts.json. 못 올린 영상은 이유를 같이 적는다 (자동 검사에 걸림, 게시 실패, 영상·기획안 없음).
- 배운 점: data/learned.md의 오늘 줄 (기획 비서가 쉬운 말로 최대 3줄). 없으면 data/lessons.md에서 처음 보는 교훈.
- 클로드에 맡길 일: data/dev_requests.md에서 아직 안 한 것([완료]·[작업 중]이 안 붙은 줄) + 사람이 손봐야 하는 문제(토큰 만료 등).
보낸 날짜와 이미 알린 교훈은 data/report_state.json에 남긴다. 토큰은 출력하지 않는다.
"""
import hashlib
import html
import json
import re
import sys
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import publish  # noqa: E402
from telegram_bot import KST, ROOT, Bot, env  # noqa: E402

STATE = ROOT / "data" / "report_state.json"
LESSONS, LEARNED, DEV = (ROOT / "data" / n for n in ("lessons.md", "learned.md", "dev_requests.md"))
LAST_CALL = (21, 10)   # 이때까지 안 끝난 영상이 있어도 보낸다 (18:00 편은 21:00까지 기다렸다 올린다)
LIMIT = 4000           # 텔레그램 한 메시지 4096자 제한보다 조금 작게


def slots(day, c):
    """그날 올릴 영상 [(slug, 이름, 계정)]. 다시 만든 기획(-2, -3)이 있으면 마지막 것."""
    out = []
    for a in c.get("accounts", []):
        for d in a.get("daily") or [{}]:
            base = f"{day}-{a['id']}{d.get('slug_suffix', '')}"
            out.append((publish.newest(base), a["name"] + (f" · {d['label']}" if d.get("label") else ""), a))
    return out


def held(why):
    return "자동 검사에 걸려 올리지 않았어요: " + " / ".join(why)[:300] if why else ""


def status(slug, acc, c, pc, approvals, posts, now):
    """(상태, 설명). 상태: posted 올림 / wait 아직 / no 안 올림"""
    rec, ap = posts.get(slug, {}), approvals.get(slug, {})
    plats = publish.ready(acc["id"], pc) or pc["platforms"]
    done = [p for p in ("ig", "yt") if p in rec]
    left = [p for p in plats if p not in rec and rec.get("fail", {}).get(p, 0) < publish.MAX_TRIES]
    bad = [f"{publish.NAMES[p]} 실패: {rec.get('error', {}).get(p, '')[:120]}" for p in plats
           if p not in rec and rec.get("fail", {}).get(p, 0) >= publish.MAX_TRIES]
    if done:
        return ("wait" if left else "posted"), " / ".join(bad)
    if not (ROOT / "briefs" / f"{slug}.video.json").exists():
        return "wait", "기획안이 만들어지지 않았어요"
    st = ap.get("status")
    if st in ("rejected", "cancelled"):
        return "no", "올리지 않기로 고르신 영상이에요"
    if st == "expired":
        return "no", held(ap.get("why")) or "영상이 너무 늦게 만들어져 올리지 않았어요"
    if rec.get("skipped"):
        return "no", rec["skipped"]
    if bad and not left:
        return "no", " / ".join(bad)
    if st != "approved" and publish.is_auto(slug, c):
        ok, why = publish.auto_check(slug, c)
        if not ok:
            return "no", held(why)
    return "wait", "영상이 아직 준비되지 않았어요"


def topic_of(slug):
    try:
        return json.loads((ROOT / "briefs" / f"{slug}.video.json").read_text(encoding="utf-8")).get("topic", "") or slug
    except (OSError, json.JSONDecodeError):
        return ""


def lines_of(path, pat):
    text = path.read_text(encoding="utf-8") if path.exists() else ""
    return [ln.strip() for ln in text.splitlines() if re.match(pat, ln.strip())]


def cut(text, n):
    """n자 안으로 줄인다. 되도록 낱말 사이에서 끊는다."""
    text = re.sub(r"[`*]", "", text).strip()
    return text if len(text) <= n else text[:n].rsplit(" ", 1)[0].rstrip(" ,(·") + "…"


def lesson_parts(ln):
    """교훈 한 줄 → (계정, 교훈 본문). 근거와 [가설]·[규칙] 표시는 뺀다."""
    m = re.match(r"- \[(?:가설|규칙)\]\s*(\([^)]*\))?\s*(.*)", ln)
    return (m.group(1) or "", re.split(r"\s+—\s+근거", m.group(2))[0].strip()) if m else ("", "")


def key(text):
    return hashlib.sha1(re.sub(r"\W", "", text).encode()).hexdigest()[:12]


def learned(day, state):
    today = [re.sub(rf"^- {day}\s*", "", ln) for ln in lines_of(LEARNED, rf"- {day} ")]
    if today:
        return [cut(x, 200) for x in today[:3]]
    seen = set(state.get("lessons", []))
    new = [(who, body) for who, body in map(lesson_parts, lines_of(LESSONS, r"- \[(가설|규칙)\]")) if key(body) not in seen]
    return [cut(f"{who} {body}".strip(), 160) for who, body in new[:3]]


def request_of(ln):
    """개발 요청 한 줄에서 '요청' 부분만 (날짜·기획 이름과, 괄호 밖 ' — ' 뒤의 근거는 뺀다)."""
    text = re.sub(r"^- 20\d\d-\d\d-\d\d\s+\S+?:\s*", "", ln)
    depth = 0
    for i, ch in enumerate(text):
        depth += (ch == "(") - (ch == ")")
        if depth <= 0 and text.startswith(" — ", i):
            return text[:i]
    return text


def todo(state):
    out = [cut(request_of(ln), 220) for ln in lines_of(DEV, r"- 20\d\d-")]
    return out + [cut(x, 220) for x in state.get("alerts", [])]


def build(day, now):
    """(보낼 글(HTML), 아직 기다리는 영상 수)"""
    c = publish.cfg()
    pc = publish.pub_cfg(c)
    approvals, posts, state = publish.load(publish.APPROVALS), publish.load(publish.POSTS), publish.load(STATE)
    e = lambda s: html.escape(s, quote=False)  # noqa: E731
    up, no, wait = [], [], 0
    for slug, name, acc in slots(day, c):
        st, why = status(slug, acc, c, pc, approvals, posts, now)
        wait += st == "wait"
        rec, topic = posts.get(slug, {}), topic_of(slug)
        links = " · ".join(f'<a href="{html.escape(rec[p]["url"])}">{publish.NAMES[p]}</a>' for p in ("ig", "yt") if rec.get(p, {}).get("url"))
        if links:
            up.append(f"• <b>{e(name)}</b> {e(topic)}\n   {links}" + (f"\n   ⚠️ {e(why)}" if why else ""))
        else:
            no.append(f"• <b>{e(name)}</b> {e(topic)}\n   {e(why)}")
    d = datetime.strptime(day, "%Y-%m-%d")
    parts = [f"<b>{d.month}월 {d.day}일 쇼츠 소식</b>",
             f"<b>1. 올린 영상 {len(up)}개</b>\n" + ("\n".join(up) or "오늘은 올린 영상이 없어요.")]
    if no:
        parts.append(f"<b>못 올린 영상 {len(no)}개</b>\n" + "\n".join(no))
    ls = learned(day, state)
    parts.append("<b>2. 배운 점</b>\n" + ("\n".join(f"• {e(x)}" for x in ls) or "오늘은 새로 배운 점이 없어요."))
    td = todo(state)
    head = "<b>3. 클로드에 맡길 일</b>\n"
    if td:   # 회색 칸을 누르면 통째로 복사돼 클로드에 그대로 붙여 넣을 수 있다
        used = len("\n\n".join(parts)) + len(head) + 200
        body = "쇼츠 비서 개선 요청 (자세한 근거는 data/dev_requests.md)"
        for i, x in enumerate(td, 1):
            ln = f"\n{i}. {x}"
            if used + len(e(body + ln)) > LIMIT:
                body += f"\n(그 밖에 {len(td) - i + 1}개 더)"
                break
            body += ln
        parts.append(head + "아래 칸을 눌러 복사한 뒤 클로드에 붙여 넣어 주세요.\n" + f"<pre>{e(body)}</pre>")
    else:
        parts.append(head + "오늘은 없어요.")
    return "\n\n".join(parts), wait


def last_time(day, c, pc):
    """그날 마지막 게시 시각"""
    return max([publish.planned_at(s, a, pc) for s, _, a in slots(day, c)], default=datetime.strptime(day, "%Y-%m-%d").replace(hour=18, tzinfo=KST))


def next_wake(now):
    """오늘 소식을 아직 안 보냈으면 다시 볼 때까지 남은 초. 보냈으면 None."""
    day = f"{now:%Y-%m-%d}"
    if day in publish.load(STATE).get("sent", {}) or not 6 <= now.hour < 23:
        return None
    c = publish.cfg()
    t = last_time(day, c, publish.pub_cfg(c)) + timedelta(minutes=10)
    return (t - now).total_seconds() if t > now else 600


def due(now=None):
    now = now or datetime.now(KST)
    day = f"{now:%Y-%m-%d}"
    state, c = publish.load(STATE), publish.cfg()
    if day in state.get("sent", {}):
        print("오늘 소식은 이미 보냈어요")
        return
    if now < last_time(day, c, publish.pub_cfg(c)):
        print("아직 오늘 영상을 다 올리기 전이에요")
        return
    text, wait = build(day, now)
    if wait and (now.hour, now.minute) < LAST_CALL:
        print(f"아직 준비 중인 영상이 {wait}개 있어 조금 더 기다려요")
        return
    bot, msg = Bot(), {"chat_id": env("TELEGRAM_CHAT_ID"), "disable_web_page_preview": "true"}
    try:
        bot.call("sendMessage", {**msg, "text": text, "parse_mode": "HTML"})
    except RuntimeError as err:   # 꾸밈 표시가 거절되면 글자만이라도 보낸다
        print(f"꾸민 글 보내기 실패, 글자만 보냄: {err}", file=sys.stderr)
        plain = re.sub(r'<a href="([^"]+)">([^<]+)</a>', r"\2 \1", text)
        bot.call("sendMessage", {**msg, "text": html.unescape(re.sub(r"</?(?:b|pre)>", "", plain))})
    state["sent"] = dict(sorted({**state.get("sent", {}), day: f"{now:%H:%M}"}.items())[-14:])
    state["lessons"] = sorted({key(lesson_parts(x)[1]) for x in lines_of(LESSONS, r"- \[(가설|규칙)\]")})
    state["alerts"] = []
    publish.save(STATE, state)
    print(f"{day} 소식을 보냈어요")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "due":
        due()
    elif cmd == "show":
        now = datetime.now(KST)
        text, wait = build(sys.argv[2] if len(sys.argv) > 2 else f"{now:%Y-%m-%d}", now)
        print(f"{text}\n\n--- {len(text)}자 · 아직 기다리는 영상 {wait}개")
    else:
        sys.exit(__doc__)
