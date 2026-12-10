import * as THREE from "three";
import {FONT} from "../fonts";

function tex(canvas: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// 가운데서 바깥으로 옅어지는 동그란 빛
export function glowTexture(color: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, color);
  grd.addColorStop(0.35, color + "88");
  grd.addColorStop(1, color + "00");
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  return tex(c);
}

export type TextOpts = {
  w: number;
  h: number;
  size: number;
  weight?: number;
  color?: string;
  bg?: string;
  radius?: number;
  align?: CanvasTextAlign;
  padX?: number;
};

// 글자 한 줄(또는 여러 줄)을 그린 투명 텍스처
export function textTexture(lines: string[], o: TextOpts) {
  const c = document.createElement("canvas");
  c.width = o.w;
  c.height = o.h;
  const g = c.getContext("2d")!;
  if (o.bg) {
    g.fillStyle = o.bg;
    roundRect(g, 0, 0, o.w, o.h, o.radius ?? 0);
    g.fill();
  }
  g.fillStyle = o.color ?? "#fff";
  g.textBaseline = "middle";
  g.textAlign = o.align ?? "center";
  let size = o.size;
  const maxW = o.w - 2 * (o.padX ?? 16);
  const font = (s: number) => `${o.weight ?? 800} ${s}px ${FONT}`;
  g.font = font(size);
  while (size > 12 && Math.max(...lines.map((l) => g.measureText(l).width)) > maxW) {
    size -= 2;
    g.font = font(size);
  }
  const lh = size * 1.22;
  const x = g.textAlign === "left" ? (o.padX ?? 16) : o.w / 2;
  lines.forEach((l, i) => g.fillText(l, x, o.h / 2 + (i - (lines.length - 1) / 2) * lh));
  return tex(c);
}

// 번호 동그라미 + 글자가 있는 카드 앞면
export function cardTexture(n: number, text: string, o: {w: number; h: number; accent: string; bg: string; color: string; badgeText: string}) {
  const c = document.createElement("canvas");
  c.width = o.w;
  c.height = o.h;
  const g = c.getContext("2d")!;
  g.fillStyle = o.bg;
  roundRect(g, 0, 0, o.w, o.h, o.h * 0.22);
  g.fill();
  const r = o.h * 0.3;
  const cx = o.h * 0.5;
  g.fillStyle = o.accent;
  g.beginPath();
  g.arc(cx, o.h / 2, r, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = o.badgeText;
  g.font = `900 ${Math.round(r * 1.15)}px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(n), cx, o.h / 2 + r * 0.05);
  g.fillStyle = o.color;
  g.textAlign = "left";
  let size = Math.round(o.h * 0.34);
  const left = cx + r + o.h * 0.22;
  const maxW = o.w - left - o.h * 0.25;
  g.font = `800 ${size}px ${FONT}`;
  while (size > 14 && g.measureText(text).width > maxW) {
    size -= 2;
    g.font = `800 ${size}px ${FONT}`;
  }
  g.fillText(text, left, o.h / 2 + size * 0.04);
  return tex(c);
}

export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// 휴대폰 잠금화면 (소품용 기본 화면)
export function lockTexture(accent: string) {
  const c = document.createElement("canvas");
  c.width = 384;
  c.height = 800;
  const g = c.getContext("2d")!;
  const grd = g.createLinearGradient(0, 0, 384, 800);
  grd.addColorStop(0, accent);
  grd.addColorStop(1, "#141826");
  g.fillStyle = grd;
  g.fillRect(0, 0, 384, 800);
  g.fillStyle = "rgba(255,255,255,0.18)";
  g.beginPath();
  g.arc(310, 520, 190, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#ffffff";
  g.textAlign = "center";
  g.font = `800 124px ${FONT}`;
  g.fillText("9:41", 192, 250);
  g.fillStyle = "rgba(255,255,255,0.22)";
  roundRect(g, 28, 664, 328, 96, 36);
  g.fill();
  for (let i = 0; i < 4; i++) {
    g.fillStyle = "rgba(255,255,255,0.88)";
    roundRect(g, 44 + i * 80, 680, 64, 64, 18);
    g.fill();
  }
  return tex(c);
}

// 휴대폰 화면: 채팅 말풍선 (매 프레임 다시 그림, 밝은 화면)
export function drawChat(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  app: string,
  msgs: Array<{from: "me" | "ai"; text: string}>,
  shown: number[], // 메시지별 보이는 정도 0~1
  typed: number[], // 메시지별 타이핑된 글자 비율 0~1
  accent: string,
) {
  g.fillStyle = "#F3F4F8";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#FFFFFF";
  g.fillRect(0, 0, w, h * 0.125);
  g.fillStyle = "#E3E5EC";
  g.fillRect(0, h * 0.125, w, 3);
  g.fillStyle = "#111";
  g.font = `900 ${Math.round(w * 0.072)}px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(app, w / 2, h * 0.088);
  let y = h * 0.16;
  const pad = w * 0.045;
  const fs = Math.round(w * 0.084);
  g.font = `800 ${fs}px ${FONT}`;
  msgs.forEach((m, i) => {
    const a = shown[i] ?? 0;
    if (a <= 0) return;
    const full = m.text;
    const maxW = w * 0.76;
    const txt = full.slice(0, Math.max(1, Math.round(full.length * (typed[i] ?? 1))));
    const lines = wrapText(g, txt, maxW);
    const fullLines = wrapText(g, full, maxW);
    const lh = fs * 1.3;
    const bw = Math.max(...fullLines.map((l) => g.measureText(l).width)) + pad * 1.6;
    const bh = fullLines.length * lh + pad * 1.1;
    const me = m.from === "me";
    const x = me ? w - pad - bw : pad;
    const dy = (1 - a) * 40;
    g.globalAlpha = a;
    g.shadowColor = "rgba(20,20,40,0.12)";
    g.shadowBlur = 18;
    g.shadowOffsetY = 6;
    g.fillStyle = me ? accent : "#FFFFFF";
    roundRect(g, x, y + dy, bw, bh, fs * 0.8);
    g.fill();
    g.shadowColor = "transparent";
    g.fillStyle = me ? "#FFFFFF" : "#1A1B22";
    g.textAlign = "left";
    lines.forEach((l, k) => g.fillText(l, x + pad * 0.8, y + dy + pad * 0.55 + lh * (k + 0.5)));
    g.globalAlpha = 1;
    y += bh + pad * 0.9;
  });
}

function wrapText(g: CanvasRenderingContext2D, text: string, maxW: number) {
  const out: string[] = [];
  let cur = "";
  for (const word of text.split(" ")) {
    const t = cur ? cur + " " + word : word;
    if (!cur || g.measureText(t).width <= maxW) cur = t;
    else {
      out.push(cur);
      cur = word;
    }
  }
  if (cur) out.push(cur);
  return out;
}
