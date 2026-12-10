# 쇼츠 기획 비서

인스타그램 릴스·유튜브 쇼츠에 올릴 영상 1편의 기획안을 매일 아침 자동으로 만든다. 기획안에는 주제, 훅, 45초 대본, 팩트체크, 캡션이 들어간다.

- **실행:** 클라우드 예약 작업이 매일 06:00 (Asia/Seoul)에 `PLANNER.md`를 따라 돈다.
- **결과:** `claude/daily-briefs` 브랜치의 `briefs/YYYY-MM-DD.md`에 쌓인다. 주제 기록은 `data/content_map.json`, 훅 기록은 `data/hook_bank.json`, 교훈은 `data/lessons.md`에 남는다.
- **실행 보드:** claude.ai 페이지 "쇼츠 기획 비서"에서 진행 과정을 볼 수 있다 (`board/index.html`). 로컬 실행 때만 갱신된다.
- **영상 예시안:** 기획 비서가 `briefs/*.video.json`을 올리면 GitHub Actions(`make-videos.yml`)가 config의 예시안(A·B·C)을 만들어 텔레그램으로 보낸다. 승인 버튼과 의견은 매시(07~23시) `telegram-poll.yml`이 `data/approvals.json`, `data/feedback.md`에 기록하고, 다음 기획이 이를 읽는다.

## 구성

| 파일 | 역할 |
|---|---|
| `PLANNER.md` | 매일 실행하는 에이전트의 작업 순서 |
| `config.json` | 분야, 검색어, 아웃라이어 기준, 대본 길이 |
| `scripts/research_youtube.py` | YouTube Data API로 최근 7일 쇼츠 중 평소보다 크게 터진 영상을 찾는다 (표준 라이브러리만 사용) |
| `board/index.html` | 실행 보드 페이지 원본 |
| `scripts/video/tts.py` | 장면별 내레이션 (VoiceStudio 기본 엔진 OmniVoice). `assets/voices/`의 기준 목소리를 복제해 매일 같은 목소리를 낸다 |
| `scripts/video/render.py` | 영상 스펙 + 내레이션 → 1080×1920 mp4. 템플릿 `dark`, `card`, `news` |
| `scripts/video/make_variants.py` | config의 예시안을 한 번에 만든다 → `output/<slug>/` |
| `scripts/telegram_bot.py` | 예시안 보내기(`send`), 승인·의견 기록(`poll`), 채팅 ID 찾기(`chat-id`) |
| `examples/kospi.video.json` | 영상 스펙 예시 |

## 비밀값

YouTube API 키는 저장소에 넣지 않는다.
- 클라우드에서는 환경 "Default"의 네트워크 비밀값으로 준다 (호스트 `www.googleapis.com`, 헤더 `X-goog-api-key`, 접두어 없음). 키는 세션 안으로 들어가지 않는다.
- 로컬에서는 `.env`에 `YOUTUBE_API_KEY=...` 한 줄로 둔다. `.env`는 `.gitignore`에 있어 올라가지 않는다.

텔레그램 봇 토큰과 채팅 ID는 GitHub 저장소 비밀값 `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`로 둔다. 로컬에서는 `.env`에 같은 이름으로 둔다.

## 주의

- **음성 라이선스:** OmniVoice 모델 가중치는 CC-BY-NC(비상업)다. 계정 수익화 전에는 상업 이용이 되는 엔진(예: MeloTTS, MIT)으로 바꾸거나 라이선스를 다시 확인한다. `config.json`의 `video.variants[].engine`을 바꾸고, `make-videos.yml`의 설치 단계도 그 엔진에 맞게 바꾼다.
- **워크플로 파일 변경:** `.github/workflows/`를 고치면 main에 올린 뒤 `claude/daily-briefs`에도 직접 합쳐 푸시한다. 클라우드 예약 실행(Claude GitHub App)이 워크플로 파일이 바뀐 병합을 푸시하지 못할 수 있다.

## 직접 돌려보기

```bash
python3 scripts/research_youtube.py            # 전체 분야
python3 scripts/research_youtube.py --niche ai # 한 분야만
```

한 번 돌리면 API 사용량이 약 1,100 unit 든다. 하루 무료 한도는 10,000 unit이다.

영상 예시안 (Mac, 음성 엔진은 `~/.cache/shorts-tts/omni`의 가상환경):

```bash
~/.cache/shorts-tts/render/bin/python scripts/video/make_variants.py examples/kospi.video.json
python3 scripts/telegram_bot.py send output/2026-12-10-3
```
