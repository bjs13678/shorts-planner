# 인스타 릴스 둘러보기 — 2026-12-18

사용자 요청("유튜브 본 것처럼 인스타 들어가서 봐줘")으로 Claude가 앱 안 브라우저에서 직접 둘러본 기록. 로그인 없이 열리는 인스타그램 **인기 콘텐츠 키워드 페이지**(`instagram.com/popular/키워드/`)에서 키워드마다 인기 릴스 12개의 조회수·계정·캡션 첫 줄을 봤다. 올린 날짜는 릴스 주소(shortcode)에서 계산했다.

- 본 키워드 (19곳): 미국주식, 주식공부, 경제공부, 엔비디아, 반도체 / 연말정산, 지원금, 청년정책, 대통령 / 챗gpt, 인공지능, 아이폰 / 손흥민, 해외축구, 야구, nba. 정치·국회·시사·환율·뉴스·세금·ai활용·달라지는-제도는 페이지가 없었다 (인스타가 페이지를 만든 키워드만 열린다).
- 한계: 인스타가 고른 "인기" 릴스라서 계정 평소 조회와 비교한 아웃라이어가 아니다. 상위권에 몇 달~2년 된 릴스도 섞여 있다. 숫자는 2026-12-18 01시 기준.
- **매일 자동으로 이 페이지를 긁지 않는다.** 인스타그램 robots.txt가 모든 자동 접근을 막는다(`User-agent: * Disallow: /`). 기획 비서도 instagram.com 페이지를 WebFetch하지 않는다. 매일 보는 것은 공식 API(Business Discovery)로 비교 계정의 릴스 숫자이고, 이번에 찾은 계정을 그 목록에 넣었다 (config `research.sources.instagram`). 이 둘러보기는 사용자가 요청할 때 다시 한다.

## 한눈에

| 분야 | 크게 터진 것 | 상대적으로 약한 것 |
|---|---|---|
| 주식·기업 | 기술을 눈으로 보여 주는 해설 (반도체 공정 70만~139만), CEO 이야기 (젠슨 황 39만~100만), "N년 전에 샀다면" 시뮬레이션 (210만~311만), 랭킹 비교 (100만), 환율이 내 월급에 주는 영향 (122만) | 실적 요약 "봐야 할 포인트 3가지" (5.8만), 그날 지수 소식 |
| 정치·시사 | 생활 정책: 지원금·청년정책 총정리 (100만~520만), 연말정산 마감 임박 (45만~125만), 숫자 넣은 정치 뉴스 카드 (200만~290만) | 지지율 숫자만 전하는 카드 (수천~20만) |
| AI·테크 | "모르면 손해인 숨은 기능" (아이폰 비밀 버튼 363만, 애플이 숨긴 설정 100만), 일자리 전망 (95만) | 챗GPT 설정 팁 (10만~30만: 꾸준하지만 크게 안 터짐) |
| 스포츠 | 공식·해외 하이라이트 (우리는 못 씀), **날짜로 시작하는 과거 명장면 이야기** (박지성 248만, 기성용 89만), 체감형 ("실제 투수 공은 이렇게 날아온다" 318만), 이적·작별 소식 (91만) | 팬 일상·짤 |

## 미국·한국 주식 편 (econ 07:00, econ-kr 18:00)

- **기술을 보여 주면 터진다.** 반도체 공정 해설 계정들: 웨이퍼 세정 [97만](https://www.instagram.com/reel/DeTH-6JSDQn/)·[75만](https://www.instagram.com/reel/Db0Bc6Kyw95/) (@hw_anatomy), 웨이퍼 가장자리 홈의 이유 [139만](https://www.instagram.com/reel/Dd8SNy_ALt_/) (@wtm_waltechman), 삼성·SK하이닉스 공장 내부 구조 [35만](https://www.instagram.com/reel/Db4CX5tFFpE/) (@archcutaway). 공통점: "수돗물도 못 쓰는 공장" 같은 **의외의 사실 한 줄**로 열고, 공정 하나만 깊게 보여 준다. → 깊이 보기 렌즈 중 '기술'을 고를 때 `place`(반도체 공장)·`object` 장면으로 한 공정을 보여 주는 형식이 맞다.
- **CEO 이야기.** 젠슨 황이 2007년 TV에서 말한 성공의 뿌리 [39만](https://www.instagram.com/reel/DguUmi8zarb/), 젠슨 황 해임 가능성 보도 정리 [41만](https://www.instagram.com/reel/DfoEIPHNAtH/), 엔비디아 내부자 거래 이야기 [100만](https://www.instagram.com/reel/DgKLOmhxpRM/) (@tommy.park). → 'CEO' 렌즈는 결정 한 장면을 이야기로 (`act` 재연 + `quote`).
- **"N년 전에 샀다면"** — 10년 전 엔비디아에 1억 [210만](https://www.instagram.com/reel/DTKKxC0iRpD/), 매달 50만원 30년 S&P500 [311만](https://www.instagram.com/reel/DPqBUyeCWmE/) (@dihichi). 가장 강한 형식이지만 수익 자랑·투자 권유로 보이기 쉽다. 쓰려면 과거 실제 숫자를 보여 준 뒤 "그때와 지금 무엇이 다른가(사업 구조·수요)"로 넘어가고, 결론은 사지 말라/사라가 아니라 확인할 점으로 맺는다.
- **랭킹·비교.** 4년 뒤 순이익이 가장 크게 늘 기업 [103만](https://www.instagram.com/reel/DfHhK9Ltepl/) (@oneview_economy). → `compare`·`scale` 장면에 맞는 형식. 출처(컨센서스 기관·기준일) 필수.
- **생활 연결.** "환율 1500원 가면 네 월급 가치가 떨어진다" [122만](https://www.instagram.com/reel/DRbxymdExQM/) (@attention.econ). 반말·경고형. → 시사점 사다리의 '내 생활' 칸을 훅으로 끌어올리면 강하다.
- 약한 것: 실적 숫자 요약 [5.8만](https://www.instagram.com/reel/Df4ZGPnzH_k/). 사용자 피드백("표면적인 주가 상황")과 같은 방향이다.

## 정치 편 (econ-pol, 18:00)

- **생활 정책이 압도적.** 2026 정부지원금 7가지 [524만](https://www.instagram.com/reel/DZgjdWWRbpd/) (@1top.pick), 청년 지원 정책 총정리 [147만](https://www.instagram.com/reel/DTreV_oDwn0/) (@gg24_kr), 연말정산 체크리스트 [125만](https://www.instagram.com/reel/Df3ZOiaTeSQ/) (@tpv_tax), "홈택스 연말정산 미리보기는 12월 18일까지" [46만, 12/11](https://www.instagram.com/reel/DgzXNRhplsa/) (@homedirector.kr). 공통점: 대상(나이·소득)·금액·마감일을 숫자로, 캡션에 "(저장)" "(공유)".
- **숫자 넣은 정치 뉴스 카드**도 크다: 국민동의청원 57만 명 [234만](https://www.instagram.com/reel/DbVAcEVT735/) (@modu.magazine), 대통령 간담회 [292만](https://www.instagram.com/reel/DZEa8qnxp2N/) (@picknews_kr). 단 같은 계정의 지지율 카드는 수천~20만으로 들쭉날쭉. 논쟁적 주제는 댓글이 진영 싸움으로 흐르기 쉽다.
- 대통령들을 AI로 합성한 밈이 500만까지 나오지만 실존 인물 사실적 합성이라 우리는 하지 않는다.
- → 정치 편은 "무엇이 통과·발표됐나"에서 멈추지 말고 **누가·얼마를·언제까지·어디서 신청**까지. 마감이 임박한 제도는 D-day 훅. 같은 주에 정책 해설과 정치 사건이 겹치면 생활 정책을 먼저 검토.

## AI·테크 (aitech)

- **숨은 기능·모르면 손해:** 아이폰 비밀 버튼 [364만](https://www.instagram.com/reel/DQoOvD8EgHx/) (@ildancheck), "애플이 숨겨 놓은 설정" [100만](https://www.instagram.com/reel/DTxLGEiAtmW/) (@sungji_youngman). → `screen` 장면(설정 화면 재현)과 잘 맞는다. 실제 앱 이름·로고는 넣지 않는 규칙 유지.
- **일자리 전망:** 2025~2035 늘고 줄 직업 [95만](https://www.instagram.com/reel/Ddz-Nvrh9Ew/) (@jinro.n.lab).
- 챗GPT 설정·프롬프트 팁은 10만~33만으로 꾸준 (@readasesang.ai, @mulming_ss). 바뀌는 날짜를 알려 주는 형식("12월 11일에 사라져요")도 있다.

## 스포츠

- 상위권 대부분이 공식·해외 매체의 경기 하이라이트(@kbo.official, @espn 340만 등). 우리는 중계 화면을 못 쓰니 형식만 본다.
- **날짜로 여는 명장면 이야기:** "2011년 4월 12일, 박지성이…" [249만](https://www.instagram.com/reel/DcBGmuxzbuB/) (@pressslice), "연장 118분, 기성용이…" [89만](https://www.instagram.com/reel/DfWgnFmgQ4u/) (@presssnip). → 3D 재연(`act`·`place` 경기장)과 정확히 맞는 형식. 기록·날짜 팩트체크.
- **체감형:** 실제 프로 투수의 공이 어떻게 날아오나 [318만](https://www.instagram.com/reel/DGMgyMnACMQ/). → 속도·궤적을 3D로.
- **이적·작별:** 홍창기 KIA 이적 후 LG 팬에게 작별 [91만, 12/10](https://www.instagram.com/reel/Dgw3sXpRhSD/) (@deliciousports). 시의성 있는 소식.
- **구단 가치 랭킹** [65만](https://www.instagram.com/reel/DUpA-EVDmA1/). → `compare`.

## 공통 패턴

1. 캡션 첫 줄이 곧 훅이다: 질문형("4년 뒤 순이익이 가장 크게 늘 기업은?"), 의외의 사실형("수돗물도 못 쓰는 공장"), 손해 회피형("모르면 손해", "놓치면 바보").
2. 잘 된 정보형 릴스는 캡션 앞에 "(저장)" "(공유)"를 붙인다. 저장할 이유(체크리스트·마감일·총정리)를 준다.
3. 상위권에 몇 달~2년 된 릴스가 많다: 상록형(시간이 지나도 유효한) 해설은 오래 조회를 쌓는다. 그날 뉴스형은 빨리 식는다. 주식·기업 편의 깊이 보기(사업 구조·기술·CEO)는 상록형이라 유리하다.
4. "댓글에 OO 남기면 자료 보내드려요"(DM 자동 발송) 형식이 많다. 우리는 DM 자동화가 없어 쓰지 않는다.

## 이번에 비교 계정에 넣은 곳 (매일 05:35 API로 릴스 숫자 확인)

- 주식·기업: @oneview_economy, @dihichi, @buri_times, @jae_rri, @tommy.park, @today.point.kr, @attention.econ, @hw_anatomy
- 정치·시사: @modu.magazine, @picknews_kr, @1top.pick, @gg24_kr, @tpv_tax, @homedirector.kr
- AI: @readasesang.ai, @mulming_ss, @jinro.n.lab / 테크: @ildancheck, @sungji_youngman, @wtm_waltechman
- 스포츠: @tifomag, @pressslice, @presssnip, @football.folio, @deliciousports, @kbotalk

비즈니스·크리에이터 계정이 아니면 API가 못 읽는다 (그 계정은 `못 모은 것`에 뜬다).

## 단서 (대본에 쓰려면 1·2단계 자료로 확인)

- 홈택스 연말정산 미리보기 서비스 마감일 (릴스에서는 12월 18일) → 국세청 공지로 확인.
- 홍창기 LG→KIA 이적 (12월 초) → 구단 발표로 확인.
- 젠슨 황 관련 11월 보도들 (해임설·복귀·주가 급등) → 원 보도로 사실관계 확인. 릴스마다 내용이 엇갈린다.
