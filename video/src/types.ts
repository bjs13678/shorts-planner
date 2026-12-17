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
  hold?: "phone" | "paper" | "mic" | "gavel" | "bat" | "trophy" | "ball";
  number?: string; // 선수 등번호 (가슴에 표시, 2자리 이내)
  colors?: {jacket?: string; tie?: string; hair?: string; cap?: string};
  look?: LookSpec; // 외모 세부 (who 위에 덮어씀)
  height?: number; // 키 배율 (1 = 보통, 1.1 = 큰 선수)
};

// object 장면: 뉴스 속 물건을 기본 도형 조각으로 지은 3D 모형
export type Part = {
  shape: "box" | "round" | "sphere" | "capsule" | "cylinder" | "cone" | "torus" | "wheel" | "screen";
  size: number[]; // box·round·screen [가로,세로,깊이], sphere [반지름], capsule·cylinder·cone [반지름,길이], torus [반지름,굵기], wheel [반지름,폭]
  pos?: [number, number, number];
  rot?: [number, number, number]; // 도 단위
  color?: string;
  finish?: "gloss" | "matte" | "metal" | "glass" | "glow" | "rubber";
  text?: string; // screen에 띄울 글자·이모지 한두 개
};
export type Callout = {text: string; at: [number, number, number]};

export type Step = string | {text: string; sub?: string};

export type Visual = ActorSpec & {
  type: "hook" | "stat" | "compare" | "points" | "message" | "chat" | "act" | "object" | "headline" | "flow";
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
  items?: Array<string | {label: string; value: number; text?: string}>;
  app?: string;
  messages?: Array<{from: "me" | "ai"; text: string}>;
  set?: "podium" | "desk" | "court" | "none"; // act: 캐릭터 앞에 놓을 것 (court: 농구 코트와 골대)
  with?: ActorSpec; // act: 두 번째 캐릭터
  reenact?: boolean; // act: 실제 있었던 일을 따라 한 장면이면 "재연" 표시
  parts?: Part[]; // object: 모형 조각
  motion?: "turntable" | "drive" | "float" | "fly"; // object: 움직임
  callouts?: Callout[]; // object: 부분을 가리키는 설명 (최대 3개)
  kicker?: string; // headline: 위쪽 작은 꼬리표 (예: 12월 16일 마감)
  sub?: string; // headline: 아래 한 줄
  steps?: Step[]; // flow: 원인 → 결과 단계 (2~4개)
};

export type Scene = {
  start: number;
  speech_end: number;
  end: number;
  caption: string;
  visual: Visual;
  words: Word[];
  pages: number[][];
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
  glScale?: number; // 3D 층을 이 비율로 그린 뒤 키운다 (느린 서버에서 시간 절약)
};
