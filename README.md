# 쇼츠 기획 비서

인스타그램 릴스·유튜브 쇼츠 계정 3개에 올릴 영상의 기획안을 계정마다 하루 1편씩(경제·시사는 미국 주식 07:00 + 한국 주식 18:00 + 정치 18:00, 하루 3편) 매일 자동으로 만든다. 다섯 편 모두 자동 검사를 통과하면 **승인 없이** 게시 시각에 올라간다 (2026-12-24부터). 계정은 **AI·테크**(AI, 테크), **경제·시사**(미국·한국 주식, 정치), **스포츠**이고 `config.json`의 accounts에 있다. 여가 생활 분야는 쉬는 중이다(`enabled: false`). 기획안에는 주제, 이야기 설계(시작·답·반전·결말), 되물을 질문과 답, 대본, 팩트체크, 캡션이 들어간다. **영상 길이는 정해 두지 않는다** (2026-12-30부터): 이야기를 들은 사람이 되물을 질문에 다 답하면 끝내고, 유튜브 쇼츠 한도인 3분만 넘지 않는다.

**영상 방식 (2026-12-24부터):** 사실을 차례로 읽지 않고 이야기 한 편으로 만든다. 시작은 인지충돌·비주얼 훅·호기심갭을 한꺼번에, 반전은 답이 나온 바로 그 자리에 하나, 결말은 카타르시스·클리프행어·미러링 중 하나. 규칙은 `PLANNER.md` 맨 앞 절과 5절, 본보기는 `examples/story-fold.video.json`(화면의 기준)·`story-glasses.video.json`(경제·시사)·`story-sports.video.json`·`story-tech.video.json`, 검사는 `scripts/video/story_check.py`.

- **실행:** 클라우드 예약 작업이 매일 두 번 `PLANNER.md`를 따라 돈다 (config `planner_runs`). 06:00 아침 실행: 미국 주식 → AI·테크 → 스포츠. 16:00 오후 실행(한국 증시 15:30 마감 뒤): 한국 주식 → 정치.
- **결과:** `claude/daily-briefs` 브랜치의 `briefs/YYYY-MM-DD-{계정id}.md`에 쌓인다 (계정마다 따로 커밋·푸시). 주제 기록은 `data/content_map.json`, 훅 기록은 `data/hook_bank.json`, 교훈은 `data/lessons.md`에 남는다.
- **실행 보드:** claude.ai 페이지 "쇼츠 기획 비서"에서 진행 과정을 볼 수 있다 (`board/index.html`). 로컬 실행 때만 갱신된다.
- **영상:** 기획 비서가 `briefs/*.video.json`을 올리면 GitHub Actions(`make-videos.yml`)가 그 계정에 정해진 안(config accounts의 variants, 지금은 계정마다 1개)으로 영상을 만들어 14일 동안 보관한다. 텔레그램으로는 보내지 않는다 (시험 영상 `test-…`만 보냄).
- **텔레그램 (쇼츠 비서):** 하루 한 번, 오늘 영상이 다 올라간 뒤(보통 18:10쯤, 늦어도 21:10) 소식 하나만 보낸다: ① 올린 영상 ② 배운 점 ③ 클로드에 맡길 일 (`scripts/daily_report.py`). 못 올린 영상이 있으면 이유를 같이 적는다. 봇에게 글을 쓰면 답장 없이 👍 표시만 남기고 `data/feedback.md`에 기록해 다음 기획이 읽는다. 채널 글을 전달하거나 링크를 보내면 리서치 자료로 저장한다. `telegram-poll.yml`이 한 시간마다(07~23시) 읽는다.
- **승인 받는 방식으로 되돌리기:** config `publish.approval`을 `true`로 바꾼다. 그러면 예전처럼 영상과 승인 버튼, 올리기 꾸러미를 보내고 `telegram-listen.yml`이 버튼에 바로 답한다. 계정이나 daily 편마다 `approval`을 따로 적을 수도 있다.
- **자동 게시:** `telegram-poll.yml`이 매시간 `scripts/publish.py due`를 부른다. 영상을 기획 날짜의 게시 시각(영상 스펙의 `post_time` → 계정의 `post_time` → `publish.post_time` 기본 18:00. 경제·시사 daily 편마다 정함: 미국 주식 07:00, 한국 주식·정치 18:00) 이후 첫 확인 때 인스타 릴스(Instagram API, 통합 로그인 시스템 사용자 토큰 → graph.facebook.com. 예전 Instagram 로그인 토큰도 받음)와 유튜브 쇼츠(YouTube Data API)에 올린다. 기록은 `data/posts.json`. 실패하면 다음 확인 때 다시 하고, 3번 실패하면 멈추고 하루 한 번 소식에 적는다. 기획한 지 `max_age_days`(2일)가 넘은 것은 올리지 않는다. 비밀값이 없는 플랫폼은 건너뛴다. GitHub 예약 실행은 자주 건너뛰거나 몇 시간씩 늦으므로(2026-12 기준 하루 두어 번), 승인 확인이 끝날 때마다 `publish-timer.yml`을 부른다. 이것이 `publish.py next`가 알려 주는 다음 할 일 시각까지 기다렸다가(최대 5시간 40분, 넘으면 중간에 한 번 깨움) 승인 확인을 다시 부른다. 다음 할 일 시각은 영상의 게시 시각, 소식을 보낼 시각, 게시에 실패했으면 한 시간 뒤다.
  - **자동 검사:** 기획 비서가 푸시 전에 `publish.py precheck <기획>`으로 확인하고, 올리기 전에 GitHub이 한 번 더 본다 (`auto_check`): 기획 비서의 `"auto_publish": true` 표시, 팩트체크 표(줄마다 ✅, 출처 주소, 3줄 이상), 투자 권유처럼 들리는 표현, 주식 편의 "투자 권유가 아닌 정보 제공 목적" 고지, 내레이션 길이, 캡션. 걸리거나 게시 시각보다 3시간 넘게 늦으면 올리지 않는다. 기록은 `approvals.json`의 `"by": "auto"`.
  - 영상 파일은 GitHub 영상 보관 파일(14일)에서 받는다. 인스타는 공개 주소에서 영상을 가져가므로 `posting` 릴리스에 잠깐 올렸다가 게시 직후 지운다.
  - AI 표시(`publish.ai_label`): 인스타 "AI 정보", 유튜브 "변경되거나 합성된 콘텐츠"를 켠다 (AI 음성·AI 대본).
  - 지금 바로 올리기: Actions → 텔레그램 승인 확인 → Run workflow → `publish_now`에 기획 이름(예: `2026-12-13-aitech`).
  - 연결: 비밀값 `IG_TOKEN_<계정>`과 `IG_USER_<계정>`(인스타 계정 id), `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REFRESH_TOKEN_<계정>`. 통합 로그인 토큰은 만료가 없다. `GH_SECRETS_TOKEN`은 예전 60일짜리 인스타 토큰을 쓸 때만 필요하다. 만드는 법은 `docs/게시-연결.md`. `python3 scripts/connect.py status`로 무엇이 들어갔는지(이름만) 본다.

## 구성

| 파일 | 역할 |
|---|---|
| `PLANNER.md` | 매일 실행하는 에이전트의 작업 순서 |
| `config.json` | 계정(accounts: 분야 묶음·예시안), 분야, 검색어, 아웃라이어 기준, 대본 길이 |
| `scripts/research_youtube.py` | YouTube Data API로 최근 7일 쇼츠 중 평소보다 크게 터진 영상을 찾는다 (표준 라이브러리만 사용) |
| `scripts/research_sources.py` · `.github/workflows/research-sources.yml` | **유튜브 말고 나머지 리서치 자료**를 매일 05:35(오후 기획용으로 15:35에 뉴스·텔레그램만 한 번 더)에 모아 `data/sources/날짜.json`(7일 보관)에 둔다: 해외·국내 뉴스 피드(BBC·CNBC·NYT·MarketWatch·연준·구글 뉴스 검색, config `research.sources.news`), 텔레그램 공개 채널의 최근 글(t.me/s 미리보기), 인스타그램 비교 계정의 릴스 아웃라이어(Business Discovery API, 그 계정 평소 조회의 3배 이상, 오래 안 본 계정부터·메타 앱 사용량 85%에서 멈추고 다음 날 이어서), 봇에게 보낸 자료. 비교 계정은 유튜브에서 터진 쇼츠 채널과 같은 아이디·이름의 인스타 계정을 하루 8개까지 찾아 자동으로 늘린다(`instagram_accounts.json`, 확인 기록 `instagram_candidates.json`). 기획 비서는 `--show`로 읽는다 |
| `research/instagram-날짜.md` | 사용자가 요청할 때 Claude가 앱 브라우저로 인스타그램 인기 키워드 페이지를 둘러보고 분야별로 잘 되는 형식·훅을 정리한 노트. 기획 비서가 참고한다 (인스타 robots.txt가 자동 접근을 막아 매일 자동으로 긁지는 않는다) |
| `board/index.html` | 실행 보드 페이지 원본 |
| `scripts/video/tts.py` | 장면별 내레이션 (VoiceStudio 기본 엔진 OmniVoice). `assets/voices/`의 기준 목소리를 복제해 매일 같은 목소리를 낸다. 녹음 뒤 `--tempo`로 말을 당기고, 반전 장면 앞에는 한 박자 쉼을 넣는다 |
| `scripts/video/shots.py` | 말 하나가 이어지는 동안 바뀌는 그림(`shots`)을 그림마다 한 장면으로 풀고, 자막 속 말에 맞춰 바뀌는 시각을 정한다. 첫 장면 되감기(`again`)도 여기서 푼다 |
| `scripts/scoreboard.py` | **우리 성과표**: 계정마다 최근 7편과 그 앞 7편, 잘 붙잡은 시작과 놓친 시작, 교훈별로 지킨 편과 어긴 편의 숫자를 보여 준다. 기획 비서가 주제를 고르기 전에 돌린다 |
| `scripts/video/lesson_checks.py` | **교훈 검사 표** 읽기: 기획 비서가 `data/lesson_checks.json`에 넣은 교훈을 `story_check.py`가 다음 편부터 검사한다 (칸 설명은 파일 맨 위) |
| `scripts/video/story_check.py` | **이야기 검사**: 길이, 첫 문장·첫 그림, 답·반전·결말 자리, 그림 바뀌는 빠르기, 진짜 사진 수, 3일 안 겹친 자료를 보고 '고칠 것'과 '살펴볼 것'을 알려 준다: `python3 scripts/video/story_check.py <slug>`. 게시를 막지는 않는다 |
| `video/` | **3D 렌더러** (Remotion + Three.js). 3D 소품(동전·화살표·캔들 차트·AI 칩·휴대폰·지구본 등)이 움직이며 설명하고, 블록 캐릭터가 실제 있었던 행동을 재연하는(`act` 장면: 단상 인사·악수·서명 등, 동작은 `video/src/three/acting.ts`, 탁구·테니스·배드민턴은 `racket.ts`·`RacketStage.tsx`) 영상. 테마 `neon`, `clay`, `news`. 배경음악·효과음은 `video/public/music`, `sfx` (earshot으로 만든 무료 음원, 출처 표기 불필요) |
| `scripts/video/assets.py` | **실제 자료** 내려받기. 영상 만들기 전에 장면의 사진·영상을 이용 조건(위키미디어 공용 PD·CC0·CC BY·CC BY-SA, Pixabay·Pexels, 공공누리 제1유형)을 다시 확인하고 받는다. 못 쓰면 그 장면은 3D로 바뀐다. 기획 때 사진 후보 찾기: `python3 scripts/video/assets.py find "검색어"` |
| `scripts/video/clips.json` | 실제 화면을 눈으로 보고 고른 무료 스톡 영상 260여 개 (번호·보이는 것·찾는 말·시작 시각·가운데 둘 곳). 기획은 `python3 scripts/video/assets.py clips [낱말]`로 고른다 |
| `video/src/Real.tsx` | 실제 자료 장면: 사진(`photo`), 무료 영상(`clip`), 기사 인용 카드(`source`), 발언 카드(`quote`), 실제 숫자 그래프(`chart`). 출처는 화면 아래에 작게, 게시 글 끝에 "자료 출처"로 자동으로 붙는다 |
| `video/src/three/MapStage.tsx` · `PlaceStage.tsx` · `SwarmStage.tsx` · `ScaleStage.tsx` · `TacticStage.tsx` · `video/src/Screens.tsx` | **코드로 그린 볼거리** (AI 영상 생성 대신): 3D 세계 지도 위 돈·물건 흐름(`map`), 거래소·경기장·반도체 공장·본회의장 무대(`place`), 시세표·점수판(점수가 차례로 바뀌는 `score.steps` 포함)·알림·휴대폰과 컴퓨터 설정 화면 재현(`screen`), 동전 탑·흘러가는 동전·100명 중 몇 명(`swarm`), 실제 비율 크기 비교(`scale`), 패스와 슛을 차례로 그리는 축구 전술판(`tactic`) |
| `video/src/sound.ts` | **효과음과 배경 소리**: 장면에 맞춰 자동으로 넣고(관중·공장·동전·타자·함성 등), 기획의 `sfx`로 더하거나 끈다. 말하는 동안에는 배경 소리를 낮춘다. 소리 파일은 `video/public/sfx/` (모두 earshot으로 만든 무료 소리) |
| `scripts/video/make_map.py` | 지도 데이터 만들기: Natural Earth 1:50m 나라 경계(퍼블릭 도메인)를 줄여 `video/src/three/mapdata.json`으로 저장. 다시 만들 때만: `python3 scripts/video/make_map.py ne_50m_admin_0_countries.geojson video/src/three/mapdata.json` |
| `video/public/cine/` · `scripts/video/make_cine.py` | **실사풍 3D 창고**: 자주 나오는 물건 22가지(축구공·금화·반도체·변전소 등)와 사건 15가지(도장 쾅·정전·터지는 자물쇠·무너지는 동전 탑·골망 등)를 미리 구운 영상. 설명과 쓰임은 `cine.json`, 장면 코드는 `video/src/three/real/`. 새로 구울 때만 그래픽 장치가 있는 맥에서 `python3 scripts/video/make_cine.py 이름` |
| `scripts/video/real_objects.py` | **새 물건을 실사풍으로 굽기**: 기획 비서가 부품으로 조립한 물건(`object`)을 GitHub 맥 서버(그래픽 장치 있음)에서 진짜 같은 재질·빛으로 굽는다. 2분 30초가 지나도 맥 서버 자리가 안 나면 리눅스 서버 여섯 대가 나눠 굽는다. 둘 다 못 구웠거나 게시 시각이 가까우면 보통 3D 모형으로 만든다 |
| `scripts/video/model_view.py` | 조립한 물건을 푸시하기 전에 네 방향에서 그려 보고 형식 잘못·떠 있는 부품을 찾는다: `python3 scripts/video/model_view.py briefs/<slug>.video.json` → `output/preview/` |
| `scripts/video/render3d.py` | 영상 스펙 + 내레이션 → 3D 렌더러 실행 → 소리 크기 맞춤(-14 LUFS) → mp4 |
| `scripts/video/words.py` | 단어 단위 자막 타이밍. 음성의 쉼 구간에 구절 경계를 맞추고, 구절 안은 음절 수 비율로 나눈다. 자막을 2~4단어씩 끊고, 핵심 단어(`pop`, 없으면 가장 센 숫자)를 큰 글자로 찍을 자리를 정한다 |
| `scripts/video/render.py` | 기존 2D 렌더러 (Pillow). 3D 렌더가 실패하면 이걸로 대신 만든다. 템플릿 `dark`, `card`, `news` |
| `scripts/video/make_variants.py` | config의 예시안을 한 번에 만든다 → `output/<slug>/` |
| `scripts/daily_report.py` | 하루 한 번 보내는 소식: 올린 영상 · 배운 점 · 클로드에 맡길 일. `show [날짜]`로 보내지 않고 볼 수 있다 |
| `scripts/telegram_bot.py` | 예시안 보내기(`send`), 승인·의견 기록과 올리기 꾸러미(`poll`), 계속 들으며 바로 답하기(`listen`), 아직 안 정한 오늘 영상(`waiting`), 꾸러미만 다시 보내기(`kit <slug> <안> [--video 파일]`), 채팅 ID 찾기(`chat-id`). 봇에게 **채널 글을 전달**하면 리서치 자료(`data/sources/inbox.json`)로 저장하고 그 공개 채널을 매일 읽는 목록(`telegram_channels.json`)에 넣는다. **인스타 프로필 주소나 @아이디**를 보내면 릴스 비교 계정(`instagram_accounts.json`)에 넣는다. 답장이 아닌 메시지에 링크가 있으면 자료로 저장한다 |
| `examples/*.video.json` | 영상 스펙 예시. **깊이와 길이의 기준은 `story-long.video.json`(경제·시사, 약 1분 40초), 화면 쓰는 법의 본보기는 `story-fold.video.json`(미러링, 진짜 제품 영상과 모형 두 개)·`story-glasses.video.json`(미러링, 경제·시사. 숫자를 물건으로)·`story-sports.video.json`(클리프행어)·`story-tech.video.json`(미러링)** 이고, 나머지는 장면 종류를 보는 예시다 (시황, AI 꿀팁, 정치 제도 설명, 스포츠 규칙 설명, 실제 자료 섞기 `real.video.json`, 전술판·설정 화면·큰 글자·효과음 `new-scenes.video.json`, 실사풍 3D `real3d.video.json`) |

## 비밀값

YouTube API 키는 저장소에 넣지 않는다.
- 클라우드에서는 환경 "Default"의 네트워크 비밀값으로 준다 (호스트 `www.googleapis.com`, 헤더 `X-goog-api-key`, 접두어 없음). 키는 세션 안으로 들어가지 않는다.
- 로컬에서는 `.env`에 `YOUTUBE_API_KEY=...` 한 줄로 둔다. `.env`는 `.gitignore`에 있어 올라가지 않는다.

무료 스톡 영상·사진 키는 GitHub 비밀값 `PIXABAY_API_KEY`로 둔다 (`.env`에 넣고 `python3 scripts/connect.py pixabay`). Pexels(`PEXELS_API_KEY`, `connect.py pexels`)도 받지만 2026-12 기준 새 키 발급이 멈춰 있다. 키가 하나도 없으면 `clip` 장면과 스톡 사진은 3D 장면으로 바뀐다. 클라우드 기획에는 이 키가 없으므로 스톡 영상은 눈으로 확인해 둔 목록(`scripts/video/clips.json`, `assets.py clips`)에서 번호로 고르고, 만들 때 GitHub이 그 번호로 받는다. 목록에 더할 때는 키가 있는 컴퓨터에서 실제 앞 3초 화면을 본 것만 넣는다.

텔레그램 봇 토큰과 채팅 ID는 GitHub 저장소 비밀값 `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`로 둔다. 로컬에서는 `.env`에 같은 이름으로 둔다.

## 주의

- **음성:** 내레이션은 ElevenLabs `eleven_v4` 모델로 녹음한다. AI·테크는 Matilda(여자), 경제·시사와 스포츠는 Brian(남자) 목소리이고, 녹음한 뒤 1.2배 안팎으로 당긴다 (`config.json`의 accounts[].voice `tempo`; v4는 속도 설정을 따르지 않는다). GitHub 비밀값 `ELEVENLABS_API_KEY`, 하루 다섯 편에 약 1,400자. 키가 없거나 크레딧이 떨어지는 등 ElevenLabs가 실패하면 OmniVoice로 대신 녹음하고, 텔레그램 영상 이름에 "기본 목소리 (ElevenLabs 실패)"라고 붙는다. **라이선스:** ElevenLabs는 스타터 요금제(2026-12-13 가입, 상업 이용 포함, 매달 13일쯤 3만 크레딧 충전, 초과 결제 없음)라 v4 음성 영상은 수익화해도 된다. 크레딧이 떨어지면 결제되지 않고 그냥 실패해 OmniVoice로 대신 녹음된다. OmniVoice(CC-BY-NC)는 비상업용이라, 수익화한 뒤에는 "기본 목소리" 영상을 올리지 말고 다시 만든다.
- **워크플로 파일 변경:** `.github/workflows/`를 고치면 main에 올린 뒤 `claude/daily-briefs`에도 직접 합쳐 푸시한다. 클라우드 예약 실행(Claude GitHub App)이 워크플로 파일이 바뀐 병합을 푸시하지 못할 수 있다.

## 직접 돌려보기

```bash
python3 scripts/research_youtube.py            # 전체 분야
python3 scripts/research_youtube.py --niche ai # 한 분야만
```

한 번 돌리면 API 사용량이 약 1,100 unit 든다. 하루 무료 한도는 10,000 unit이다.

영상 예시안 (Mac, 음성 엔진은 `~/.cache/shorts-tts/omni`의 가상환경, 3D 렌더러는 Node 22 이상이 PATH에 있어야 한다. 처음 한 번 `cd video && npm ci`):

```bash
export PATH=~/.local/node24/bin:$PATH
~/.cache/shorts-tts/render/bin/python scripts/video/make_variants.py examples/story-sports.video.json
python3 scripts/telegram_bot.py send output/2026-12-10-3
```

3D 장면을 고칠 때는 미리보기 화면에서 보면서 고친다 (`video/src/sample.json`이 기본 데이터):

```bash
~/.cache/shorts-tts/render/bin/python scripts/video/render3d.py --spec examples/kospi.video.json --audio work/2026-12-10-3/omnivoice-female-1.05 --sample
cd video && npm run studio
```

## 성과 분석: 올릴수록 똑똑해지기

게시 1일·3일 뒤 GitHub이 영상마다 성과를 모은다 (`scripts/analytics.py` → `data/analytics/`).
- 모으는 것: 조회, 이탈 곡선(장면별), 댓글, 기획 때 참고한 인기 영상의 숫자와 댓글, Gemini의 화면 비교
- 다음 날 아침 기획 비서가 분석 노트(`data/analysis/`)를 쓴다: 어디서 왜 나갔나, 댓글로 본 문제, 참고 영상과의 영상적·내용적 차이, 고칠 점
- 교훈은 `data/lessons.md`에 가설에서 규칙으로 쌓이고, 매일 기획안의 `## 적용한 교훈`에 반영된다
- 배운 점은 쉬운 말로 `data/learned.md`에 하루 최대 3줄 적히고, 하루 한 번 소식에 들어간다

설정(인스타 인사이트 권한, 유튜브 분석 권한, Gemini 키)과 자세한 흐름은 [docs/성과-분석.md](docs/성과-분석.md).

## 채널 프로필 사진

`assets/profiles/`에 계정별 프로필 사진(1080×1080 PNG)이 있다. "한스푼" 숟가락에 계정 주제 물건을 하나씩 담았다.

| 계정 | 바탕 | 숟가락 위 |
|---|---|---|
| AI·테크 (`aitech.png`) | 보라 | AI 칩 |
| 경제·시사 (`econ.png`) | 청록 (정당 색을 피함) | 금색 원화 동전 |
| 스포츠 (`sports.png`) | 주황 | 축구공 |

다시 만들려면 `video/`에서 `npx remotion still src/index.ts Profile ../assets/profiles/aitech.png --props='{"account":"aitech"}' --gl=angle --image-format=png`를 실행한다 (코드: `video/src/Profile.tsx`). 인스타그램과 유튜브 API로는 프로필 사진을 바꿀 수 없어서, 각 앱에서 직접 바꾼다.
