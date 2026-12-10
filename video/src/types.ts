export type Word = {t: string; s: number; e: number};

export type Visual = {
  type: "hook" | "stat" | "compare" | "points" | "message" | "chat";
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
