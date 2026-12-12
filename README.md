# 쇼츠 기획 비서

인스타그램 릴스·유튜브 쇼츠 계정 3개에 올릴 영상의 기획안을 계정마다 하루 1편씩 매일 아침 자동으로 만든다. 계정은 **AI·테크**(AI, 테크), **경제·시사**(금융·주식 시황, 정치), **스포츠**이고 `config.json`의 accounts에 있다. 여가 생활 분야는 쉬는 중이다(`enabled: false`). 기획안에는 주제, 훅, 45초 대본, 팩트체크, 캡션이 들어간다.

- **실행:** 클라우드 예약 작업이 매일 06:00 (Asia/Seoul)에 `PLANNER.md`를 따라 돈다.
- **결과:** `claude/daily-briefs` 브랜치의 `briefs/YYYY-MM-DD-{계정id}.md`에 쌓인다 (계정마다 따로 커밋·푸시). 주제 기록은 `data/content_map.json`, 훅 기록은 `data/hook_bank.json`, 교훈은 `data/lessons.md`에 남는다.
- **실행 보드:** claude.ai 페이지 "쇼츠 기획 비서"에서 진행 과정을 볼 수 있다 (`board/index.html`). 로컬 실행 때만 갱신된다.
- **영상 예시안:** 기획 비서가 `briefs/*.video.json`을 올리면 GitHub Actions(`make-videos.yml`)가 그 계정에 정해진 예시안(config accounts의 variants, 지금은 계정마다 1개)을 만들어 텔레그램으로 보낸다. 메시지 앞에 [계정 이름]이 붙는다. 영상 메시지에 답장으로 의견을 쓰면 그 계정 의견으로 기록된다. 승인 버튼과 의견은 두 시간마다(07~23시, GitHub가 예약을 건너뛰어도 영상 실행 때 한 번 더) `telegram-poll.yml`이 `data/approvals.json`, `data/feedback.md`에 기록하고, 다음 기획이 이를 읽는다.
- **올리기 꾸러미:** 승인이 기록되면 봇이 승인한 영상과 함께 기획안 `## 캡션` 칸의 인스타 캡션, 유튜브 제목·설명을 눌러서 복사할 수 있게 보낸다. 폰에서 영상을 저장하고 문구를 붙여 넣어 직접 올린다.

## 구성

| 파일 | 역할 |
|---|---|
| `PLANNER.md` | 매일 실행하는 에이전트의 작업 순서 |
| `config.json` | 계정(accounts: 분야 묶음·예시안), 분야, 검색어, 아웃라이어 기준, 대본 길이 |
| `scripts/research_youtube.py` | YouTube Data API로 최근 7일 쇼츠 중 평소보다 크게 터진 영상을 찾는다 (표준 라이브러리만 사용) |
| `board/index.html` | 실행 보드 페이지 원본 |
| `scripts/video/tts.py` | 장면별 내레이션 (VoiceStudio 기본 엔진 OmniVoice). `assets/voices/`의 기준 목소리를 복제해 매일 같은 목소리를 낸다 |
| `video/` | **3D 렌더러** (Remotion + Three.js). 3D 소품(동전·화살표·캔들 차트·AI 칩·휴대폰·지구본 등)이 움직이며 설명하고, 블록 캐릭터가 실제 있었던 행동을 재연하는(`act` 장면: 단상 인사·악수·서명 등, 동작은 `video/src/three/acting.ts`) 영상. 테마 `neon`, `clay`, `news`. 배경음악·효과음은 `video/public/music`, `sfx` (earshot으로 만든 무료 음원, 출처 표기 불필요) |
| `scripts/video/render3d.py` | 영상 스펙 + 내레이션 → 3D 렌더러 실행 → 소리 크기 맞춤(-14 LUFS) → mp4 |
| `scripts/video/words.py` | 단어 단위 자막 타이밍. 음성의 쉼 구간에 구절 경계를 맞추고, 구절 안은 음절 수 비율로 나눈다 |
| `scripts/video/render.py` | 기존 2D 렌더러 (Pillow). 3D 렌더가 실패하면 이걸로 대신 만든다. 템플릿 `dark`, `card`, `news` |
| `scripts/video/make_variants.py` | config의 예시안을 한 번에 만든다 → `output/<slug>/` |
| `scripts/telegram_bot.py` | 예시안 보내기(`send`), 승인·의견 기록과 올리기 꾸러미(`poll`), 꾸러미만 다시 보내기(`kit <slug> <안> [--video 파일]`), 채팅 ID 찾기(`chat-id`) |
| `examples/*.video.json` | 영상 스펙 예시 (시황, AI 꿀팁, 정치 제도 설명, 스포츠 규칙 설명) |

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

영상 예시안 (Mac, 음성 엔진은 `~/.cache/shorts-tts/omni`의 가상환경, 3D 렌더러는 Node 22 이상이 PATH에 있어야 한다. 처음 한 번 `cd video && npm ci`):

```bash
export PATH=~/.local/node24/bin:$PATH
~/.cache/shorts-tts/render/bin/python scripts/video/make_variants.py examples/kospi.video.json
python3 scripts/telegram_bot.py send output/2026-12-10-3
```

3D 장면을 고칠 때는 미리보기 화면에서 보면서 고친다 (`video/src/sample.json`이 기본 데이터):

```bash
~/.cache/shorts-tts/render/bin/python scripts/video/render3d.py --spec examples/kospi.video.json --audio work/2026-12-10-3/omnivoice-female-1.05 --sample
cd video && npm run studio
```
