export type Word = {t: string; s: number; e: number};

// 재연 장면에 나오는 캐릭터 한 명
export type ActorSpec = {
  who?: string; // 외모: politician, politician_f, elder, official, ceo, tech_ceo, engineer, worker, student, investor, reporter, traveler, host, athlete, athlete_cap, coach
  name?: string; // 이름표 (직함이나 이름)
  do?: string; // 동작 (three/acting.ts의 ACTIONS)
  mood?: string; // calm | happy | serious | worried | angry | surprised
  hold?: "phone" | "paper" | "mic" | "gavel" | "bat" | "trophy" | "ball";
  number?: string; // 선수 등번호 (가슴에 표시, 2자리 이내)
  colors?: {jacket?: string; tie?: string; hair?: string; cap?: string};
};

export type Visual = ActorSpec & {
  type: "hook" | "stat" | "compare" | "points" | "message" | "chat" | "act";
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
  set?: "podium" | "desk" | "none"; // act: 캐릭터 앞에 놓을 것
  with?: ActorSpec; // act: 두 번째 캐릭터
  reenact?: boolean; // act: 실제 있었던 일을 따라 한 장면이면 "재연" 표시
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
