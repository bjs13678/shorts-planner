"""텔레그램으로 예시안을 보내고, 승인·피드백을 받아 기록한다.

    python scripts/telegram_bot.py chat-id                 # 봇에게 /start 보낸 내 채팅 ID 찾기
    python scripts/telegram_bot.py send output/<slug>      # 예시안 영상 + 승인 버튼 보내기
    python scripts/telegram_bot.py poll                    # 버튼·답장 읽어서 data/에 기록 (승인하면 꾸러미도 보냄, 게시는 publish.py)
                                                           # 채널 글을 전달하거나 링크를 보내면 리서치 자료로 저장 (data/sources/)
    python scripts/telegram_bot.py listen [분]             # 계속 들으며 버튼·글에 바로 답하고 바로 기록 (telegram-listen.yml)
    python scripts/telegram_bot.py waiting                 # 오늘 아직 승인·별로·멈춤이 정해지지 않은 영상
    python scripts/telegram_bot.py kit <slug> <안> [--video 파일] [--brief 기획안.md]   # 올리기 꾸러미만 따로 보내기

토큰과 채팅 ID는 환경변수 TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID (없으면 .env)에서 읽는다.
토큰은 출력하지 않는다.
"""
import html
import json
import mimetypes
import re
import os
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KST = timezone(timedelta(hours=9))
APPROVALS = ROOT / "data" / "approvals.json"
FEEDBACK = ROOT / "data" / "feedback.md"
SOURCES = ROOT / "data" / "sources"   # 리서치 자료 (scripts/research_sources.py가 읽는다)
INBOX = SOURCES / "inbox.json"
TG_CHANNELS = SOURCES / "telegram_channels.json"
IG_ACCOUNTS = SOURCES / "instagram_accounts.json"
IG_NOT_USER = {"p", "reel", "reels", "tv", "stories", "explore", "accounts", "direct", "share"}
NICHE_WORDS = {"market": ["경제", "주식", "증시", "투자", "금융"], "politics": ["정치", "시사", "뉴스"],
               "ai": ["ai", "인공지능"], "tech": ["테크", "it", "폰", "기기"], "sports": ["스포츠", "야구", "축구", "농구"]}


def _jload(p, default):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def _jsave(p, data):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def classify(msg):
    """채팅 메시지 하나를 어떻게 다룰지 정한다. 반환: (종류, 내용)
    - ("material", {...}): 리서치 자료. 채널 글을 전달했거나, 답장이 아닌 메시지에 링크가 있을 때.
      공개 채널 글이면 channel(아이디)이 붙어 그 채널을 매일 아침 읽는 목록에 넣는다.
    - ("ig", [아이디...]): 인스타 프로필 주소나 @아이디만 보냈을 때 → 릴스 비교 계정에 넣는다.
    - ("feedback", 글): 그 밖의 글 (지금까지처럼 의견으로 기록)."""
    text = (msg.get("text") or msg.get("caption") or "").strip()
    fo = msg.get("forward_origin") or {}
    chat = fo.get("chat") or msg.get("forward_from_chat") or {}
    if fo or chat or msg.get("forward_date"):
        item = {"kind": "forward", "text": text[:4000]}
        if chat.get("type") == "channel" or fo.get("type") == "channel":
            u = chat.get("username") or ""
            mid = fo.get("message_id") or msg.get("forward_from_message_id")
            item.update({"from": chat.get("title", ""), "channel": u.lower(), "link": f"https://t.me/{u}/{mid}" if u and mid else ""})
        else:
            item["from"] = "전달받은 글"   # 개인이 보낸 글은 보낸 사람 이름을 남기지 않는다
        return ("material", item) if text else ("skip", None)
    if not text or text.startswith("/"):
        return ("skip", None)
    users = [u for u in re.findall(r"instagram\.com/([A-Za-z0-9._]{1,30})", text) if u.lower() not in IG_NOT_USER]
    bare = re.fullmatch(r"(@[A-Za-z0-9._]{1,30}[\s,]*)+(\s+\S.*)?", text)
    if bare:
        users += re.findall(r"@([A-Za-z0-9._]{1,30})", text.split()[0] if len(text.split()) == 1 else text)
    if users and len(re.sub(r"https?://\S+|@[A-Za-z0-9._]+", "", text).strip()) <= 30:
        return ("ig", {"users": sorted({u.lower().rstrip(".") for u in users}), "note": text})
    if re.search(r"https?://", text) and not msg.get("reply_to_message"):
        links = re.findall(r"https?://\S+", text)
        return ("material", {"kind": "link", "from": "사용자", "link": links[0], "text": text[:4000]})
    return ("feedback", text)


def save_material(items, ig_users, now):
    """자료·채널·인스타 계정을 data/sources/에 기록. 새로 더한 채널·계정 이름을 돌려준다."""
    new_ch, new_ig = [], []
    if items:
        inbox = _jload(INBOX, [])
        inbox += [{"at": now, **x} for x in items]
        _jsave(INBOX, inbox[-300:])
        chans = _jload(TG_CHANNELS, {})
        for x in items:
            u = x.get("channel")
            if u and u not in chans:
                chans[u] = {"title": x.get("from", ""), "added_at": now}
                new_ch.append(x.get("from") or u)
        if new_ch:
            _jsave(TG_CHANNELS, chans)
    if ig_users:
        accs = _jload(IG_ACCOUNTS, {})
        for u, note in ig_users:
            if u not in accs:
                low = note.lower()
                niche = next((n for n, ws in NICHE_WORDS.items() if any(w in low for w in ws)), "")
                accs[u] = {"added_at": now, "niche": niche, "note": note[:100]}
                new_ig.append(u)
        if new_ig:
            _jsave(IG_ACCOUNTS, accs)
    return new_ch, new_ig


def env(name):
    if os.environ.get(name):
        return os.environ[name]
    f = ROOT / ".env"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            if line.startswith(name + "="):
                return line.split("=", 1)[1].strip().strip('"')
    return ""


def ssl_ctx():
    for ca in (os.environ.get("SSL_CERT_FILE"), "/etc/ssl/cert.pem"):
        if ca and Path(ca).exists():
            return ssl.create_default_context(cafile=ca)
    return ssl.create_default_context()


CTX = ssl_ctx()


class Bot:
    def __init__(self):
        raw = env("TELEGRAM_BOT_TOKEN")
        # 붙여넣을 때 흔히 딸려오는 것들을 걷어낸다: 앞뒤 공백·줄바꿈, 'TELEGRAM_BOT_TOKEN=' 접두어, 따옴표, 'bot' 접두어
        token = "".join(raw.split())
        token = re.sub(r"^TELEGRAM_BOT_TOKEN=", "", token).strip("\"'")
        token = re.sub(r"^bot(?=\d)", "", token)
        if not token:
            sys.exit("TELEGRAM_BOT_TOKEN이 없습니다 (.env 또는 환경변수).")
        if not re.fullmatch(r"\d+:[A-Za-z0-9_-]{30,}", token):
            # 값은 보여 주지 않고 모양만 알려 준다
            sys.exit(f"TELEGRAM_BOT_TOKEN 모양이 이상합니다: 길이 {len(token)}, 콜론 {token.count(':')}개, "
                     f"앞부분이 숫자인지 {token.split(':')[0].isdigit()}. BotFather가 준 '숫자:영문' 한 줄만 넣어 주세요.")
        self.token = token

    def call(self, method, fields=None, files=None, timeout=120):
        url = f"https://api.telegram.org/bot{self.token}/{method}"
        if files:
            boundary = uuid.uuid4().hex
            body = b""
            for k, v in (fields or {}).items():
                body += f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
            for k, path in files.items():
                ctype = mimetypes.guess_type(str(path))[0] or "application/octet-stream"
                body += (f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"; filename="{Path(path).name}"'
                         f"\r\nContent-Type: {ctype}\r\n\r\n").encode() + Path(path).read_bytes() + b"\r\n"
            body += f"--{boundary}--\r\n".encode()
            req = urllib.request.Request(url, data=body, headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
        else:
            req = urllib.request.Request(url, data=urllib.parse.urlencode(fields or {}).encode())
        for attempt in range(4):  # 네트워크가 잠깐 끊기면(연결 재설정·시간 초과) 쉬었다가 다시 보낸다
            try:
                with urllib.request.urlopen(req, timeout=timeout, context=CTX) as r:
                    data = json.load(r)
                break
            except urllib.error.HTTPError as e:
                data = json.loads(e.read() or b"{}")
                break
            except (urllib.error.URLError, ConnectionError, TimeoutError) as e:
                if attempt == 3:
                    raise
                print(f"텔레그램 {method} 연결 실패({e.__class__.__name__}), {10 * (attempt + 1)}초 뒤 다시 시도", file=sys.stderr)
                time.sleep(10 * (attempt + 1))
        if not data.get("ok"):
            raise RuntimeError(f"텔레그램 {method} 실패: {data.get('description', '알 수 없는 오류')}")
        return data["result"]


def chat_id(bot):
    ups = bot.call("getUpdates", {"timeout": 0})
    chats = {u["message"]["chat"]["id"]: u["message"]["chat"].get("first_name", "")
             for u in ups if "message" in u}
    if not chats:
        sys.exit("아직 받은 메시지가 없습니다. 텔레그램에서 내 봇을 열고 '시작'을 눌러 주세요.")
    for cid, name in chats.items():
        print(cid, name)


def send(bot, out_dir):
    out_dir = Path(out_dir)
    m = json.loads((out_dir / "manifest.json").read_text(encoding="utf-8"))
    cid = env("TELEGRAM_CHAT_ID")
    slug = m["slug"]
    acc = f"[{m['account_name']}] " if m.get("account_name") else ""
    n = len(m["variants"])
    test = slug.startswith("test-")   # 시험 영상: 승인 버튼 없이 보기만 (게시 안 됨)
    ask = "🧪 시험 영상이에요. 게시되지 않으니 보기만 해 주세요." if test else \
        "아래 영상이 괜찮으면 승인해 주세요." if n == 1 else f"아래 {n}개 중 마음에 드는 안을 골라 주세요."
    auto_ok, when = False, ""
    if not test:   # 승인 없이 올리는 편(경제·시사 미국 주식 07:00)이면 자동 검사 결과를 알린다
        try:
            import publish
            c = publish.cfg()
            if publish.is_auto(slug, c):
                a, pc = publish.acc_of(slug, c), publish.pub_cfg(c)
                when = publish.post_time(slug, a, pc)
                late = datetime.now(KST) > publish.planned_at(slug, a, pc) + timedelta(hours=publish.AUTO_LATE_HOURS)
                ok, why = publish.auto_check(slug, c)
                auto_ok = ok and not late
                if late:
                    ask = f"⏰ {when} 자동 게시 편인데 {publish.AUTO_LATE_HOURS}시간 넘게 늦게 만들어져 자동으로 올리지 않아요.\n괜찮으면 승인해 주세요."
                elif ok:
                    ask = (f"🤖 승인 없이 오늘 {when}에 자동으로 올라가요 (자동 검사 통과: 팩트체크 표·투자 권유 표현·고지 문구).\n"
                           "올리지 않으려면 영상 아래 '🚫 올리지 않기'를 눌러 주세요.")
                else:
                    ask = ("⚠️ 자동 게시 편인데 자동 검사에서 걸려 이번엔 승인이 필요해요.\n- " + "\n- ".join(why) +
                           "\n괜찮으면 승인해 주세요.")
        except Exception as e:  # noqa: BLE001  검사가 실패하면 평소처럼 승인을 받는다
            print(f"자동 게시 검사 실패: {e}", file=sys.stderr)
    used = ""
    if m.get("credits"):
        used = "\n\n🖼 넣은 실제 자료 (게시 글에 출처가 붙어요)\n" + "\n".join(f"· {c['scene']}번 장면: {c['credit']}" for c in m["credits"])[:1500]
    bot.call("sendMessage", {"chat_id": cid, "text": f"🎬 {acc}{slug} 영상\n주제: {m.get('topic', '')}{used}\n\n{ask}",
                             "disable_web_page_preview": "true"})
    mids = {}
    for v in m["variants"]:
        r = bot.call("sendVideo", {"chat_id": cid, "caption": f"{acc}{v['id']}안 · {v['name']} · {v['duration']}초",
                                   "supports_streaming": "true", "width": 1080, "height": 1920,
                                   "duration": int(v["duration"])},
                     {"video": out_dir / v["file"]}, timeout=600)
        mids[v["id"]] = r["message_id"]
    if test:
        print(f"보냄 (시험, 버튼 없음): {slug}")
        return
    if auto_ok:
        v0 = m["variants"][0]["id"]
        keys = [[{"text": "🚫 올리지 않기", "callback_data": f"stop|{slug}|-"}],
                [{"text": "✅ 그대로 올리기", "callback_data": f"ok|{slug}|{v0}|{mids[v0]}"}]]
        bot.call("sendMessage", {"chat_id": cid, "text": f"{acc}{when} 자동 게시 예정이에요. 고칠 점은 이 채팅에 글로 남겨 주시면 다음 기획에 반영해요.",
                                 "reply_markup": json.dumps({"inline_keyboard": keys})})
        print(f"보냄 (자동 게시 {when}): {slug}")
        return
    # 버튼에 영상 메시지 번호를 담아 두면, 승인했을 때 그 영상을 다시 올리지 않고 바로 꾸러미로 복사할 수 있다
    rows = [[{"text": f"✅ {v['id']}안 승인", "callback_data": f"ok|{slug}|{v['id']}|{mids[v['id']]}"}] for v in m["variants"]]
    rows.append([{"text": "🔁 전부 별로 (다시)", "callback_data": f"no|{slug}|-"}])
    bot.call("sendMessage", {"chat_id": cid, "text": f"{acc}어떤 안으로 갈까요? 고칠 점은 이 채팅에 글로 남겨 주시면 다음 기획에 반영해요.",
                             "reply_markup": json.dumps({"inline_keyboard": rows})})
    print(f"보냄: {slug} 예시안 {len(m['variants'])}개")


def post_texts(brief):
    """기획안의 '## 캡션' 칸에서 인스타 캡션, 유튜브 제목·설명을 꺼낸다."""
    brief = Path(brief)
    if not brief.exists():
        return {}
    text = brief.read_text(encoding="utf-8")
    sec = re.search(r"^## 캡션[^\n]*\n(.*?)(?=^## |\Z)", text, re.M | re.S)
    if not sec:
        return {}
    sec = sec.group(1)
    out = {}
    ig = re.search(r"^### 인스타그램[^\n]*\n(.*?)(?=^### |\Z)", sec, re.M | re.S)
    if ig and ig.group(1).strip():
        out["ig"] = ig.group(1).strip()
    yt = re.search(r"^### 유튜브[^\n]*\n(.*?)(?=^### |\Z)", sec, re.M | re.S)
    if yt:
        body = yt.group(1).strip()
        t = re.search(r"^제목\s*[:：]\s*(.+)$", body, re.M)
        if t:
            out["yt_title"] = t.group(1).strip()
            body = body[t.end():].strip()
        body = re.sub(r"^설명\s*[:：]\s*", "", body, count=1, flags=re.M).strip()
        if body:
            out["yt_desc"] = body
    return out


def account_name(slug):
    """slug(예: 2026-12-13-aitech, 2026-12-13-aitech-2)에서 계정 이름을 찾는다. 계정 없는 예전 slug면 빈 문자열."""
    cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
    parts = slug.split("-")
    for a in cfg.get("accounts", []):
        if a["id"] in parts[3:]:
            return a["name"]
    return ""


def auto_post(slug):
    """이 기획을 자동으로 올릴 플랫폼, 언제 올리는지, 전부 자동인지. 게시가 꺼졌거나 연결 전이면 ([], "", False)."""
    try:
        import publish
        c = publish.cfg()
        pc, a = publish.pub_cfg(c), publish.acc_of(slug, c)
        if not a or not pc["enabled"]:
            return [], "", False
        r = publish.ready(a["id"], pc)
        return r, (publish.when_text(slug, a) if r else ""), set(r) >= set(pc["platforms"])
    except Exception as e:  # 게시 설정이 이상해도 꾸러미는 보낸다
        print(f"자동 게시 확인 실패: {e}", file=sys.stderr)
        return [], "", False


def kit(bot, slug, vid, video_msg=None, video_path=None, brief=None):
    """승인한 안의 올리기 꾸러미: 최종 영상 + 인스타·유튜브 문구. 자동 게시가 연결된 계정이면 언제 올리는지 알려 준다."""
    cid = env("TELEGRAM_CHAT_ID")
    acc = account_name(slug)
    auto, when, all_auto = auto_post(slug)
    label = {"ig": "인스타", "yt": "유튜브"}
    if auto:
        line = f"\n{when} {'·'.join(label[p] for p in auto)}에 자동으로 올려요."
        rest = [n for p, n in label.items() if p not in auto]
        if rest:
            line += f" {'·'.join(rest)}는 아직 연결 전이라 손으로 올려 주세요."
    else:
        line = f"\n{acc} 계정에 올려 주세요." if acc else ""
    head = f"📦 {'[' + acc + '] ' if acc else ''}{slug} · {vid}안 올리기 꾸러미" + line
    if video_msg:
        bot.call("copyMessage", {"chat_id": cid, "from_chat_id": cid, "message_id": video_msg, "caption": head})
    elif video_path:
        bot.call("sendVideo", {"chat_id": cid, "caption": head, "supports_streaming": "true",
                               "width": 1080, "height": 1920}, {"video": video_path}, timeout=600)
    else:
        bot.call("sendMessage", {"chat_id": cid, "text": f"{head}\n영상은 위 {vid}안 메시지를 길게 눌러 저장해 주세요."})
    t = post_texts(brief or ROOT / "briefs" / f"{slug}.md")
    pre = lambda label, body: f"{label}\n<pre>{html.escape(body)}</pre>"
    if t.get("ig"):
        bot.call("sendMessage", {"chat_id": cid, "parse_mode": "HTML", "text": pre("📸 <b>인스타 릴스 캡션</b>", t["ig"])})
    if t.get("yt_title") or t.get("yt_desc"):
        parts = []
        if t.get("yt_title"):
            parts.append(pre("▶️ <b>유튜브 쇼츠 제목</b>", t["yt_title"]))
        if t.get("yt_desc"):
            parts.append(pre("<b>유튜브 설명</b>", t["yt_desc"]))
        bot.call("sendMessage", {"chat_id": cid, "parse_mode": "HTML", "text": "\n\n".join(parts)})
    if not t:
        bot.call("sendMessage", {"chat_id": cid, "text": f"기획안(briefs/{slug}.md)에서 캡션을 찾지 못했어요. 문구는 기획안에서 직접 복사해 주세요."})
    if not all_auto:
        bot.call("sendMessage", {"chat_id": cid, "text": "올리는 법: 영상을 길게 눌러 저장 → 인스타·유튜브 앱에서 새 릴스/쇼츠로 올리기 → 위 회색 칸을 눌러 복사해 붙여넣기\n"
                                 "영상 소개 메시지에 '넣은 실제 자료'가 있었다면 그 출처 줄도 글 끝에 같이 붙여 주세요."})
    print(f"꾸러미 보냄: {slug} {vid}안")


def poll(bot, wait=0, before=None):
    """버튼·글을 읽어 기록한다. 처리한 업데이트 수를 돌려준다.
    wait: 새 버튼·글을 최대 몇 초 기다릴지 (0이면 지금 쌓인 것만). before: 받은 게 있을 때 기록 파일을 읽기 전에 부를 함수."""
    cid = str(env("TELEGRAM_CHAT_ID"))
    try:
        ups = bot.call("getUpdates", {"timeout": wait, "allowed_updates": json.dumps(["message", "callback_query"])},
                       timeout=wait + 30)
    except RuntimeError as e:
        if "Conflict" not in str(e):
            raise
        print("다른 작업(실시간 듣기)이 텔레그램을 읽는 중이라 이번엔 건너뛰어요")
        return 0
    if not ups:
        if not wait:
            print("업데이트 0개 처리, 피드백 0개, 자료 0개, 인스타 계정 0개")
        return 0
    if before:
        before()
    approvals = json.loads(APPROVALS.read_text(encoding="utf-8")) if APPROVALS.exists() else {}
    notes, kits, last = [], [], None
    materials, ig_users = [], []
    for u in ups:
        last = u["update_id"]
        now = datetime.now(KST).strftime("%Y-%m-%d %H:%M")
        if "callback_query" in u:
            q = u["callback_query"]
            if str(q["message"]["chat"]["id"]) != cid:
                continue
            kind, slug, vid, *rest = q["data"].split("|")
            before = approvals.get(slug, {})
            if kind == "stop":   # 자동 게시 편 멈추기
                posts = _jload(ROOT / "data" / "posts.json", {})
                if any(p in posts.get(slug, {}) for p in ("ig", "yt")):
                    reply = f"⚠️ {slug}: 이미 올라간 뒤라 멈추지 못했어요. 내리려면 인스타·유튜브 앱에서 직접 지워 주세요."
                else:
                    approvals[slug] = {"status": "cancelled", "at": now, "by": "user"}
                    reply = f"🚫 {slug}: 자동 게시를 멈췄어요. 이 영상은 올리지 않아요."
                try:
                    bot.call("answerCallbackQuery", {"callback_query_id": q["id"], "text": "기록했어요"})
                except RuntimeError:
                    pass
                bot.call("sendMessage", {"chat_id": cid, "text": reply})
                continue
            same = kind == "ok" and before.get("status") == "approved" and before.get("variant") == vid
            if not same:   # 이미 같은 안으로 승인(자동 승인 포함)돼 있으면 기록을 그대로 둔다
                approvals[slug] = {"status": "approved" if kind == "ok" else "rejected",
                                   "variant": vid if kind == "ok" else None, "at": now}
            if kind == "ok" and not (before.get("status") == "approved" and before.get("variant") == vid):
                kits.append((slug, vid, rest[0] if rest else None))
            reply = f"✅ {slug}: {vid}안 승인 기록했어요." if kind == "ok" else f"🔁 {slug}: 전부 별로로 기록했어요. 이유를 글로 남겨 주시면 반영할게요."
            try:
                bot.call("answerCallbackQuery", {"callback_query_id": q["id"], "text": "기록했어요"})
            except RuntimeError:
                pass  # 오래된 버튼은 응답 기한이 지나 실패할 수 있다
            bot.call("sendMessage", {"chat_id": cid, "text": reply})
        elif "message" in u and str(u["message"]["chat"]["id"]) == cid:
            kind, val = classify(u["message"])
            if kind == "material":
                materials.append(val)
            elif kind == "ig":
                ig_users += [(x, val["note"]) for x in val["users"]]
            elif kind == "feedback":
                # 특정 영상 메시지에 답장으로 쓴 의견이면 그 계정 이름([AI·테크] 등)을 붙인다
                ref = u["message"].get("reply_to_message") or {}
                m = re.search(r"\[([^\]]+)\]", ref.get("text") or ref.get("caption") or "")
                notes.append(f"- {now} {'(' + m.group(1) + ') ' if m else ''}{val}")
    for slug, vid, mid in kits:
        try:
            kit(bot, slug, vid, video_msg=mid)
        except Exception as e:  # 꾸러미가 실패해도 승인 기록은 남긴다
            print(f"꾸러미 실패 {slug} {vid}안: {e}", file=sys.stderr)
    if last is not None:
        bot.call("getUpdates", {"offset": last + 1, "timeout": 0})  # 처리한 업데이트 확인 처리
    APPROVALS.parent.mkdir(exist_ok=True)
    APPROVALS.write_text(json.dumps(approvals, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if notes:
        head = "" if FEEDBACK.exists() else "# 텔레그램 피드백\n\n기획 비서가 다음 기획 때 읽고 반영한다.\n\n"
        with FEEDBACK.open("a", encoding="utf-8") as f:
            f.write(head + "\n".join(notes) + "\n")
        bot.call("sendMessage", {"chat_id": cid, "text": f"📝 피드백 {len(notes)}개를 기록했어요. 다음 기획부터 반영할게요."})
    if materials or ig_users:
        new_ch, new_ig = save_material(materials, ig_users, datetime.now(KST).strftime("%Y-%m-%d %H:%M"))
        lines = []
        if materials:
            lines.append(f"📥 리서치 자료 {len(materials)}개를 저장했어요. 다음 아침 기획 때 읽어요.")
        if new_ch:
            lines.append("📡 이제 매일 아침 이 채널의 새 글도 읽어요: " + ", ".join(new_ch))
        if any(x.get("kind") == "forward" and not x.get("channel") for x in materials):
            lines.append("(비공개 채널·개인 글은 보내 주신 글만 저장했고, 채널을 매일 읽지는 못해요)")
        if any("instagram.com/reel" in x.get("link", "") for x in materials):
            lines.append("(릴스 주소만으로는 어느 계정인지 알 수 없어요. 그 계정을 비교 목록에 넣으려면 프로필 주소나 @아이디를 보내 주세요)")
        if new_ig:
            lines.append("📸 인스타 릴스 비교 계정에 넣었어요: " + ", ".join("@" + x for x in new_ig))
        elif ig_users:
            lines.append("📸 이미 비교 중인 인스타 계정이에요.")
        bot.call("sendMessage", {"chat_id": cid, "text": "\n".join(lines)})
    print(f"{datetime.now(KST):%H:%M:%S} 업데이트 {len(ups)}개 처리, 피드백 {len(notes)}개, 자료 {len(materials)}개, 인스타 계정 {len(ig_users)}개",
          flush=True)
    return len(ups)


DECIDED = {"approved", "rejected", "cancelled", "expired"}


def waiting(now=None):
    """오늘 영상 중 아직 정해지지 않은 것 (승인·별로·멈춤·만료 전).
    자동 게시 편은 자동 승인된 뒤에도 올라가기 전까지는 '올리지 않기'를 누를 수 있으니 기다린다."""
    now = now or datetime.now(KST)
    approvals, posts = _jload(APPROVALS, {}), _jload(ROOT / "data" / "posts.json", {})
    out = []
    for p in sorted((ROOT / "briefs").glob(f"{now:%Y-%m-%d}-*.video.json")):
        slug = p.name[: -len(".video.json")]
        r = approvals.get(slug, {})
        posted = any(k in posts.get(slug, {}) for k in ("ig", "yt"))
        if r.get("status") not in DECIDED or (r.get("by") == "auto" and r.get("status") == "approved" and not posted):
            out.append(slug)
    return out


def _wake_poll():
    """승인이 바뀌면 '텔레그램 승인 확인'을 불러 게시 시각 기다리기를 새로 맞추게 한다."""
    repo = os.environ.get("GITHUB_REPOSITORY")
    if not repo:
        return
    r = subprocess.run(["gh", "workflow", "run", "telegram-poll.yml", "--repo", repo, "--ref", "main"],
                       capture_output=True, text=True)
    print("게시 시각 다시 맞추기: " + ("승인 확인을 불렀어요" if r.returncode == 0 else f"부르기 실패 {r.stderr.strip()[:150]}"), flush=True)


def listen(bot, minutes=340):
    """영상이 텔레그램으로 온 뒤 봇을 계속 들으며, 버튼·글에 몇 초 안에 답하고 바로 기록한다 (telegram-listen.yml).
    오늘 영상이 모두 정해지면(승인·별로·올리지 않기·게시 끝) 마친다. 길어도 minutes분 뒤엔 마친다."""
    import git_sync
    end = time.time() + minutes * 60
    snap, errors, checked = {}, 0, 0.0

    def fresh():   # 다른 작업이 올린 최신 기록(새 영상·자동 승인·게시)을 받고, 지금 승인 기록을 기억해 둔다
        git_sync.pull()
        if git_sync.unpushed():   # 앞서 올리기가 실패해 남은 기록이 있으면 다시 올린다
            git_sync.sync()
        snap["a"] = APPROVALS.read_text(encoding="utf-8") if APPROVALS.exists() else ""

    fresh()
    print(f"{datetime.now(KST):%H:%M} 텔레그램 듣기 시작 · 기다리는 영상: {', '.join(waiting()) or '없음'}", flush=True)
    while time.time() < end - 90:
        try:
            if time.time() - checked > 300:   # 5분마다 최신 기록을 받아 끝낼지 본다
                fresh()
                checked = time.time()
                if not waiting():
                    print(f"{datetime.now(KST):%H:%M} 오늘 영상이 모두 정해져서 듣기를 마쳐요", flush=True)
                    return
            n = poll(bot, wait=50, before=fresh)
            errors = 0
        except Exception as e:  # noqa: BLE001  잠깐 끊겨도 계속 듣는다
            errors += 1
            print(f"듣기 오류 {errors}번째: {e.__class__.__name__}: {str(e)[:200]}", file=sys.stderr, flush=True)
            if errors >= 10:
                sys.exit("오류가 계속돼 듣기를 멈춰요. 한 시간마다 도는 승인 확인이 대신 읽어요.")
            time.sleep(min(60, 5 * errors))
            continue
        if not n:
            continue
        decided = (APPROVALS.read_text(encoding="utf-8") if APPROVALS.exists() else "") != snap.get("a")
        git_sync.sync("telegram: 승인·피드백 기록 (실시간)")
        if decided:
            _wake_poll()
        checked = 0.0   # 바로 끝낼지 다시 본다
    print(f"{datetime.now(KST):%H:%M} 듣는 시간이 끝났어요. 남은 영상({', '.join(waiting()) or '없음'})은 승인 확인이 다시 듣기를 켜요", flush=True)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    b = Bot()
    if cmd == "chat-id":
        chat_id(b)
    elif cmd == "send":
        send(b, sys.argv[2])
    elif cmd == "poll":
        poll(b)
    elif cmd == "listen":
        listen(b, int(sys.argv[2]) if len(sys.argv) > 2 else 340)
    elif cmd == "waiting":   # 오늘 아직 정해지지 않은 영상 (워크플로가 듣기를 켤지 정할 때)
        print("\n".join(waiting()))
    elif cmd == "kit" and len(sys.argv) >= 4:
        opt = dict(zip(sys.argv[4::2], sys.argv[5::2]))
        kit(b, sys.argv[2], sys.argv[3], video_path=opt.get("--video"), brief=opt.get("--brief"))
    else:
        sys.exit(__doc__)
