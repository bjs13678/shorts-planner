# 쇼츠 기획 비서

인스타그램 릴스·유튜브 쇼츠에 올릴 영상 1편의 기획안을 매일 아침 자동으로 만든다. 기획안에는 주제, 훅, 45초 대본, 팩트체크, 캡션이 들어간다.

- **실행:** 클라우드 예약 작업이 매일 06:00 (Asia/Seoul)에 `PLANNER.md`를 따라 돈다.
- **결과:** `claude/daily-briefs` 브랜치의 `briefs/YYYY-MM-DD.md`에 쌓인다. 주제 기록은 `data/content_map.json`, 훅 기록은 `data/hook_bank.json`, 교훈은 `data/lessons.md`에 남는다.
- **실행 보드:** claude.ai 페이지 "쇼츠 기획 비서"에서 진행 과정을 볼 수 있다 (`board/index.html`).

## 구성

| 파일 | 역할 |
|---|---|
| `PLANNER.md` | 매일 실행하는 에이전트의 작업 순서 |
| `config.json` | 분야, 검색어, 아웃라이어 기준, 대본 길이 |
| `scripts/research_youtube.py` | YouTube Data API로 최근 7일 쇼츠 중 평소보다 크게 터진 영상을 찾는다 (표준 라이브러리만 사용) |
| `board/index.html` | 실행 보드 페이지 원본 |

## 비밀값

YouTube API 키는 저장소에 넣지 않는다.
- 클라우드에서는 환경 "Default"의 네트워크 비밀값으로 준다 (호스트 `www.googleapis.com`, 헤더 `X-goog-api-key`, 접두어 없음). 키는 세션 안으로 들어가지 않는다.
- 로컬에서는 `.env`에 `YOUTUBE_API_KEY=...` 한 줄로 둔다. `.env`는 `.gitignore`에 있어 올라가지 않는다.

## 직접 돌려보기

```bash
python3 scripts/research_youtube.py            # 전체 분야
python3 scripts/research_youtube.py --niche ai # 한 분야만
```

한 번 돌리면 API 사용량이 약 1,100 unit 든다. 하루 무료 한도는 10,000 unit이다.
