# 쇼츠 기획 비서: 매일 아침 실행 지침

이 문서는 매일 아침 예약 실행되는 Claude가 따르는 작업 순서다. 목표는 **오늘 올릴 쇼츠·릴스 1편의 기획안**(주제, 훅, 45초 대본, 팩트체크, 캡션)을 만들어 `briefs/YYYY-MM-DD.md`에 저장하고, 진행 과정을 실행 보드에 실시간으로 남기는 것이다.

- 프로젝트 폴더: 이 파일이 있는 폴더. 모든 경로는 여기 기준이다.
- 콘텐츠 언어: 한국어. 대상: 인스타그램 릴스 + 유튜브 쇼츠 (세로 9:16, 45초 안팎).
- 분야: `config.json`의 niches (AI, 테크, 금융·주식 시황, 정치, 여가 생활).
- 시간대: 한국 시간(KST, +09:00).

## 0. 시작 준비

0. 실행 환경을 확인한다: `uname -s`.
   - `Darwin`(사용자의 Mac): Python 3.10에 인증서가 따로 설정돼 있지 않다. 모든 셸 명령 앞에 `export PATH="$HOME/Library/Python/3.10/bin:$PATH" SSL_CERT_FILE=/etc/ssl/cert.pem;`를 붙인다.
   - `Linux`(클라우드 예약 실행): 붙일 것 없다. YouTube API 키는 클라우드 환경의 네트워크 비밀값이라 세션 안에서는 보이지 않는다. 스크립트는 키 없이 요청하고, 프록시가 `www.googleapis.com` 요청에 키 헤더를 붙인다. 403이 나오면 비밀값 설정 문제로 보고 research를 failed로 기록한다. watch 스킬, 보드 기록 도구, PushNotification이 없을 수 있는데, 없으면 해당 부분만 건너뛰고 브리프의 "실행 메모"에 적는다.
1. 오늘 날짜와 현재 시각(KST)을 확인한다: `TZ=Asia/Seoul date '+%Y-%m-%d %H%M %Y-%m-%dT%H:%M:%S+09:00'`
2. 실행 id = `YYYY-MM-DD-HHMM` (시작 시각). 같은 날 다시 돌려도 새 id라서 기록이 겹치지 않는다.
3. 읽기: `config.json`, `data/content_map.json`, `data/hook_bank.json`, `data/lessons.md`, 그리고 `briefs/`의 최근 7일 파일 목록. 있으면 `data/feedback.md`(사용자가 텔레그램에 남긴 의견)와 `data/approvals.json`(어떤 예시안을 승인했는지)도 읽는다. 피드백은 교훈보다 우선한다.
4. 실행 보드에 시작을 기록한다 (아래 "실행 보드 기록 규칙" 참고).

## 실행 보드 기록 규칙

진행 상황은 claude.ai 페이지 "쇼츠 기획 비서"에 실시간으로 보인다. `mcp__claude-artifacts__db_write` 도구로 기록한다 (도구가 안 보이면 ToolSearch로 `db_write`를 찾아 불러온다). ToolSearch로도 없으면 이번 실행은 보드 기록을 통째로 건너뛰고, 브리프 "실행 메모"에 "보드 기록 도구 없음"이라고 적는다.

- slug: `d3a5a77b-4cdd-4c62-84ef-f488f831cd8d`
- 실행 문서: `runs/{실행id}` = `{date, started_at, status, finished_at?, topic?, brief?, note?}`
- 단계 문서: `runs/{실행id}/nodes/{단계id}` = `{status, started_at, finished_at?, summary, text?, items?, attempt?}`
  - status: `running` | `done` | `failed` | `skipped`
  - summary: 노드에 보이는 한 줄 (40자 이내)
  - text: 긴 결과(대본 등), 4000자 이내
  - items: 목록 결과, 최대 12개. 각 항목 `{title, meta?, badge?, url?}` (url은 https만)
- 단계 id 순서: `trigger` → `research` → `outlier` → `hooks` → `strategy` → `script` → `factcheck` → `passes` → `caption` → `save`
- 시각은 모두 `2026-12-10T06:00:12+09:00` 형식.

쓰는 방법:
- 새 문서는 `op: "set"`, ifVersion 없이 쓴다.
- 이미 쓴 문서를 바꿀 때는 `op: "update"`와 **직전 쓰기 결과의 version**을 ifVersion으로 넣는다. 결과의 `results` 배열은 ops 순서대로 version을 돌려준다. 단계 문서는 보통 running 기록(version 1) 다음에 done 기록(ifVersion 1)이다.
- 단계가 넘어갈 때는 한 번의 db_write에 두 ops를 함께 보낸다: 끝난 단계 `update`(done) + 다음 단계 `set`(running).
- db_write는 한 번에 하나씩 보내고, 실패해도 기획 작업은 계속한다 (보드는 보조 수단이다). 실패하면 마지막에 브리프의 "실행 메모"에 한 줄 남긴다.

시작할 때 한 번에 보낼 ops 예시:
```json
[
 {"op":"set","path":"runs/2026-12-10-0600","data":{"date":"2026-12-10","started_at":"2026-12-10T06:00:12+09:00","status":"running"}},
 {"op":"set","path":"runs/2026-12-10-0600/nodes/trigger","data":{"status":"done","started_at":"2026-12-10T06:00:12+09:00","finished_at":"2026-12-10T06:00:12+09:00","summary":"예약 실행 시작"}},
 {"op":"set","path":"runs/2026-12-10-0600/nodes/research","data":{"status":"running","started_at":"2026-12-10T06:00:13+09:00"}}
]
```
수동으로 돌린 경우 trigger summary는 "수동 실행"으로 쓴다.

## 1. 리서치 에이전트 (`research`)

`python3 scripts/research_youtube.py` 를 실행한다.
- 성공하면 `data/research/오늘.json`이 생긴다. done 기록: summary `후보 N개·채널 M개 확인`, items = 분야별 상위 아웃라이어 최대 12개 `{title: 영상 제목, meta: "채널 · 조회수 · 평소 중앙값", badge: "12.3x", url}`.
- 키가 없거나 API 오류면 status `failed`, summary에 이유. 그래도 멈추지 말고 웹 검색만으로 2~6단계를 진행한다 (outlier 단계는 `skipped`).

추가로 **금융·주식 시황**은 날마다 내용이 바뀌므로, 웹 검색으로 전날 미국·한국 증시 마감과 주요 이슈를 확인해 둔다. **정치**도 같은 이유로 전날 주요 정치 뉴스(국회 본회의·법안 통과, 대통령·정부 발표, 회담 등)를 웹 검색으로 확인해 둔다. 정치 리서치 결과에는 한쪽 진영 클립 채널이 많으므로, 거기서는 훅의 구조만 가져오고 관점은 가져오지 않는다.

## 2. 아웃라이어 판정 (`outlier`)

평소의 5배(config의 outlier_threshold) 이상인 영상이 몇 개인지 센다.
- 있으면 done, summary `아웃라이어 N개`.
- 하나도 없으면 done, summary `기준 넘는 영상 없음 → 웹 트렌드로 대체`. 이 경우 훅과 주제는 웹 검색 트렌드와 훅 뱅크에서 고른다.

## 3. 훅 에이전트 (`hooks`)

리서치가 실패해 아웃라이어가 없어도 이 단계를 건너뛰지 않는다. 웹 검색으로 이번 주 분야별 인기 쇼츠·릴스 제목을 2~3개 찾아 훅 유형을 분류하고 훅 뱅크에 넣는다 (`verified: false`, url은 실제 영상 주소가 있을 때만).

아웃라이어 상위(분야별 최대 3개)의 **첫 문장(훅)** 을 뽑는다.
- 가능하면 상위 3개는 watch 스킬로 자막을 받아 실제 첫 문장을 확인한다: `python3 ~/.claude/plugins/cache/claude-video/watch/*/skills/watch/scripts/watch.py "<url>" --engine local --detail transcript --no-whisper --sub-lang ko --out-dir /tmp/shorts-hooks` (자막이 없으면 건너뛰고 제목·설명으로 추정했다고 표시).
  - 반드시 `--sub-lang`을 영상 언어에 맞춰 넣는다 (한국어 `ko`, 영어 `en`). 빼면 엉뚱한 언어의 자동 번역 자막이 잡힌다.
  - 출력에서 `## Transcript` 아래 처음 몇 줄만 보면 된다.
  - `HTTP Error 429`(유튜브가 잠시 요청을 막음)가 나오면 나머지 영상은 자막을 시도하지 말고 제목으로 대신한다.
  - watch.py 경로가 없으면(클라우드 실행) 자막 확인은 통째로 건너뛰고 모두 제목·설명 기준으로 쓴다 (`verified: false`).
- 각 훅의 유형을 분류한다: 질문형 / 스토리형 / 통념깨기형 / 숫자형 / 경고형 / 비교형 / 결과먼저형.
- `data/hook_bank.json`에 추가한다 (같은 url은 넣지 않음). 항목: `{saved_at, niche, hook, hook_type, source_title, url, views, ratio, verified: 자막확인여부}`.
- 다른 사람의 문장을 그대로 쓰지 않는다. 저장하는 것은 **구조와 유형**이고, 대본에서는 새 문장으로 쓴다.
- done 기록: summary `훅 N개 저장`, items `{title: 훅 문장, meta: "출처 채널 · 분야", badge: 유형, url}`.

## 4. 전략 에이전트 (`strategy`)

오늘의 주제 1개와 대안 2개를 고른다.
- 기준: 남들에게 통했고(아웃라이어·트렌드), 내가 아직 안 만들었고(`content_map.json`), 교훈(`lessons.md`)에 맞는 것.
- 균형: 최근 7일 같은 분야가 3회(config의 max_same_niche_in_7_days) 이상이면 그 분야는 피한다. 계정 초기이므로 분야를 고르게 돌린다.
- config에서 `"enabled": false`인 분야는 리서치하지 않으므로 주제로도 고르지 않는다.
- 금융·주식 시황은 평일에는 전날 마감 기준 시황, 주말에는 한 주 정리로 잡는다.
- 정치는 전날 실제로 있었던 일(무엇이 통과·발표·합의됐나)을 쉽게 풀거나, 국회·예산·선거처럼 제도가 돌아가는 방식을 설명하는 주제로 잡는다. 사람에 대한 평가나 진영 싸움 자체를 주제로 삼지 않는다.
- done 기록: summary `오늘: {주제}`, items 3개 `{title: 주제, meta: 고른 이유, badge: "선택" 또는 "대안"}`.

## 5. 대본 에이전트 (`script`)

- 45초 안팎, 한국어 구어체, 320자 이내 (config의 script).
- 구조: 0~3초 훅 (검증된 유형을 새 문장으로) → 핵심 2~3개 → 마무리 한 줄 (저장·팔로우 유도는 자연스럽게).
- 장면별로 `[장면 1] 화면: ... / 자막: ... / 내레이션: ...` 형식을 쓴다. 다음 단계(영상 제작)에서 그대로 쓸 수 있게 한다.
- 영상은 블록 3D 캐릭터 그림체로 만든다. 사람이 한 행동(발표·사과·악수·서명·항의 등)이 나오는 대목은 캐릭터가 그 행동을 따라 하는 장면(`act`)으로, 기술·꿀팁 설명은 캐릭터가 소품을 가리키거나 직접 해 보는 장면으로 구성한다. 장면 설명에 누가(직함), 어떤 행동을 하는지 적는다.
- running으로 시작할 때 `attempt: 1`을 넣는다. 팩트체크에서 다시 쓰게 되면 script 문서를 update로 `{"status": "running", "attempt": 2, "started_at": 지금, "finished_at": {"__delete__": true}}`로 바꾼다 (보드의 되돌아가는 화살표가 켜진다). 이때 passes 문서는 running으로 두고 summary에 `수정 N개 → 대본 재작성`을 쓴다.
- done 기록: summary `{유형} 훅 · {글자수}자`, text = 대본 전체.

## 6. 팩트체크 (`factcheck`) → 통과 판정 (`passes`)

- 대본의 모든 수치·사실 주장을 웹 검색으로 확인하고, 출처 URL과 기준 날짜를 붙인다.
- 근거가 없거나 틀리면 고치거나 뺀다. 고쳐야 하면 5단계로 돌아가 **대본 본문을 실제로 다시 쓴다** (최대 2번). 브리프에는 고친 최종 대본만 넣고, "완화 필요" 같은 메모만 남긴 채 원래 문장을 두지 않는다.
- **재연 장면 확인**: `act` 장면에서 실존 인물·기관이 한 것으로 보여 주는 행동(사과, 악수, 서명, 발표 등)은 출처에 그 행동이 실제로 나와 있어야 한다. 확인되지 않으면 행동을 `talk`로 바꾸거나 장면을 일반 설명 장면으로 바꾼다. 하지 않은 말·행동을 지어내지 않는다.
- **정치 콘텐츠 원칙**: 중립을 지킨다. 쟁점이면 양측(여야, 정부와 반대 측)의 공식 입장을 같이 쓰고, 특정 정당·후보를 지지하거나 반대하는 표현, 조롱·비하·별명을 쓰지 않는다. 보도된 사실과 실제 발언만 쓰고(발언은 출처의 표현 그대로, 따옴표와 함께), 수사·재판 중인 일이나 의혹은 "의혹"·"혐의"로 쓰고 확정된 것처럼 쓰지 않는다. 재연은 출처로 확인된 행동만 한다. 선거 후보자가 나오는 재연은 선거일 90일 전부터 쓰지 않고, 선거일 6일 전부터 투표 마감까지는 선거 여론조사 결과를 쓰지 않는다 (공직선거법 제108조).
- **금융 콘텐츠 원칙**: 특정 종목의 매수·매도 권유 금지, 수익 보장·확정 표현 금지, 수치에 기준 시점 명시, 대본 끝이나 캡션에 "투자 권유가 아닌 정보 제공 목적" 고지.
- factcheck done 기록: summary `주장 N개 확인 · 수정 M개`, items `{title: 주장, meta: 출처·날짜 또는 수정 내용, badge: "확인"|"수정"|"삭제", url}`.
- passes done 기록: summary `바로 통과` 또는 `1회 재작성 후 통과`.

## 7. 캡션·해시태그 (`caption`)

- 인스타그램 릴스용: 첫 줄 훅 + 2~3줄 요약 + 해시태그 5~8개.
- 유튜브 쇼츠용: 제목 (40자 이내) + 설명 2줄 + 해시태그 3개 (#shorts 포함).
- 브리프의 `## 캡션` 칸은 텔레그램 봇이 그대로 읽어 "올리기 꾸러미"로 보낸다. 형식을 지킨다: `### 인스타그램 릴스` 아래에 붙여 넣을 캡션 전체(해시태그 포함), `### 유튜브 쇼츠` 아래에 `제목: …` 한 줄, 그다음 `설명: …`(여러 줄 가능, 해시태그는 설명 끝에). 이 칸에는 다른 메모를 섞지 않는다.
- done 기록: items 2개 `{title: 캡션 본문, badge: "릴스"|"쇼츠"}`.

## 8. 저장 (`save`)

1. `briefs/YYYY-MM-DD.md`에 아래 형식으로 저장한다. 같은 날 파일이 있으면 `-2`를 붙인다.
2. 같은 이름으로 **영상 스펙** `briefs/YYYY-MM-DD.video.json`(또는 `-2.video.json`)을 저장한다. 아래 "영상 스펙 형식"을 따른다. 이 파일이 푸시되면 GitHub Actions가 예시안 영상을 만들어 사용자 텔레그램으로 보낸다. 저장 뒤 `python3 -c "import json;json.load(open('경로'))"`로 JSON이 깨지지 않았는지 확인한다.
3. `data/content_map.json`에 추가: `{date, niche, topic, hook, hook_type, status: "planned", brief: 파일경로}`.
4. 실행 문서를 update: `{status: "done", finished_at, topic, brief}`. save 단계 done: summary `briefs/... 저장`.
5. PushNotification 도구가 있으면 한 줄 알림: `오늘의 기획: {주제} ({분야}) · 대본 준비 완료`.

실패로 멈출 때는 해당 단계를 `failed`로, 실행 문서를 `{status: "failed", note: 이유}`로 기록한다.

## 브리프 형식

```markdown
# {날짜} 기획 브리프: {주제}

- 분야: {분야} · 훅 유형: {유형} · 그림체: {추천 그림체}
- 대안 주제: {대안 1}, {대안 2}

## 왜 이 주제인가
{아웃라이어/트렌드 근거 2~3줄, 참고 영상 링크 (research 결과나 hook_bank의 실제 영상 url만 쓴다. 검색 결과 페이지 주소를 만들어 넣지 않는다)}

## 대본 (45초)
{장면별 대본}

## 팩트체크
| 주장 | 결과 | 출처 (기준일) |

## 캡션
### 인스타그램 릴스
### 유튜브 쇼츠

## 실행 메모
{리서치 쿼터 사용량, 건너뛴 단계, 오류 등}
```

## 영상 스펙 형식

예시: `examples/kospi.video.json`(시황), `examples/ai-tip.video.json`(AI 꿀팁), `examples/politics.video.json`(정치 제도 설명). 영상은 코드가 3D 애니메이션으로 그리므로(그림·영상 생성 없음) 화면 요소를 아래 일곱 유형으로만 쓴다. 장면 수와 순서는 대본과 같게 한다.

```json
{
  "date": "YYYY-MM-DD",
  "slug": "브리프 파일 이름 (예: 2026-12-11 또는 2026-12-11-2)",
  "topic": "주제",
  "niche": "ai | tech | market | politics | leisure",
  "label": "화면 위 작은 꼬리표 (예: 오늘의 시황, AI 꿀팁)",
  "title_bar": "화면 위에 계속 떠 있는 제목. 줄바꿈 \n 포함 2줄, 한 줄 12자 이내",
  "footnote": "작은 고지 문구 (금융이면 'YYYY.MM.DD 마감 기준 · 투자 권유가 아닌 정보 제공 목적', 정치면 'YYYY.MM.DD 보도 기준 · 재연 장면은 보도 내용을 바탕으로 한 연출', 아니면 빈 문자열)",
  "scenes": [
    {"say": "TTS가 읽을 문장", "caption": "화면 자막", "visual": {"type": "...", ...}}
  ]
}
```

- `say`: 대본의 내레이션. **숫자·기호를 전부 한글 읽기로** 쓴다 (`1.71%` → `일 점 칠일 퍼센트`, `5,351` → `오천삼백오십일`, `10일` → `십일`, `AI` → `에이아이`, `GPT` → `지피티`). 영어 단어도 한국어 발음으로 쓴다.
- `caption`: `say`와 같은 문장을 숫자·영문 그대로 쓴 것. 자막은 이걸 짧게 끊어 보여 준다.
- `visual` 유형 (글자 수를 지켜야 화면에 들어간다):
  - `hook`: `{"type":"hook","lines":["줄1","줄2"],"highlight":"강조할 부분"}`. 한 줄 9자 이내, 2~3줄. 첫 장면에 쓴다.
  - `stat`: `{"type":"stat","label":"무엇의 수치","value":"+0.25","unit":"%p","delta":"+1.71%","trend":"up|down","note":"기준 시점·한 줄 설명"}`. value는 숫자 하나만 (콤마·소수점·부호 가능, `0~35` 같은 범위는 쓰지 말고 대표 숫자 하나를 value에, 범위는 note에), unit·delta·trend·note는 선택. 금융은 상승 up(빨강), 하락 down(파랑).
  - `compare`: `{"type":"compare","title":"제목","trend":"up","items":[{"label":"항목","value":3.0,"text":"+3%대"}],"note":"한 줄"}`. 항목 2~3개, value는 막대 길이용 숫자.
  - `points`: `{"type":"points","title":"제목","items":["항목1","항목2","항목3"]}`. 항목 2~4개, 각 20자 이내. 꿀팁·순서 설명에 쓴다.
  - `message`: `{"type":"message","lines":["줄1","줄2","줄3"],"highlight":"강조할 부분"}`. 마무리 장면에 쓴다. 한 줄 10자 이내.
  - `chat`: `{"type":"chat","app":"ChatGPT","messages":[{"from":"me","text":"질문"},{"from":"ai","text":"답"}]}`. 휴대폰 화면에 채팅이 뜨는 장면. AI·테크 분야에서 "이렇게 물어보세요" 같은 예시를 보여 줄 때만 쓴다. 메시지 2~3개, 각 30자 이내. 실제 서비스가 그렇게 답했다고 주장하지 말고 누가 봐도 예시인 짧은 문장으로 쓴다.
  - `act`: 블록 3D 캐릭터가 나오는 장면. **영상마다 1~2개 넣는다** (첫 장면 훅과 마지막 마무리 장면 사이). `{"type":"act","who":"politician","name":"국무총리","do":"bow","mood":"serious","set":"podium","reenact":true}`.
    - `who` 외모: `politician`(남, 남색 정장·빨간 넥타이), `politician_f`(여, 정장·올림머리), `elder`(흰머리·안경 원로), `official`(검은 정장·안경 공무원·대변인), `ceo`(정장 경영자), `tech_ceo`(검은 옷 테크 기업 대표), `engineer`(후드티·안경 개발자), `worker`(흰 셔츠 직장인), `student`(학생), `investor`(투자자), `reporter`(기자, 마이크 듦), `traveler`(모자 쓴 여행자), `host`(채널 진행자, 테마 색 후드티). 실존 인물을 닮게 그리지 않는다. 옷 색은 `"colors":{"jacket":"#7A1F2B","tie":"#2F5FB3","hair":"#B9BCC4"}`로 바꿀 수 있지만 정당 색으로 소속을 암시하지 않는다.
    - `do` 동작: `talk`(손짓하며 말하기), `point`(소품을 가리키며 설명, `prop`과 함께), `bow`(고개 숙여 인사·사과), `walk_in`(걸어 들어와 말하기), `wave`(손 흔들기), `cheer`(만세·환호), `clap`(박수), `nod`(끄덕임), `listen`(듣기), `shake_head`(고개 저음·부인), `shrug`(어깨 으쓱), `think`(턱 괴고 고민), `facepalm`(이마 짚기), `worry`(머리 감싸기), `angry`(주먹 내리치며 항의), `surprised`(깜짝 놀람), `sign`(책상에서 서명, `set:"desk"`), `phone`(전화 통화), `type`(노트북 작업, `set:"desk"`), `hold_up`(휴대폰·서류를 들어 보여 주기), `handshake`(악수, `with`와 함께), `gavel`(의사봉 세 번 두드려 가결·의결 선포, `set:"desk"`).
    - `mood` 표정: `calm`, `happy`, `serious`, `worried`, `angry`, `surprised`. `hold`: `phone`·`paper`·`mic`·`gavel` (손에 들 물건, 선택).
    - `set`: `podium`(마이크 단상, 기자회견·브리핑, 카메라 플래시 연출), `desk`(책상), `none`(기본). 
    - `with`: 두 번째 캐릭터 `{"who":"...","name":"...","do":"..."}`. 회담·악수·토론처럼 두 사람이 나올 때만. 두 명일 때는 `prop`을 쓰지 않는다.
    - `name`: 캐릭터 발밑 이름표, 10자 이내. 실존 인물은 보도에 나온 직함(예: `국무총리`, `연준 의장`)이나 이름을 쓴다. `reenact`: 실제 있었던 일을 따라 한 장면이면 `true` (화면에 "재연" 꼬리표가 붙는다). 일반 설명·예시 장면이면 빼거나 `false`.
    - `title`(선택, 12자 이내): 화면 위쪽에 뜨는 장면 제목 (예: `12월 9일 국회`).
    - 쓰임새: 정치 분야 영상은 act 장면을 보통 2개 넣는다. 정치·경제 뉴스는 발표·회담·사과·의결처럼 **출처에 나온 행동만** 재연한다. 선거 후보자가 나오는 재연은 선거일 90일 전부터 쓰지 않는다. AI·테크·여가는 `host`나 `engineer`·`worker`·`traveler`가 `point`+`prop`으로 소품을 설명하거나, `type`·`phone`·`hold_up`으로 직접 써 보는 모습을 보여 준다.
- `prop` (선택, 모든 유형): 장면에 띄울 3D 소품. `coins`(동전 3개), `coin`, `arrow_up`, `arrow_down`, `candles`(캔들 차트), `chip`(AI 칩), `neural`(신경망 공), `phone`, `globe`(지구본), `pin`(지도 핀), `laptop`(노트북), `plane`(비행기), `battery`(배터리, 점점 닳는 연출), `bulb`(전구), `check`(체크 배지), `dome`(돔 지붕 의사당 건물), `ballot`(투표함, 종이가 들어가는 연출), `gavel`(받침을 두드리는 의사봉) 중 하나. 비우면 분야·유형에 맞는 기본값을 쓴다 (시황 훅: 캔들, AI: 칩, 테크: 휴대폰, 여가: 지구본, 정치 훅: 의사당, 상승·하락 수치: 화살표, 테크 수치: 배터리, 정치 수치: 투표함, 마무리: 전구). `stat`에 trend가 up/down이면 화살표가 솟는 연출이 기본이다. 한 영상에서 같은 소품을 두 번 고르지 않는다 (겹치면 렌더러가 다른 소품으로 바꾼다).
- 글자 길이 한도: stat의 label 14자·note 22자, compare의 title 14자·note 22자·항목 label 8자·text 6자, points의 title 12자, act의 name 10자·title 12자. 넘치면 화면에서 겹친다.
- 브리프 대본과 내용이 달라지면 안 된다. 팩트체크에서 고친 최종 대본 기준으로 쓴다.
