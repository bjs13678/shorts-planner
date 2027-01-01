"""영상 스펙이 이야기 규칙(PLANNER.md 맨 앞 절과 5단계)을 지켰는지 미리 보는 검사.

    python3 scripts/video/story_check.py 2026-12-25-sports [다른 slug …]
    python3 scripts/video/story_check.py examples/story-tech.video.json

'고칠 것'은 규칙을 어긴 곳, '살펴볼 것'은 일부러 그런 것이 아니면 고칠 곳이다.
게시를 막지 않는다 (게시를 막는 검사는 scripts/publish.py의 auto_check). 고칠 것이 있으면 종료 코드 1.
시간은 글자 수로 어림한 것이다 (목소리를 당겨 쓰므로 1초에 약 8.2자).
"""
import json
import re
import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import lesson_checks  # noqa: E402
import shots  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
CPS = 8.2          # 1초에 읽는 글자 수 (띄어쓰기 포함)
SLOW = {"chart", "tactic", "scale", "flow", "map", "place", "swarm", "compare"}   # 그려지는 데 시간이 걸리는 그림
EXPLAIN = {"chart", "tactic", "scale", "flow", "map", "swarm", "compare", "screen", "object"}   # 까닭·크기·순서를 눈으로 보여 주는 그림
REUSE_DAYS = 3     # 같은 계정이 같은 자료를 다시 쓸 수 있을 때까지 (긴 영상은 그림이 서른 장이 넘어 7일은 창고가 모자란다)
TEXTY = {"source", "quote", "stat", "headline", "message", "hook"}   # 뒤에 사진을 깔 수 있는 글자 장면
NUMBERS = {"stat", "compare", "chart", "swarm"}
# 블록 인물(act)은 벌어진 일을 보여 줄 때만. 이야기 형식을 처음 쓴 2026-12-25 아침 세 편에 아홉 번 나왔고, 대부분 서서 설명하는 그림이었다
ACT_MAX = {"sports": 3, "politics": 2}   # 분야별 한 편에 몇 번까지 (나머지 분야는 1번)
NARRATOR = {"host", "engineer", "worker", "student", "investor", "traveler", "reporter"}   # 뉴스에 나온 사람이 아니라 설명하려고 세운 인물
STANDING = {None, "talk", "point", "think", "nod", "listen", "shrug", "hold_up", "shake_head"}   # 서서 하는 몸짓
CARDS = {"flow", "headline", "message", "points", "hook", "source"}   # 글자로만 말하는 그림
# 물건이 뚜렷한 창고 영상을 뒤에 깔 때(bg) 그 장면의 말에 있어야 하는 낱말. 도장·경광등처럼 뜻으로 쓰는 것은 뺐다
ABOUT = {
    "chip": "칩|반도체|엔비디아|하이닉스|삼성전자|마이크론|TSMC|GPU|HBM|메모리|프로세서|파운드리|AI|인공지능",
    "battery": "배터리|충전|전기차|전지|리튬",
    "servers": "서버|데이터|클라우드|AI|인공지능|해킹|유출|챗|검색|인터넷|모델|학습|전산",
    "oil": "기름|석유|원유|유가|정유|휘발유|경유|주유|산유|에너지|OPEC",
    "power": "전기|전력|송전|변압|발전|정전|에너지|원전",
    "apartments": "아파트|집|주택|전세|월세|부동산|대출|분양|재건축|임대|이사",
    "containers": "수출|수입|관세|무역|컨테이너|항구|해운|물류|배송|공급|선박",
    "vaccine": "백신|약|주사|병원|의료|진료|제약|접종|바이오|임상|치료|환자",
    "robot": "로봇|공장|자동화|제조|생산",
    "phone": "폰|휴대|전화|앱|문자|통신|화면|알림|카메라|갤럭시",
    "plug": "충전|케이블|단자|배터리",
    "gold": "금값|금괴|황금|금 |금을|금이|돈|억|조|연봉",
    "market_up": "주가|주식|증시|코스피|코스닥|나스닥|다우|S&P|지수|상승|올라|올랐|오르|급등|신고가",
    "market_down": "주가|주식|증시|코스피|코스닥|나스닥|다우|S&P|지수|하락|내려|내렸|떨어|급락|빠졌",
    "assembly": "국회|의원|법|정부|의회|장관|대통령|총리|여당|야당|여야|정치|본회의|상원|하원|예산",
    "soccer": "축구|골|리그|월드컵|대표팀|공격수|미드필더|수비수|감독|이적",
    "baseball": "야구|투수|타자|홈런|승|이닝|타율|평균자책|구단|메이저|KBO|FA",
    "pingpong": "탁구|랠리",
    "basketball": "농구|슛|리바운드|득점|NBA|KBL|가드|센터|코트",
}
# 농구 슛: 들어간 그림(swish)과 빗나간 그림(rim_out)을 거꾸로 쓰지 않게
MISSED = re.compile(r"빗나|놓쳤|놓친|놓치|외면|튕겨|튕기|불발|실패|안들어|못넣|들어가지않|림을맞")
MADE = re.compile(r"넣었|넣은|넣고|넣어|꽂|성공|들어갔|림을통과|득점")
ENDINGS = {"catharsis": "카타르시스", "cliffhanger": "클리프행어", "mirror": "미러링"}
MARKS = {"circle", "arrow", "x", "stamp", "box"}
TURN = re.compile(r"그런데|근데|하지만|그래서|그럼|그러면|그러니까|알고 보니|문제는|정작|오히려|사실은|거꾸로|반대로")
CLASH = re.compile(r"는데|인데|은데|지만|오히려|거꾸로|반대|아니|안 |못 |없|먼저|보다|도 |만에|무효|사라|졌|깨졌|\?")
ASK = re.compile(r"저장|팔로우|구독|좋아요|알림 설정|댓글로")


def flat(x):
    return re.sub(r"[\s'\"‘’“”.,?!·…~\-]", "", str(x or ""))


def alike(a, b):
    """a의 글자쌍 중 b에도 있는 비율 (0~1)."""
    a, b = flat(a), flat(b)
    pairs = {a[i:i + 2] for i in range(len(a) - 1)}
    return sum(p in b for p in pairs) / len(pairs) if pairs else 0


def src_of(v):
    """그림이나 뒤에 깐 자료의 출처 칸들."""
    return [s for s in (v.get("src"), v.get("bg"), v.get("photo") if v.get("type") == "quote" else None) if isinstance(s, dict)]


def used(spec):
    """이 영상이 쓰는 자료의 이름표: 창고 영상, 스톡 번호, 위키미디어 파일 (다시 트는 장면은 뺀다)."""
    out = {}
    for i, sc in enumerate(spec.get("scenes") or [], 1):
        for v in [sc.get("visual") or {}, *(sc.get("shots") or [])]:
            for s in src_of(v) if isinstance(v, dict) else []:
                k = f"창고 영상 {s['cine']}" if s.get("cine") else f"스톡 {s['id']}" if s.get("id") else f"사진 {s['commons']}" if s.get("commons") else ""
                if k:
                    out.setdefault(k, i)
    return out


def twice(spec):
    """한 영상에서 두 번 쓴 스톡·창고 영상 (첫 장면을 다시 트는 again은 뺀다): [(이름, [장면 …])]."""
    out = {}
    for i, sc in enumerate(spec.get("scenes") or [], 1):
        for v in [sc.get("visual") or {}, *(sc.get("shots") or [])]:
            for s in src_of(v) if isinstance(v, dict) else []:
                k = f"창고 영상 {s['cine']}" if s.get("cine") else f"스톡 {s.get('id') or repr(s['stock'])}" if s.get("stock") else ""
                if k:
                    out.setdefault(k, []).append(i)
    return [(k, n) for k, n in out.items() if len(n) > 1]


def off_topic(spec):
    """뒤에 깐 창고 영상이 그 장면의 말과 상관없는 곳: [(장면, 이름)]. 앞 장면의 말과 큰 제목까지 본다."""
    out, prev = [], ""
    for i, sc in enumerate(spec.get("scenes") or [], 1):
        cap = sc.get("caption") or sc.get("say", "")
        for v in [sc.get("visual") or {}, *(sc.get("shots") or [])]:
            name = (v.get("bg") or {}).get("cine") if isinstance(v.get("bg"), dict) else None
            words = " ".join([cap, prev, spec.get("title_bar") or "", " ".join(v.get("lines") or []), *(str(v.get(k) or "") for k in ("label", "kicker", "headline", "text", "note", "sub"))])
            if name in ABOUT and not re.search(ABOUT[name], words):
                out.append((i, name))
        prev = cap
    return out


def wrong_shot(spec):
    """빗나간 슛 이야기에 들어간 그림, 들어간 슛 이야기에 빗나간 그림: [(장면, 쓴 이름, 바꿀 이름)]. 그림이 나오는 동안의 말만 본다."""
    out = []
    for i, sc in enumerate(spec.get("scenes") or [], 1):
        cap, pics = flat(sc.get("caption") or sc.get("say")), [sc.get("visual") or {}, *(sc.get("shots") or [])]
        cues = [cap.find(flat(x["cue"])) if k and isinstance(x.get("cue"), str) else -1 for k, x in enumerate(pics)]
        for k, x in enumerate(pics):
            names = {s.get("cine") for s in src_of(x)}
            if not names & {"swish", "rim_out"}:
                continue
            a, b = max(cues[k], 0), next((c for c in cues[k + 1:] if c > 0), len(cap))
            said = cap[a:b] + flat(" ".join(str(x.get(q) or "") for q in ("label", "text", "headline", "title")))
            miss, made = bool(MISSED.search(said)), bool(MADE.search(said))
            if "swish" in names and miss and not made:
                out.append((i, "swish", "rim_out"))
            if "rim_out" in names and made and not miss:
                out.append((i, "rim_out", "swish"))
    return out


RACKET = {"tabletennis": "탁구", "tennis": "테니스", "badminton": "배드민턴"}


def wrong_racket(spec):
    """라켓 경기 그림이 이야기의 종목과 다른 곳: [(장면 번호, 그림 종목, 이야기 종목)]. 공원 탁구 영상을 경기 이야기에 쓴 곳도 같이."""
    text = " ".join([str(spec.get("topic") or ""), str(spec.get("title_bar") or "")] + [sc.get("caption") or sc.get("say", "") for sc in spec.get("scenes") or []])
    told = {k for k, w in RACKET.items() if w in text}
    out = []
    for i, sc in enumerate(spec.get("scenes") or [], 1):
        for x in [sc.get("visual") or {}, *(sc.get("shots") or [])]:
            if not isinstance(x, dict):
                continue
            doing = {x.get("do"), (x.get("with") or {}).get("do")} & {"rally", "smash", "miss"}
            sport = x.get("sport") or "tabletennis"
            if x.get("type") == "act" and doing and told and sport not in told:
                out.append((i, RACKET.get(sport, sport), "·".join(RACKET[k] for k in sorted(told))))
            if (x.get("src") or {}).get("id") == 199833 and spec.get("account") == "sports":
                out.append((i, "공원에서 탁구 치는 영상", "선수 경기(pingpong이나 act rally·smash를 쓴다)"))
    return out


def flow_of(v):
    """점수가 차례로 바뀌는 점수판의 단계들 (아니면 빈 목록)."""
    s = v.get("score") if isinstance(v.get("score"), dict) else {}
    return [x for x in s.get("steps") or [] if isinstance(x, dict)] if len(s.get("steps") or []) > 1 else []


FLOW = re.compile(r"동점|역전|뒤집|추격|따라잡|쫓아|좁혔|좁혀|앞서다|앞서던|내리\s*\S*\s*(내줬|따냈|이겼|졌)")


def wrong_score(spec):
    """점수판이 말과 어긋나거나 있을 수 없는 점수인 곳, 점수 흐름을 말하면서 멈춘 그림을 쓴 곳: ([고칠 것], [살펴볼 것])."""
    bad, look = [], []
    for i, sc in enumerate(spec.get("scenes") or [], 1):
        cap = sc.get("caption") or sc.get("say", "")
        pics = [x for x in [sc.get("visual") or {}, *(sc.get("shots") or [])] if isinstance(x, dict)]
        flows = [(x, flow_of(x)) for x in pics if flow_of(x)]
        for x, st in flows:
            s, pts = x["score"], [(p.get("h"), p.get("a")) for p in st]
            if len(st) > 5:
                bad.append(f"장면 {i}: 점수 단계가 {len(st)}개다. 다섯 개까지만 보인다")
            if not all(isinstance(h, int) and isinstance(a, int) for h, a in pts):
                bad.append(f"장면 {i}: 점수 단계의 h·a는 숫자여야 한다")
                continue
            if any(b[0] < a[0] or b[1] < a[1] for a, b in zip(pts, pts[1:])):
                bad.append(f"장면 {i}: 점수가 줄어드는 단계가 있다 {pts}")
            if any(a == b for a, b in zip(pts, pts[1:])):
                bad.append(f"장면 {i}: 점수가 그대로인 단계가 있다 {pts}. 바뀐 순간만 넣는다")
            if any(s.get(k) not in (None, v, str(v)) for k, v in zip(("h", "a"), pts[-1])):
                bad.append(f"장면 {i}: 마지막 단계 {pts[-1]}와 최종 점수 {s.get('h')}:{s.get('a')}가 다르다")
            for p in st:
                if isinstance(p.get("when"), str) and flat(p["when"]) not in flat(cap):
                    bad.append(f"장면 {i}: 점수 단계의 when \"{p['when']}\"가 자막에 없다")
                if len(str(p.get("t") or "")) > 8:
                    look.append(f"장면 {i}: 점수 단계의 때 \"{p['t']}\"가 8자를 넘어 작게 나온다")
            gaps = {abs(h - a) for h, a in pts}
            for m in re.finditer(r"(\d+)\s*(?:점|골|게임|세트)\s*(?:차|앞|뒤|이나 앞|이나 뒤|까지 앞|까지 벌)", cap):
                if int(m.group(1)) not in gaps:
                    bad.append(f"장면 {i}: 말은 \"{m.group(0)}\"인데 점수판의 점수 차는 {sorted(gaps)}이다")
        if spec.get("account") == "sports" and FLOW.search(cap) and not flows and any(x.get("type") == "screen" and isinstance(x.get("score"), dict) or (x.get("src") or {}).get("cine") in ("domino", "balance") for x in pics):
            look.append(f"장면 {i}: 점수가 바뀌는 이야기({FLOW.search(cap).group(0)})를 멈춘 점수판이나 빗댄 3D로 보여 준다. 그때그때의 점수를 확인했으면 score.steps로 차례로 바뀌게 한다")
    return bad, look


def timing(spec):
    """그림마다 (장면 번호, 그림 번호, 시작, 끝, 그림). 글자 수로 어림."""
    t, out = 0.0, []
    for g in shots.groups(shots.flatten(spec)):
        sc = g[0]
        cap, say = sc.get("caption") or sc.get("say", ""), sc.get("say", "")
        t += 0.45 if sc.get("beat") == "twist" else 0
        d, cuts = max(0.8, len(say) / CPS), [0.0]
        for k, x in enumerate(g[1:], 1):
            cue, at = x.get("_cue"), None
            if isinstance(cue, (int, float)):
                at = float(cue)
            elif cue and flat(cue) in flat(cap):
                at = d * flat(cap).index(flat(cue)) / max(1, len(flat(cap)))
            cuts.append(at if at is not None else d * k / len(g))
        for k, x in enumerate(g):
            out.append((x["_of"] + 1, k + 1, t + cuts[k], t + (cuts[k + 1] if k + 1 < len(g) else d), x["visual"]))
        t += d
    return out, t


def marks_of(v):
    m = v.get("mark")
    return m if isinstance(m, list) else [m] if isinstance(m, dict) else []


def unseen(spec, pics):
    """찍히기 전이나 찍히자마자 다음 그림으로 바뀌는 표시: [(장면, 그림 번호, 표시)]. 다음 그림이 없는 자리는 말이 끝날 때까지 본다."""
    out = []
    for i, sc in enumerate(spec.get("scenes") or [], 1):
        cap, mine = flat(sc.get("caption") or sc.get("say", "")), [p for p in pics if p[0] == i]
        for p in mine:
            for m in marks_of(p[4]):
                w = m.get("when")
                if isinstance(w, str) and flat(w) and flat(w) in cap:
                    at = mine[0][2] + (mine[-1][3] - mine[0][2]) * cap.index(flat(w)) / max(1, len(cap))
                elif isinstance(w, (int, float)):
                    at = p[2] + w
                else:
                    continue
                if p is not mine[-1] and p[3] - at < 0.5:
                    out.append((i, p[1], m))
    return out


def rebuilt(spec):
    """같은 물건(object)을 같은 배경으로 두 번 보여 주는 곳: [(앞 장면, 뒤 장면)]."""
    seen, out = {}, []
    for i, sc in enumerate(spec.get("scenes") or [], 1):
        for v in [sc.get("visual") or {}, *(sc.get("shots") or [])]:
            if v.get("type") != "object":
                continue
            k = json.dumps([v.get("parts"), v.get("stage")], sort_keys=True)
            if k in seen:
                out.append((seen[k], i))
            seen.setdefault(k, i)
    return out


def not_looked(spec):
    """확인해 둔 목록에도 없고 look으로 보지도 않은 위키미디어 사진: [(장면, 이름)]."""
    name = lambda x: str(x).replace("_", " ").strip()  # noqa: E731
    known = set(json.loads((ROOT / "scripts/video/photos.json").read_text(encoding="utf-8"))["photos"])
    log = ROOT / "output" / "preview" / "seen.json"
    known = {name(k) for k in known | set(json.loads(log.read_text(encoding="utf-8")) if log.exists() else [])}
    out = {}
    for i, sc in enumerate(spec.get("scenes") or [], 1):
        for x in [sc.get("visual") or {}, *(sc.get("shots") or [])]:
            for s in src_of(x):
                if s.get("commons") and name(s["commons"]) not in known:
                    out.setdefault(name(s["commons"]), i)
    return [(i, k) for k, i in out.items()]


KIT = {"phone": ("휴대폰", r"휴대폰|스마트폰|핸드폰|아이폰|갤럭시|폰 화면"), "car": ("자동차", r"자동차|택시|승용차|세단|SUV|전기차"),
       "paper": ("종이", r"용지|영수증|통지서|고지서|계약서|종이|서류")}


def by_hand(spec):
    """완성 모형(kits.py)이 있는데 조각으로 쌓은 물건: [(장면, 모형 이름, 우리말)]."""
    out = []
    for i, sc in enumerate(spec.get("scenes") or [], 1):
        for v in [sc.get("visual") or {}, *(sc.get("shots") or [])]:
            parts = [p for p in v.get("parts") or [] if isinstance(p, dict)]
            if v.get("type") != "object" or v.get("reveal") or v.get("joints") or {p.get("shape") for p in parts} & set(KIT):   # 속을 보여 주거나 움직이는 것은 직접 지은 것이 맞다
                continue
            words = " ".join([str(v.get("title") or ""), *(str(c.get("text") or "") for c in v.get("callouts") or [] if isinstance(c, dict))])
            tall = any(p.get("shape") == "screen" and len(p.get("size") or []) > 1 and p["size"][1] >= p["size"][0] * 1.6 for p in parts)
            wheels = sum((p.get("repeat") or {}).get("n", 1) for p in parts if p.get("shape") == "wheel")
            for k, (ko, rx) in KIT.items():
                if re.search(rx, words) or (k == "phone" and tall) or (k == "car" and wheels == 4):
                    out.append((i, k, ko))
                    break
    return out


def asked(brief):
    """브리프 '되물을 질문' 표의 줄들: [[질문, 답, 장면]]. 장면 칸에 번호가 없으면 대본에서 답하지 않은 질문이다."""
    part = brief.split("## 되물을 질문", 1)[1].split("\n## ", 1)[0] if "## 되물을 질문" in brief else ""
    rows = [[c.strip() for c in ln.strip().strip("|").split("|")] for ln in part.split("\n") if ln.strip().startswith("|")]
    return [r for r in rows if len(r) >= 3 and r[0] != "질문" and not re.fullmatch(r"[\s:\-]*", r[0])]


def others(spec, slug):
    """최근 7일 같은 계정, 그리고 같은 날 다른 계정의 스펙: [(slug, spec)]."""
    m = re.match(r"(\d{4}-\d\d-\d\d)-", slug)
    if not m:
        return []
    day, out = date.fromisoformat(m.group(1)), []
    for f in sorted((ROOT / "briefs").glob("*.video.json")):
        s = f.name[:-len(".video.json")]
        k = re.match(r"(\d{4}-\d\d-\d\d)-([a-z]+)", s)
        if not k or s == slug:
            continue
        gap = day - date.fromisoformat(k.group(1))
        if not timedelta(0) <= gap <= timedelta(7):
            continue
        try:
            o = json.loads(f.read_text(encoding="utf-8"))
        except ValueError:
            continue
        if o.get("account") == spec.get("account") or gap == timedelta(0):
            out.append((s, o))
    return out


def check(spec, slug, brief=""):
    bad, look = [], []
    cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8")).get("script", {})
    lim = {**cfg, **(cfg.get("by_account", {}).get(spec.get("account")) or {})}
    scenes = spec.get("scenes") or []
    if not scenes:
        return ["장면이 없다"], [], "장면 없음"
    say = [s.get("say", "") for s in scenes]
    cap = [s.get("caption") or s.get("say", "") for s in scenes]
    pics, secs = timing(spec)
    n = sum(map(len, say))
    first, v0 = cap[0].strip(), scenes[0].get("visual") or {}

    # 길이는 정해 두지 않는다 (2026-12-30 사용자 결정). 위로는 쇼츠 한도 3분, 아래로는 덜 푼 것이 없는지만 본다
    if n > lim.get("max_chars", 1300):
        bad.append(f"내레이션 {n}자(약 {secs:.0f}초): {lim.get('max_chars', 1300)}자를 넘으면 3분이 넘어 유튜브 쇼츠가 아니게 될 수 있다. 큰 궁금증과 상관없는 걸음을 뺀다")
    elif n < lim.get("short_chars", 400):
        look.append(f"내레이션 {n}자(약 {secs:.0f}초)로 짧다. 되물을 질문 가운데 답하지 않은 것이 없나. 다 답했으면 그대로 둔다 (늘리려고 같은 말을 되풀이하지 않는다)")
    twin = [(j + 1, i + 1) for i in range(len(cap) - 1) for j in range(i) if min(alike(cap[i], cap[j]), alike(cap[j], cap[i])) > 0.5]
    if twin:
        bad.append("같은 말을 되풀이한다: " + ", ".join(f"장면 {a}와 {b}" for a, b in twin) + ". 새로 알게 되는 것이 없는 문장은 뺀다")

    # 시작: 인지충돌·비주얼 훅·호기심갭
    if re.match(r"(오늘은|오늘부터|여러분|혹시|최근|지난|요즘|어제|\d{1,2}월|\d{4}년|\d{1,2}일)", first):
        bad.append(f"첫 문장이 날짜나 인사로 시작한다: \"{first}\". 어긋나는 사실이나 주인공부터 말한다")
    if len(first) > 36:
        bad.append(f"첫 문장이 {len(first)}자다. 30자 안쪽(3초)으로 줄인다")
    elif len(first) > 30:
        look.append(f"첫 문장이 {len(first)}자다. 30자 안쪽이면 3초 안에 끝난다")
    if not CLASH.search(first):
        look.append(f"첫 문장이 뉴스 알림처럼 들린다: \"{first}\". 상식과 어긋나는 점(인지충돌)과 비워 둔 말(호기심갭)이 있나")
    if spec.get("account") == "sports":
        seen = [x.get("visual") or {} for x in shots.flatten(spec)["scenes"]]
        names = {str(x.get(k) or "").strip() for x in seen for k in ("name", "speaker")} - {""}
        if not names:
            look.append("선수 이름이 붙은 그림이 없다. 주인공 한 명을 정했나")
        elif not any(flat(w) in flat(first) for x in names for w in x.split() if len(w) >= 2):   # '토마스 뮐러'는 '뮐러'만 말해도 된다
            bad.append(f"첫 문장에 주인공 이름({', '.join(sorted(names))})이 없다. 이름과 뒤집힌 결과를 같이 말하며 연 편은 평균 83~87%까지 봤고, 팀·기록으로 연 편은 35~45%였다")
    t0 = v0.get("type")
    if t0 in ("message", "points", "compare", "chart", "chat", "swarm", "flow"):
        bad.append(f"첫 그림이 {t0}다. 사건 3D(창고 영상), 주인공의 행동(act), 확인해 둔 진짜 영상 중에서 고른다")
    elif t0 in TEXTY and not v0.get("bg") and not v0.get("photo"):
        bad.append(f"첫 그림이 뒤에 사진이 없는 글자 화면({t0})이다")
    elif t0 == "photo" and "stock" in (v0.get("src") or {}):
        bad.append("첫 그림이 스톡 사진이다. 움직이는 영상(사건 3D·확인해 둔 영상)으로 열고, 주인공의 진짜 사진은 둘째 그림으로 둔다")
    if t0 in ("clip", "photo") and v0.get("lines"):
        bad.append("첫 그림 위에 큰 글자(lines)가 있다. 큰 제목이 이미 위에 떠 있으니 뺀다")
    if len(pics) > 1 and pics[0][3] > 3.5:
        bad.append(f"첫 그림이 약 {pics[0][3]:.1f}초 동안 안 바뀐다. 3초 안에 둘째 그림이 나오게 shots를 넣거나 첫 문장을 줄인다")

    # 제목
    title = [x for x in (spec.get("title_bar") or "").split("\n") if x.strip()]
    if len(title) != 2:
        bad.append(f"큰 제목(title_bar)은 두 줄이어야 한다 (지금 {len(title)}줄)")
    if any(len(x) > 13 for x in title):
        bad.append("큰 제목 한 줄이 13자를 넘어 글자가 작아진다. 10자 안쪽으로 줄인다")
    story = spec.get("story") if isinstance(spec.get("story"), dict) else {}
    if story.get("answer") and alike(" ".join(title), story["answer"]) > 0.7:
        look.append("큰 제목이 답을 미리 말하는 것 같다. 궁금증 쪽을 쓴다")
    if alike(" ".join(title), first) > 0.9:
        look.append("큰 제목이 첫 문장과 거의 같다. 다른 말로 바꾸면 정보가 하나 늘어난다")

    # 이야기: 답 → 반전 → 결말
    if not story:
        bad.append("story 칸이 없다 (clash·gap·answer·twist·ending)")
    else:
        lost = [k for k in ("clash", "gap", "answer") if not story.get(k)]
        if lost:
            bad.append(f"story에 빈 칸이 있다: {', '.join(lost)}")
    ans = [i for i, s in enumerate(scenes) if s.get("beat") == "answer"]
    tw = [i for i, s in enumerate(scenes) if s.get("beat") == "twist"]
    if not ans:
        bad.append('답 장면에 "beat":"answer"가 없다')
    if len(tw) > 1:
        bad.append(f"반전 장면이 {len(tw)}개다. 하나만 둔다")
    if story.get("twist") and not tw:
        bad.append('story에 반전이 있는데 "beat":"twist" 장면이 없다 (멎었다가 쿵 하는 전환이 안 붙는다)')
    if story and not story.get("twist"):
        look.append("반전이 없다. 답이 나온 자리에 붙일 확인된 사실이 정말 없나")
    if ans and tw:
        if tw[0] != ans[-1] + 1:
            bad.append(f"반전(장면 {tw[0] + 1})이 답(장면 {ans[-1] + 1}) 바로 다음이 아니다")
        a, b = [p for p in pics if p[0] == ans[-1] + 1][-1][4], [p for p in pics if p[0] == tw[0] + 1][0][4]
        if a.get("type") == b.get("type") and a.get("type") not in ("clip", "photo"):
            look.append(f"답과 반전의 그림 종류가 같다({a.get('type')}). 확 다른 그림이어야 뒤집히는 느낌이 난다")
    if ans:
        at = [p for p in pics if p[0] == ans[-1] + 1][0][2] / max(1, secs)
        if at < 0.4:
            bad.append(f"답이 전체의 {at * 100:.0f}% 지점에서 벌써 나온다. 궁금한 채로 45~75%까지 간다: 답 앞에 '그런데 더 이상한 것' 한 걸음을 넣거나, 답 뒤의 설명을 앞으로 옮긴다")
        elif at > 0.82:
            look.append(f"답이 전체의 {at * 100:.0f}% 지점에서야 나온다. 45~75%쯤이 좋다")
    if tw:
        s = cap[tw[0]]
        if not re.match(r"\s*(그런데|근데|하지만|정작|사실)", s):
            look.append(f"반전 문장이 \"그런데\"로 시작하지 않는다: \"{s}\"")
        if len(s) > 46:
            look.append(f"반전 문장이 {len(s)}자다. 40자 안쪽 한 문장이 세다")
        table = brief.split("## 팩트체크", 1)[-1].split("\n## ", 1)[0] if "## 팩트체크" in brief else ""
        if table and "(반전" not in table and max((alike(story.get("twist") or s, r.split("|")[1]) for r in table.split("\n") if r.count("|") >= 3), default=0) < 0.3:
            look.append("팩트체크 표에 반전 문장이 안 보인다. 확인한 출처를 한 줄로 넣는다")

    # 결말
    end, last, vl = story.get("ending"), cap[-1].strip(), scenes[-1].get("visual") or {}
    raw = [x for s in scenes for x in [s.get("visual") or {}, *(s.get("shots") or [])]]
    if story and end not in ENDINGS:
        bad.append("story.ending은 catharsis(카타르시스)·cliffhanger(클리프행어)·mirror(미러링) 중 하나다")
    if any(ASK.search(x) for x in cap[-2:]):
        bad.append(f"끝에서 저장·팔로우·댓글을 부탁한다: \"{last}\"")
    if vl.get("type") == "message" and not vl.get("bg"):
        bad.append("마지막 그림이 빈 바탕의 정리 글자(message)다. 결말에 맞는 사건·사진·첫 장면 다시 보기로 바꾼다")
    if last.startswith("여러분") or re.search(r"여러분(이라면|의 생각|은 어떻게)", last):
        look.append("마지막이 시청자에게 의견을 묻는 말이다. 이야기를 맺는 말로 바꾼다")
    if re.search(r"다음 (편|영상)|이어서 알려|곧 알려", last):
        bad.append("다음 편을 약속하며 끝난다. 지킬 수 없는 약속은 하지 않는다")
    if end == "mirror" and not any(x.get("type") == "again" for x in raw[-3:]) and alike(last, first) < 0.3:
        bad.append('미러링인데 첫 장면 다시 보기({"type":"again"})도, 첫 문장의 말도 돌아오지 않는다')
    if end == "cliffhanger" and not re.search(r"\d+월|\d+일|내년|다음|까지|끝나|정해|결정|발표|열려|시행|\?", last):
        look.append("클리프행어인데 다음에 정해질 날짜나 갈림길이 마지막 문장에 없다")
    if end == "catharsis" and len(last) > 28:
        look.append(f"카타르시스의 마지막 문장이 {len(last)}자다. 짧게 끊을수록 시원하다")
    ends = [(s, o["story"]["ending"], o.get("account")) for s, o in others(spec, slug) if (o.get("story") or {}).get("ending")]
    turn = lambda x: (x[:10], x[11:] != "econ", x)   # 올라가는 차례: 07시 미국 주식이 그날 첫 편
    before = sorted((e for e in ends if e[2] == spec.get("account") and turn(e[0]) < turn(slug)), key=lambda e: turn(e[0]))
    if before and before[-1][1] == end:
        bad.append(f"같은 계정의 바로 앞 영상({before[-1][0]})도 {ENDINGS.get(end, end)} 결말이다. 셋 중 다른 것으로 바꾼다")
    same = [s for s, e, _ in ends if s[:10] == slug[:10] and e == "mirror"]
    if end == "mirror" and len(same) >= 2:
        bad.append(f"오늘 미러링으로 끝나는 영상이 벌써 둘이다 ({', '.join(same)}). 카타르시스나 클리프행어로 맺는다")

    # 가운데: 걸음
    turns = sum(len(TURN.findall(x)) for x in cap)
    if turns < max(2, round(secs / 22)):
        look.append(f"\"그런데\"·\"그래서\"처럼 이야기가 꺾이는 자리가 {turns}번뿐이다 (20초에 한 번은 있어야 한다). 사실을 차례로 읽고 있지 않나")
    many = [i + 1 for i, x in enumerate(cap) if len(re.findall(r"\d[\d,.]*", x)) >= 3]
    if many:
        bad.append(f"한 문장에 숫자가 셋 이상이다 (장면 {', '.join(map(str, many))}). 하나만 말하고 나머지는 캡션으로 보낸다")

    # 그림
    kinds = [p[4].get("type") for p in pics]
    long = [p for p in pics if p[3] - p[2] > (6.3 if p[4].get("type") in SLOW or p[4].get("kind") == "settings" or flow_of(p[4]) or p[4].get("joints") or p[4].get("reveal") else 4.2)]
    if long:
        bad.append("한 그림이 너무 오래 머문다: " + ", ".join(f"장면 {p[0]}{f'의 {p[1]}번째' if p[1] > 1 else ''}({p[4].get('type')} 약 {p[3] - p[2]:.1f}초)" for p in long) + ". shots로 나눈다")
    short = [p for p in pics if p[3] - p[2] < 1.0]
    if short:
        look.append("너무 빨리 지나가 못 알아볼 그림: " + ", ".join(f"장면 {p[0]}의 {p[1]}번째(약 {p[3] - p[2]:.1f}초)" for p in short))
    quick = [p for p in pics if 1.0 <= p[3] - p[2] < shots.read_time(p[4]) - 0.05]
    if quick:
        look.append("글자를 다 읽기 전에 지나가는 화면: " + ", ".join(f"장면 {p[0]}의 {p[1]}번째({p[4].get('type')} 약 {p[3] - p[2]:.1f}초)" for p in quick) + ". cue를 더 앞의 말로 옮긴다")
    for i, k, m in unseen(spec, pics):
        bad.append(f"장면 {i}의 {k}번째 그림: 표시({m.get('text') or m.get('shape', 'circle')})가 찍히자마자 다음 그림으로 바뀌어 안 보인다. 표시의 when(지금 \"{m['when']}\")은 다음 그림의 cue보다 앞에 나오는 말로 적는다")
    for i, k, ko in by_hand(spec):
        look.append(f"장면 {i}: {ko} 모형을 조각으로 쌓았다. 완성 모형 {{\"shape\":\"{k}\",…}}을 쓴다" + (" (버스·트럭·오토바이면 그대로)" if k == "car" else ": 화면·글씨까지 그려 준다"))
    for a, b in rebuilt(spec):
        look.append(f"같은 물건을 같은 배경으로 두 번 보여 준다 (장면 {a}, 장면 {b}). 뒤 장면은 달라진 모습(움직임·결과)이나 다른 그림으로 바꾼다")
    avg = secs / max(1, len(pics))
    if avg > 3.2:
        bad.append(f"그림이 평균 {avg:.1f}초마다 바뀐다. 1.5~3초가 되게 shots를 더 넣는다")
    most = 2 + max(0, int((secs - 35) // 25))   # 35초에 2개, 1분에 3개, 1분 25초에 4개
    if sum(k in NUMBERS for k in kinds) > most:
        bad.append(f"숫자 화면(stat·compare·chart·swarm)이 {sum(k in NUMBERS for k in kinds)}개다. 이 길이에는 {most}개까지")
    if kinds.count("points") > 1 + (secs >= 70):
        bad.append(f"목록 화면(points)이 {kinds.count('points')}개다. 이 길이에는 {1 + (secs >= 70)}개까지")
    shows = sum(k in EXPLAIN for k in kinds)
    if secs >= 50 and shows < secs // 25:
        look.append(f"까닭을 눈으로 보여 주는 그림(chart·map·flow·scale·object·screen·tactic)이 {shows}개다. 이 길이면 {int(secs // 25)}개는 있어야 말로만 설명하지 않는다")
    bare = sorted({p[0] for p in pics if p[4].get("type") in TEXTY and not p[4].get("bg") and not p[4].get("photo")})
    if bare:
        bad.append(f"뒤에 사진이 없는 글자 화면: 장면 {', '.join(map(str, bare))}. 말에 나온 사람·회사·물건의 사진이나 맞는 3D 영상을 bg로 깐다")

    # 인물은 사건일 때만, 핵심은 실물로
    acts = [(p[0], p[4]) for p in pics if p[4].get("type") == "act"]
    top = ACT_MAX.get(spec.get("niche"), ACT_MAX.get(spec.get("account"), 1)) + (secs >= 60) + (secs >= 110)
    if len(acts) > top:
        bad.append(f"블록 인물(act)이 {len(acts)}번 나온다 (장면 {', '.join(str(i) for i, _ in acts)}). 이 분야·길이에는 {top}번까지다. 말에 나온 물건을 짓거나(object) 진짜 사진·사건 3D·설정 화면으로 바꾼다")
    stand = [(i, v) for i, v in acts if v.get("who") in NARRATOR and v.get("do") in STANDING and not v.get("reenact")]
    if stand:
        bad.append("설명하려고 세워 둔 인물: " + ", ".join(f"장면 {i}({v.get('who')}·{v.get('do') or 'talk'})" for i, v in stand) + ". 그 말이 가리키는 것 자체를 보여 준다")
    dos = [(v.get("who"), v.get("do")) for _, v in acts]
    if len(set(dos)) < len(dos):
        bad.append("같은 인물이 같은 동작을 두 번 한다: " + ", ".join(sorted({f"{w}·{d}" for w, d in dos if dos.count((w, d)) > 1})) + ". 다른 그림으로 바꾼다")
    if ans:
        shown = [p[4] for p in pics if p[0] - 1 in ans]
        if all((v.get("type") in CARDS and not v.get("bg")) or (v.get("type") == "act" and v.get("do") in STANDING) for v in shown):
            bad.append(f"답 장면({', '.join(str(i + 1) for i in ans)})이 글자 카드나 서 있는 인물뿐이다. 왜 그런지가 눈에 보이게 그 물건·장소·움직임을 object·photo·screen·map으로 보여 준다")
    if spec.get("account") == "aitech" and not {"object", "screen"} & set(kinds):
        bad.append("AI·테크 편에 직접 지은 물건(object)도 설정 화면(screen)도 없다. 이야기의 핵심(어디가 어떻게 되어서 그런가)을 object로 지어 보여 준다")
    real = sum(bool(s.get("commons") or s.get("kogl") or s.get("commons_search")) for x in raw for s in src_of(x))
    if not real:
        bad.append("진짜 사진이 한 장도 없다. assets.py photos(확인해 둔 목록)에서 그 기관·회사·장소를 고르고, 없으면 find로 찾는다 (find가 막히면 commons_search로 적어 둔다)")
    blur = not_looked(spec)
    if blur:
        bad.append(f"눈으로 안 본 사진 {len(blur)}장 (장면 {', '.join(str(i) for i, _ in blur)}). 한 번에 열어 말한 것이 한눈에 보이는지, 다른 곳으로 보이지 않는지 확인한다: "
                   "python3 scripts/video/assets.py look " + " ".join(f'"{k}"' for _, k in blur) + " (막혀서 못 본 사진은 assets.py photos 목록의 것으로 바꾼다)")
    stock, room = sum("stock" in s for x in raw for s in src_of(x)), 2 + (secs >= 60) + (secs >= 90)
    if stock > room:
        look.append(f"스톡 자료가 {stock}개다. 이 길이에는 {room}개까지")
    seen = json.loads((ROOT / "scripts/video/clips.json").read_text(encoding="utf-8"))["clips"]   # 눈으로 확인해 둔 스톡 영상
    for i, sc in enumerate(scenes, 1):   # 이름이 아닌 흔한 말("Basketball rim")로 찾으면 엉뚱한 사진이 골라진다
        for q in (s["commons_search"] for x in [sc.get("visual") or {}, *(sc.get("shots") or [])] for s in src_of(x) if s.get("commons_search")):
            w = str(q).split()
            if re.fullmatch(r"[A-Za-z' \-]+", str(q)) and not any(t[0].isupper() for t in w[1:]) and (len(w) > 1 or w[0].islower()):
                near = [f"{k} {c['see']}" for k, c in seen.items() if {t.lower() for t in w} & set(c.get("en", "").lower().split())][:3]
                look.append(f"장면 {i}: commons_search \"{q}\"는 고유한 이름이 아니라서 엉뚱한 사진이 골라지기 쉽다. " + (f"확인해 둔 영상에서 고른다: {', '.join(near)}" if near else "find로 찾은 File: 이름이나 assets.py clips 목록의 번호로 바꾼다"))
    films = [(i, s) for i, sc in enumerate(scenes, 1) for x in [sc.get("visual") or {}, *(sc.get("shots") or [])] for s in src_of(x)
             if s.get("stock") and (x.get("type") == "clip" or s.get("video"))]
    blind = sorted({i for i, s in films if not s.get("id")})
    if blind:
        bad.append(f"스톡 영상에 번호(id)가 없다 (장면 {', '.join(map(str, blind))}). assets.py clips 목록에서 말에 맞는 것의 번호를 적고, 없으면 사진·3D 영상으로 바꾼다")
    strange = sorted({f"{s['id']}(장면 {i})" for i, s in films if s.get("id") and str(s["id"]) not in seen})
    if strange:
        bad.append(f"눈으로 확인한 목록에 없는 스톡 번호: {', '.join(strange)}. assets.py clips 목록의 번호로 바꾼다")
    for k, at in twice(spec):
        bad.append(f"한 영상에서 같은 자료를 두 번 쓴다: {k} (장면 {', '.join(map(str, at))})")
    for i, name in off_topic(spec):
        bad.append(f"장면 {i}: 뒤에 깐 창고 영상 {name}이 그 말과 상관없다. 말에 나온 것의 사진·영상으로 바꾼다")
    for i, had, want in wrong_shot(spec):
        bad.append(f"장면 {i}: " + ("빗나간 슛을 말하는데 공이 들어가는 영상" if had == "swish" else "들어간 슛을 말하는데 공이 튕겨 나오는 영상") + f"({had})이 나온다. {want}로 바꾼다")
    bad += [f"장면 {i}: 그림은 {a}인데 이야기는 {b}이다 (act의 sport를 맞춘다)" for i, a, b in wrong_racket(spec)]
    b, l = wrong_score(spec)
    bad, look = bad + b, look + l
    names = json.loads((ROOT / "video/public/cine/cine.json").read_text(encoding="utf-8"))
    for x in raw:
        for s in src_of(x):
            if s.get("cine") and s["cine"] not in names:
                bad.append(f"창고에 없는 3D 영상 이름: {s['cine']}")
    for i, sc in enumerate(scenes, 1):
        words = flat(cap[i - 1])
        for x in [sc.get("visual") or {}, *(sc.get("shots") or [])]:
            if isinstance(x.get("cue"), str) and flat(x["cue"]) not in words:
                bad.append(f"장면 {i}: cue \"{x['cue']}\"가 자막에 없다")
            for m in marks_of(x):
                at = m.get("at")
                if m.get("shape", "circle") not in MARKS:
                    bad.append(f"장면 {i}: 없는 표시 모양 {m.get('shape')} (circle·arrow·x·stamp·box)")
                if at is not None and not (isinstance(at, list) and len(at) == 2 and all(isinstance(q, (int, float)) and 0 <= q <= 1 for q in at)):
                    bad.append(f"장면 {i}: 표시 자리 at은 [0~1, 0~1]이다: {at}")
                elif at and (x.get("type") not in ("photo", "clip", "again") or (x.get("type") == "clip" and any(c.get("cine") for c in src_of(x)))) and not 0.21 <= at[1] <= 0.68:
                    look.append(f"장면 {i}: 표시 자리 {at}은 제목이나 자막에 가린다. 3D 영상·글자 화면에서 보이는 곳은 세로 0.21~0.68이다")
                if isinstance(m.get("when"), str) and flat(m["when"]) not in words:
                    bad.append(f"장면 {i}: 표시의 when \"{m['when']}\"가 자막에 없다")
                if m.get("shape") == "stamp" and not 1 <= len(m.get("text") or "") <= 6:
                    bad.append(f"장면 {i}: 도장 글자는 1~6자다: \"{m.get('text') or ''}\"")
    mine = used(spec)
    for s, o in others(spec, slug):
        if s[:10] != slug[:10] and date.fromisoformat(slug[:10]) - date.fromisoformat(s[:10]) > timedelta(REUSE_DAYS):
            continue
        same = [f"{k}(장면 {mine[k]})" for k in used(o) if k in mine]
        if same:
            bad.append(f"{s}에서 쓴 자료를 또 쓴다: {', '.join(same)}")

    # 우리 성과에서 얻은 교훈 (data/lesson_checks.json). 글로만 적어 둔 교훈은 여러 번 어겼다
    rules, wrong = lesson_checks.load()
    bad += wrong
    for c in rules:
        why = lesson_checks.broken(c, spec) if slug[:10] >= c.get("since", "") else None
        if why:
            (bad if c.get("level") == "규칙" else look).append(f"[교훈 {c['id']}] {lesson_checks.SPOT[c['where']]}에 {why}. {c['why']} (근거: {c.get('from', '없음')})")

    if brief:
        for h in ("## 이야기 설계", "## 되물을 질문", "## 첫 문장 후보"):
            if h not in brief:
                bad.append(f"브리프에 '{h[3:]}' 칸이 없다")
        if slug[:10] >= "2027-01-02" and not re.search(r"우리 기록\s*:\s*\S", brief):
            bad.append("브리프 '왜 이 주제인가'에 '우리 기록:' 줄이 없다. python3 scripts/scoreboard.py를 돌려 잘 붙잡은 우리 편과 놓친 편에서 무엇을 같게·다르게 했는지 적는다")
        rows = asked(brief)
        if "## 되물을 질문" in brief and len(rows) < 6:
            look.append(f"되물을 질문이 {len(rows)}개다. 이야기를 들은 사람이 이어서 물을 것을 6개 넘게 적고 답을 찾는다")
        left = [r[0] for r in rows if not re.search(r"\d", r[-1])]
        if left:
            look.append("대본에서 답하지 않은 질문: " + " / ".join(left) + ". 확인된 답이 있으면 넣는다")
    line = (f"내레이션 {n}자(약 {secs:.0f}초) · 장면 {len(scenes)} · 그림 {len(pics)}(평균 {avg:.1f}초) · 진짜 사진 {real} · "
            f"숫자·목록 화면 {sum(k in NUMBERS or k == 'points' for k in kinds)} · 결말 {ENDINGS.get(end, '미정')}")
    return bad, look, line


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    code = 0
    for a in sys.argv[1:]:
        f = Path(a) if a.endswith(".json") else ROOT / "briefs" / f"{a}.video.json"
        spec = json.loads(f.read_text(encoding="utf-8"))
        slug = f.name[:-len(".video.json")]
        md = f.with_name(f"{slug}.md")
        bad, look, line = check(spec, slug, md.read_text(encoding="utf-8") if md.exists() else "")
        print(f"[{slug}] {line}")
        for name, rows in (("고칠 것", bad), ("살펴볼 것", look)):
            if rows:
                print(f"{name} ({len(rows)})")
                for r in rows:
                    print(f"  - {r}")
        if not bad and not look:
            print("이야기 규칙을 모두 지켰다")
        code = code or (1 if bad else 0)
    sys.exit(code)


if __name__ == "__main__":
    main()
