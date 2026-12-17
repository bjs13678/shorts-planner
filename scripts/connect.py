"""인스타·유튜브 계정을 연결한다 (Mac에서 한 번씩). 토큰은 화면에 보여 주지 않고 GitHub 비밀값에 바로 넣는다.

    python3 scripts/connect.py ig            # .env의 IG_TOKEN_<ID>(통합 로그인이면 IG_USER_<ID>도)를 확인하고 GitHub에 저장
    python3 scripts/connect.py yt <계정id>   # 구글 로그인 창을 열어 유튜브 채널을 고르면 그 채널 토큰을 GitHub에 저장
    python3 scripts/connect.py eleven        # .env의 ELEVENLABS_API_KEY를 확인(요금제·남은 크레딧)하고 GitHub에 저장
    python3 scripts/connect.py gemini        # .env의 GEMINI_API_KEY를 확인하고 GitHub에 저장 (성과 분석: 참고 영상 화면 비교)
    python3 scripts/connect.py ytkey         # .env의 YOUTUBE_API_KEY를 확인하고 GitHub에 저장 (성과 분석: 댓글·참고 영상 숫자)
    python3 scripts/connect.py pixabay       # .env의 PIXABAY_API_KEY를 확인하고 GitHub에 저장 (영상에 넣을 무료 스톡 영상·사진)
    python3 scripts/connect.py pexels        # .env의 PEXELS_API_KEY도 같은 용도 (Pexels는 2026-12 기준 새 키 발급 중단)
    python3 scripts/connect.py status        # GitHub에 어떤 비밀값이 들어 있는지 (이름만)

필요한 것: .env에 YT_CLIENT_ID, YT_CLIENT_SECRET (유튜브), IG_TOKEN_AITECH 등 (인스타),
          선택으로 GH_SECRETS_TOKEN. GitHub 명령줄 도구 gh가 로그인돼 있어야 한다.
"""
import base64
import hashlib
import json
import secrets
import sys
import urllib.parse
import webbrowser
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from http.server import BaseHTTPRequestHandler, HTTPServer  # noqa: E402
from publish import PublishError, cfg, env, gh, ig_me, pub_cfg, repo, unified  # noqa: E402
from publish import http as request  # noqa: E402

# 올리기 + 채널 읽기 + 유튜브 분석(평균 시청·이탈 곡선, 성과 분석용)
SCOPES = ("https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly "
          "https://www.googleapis.com/auth/yt-analytics.readonly")


def put_secret(name, value):
    """값을 표준입력으로 넘겨 GitHub 비밀값에 넣는다 (명령줄·화면에 값이 남지 않음)."""
    r = gh("secret", "set", name, "-R", repo(), inp=value, check=False)
    if r.returncode:
        sys.exit(f"GitHub 비밀값 {name} 저장 실패: {r.stderr.strip()[:200]}")


def secret_names():
    r = gh("secret", "list", "-R", repo(), "--json", "name", "-q", ".[].name", check=False)
    return set(r.stdout.split())


def accounts():
    return {a["id"]: a for a in cfg().get("accounts", [])}


def connect_ig():
    pc = pub_cfg(cfg())
    found = 0
    for aid, a in accounts().items():
        token = env(f"IG_TOKEN_{aid.upper()}")
        if not token:
            print(f"- {a['name']}: .env에 IG_TOKEN_{aid.upper()}가 없어 건너뜀")
            continue
        try:
            me = ig_me(token, pc, aid)
        except PublishError as e:
            print(f"- {a['name']}: 토큰 확인 실패 → {e}")
            continue
        put_secret(f"IG_TOKEN_{aid.upper()}", token)
        if unified(token):
            put_secret(f"IG_USER_{aid.upper()}", me["user_id"])
        kind = "통합 로그인, 만료 없음" if unified(token) else "Instagram 로그인, 60일"
        print(f"- {a['name']} ← 인스타 @{me.get('username', '?')} 연결 ({kind}), GitHub에 저장했어요")
        found += 1
    if env("GH_SECRETS_TOKEN"):
        put_secret("GH_SECRETS_TOKEN", env("GH_SECRETS_TOKEN"))
        print("- GH_SECRETS_TOKEN도 GitHub에 저장했어요 (인스타 토큰 자동 연장용)")
    if not found:
        sys.exit("연결한 인스타 계정이 없어요.")
    print("계정 이름이 맞는지 확인해 주세요. 틀렸으면 .env에서 토큰 자리를 바꾸고 다시 실행하면 돼요.")


def connect_yt(aid):
    accs = accounts()
    if aid not in accs:
        sys.exit(f"계정 id는 {', '.join(accs)} 중 하나예요.")
    cid, csec = env("YT_CLIENT_ID"), env("YT_CLIENT_SECRET")
    if not cid or not csec:
        sys.exit(".env에 YT_CLIENT_ID와 YT_CLIENT_SECRET을 먼저 넣어 주세요.")
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    state = secrets.token_urlsafe(16)
    got = {}

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            q = dict(urllib.parse.parse_qsl(urllib.parse.urlparse(self.path).query))
            if "code" in q or "error" in q:
                got.update(q)
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            msg = "연결됐어요. 이 창을 닫고 돌아가세요." if "code" in q else "연결하지 못했어요. 다시 실행해 주세요."
            self.wfile.write(f"<h2 style='font-family:sans-serif'>{msg}</h2>".encode())

        def log_message(self, *a):
            pass

    srv = HTTPServer(("127.0.0.1", 0), Handler)
    srv.timeout = 600
    srv.handle_timeout = lambda: got.setdefault("error", "10분 안에 응답 없음")
    redirect = f"http://127.0.0.1:{srv.server_port}"
    url = "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode({
        "client_id": cid, "redirect_uri": redirect, "response_type": "code", "scope": SCOPES,
        "access_type": "offline", "prompt": "consent select_account", "state": state,
        "code_challenge": challenge, "code_challenge_method": "S256"})
    print(f"브라우저에서 구글 로그인 창이 열려요. '{accs[aid]['name']}' 계정으로 올릴 유튜브 채널을 골라 주세요.")
    webbrowser.open(url)
    for _ in range(5):   # 브라우저가 아이콘 등을 먼저 물어볼 수 있어 몇 번 받는다 (최대 10분씩)
        srv.handle_request()
        if got or not srv.socket:
            break
    srv.server_close()
    if got.get("state") != state or "code" not in got:
        sys.exit(f"구글 연결이 안 됐어요 ({got.get('error', '10분 안에 응답 없음')}). 다시 실행해 주세요.")
    try:
        _, tok = request("POST", "https://oauth2.googleapis.com/token", data={
            "code": got["code"], "client_id": cid, "client_secret": csec, "redirect_uri": redirect,
            "grant_type": "authorization_code", "code_verifier": verifier})
    except PublishError as e:
        sys.exit(f"토큰 받기 실패: {e}")
    if not tok.get("refresh_token"):
        sys.exit("구글이 오래 쓰는 토큰을 주지 않았어요. myaccount.google.com/permissions에서 이 앱 연결을 지우고 다시 실행해 주세요.")
    try:
        _, ch = request("GET", "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
                     headers={"Authorization": f"Bearer {tok['access_token']}"})
        names = [c["snippet"]["title"] for c in ch.get("items", [])]
    except PublishError:
        names = []
    if not names:
        sys.exit("이 구글 계정에는 유튜브 채널이 없어요. 채널을 먼저 만들거나, 로그인 때 채널(브랜드 계정)을 골라 주세요.")
    want = accs[aid].get("yt_channel")   # config.json에 적어 둔 이 계정의 채널 이름: 다른 채널이면 저장하지 않는다
    if want and want not in names:
        sys.exit(f"'{', '.join(names)}' 채널이 골라졌어요. {accs[aid]['name']}은 '{want}' 채널이어야 해서 저장하지 않았어요 "
                 f"(GitHub 값은 그대로). 다시 실행해서 '{want}' 채널이 있는 구글 계정으로 로그인해 주세요.")
    have = secret_names()
    if "YT_CLIENT_ID" not in have:
        put_secret("YT_CLIENT_ID", cid)
    if "YT_CLIENT_SECRET" not in have:
        put_secret("YT_CLIENT_SECRET", csec)
    put_secret(f"YT_REFRESH_TOKEN_{aid.upper()}", tok["refresh_token"])
    print(f"{accs[aid]['name']} ← 유튜브 채널 '{names[0]}' 연결, GitHub에 저장했어요.")
    print("채널이 틀렸으면 이 명령을 다시 실행해서 맞는 채널을 고르면 덮어써요.")


def connect_eleven():
    key = env("ELEVENLABS_API_KEY")
    if not key:
        sys.exit(".env의 ELEVENLABS_API_KEY= 뒤에 키를 붙여 넣고 저장한 다음 다시 실행해 주세요.")
    try:
        _, sub = request("GET", "https://api.elevenlabs.io/v1/user/subscription", headers={"xi-api-key": key})
    except PublishError as e:
        sys.exit(f"ElevenLabs 키 확인 실패: {e}")
    put_secret("ELEVENLABS_API_KEY", key)
    used, limit = sub.get("character_count", 0), sub.get("character_limit", 0)
    print(f"- ElevenLabs {sub.get('tier', '?')} 요금제, 이번 달 {used:,} / {limit:,} 크레딧 사용 → GitHub에 저장했어요")


def connect_gemini():
    key = env("GEMINI_API_KEY")
    if not key:
        sys.exit(".env의 GEMINI_API_KEY= 뒤에 키를 붙여 넣고 저장한 다음 다시 실행해 주세요.")
    try:
        _, r = request("GET", "https://generativelanguage.googleapis.com/v1beta/models?pageSize=50",
                       headers={"x-goog-api-key": key})
    except PublishError as e:
        sys.exit(f"Gemini 키 확인 실패: {e}")
    put_secret("GEMINI_API_KEY", key)
    print(f"- Gemini 키 확인 (모델 {len(r.get('models', []))}개 사용 가능) → GitHub에 저장했어요")


def connect_ytkey():
    key = env("YOUTUBE_API_KEY")
    if not key:
        sys.exit(".env에 YOUTUBE_API_KEY가 없어요.")
    try:
        _, r = request("GET", "https://www.googleapis.com/youtube/v3/videos?" + urllib.parse.urlencode(
            {"part": "id", "id": "jNQXAC9IVRw", "key": key}))
    except PublishError as e:
        sys.exit(f"유튜브 API 키 확인 실패: {e}")
    put_secret("YOUTUBE_API_KEY", key)
    print(f"- 유튜브 API 키 확인 (시험 조회 {len(r.get('items', []))}건) → GitHub에 저장했어요")


def connect_pixabay():
    key = env("PIXABAY_API_KEY")
    if not key:
        sys.exit(".env의 PIXABAY_API_KEY= 뒤에 키를 붙여 넣고 저장한 다음 다시 실행해 주세요.")
    try:
        # 파이썬 기본 이름으로 부르면 Pixabay(Cloudflare)가 1010으로 막는다 → 자료 받기 스크립트와 같은 이름
        _, r = request("GET", "https://pixabay.com/api/videos/?" + urllib.parse.urlencode({"q": "city", "per_page": 3, "key": key}),
                       headers={"User-Agent": "shorts-asset-fetcher/1.0 (license-checked news visuals)"})
    except PublishError as e:
        sys.exit(f"Pixabay 키 확인 실패: {scrub_key(str(e), key)}")
    put_secret("PIXABAY_API_KEY", key)
    print(f"- Pixabay 키 확인 (시험 검색 결과 영상 {r.get('totalHits', 0):,}개) → GitHub에 저장했어요")


def scrub_key(text, key):
    return text.replace(key, "***") if key else text


def connect_pexels():
    key = env("PEXELS_API_KEY")
    if not key:
        sys.exit(".env의 PEXELS_API_KEY= 뒤에 키를 붙여 넣고 저장한 다음 다시 실행해 주세요.")
    try:
        _, r = request("GET", "https://api.pexels.com/videos/search?query=city&per_page=1", headers={"Authorization": key})
    except PublishError as e:
        sys.exit(f"Pexels 키 확인 실패: {e}")
    put_secret("PEXELS_API_KEY", key)
    print(f"- Pexels 키 확인 (시험 검색 결과 {r.get('total_results', 0):,}개) → GitHub에 저장했어요")


def status():
    have = secret_names()
    ids = [a["id"].upper() for a in cfg().get("accounts", [])]
    rows = ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "ELEVENLABS_API_KEY", "GEMINI_API_KEY", "YOUTUBE_API_KEY", "PIXABAY_API_KEY", "YT_CLIENT_ID",
            "YT_CLIENT_SECRET", "GH_SECRETS_TOKEN"] + \
        [f"{k}_{i}" for i in ids for k in ("IG_TOKEN", "IG_USER", "YT_REFRESH_TOKEN")]
    for n in rows:
        print(f"{'✅' if n in have else '⬜'} {n}")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "ig":
        connect_ig()
    elif cmd == "yt" and len(sys.argv) > 2:
        connect_yt(sys.argv[2])
    elif cmd == "eleven":
        connect_eleven()
    elif cmd == "gemini":
        connect_gemini()
    elif cmd == "ytkey":
        connect_ytkey()
    elif cmd == "pixabay":
        connect_pixabay()
    elif cmd == "pexels":
        connect_pexels()
    elif cmd == "status":
        status()
    else:
        sys.exit(__doc__)
