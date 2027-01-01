export type Word = {t: string; s: number; e: number};

// 캐릭터 외모를 직접 고칠 때 (실존 인물의 특징을 블록 캐리커처로: 머리 모양·색, 피부, 안경, 수염, 옷)
export type LookSpec = {
  skin?: string;
  hair?: string;
  hairStyle?: "short" | "side" | "bald" | "long" | "bun" | "cap" | "swoop" | "buzz" | "curly" | "spiky" | "ponytail" | "parted";
  cap?: string;
  jacket?: string;
  shirt?: string;
  tie?: string;
  longTie?: boolean;
  pants?: string;
  shoes?: string;
  glasses?: boolean;
  beard?: string; // 수염 색 (턱수염)
  mustache?: string; // 콧수염 색
  jersey?: boolean; // 민소매 유니폼 (팔이 맨살)
  shorts?: boolean; // 반바지
};

// 재연 장면에 나오는 캐릭터 한 명
export type ActorSpec = {
  who?: string; // 외모: politician, politician_f, elder, official, ceo, tech_ceo, engineer, worker, student, investor, reporter, traveler, host, athlete, athlete_cap, coach
  name?: string; // 이름표 (직함이나 이름)
  do?: string; // 동작 (three/acting.ts의 ACTIONS)
  mood?: string; // calm | happy | serious | worried | angry | surprised
  hold?: "phone" | "paper" | "mic" | "gavel" | "bat" | "trophy" | "ball" | "paddle" | "racket" | "shuttle_racket";
  number?: string; // 선수 등번호 (가슴에 표시, 2자리 이내)
  colors?: {jacket?: string; tie?: string; hair?: string; cap?: string};
  look?: LookSpec; // 외모 세부 (who 위에 덮어씀)
  height?: number; // 키 배율 (1 = 보통, 1.1 = 큰 선수)
};

// object 장면: 뉴스 속 물건을 기본 도형 조각으로 지은 3D 모형
export type Part = {
  shape: "box" | "round" | "sphere" | "capsule" | "cylinder" | "cone" | "torus" | "wheel" | "screen" | "lathe" | "extrude" | "tube" | "loft";
  size: number[]; // box·round·screen [가로,세로,깊이], sphere [반지름], capsule·cylinder·cone [반지름,길이], torus [반지름,굵기], wheel [반지름,폭], extrude [두께], tube [굵기 반지름], lathe [], loft [위 모서리, 아래 모서리, 가운데 솟음, 옆 배부름]
  pos?: [number, number, number];
  rot?: [number, number, number]; // 도 단위
  color?: string;
  finish?: "gloss" | "matte" | "metal" | "glass" | "glow" | "rubber" | "plastic" | "steel" | "chrome" | "brushed" | "gold" | "copper" | "wood" | "concrete" | "fabric" | "leather" | "carbon";
  points?: Array<[number, number]>; // lathe: 옆모습 윤곽 [반지름,높이]를 돌려 만든 모양 (병·돔·로켓), extrude: 앞에서 본 윤곽 [x,y]을 두께만큼 밀어낸 모양 (차체·날개)
  path?: Array<[number, number, number]>; // tube: 지나가는 점들 (관·전선·난간)
  repeat?: {n: number; step?: [number, number, number]; ring?: number; axis?: "x" | "y" | "z"}; // 같은 조각 여러 개: 일정 간격으로 또는 둥글게
  group?: string; // 함께 움직이는 묶음 이름 (joints)
  shell?: boolean; // 속 보여 주기(reveal cut)에서 잘려 나가는 겉껍데기
  text?: string; // screen에 띄울 글자·이모지 한두 개
  sections?: number[][]; // loft: 앞뒤로 이어 붙일 단면 [x, 아래, 위, 아래 반너비, 위 반너비] (자동차 차체)
  ui?: ScreenUi; // screen: 휴대폰 화면이나 종이 (three/ui.ts가 그림)
  round?: number; // screen: 둥근 모서리
  slick?: boolean; // wheel: 승용차 타이어 (굵은 돌기 없이)
  ink?: string; // screen: 글자색
};
// 휴대폰 화면(phone)이나 종이(paper)에 적힌 것. 완성 모형 phone·paper(scripts/video/kits.py)가 쓴다
export type ScreenUi = {phone?: boolean; paper?: boolean; app?: string; title?: string; sub?: string; rows?: Array<[string, string] | string>; button?: string; code?: boolean; stamp?: string; color?: string; dark?: boolean; time?: string};
export type Callout = {text: string; at: [number, number, number]; group?: string};
// 묶음의 움직임: 문이 열리고(turn), 서랍이 나오고(shift), 날개가 돈다(spin)
export type Joint = {group: string; at?: number; secs?: number; turn?: [number, number, number]; shift?: [number, number, number]; pivot?: [number, number, number]; spin?: number; axis?: "x" | "y" | "z"};

export type Step = string | {text: string; sub?: string};

// 실제 자료: scripts/video/assets.py가 이용 조건을 확인하고 내려받아 붙인다
export type Media = {
  file: string; // public/ 아래 경로 (runs/<slug>/assets/s3.jpg)
  kind: "photo" | "video";
  w: number;
  h: number;
  credit: string; // 화면 구석에 쓰는 출처 (사진: 작가 / CC BY 4.0 / 위키미디어 공용)
  duration?: number; // 영상 길이(초)
  cine?: boolean; // 우리가 코드로 만든 실사풍 3D 영상 (천천히 다가가기·반복 없이 그대로 틀고 "3D 그래픽" 표시)
  hit?: number; // cine: 사건이 일어나는 때(초). 짧은 장면에서도 그 순간이 나오게 앞을 건너뛴다
  shift?: [number, number][]; // cine: 볼 것이 제목 띠에 가리는 동안 그림을 내려 준다 [[영상 안의 초, 내릴 픽셀], …]. 제목 띠 높이(404)보다 작게
  asset?: {from?: string; id?: string | number; title?: string; tags?: string; query?: string; picked?: string; page?: string}; // 어디서 고른 무엇인지 (렌더 기록용)
};
export type SeriesPoint = {label: string; value: number};
// 눈이 갈 곳을 짚는 표시: 빨간 동그라미·화살표·X·도장·네모. at은 사진·영상 안의 자리 [가로 0~1, 세로 0~1] (그 밖의 장면은 화면 기준)
export type Mark = {shape?: "circle" | "arrow" | "x" | "stamp" | "box"; at?: [number, number]; size?: number; text?: string; color?: string; when?: string | number};

// ---- 코드로 그리는 장면 (지도·장소·화면·입자·크기) ----
export type GeoAt = string | [number, number]; // 나라 코드(KOR)·나라 이름(한국) 또는 [경도, 위도]
export type MapPlace = {name?: string; at: GeoAt};
export type MapFlow = {from: GeoAt; to: GeoAt; text?: string; kind?: "money" | "goods" | "people" | "data"};
export type ScreenRow = {name: string; value: string; change?: string; note?: string};
export type ScoreStep = {h: number; a: number; t?: string; when?: string}; // 경기 흐름의 한 순간: 점수, 그때(3쿼터 끝), 바뀌는 말(자막 속 말)
export type ScoreSpec = {home: string; away: string; h?: number | string; a?: number | string; status?: string; league?: string; steps?: ScoreStep[]; unit?: string; events?: Array<{min?: string; text: string; side?: "home" | "away"}>};
export type AlertSpec = {app?: string; title: string; text?: string; time?: string};
export type ChartMark = {i: number; text: string};

export type SettingsItem = string | {text: string; value?: string; toggle?: boolean};
export type SettingsPage = {title: string; items: SettingsItem[]; tap?: string}; // tap: 누를 항목의 글자
export type TacticAt = string | [number, number]; // 자리 이름(오른쪽 측면·골문 앞 …) 또는 [왼쪽0~오른쪽100, 중앙선0~골라인100]
export type TacticTeam = {name: string; color?: string};
export type TacticPlayer = {id: string; team?: 0 | 1; number?: string; name?: string; at: TacticAt};
export type TacticMove = {do: "pass" | "cross" | "through" | "dribble" | "run" | "shot" | "header"; from: string; to: TacticAt; text?: string; with?: boolean};

export type Visual = ActorSpec & {
  type: "hook" | "stat" | "compare" | "points" | "message" | "chat" | "act" | "object" | "headline" | "flow" | "photo" | "clip" | "source" | "quote" | "chart" | "map" | "place" | "screen" | "swarm" | "scale" | "tactic";
  prop?: string;
  lines?: string[];
  highlight?: string;
  label?: string;
  value?: string;
  unit?: string;
  delta?: string;
  trend?: "up" | "down" | "flat";
  note?: string;
  title?: string;
  items?: Array<string | {label: string; value: number; text?: string; shape?: string}>;
  app?: string;
  messages?: Array<{from: "me" | "ai"; text: string}>;
  set?: "podium" | "desk" | "court" | "none"; // act: 캐릭터 앞에 놓을 것 (court: 농구 코트와 골대)
  with?: ActorSpec; // act: 두 번째 캐릭터
  reenact?: boolean; // act: 실제 있었던 일을 따라 한 장면이면 "재연" 표시
  parts?: Part[]; // object: 모형 조각
  motion?: "turntable" | "drive" | "float" | "fly"; // object: 움직임
  callouts?: Callout[]; // object: 부분을 가리키는 설명 (최대 3개)
  joints?: Joint[]; // object: 묶음(group)별 움직임
  look?: "real" | "toy"; // object: real이면 실사풍 (깃허브 맥 서버나 리눅스 여섯 대가 따로 굽는다. 실패하면 보통 모형)
  stage?: "dark" | "light" | "road" | "sea" | "sky" | "space" | "wood" | "concrete" | "dirt"; // object real: 배경
  reveal?: "cut" | "explode"; // object real: 겉을 잘라 속 보여 주기, 부품 펼치기
  view?: "orbit" | "low" | "top" | "push"; // object real: 카메라
  waterline?: number; // object real sea: 물에 잠기는 높이 (모형 좌표 y)
  kicker?: string; // headline: 위쪽 작은 꼬리표 (예: 12월 16일 마감)
  sub?: string; // headline: 아래 한 줄
  steps?: Step[]; // flow: 원인 → 결과 단계 (2~4개)
  // ---- 실제 자료 장면 ----
  media?: Media; // photo·clip: 화면 전체 사진·영상, 그 밖의 장면: 글자 뒤에 까는 실제 사진·영상 (기획의 "bg")
  live?: boolean; // photo·clip: 그 일이 있었던 현장 자료면 true ("자료사진"·"자료화면" 꼬리표 대신 "현장")
  focus?: [number, number]; // photo: 사진에서 중심이 될 곳 (0~1, 0~1)
  rewind?: boolean; // 첫 장면을 다시 트는 그림 (되감기 연출이 붙는다)
  mark?: Mark | Mark[]; // 눈이 갈 곳 표시 (장면마다 최대 2개)
  outlet?: string; // source: 언론사 이름 (글자만, 로고 없음)
  official?: boolean; // source: 기사가 아니라 회사·정부의 공식 안내문 (꼬리표가 '공식 안내')
  date?: string; // source·quote: 날짜 (12.17)
  headline?: string; // source: 기사 제목 그대로 (따옴표로 인용)
  quote?: string; // source: 본문 한 문장 인용 (선택)
  speaker?: string; // quote: 말한 사람
  role?: string; // quote: 직함
  platform?: string; // quote: X·기자회견·인터뷰 …
  text?: string; // quote: 한 말 (한두 문장)
  translated?: boolean; // quote: 번역한 말이면 true
  series?: SeriesPoint[]; // chart: 실제 숫자 (시간 순서)
  marks?: ChartMark[]; // chart: 특정 점에 붙일 설명 (최대 2개)
  source?: string; // chart: 데이터 출처 (한국거래소 등)
  // ---- 코드로 그리는 장면 ----
  region?: string; // map: world·asia·east_asia·korea·europe·americas·us·middle_east (비우면 나오는 곳에 맞춤)
  places?: MapPlace[]; // map: 이름표를 붙일 곳 (최대 5)
  flows?: MapFlow[]; // map: 오가는 흐름 (최대 3)
  countries?: string[]; // map: 솟아오르며 빛날 나라 (최대 6)
  // place 장면: 카메라가 날아 들어가는 장소 (exchange·stadium·factory·assembly)
  // act 장면: 인물 뒤에 세울 곳 (three/ActSet.tsx의 ACT_PLACES, 비우면 하는 일에 맞게 자동, none이면 빈 바탕)
  place?: "exchange" | "stadium" | "factory" | "assembly" | "ballpark" | "pitch" | "arena" | "press" | "bench" | "office" | "room" | "street" | "none";
  board?: string[]; // place: 전광판 글자 (거래소 시세 줄, 경기장 점수판, 의사당 화면)
  sport?: "soccer" | "baseball" | "basketball" | "tabletennis" | "tennis" | "badminton"; // place stadium: 경기장 종류, act rally·smash: 라켓 경기 종류
  kind?: "ticker" | "score" | "alerts" | "settings"; // screen: 시세판·점수판·알림·설정 화면
  rows?: ScreenRow[]; // screen ticker
  score?: ScoreSpec; // screen score
  alerts?: AlertSpec[]; // screen alerts
  path?: SettingsPage[]; // screen settings: 차례로 눌러 들어가는 화면 (2~4개)
  device?: "phone" | "pc"; // screen settings: 휴대폰(기본)·컴퓨터 창
  teams?: TacticTeam[]; // tactic: 공격 팀, 수비 팀
  players?: TacticPlayer[]; // tactic: 선수 점 (최대 8)
  moves?: TacticMove[]; // tactic: 차례로 그려지는 패스·움직임·슈팅 (최대 5)
  goal?: boolean; // tactic: 마지막 슈팅이 골이면 true (그물이 출렁임)
  mode?: "stack" | "flow" | "fill"; // swarm: 동전 탑·흘러가기·N명 중 몇 명
  total?: number; // swarm fill: 전체 수 (10·20·50·100)
  part?: number; // swarm fill: 강조할 수
  icon?: "person" | "coin" | "dot"; // swarm fill: 한 칸 모양
};

export type Scene = {
  beat?: "answer" | "twist"; // 이야기에서 맡은 자리: 궁금증이 풀리는 장면, 풀린 바로 다음의 반전
  cut?: boolean; // 같은 말이 이어지는 동안 그림만 바뀐 장면 (전환 소리·번쩍임 없이 바로 바뀐다)
  start: number;
  speech_end: number;
  end: number;
  caption: string;
  visual: Visual;
  words: Word[];
  pages: number[][];
  pops?: Array<{a: number; b: number; t: string; pre?: string; post?: string} | null>; // 자막 화면마다 큰 글자로 찍을 핵심 단어 (words.py가 정함)
  sfx?: Array<string | {name: string; at?: string | number; vol?: number}>; // 기획이 넣은 소리 (sound.ts). 빈 목록이면 배경 소리 없음
};

export type ThemeId = "neon" | "clay" | "news";

export type ShortProps = {
  theme: ThemeId;
  niche: string;
  label: string;
  title_bar: string;
  footnote: string;
  date: string;
  duration: number;
  voice: string;
  music: string | null;
  scenes: Scene[];
  ending?: "catharsis" | "cliffhanger" | "mirror" | null; // 결말 방식 (음악의 끝이 달라진다)
  glScale?: number; // 3D 층을 이 비율로 그린 뒤 키운다 (느린 서버에서 시간 절약)
};
