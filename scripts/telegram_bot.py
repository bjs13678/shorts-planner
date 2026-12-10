"""텔레그램으로 예시안을 보내고, 승인·피드백을 받아 기록한다.

    python scripts/telegram_bot.py chat-id                 # 봇에게 /start 보낸 내 채팅 ID 찾기
    python scripts/telegram_bot.py send output/<slug>      # 예시안 영상 + 승인 버튼 보내기
    python scripts/telegram_bot.py poll                    # 버튼·답장 읽어서 data/에 기록

토큰과 채팅 ID는 환경변수 TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID (없으면 .env)에서 읽는다.
토큰은 출력하지 않는다.
"""
import json
import mimetypes
import re
import os
import ssl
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
    bot.call("sendMessage", {"chat_id": cid, "text": f"🎬 {slug} 영상 예시안\n주제: {m.get('topic', '')}\n\n아래 {len(m['variants'])}개 중 마음에 드는 안을 골라 주세요."})
    for v in m["variants"]:
        bot.call("sendVideo", {"chat_id": cid, "caption": f"{v['id']}안 · {v['name']} · {v['duration']}초",
                               "supports_streaming": "true", "width": 1080, "height": 1920,
                               "duration": int(v["duration"])},
                 {"video": out_dir / v["file"]}, timeout=600)
    rows = [[{"text": f"✅ {v['id']}안 승인", "callback_data": f"ok|{slug}|{v['id']}"}] for v in m["variants"]]
    rows.append([{"text": "🔁 전부 별로 (다시)", "callback_data": f"no|{slug}|-"}])
    bot.call("sendMessage", {"chat_id": cid, "text": "어떤 안으로 갈까요? 고칠 점은 이 채팅에 글로 남겨 주시면 다음 기획에 반영해요.",
                             "reply_markup": json.dumps({"inline_keyboard": rows})})
    print(f"보냄: {slug} 예시안 {len(m['variants'])}개")


def poll(bot):
    cid = str(env("TELEGRAM_CHAT_ID"))
    approvals = json.loads(APPROVALS.read_text(encoding="utf-8")) if APPROVALS.exists() else {}
    ups = bot.call("getUpdates", {"timeout": 0, "allowed_updates": json.dumps(["message", "callback_query"])})
    notes, last = [], None
    for u in ups:
        last = u["update_id"]
        now = datetime.now(KST).strftime("%Y-%m-%d %H:%M")
        if "callback_query" in u:
            q = u["callback_query"]
            if str(q["message"]["chat"]["id"]) != cid:
                continue
            kind, slug, vid = q["data"].split("|")
            approvals[slug] = {"status": "approved" if kind == "ok" else "rejected",
                               "variant": vid if kind == "ok" else None, "at": now}
            reply = f"✅ {slug}: {vid}안 승인 기록했어요." if kind == "ok" else f"🔁 {slug}: 전부 별로로 기록했어요. 이유를 글로 남겨 주시면 반영할게요."
            try:
                bot.call("answerCallbackQuery", {"callback_query_id": q["id"], "text": "기록했어요"})
            except RuntimeError:
                pass  # 오래된 버튼은 응답 기한이 지나 실패할 수 있다
            bot.call("sendMessage", {"chat_id": cid, "text": reply})
        elif "message" in u and str(u["message"]["chat"]["id"]) == cid:
            text = u["message"].get("text", "").strip()
            if text and not text.startswith("/"):
                notes.append(f"- {now} {text}")
    if last is not None:
        bot.call("getUpdates", {"offset": last + 1, "timeout": 0})  # 처리한 업데이트 확인 처리
    APPROVALS.parent.mkdir(exist_ok=True)
    APPROVALS.write_text(json.dumps(approvals, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if notes:
        head = "" if FEEDBACK.exists() else "# 텔레그램 피드백\n\n기획 비서가 다음 기획 때 읽고 반영한다.\n\n"
        with FEEDBACK.open("a", encoding="utf-8") as f:
            f.write(head + "\n".join(notes) + "\n")
        bot.call("sendMessage", {"chat_id": cid, "text": f"📝 피드백 {len(notes)}개를 기록했어요. 다음 기획부터 반영할게요."})
    print(f"업데이트 {len(ups)}개 처리, 피드백 {len(notes)}개")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    b = Bot()
    if cmd == "chat-id":
        chat_id(b)
    elif cmd == "send":
        send(b, sys.argv[2])
    elif cmd == "poll":
        poll(b)
    else:
        sys.exit(__doc__)
