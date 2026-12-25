import type {ThemeId} from "./types";

export const UP = "#F04452"; // 한국 증시 관례: 상승 빨강
export const DOWN = "#3182F6"; // 하락 파랑
// 3D 재질용: 톤매핑을 거치면 옅어지므로 더 진하게
export const UP3 = "#E0112B";
export const DOWN3 = "#1A5FF2";

const ACCENT_DARK: Record<string, string> = {
  ai: "#A78BFA",
  tech: "#38BDF8",
  market: "#FFC53D",
  politics: "#2DD4BF", // 정당 색(빨강·파랑·노랑·주황)을 피한 청록
  sports: "#FB923C",
  leisure: "#4ADE80",
};
const ACCENT_LIGHT: Record<string, string> = {
  ai: "#7C5CFF",
  tech: "#2F80ED",
  market: "#F59E0B",
  politics: "#0D9488",
  sports: "#EA580C",
  leisure: "#16A34A",
};

// 강조색 상자 위의 글자색: 밝은 테마의 강조색은 진해서 흰 글자, 어두운 테마의 강조색은 밝아서 검은 글자
// (사진 위에서는 밝은 테마도 어두운 화면으로 다루므로 theme.dark가 아니라 색으로 정한다)
export const onAccent = (accent: string) => (Object.values(ACCENT_LIGHT).includes(accent) ? "#FFFFFF" : "#0A0D1A");

export type Theme = {
  id: ThemeId;
  dark: boolean;
  accent: string;
  text: string;
  sub: string;
  background: string;
  // 3D 재질
  base: string; // 받침·막대 기본색
  muted: string; // 비교 막대 중 강조 아닌 것
  metal: number;
  rough: number;
  emissive: number; // 강조색 물체가 스스로 빛나는 정도
  floor: "grid" | "shadow" | "mirror";
  particles: "sparks" | "shapes";
  pastel: string[];
};

export function makeTheme(id: ThemeId, niche: string): Theme {
  if (id === "clay") {
    const accent = ACCENT_LIGHT[niche] ?? "#7C5CFF";
    return {
      id, dark: false, accent,
      text: "#1F1A2E", sub: "#5B5670",
      background: "linear-gradient(180deg, #FFF6EA 0%, #FDEBF3 55%, #EEE9FF 100%)",
      base: "#FFFFFF", muted: "#C9C3DA", metal: 0, rough: 0.55, emissive: 0,
      floor: "shadow", particles: "shapes",
      pastel: ["#FFB4C8", "#B9A7FF", "#9FE3D0", "#FFD98A", "#9CCBFF"],
    };
  }
  if (id === "news") {
    const accent = ACCENT_DARK[niche] ?? "#38BDF8";
    return {
      id, dark: true, accent,
      text: "#FFFFFF", sub: "#A9B8D3",
      background: "linear-gradient(180deg, #04122B 0%, #0A2550 60%, #051634 100%)",
      base: "#C9D3E6", muted: "#56698C", metal: 0.85, rough: 0.22, emissive: 0.15,
      floor: "mirror", particles: "sparks",
      pastel: [],
    };
  }
  const accent = ACCENT_DARK[niche] ?? "#A78BFA";
  return {
    id, dark: true, accent,
    text: "#FFFFFF", sub: "#9AA3B5",
    background: "radial-gradient(120% 70% at 50% 30%, #1A1F3A 0%, #0A0D1A 55%, #05060C 100%)",
    base: "#2A3045", muted: "#4A5370", metal: 0.6, rough: 0.28, emissive: 0.35,
    floor: "grid", particles: "sparks",
    pastel: [],
  };
}

export function trendColor(trend: string | undefined, theme: Theme) {
  if (trend === "up") return UP;
  if (trend === "down") return DOWN;
  return theme.accent;
}

export function trendColor3(trend: string | undefined, theme: Theme) {
  if (trend === "up") return UP3;
  if (trend === "down") return DOWN3;
  return theme.accent;
}
