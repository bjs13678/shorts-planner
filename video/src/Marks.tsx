// 눈이 갈 곳을 짚는 표시: 손으로 그린 듯한 빨간 동그라미, 화살표, X, 도장, 네모.
// 사진·영상 위에서는 사진과 함께 움직이고(Real.tsx), 그 밖의 장면에서는 화면에 바로 찍힌다(Overlay.tsx).
import React from "react";
import {clamp, easeOut, emWidth, prog} from "./anim";
import {FONT} from "./fonts";
import type {Mark, Scene, Visual} from "./types";

const RED = "#FF2B2B";
export const marksOf = (v: Visual): Mark[] => (Array.isArray(v.mark) ? v.mark : v.mark ? [v.mark] : []).slice(0, 2);

const flat = (x: string) => x.replace(/[\s'"‘’“”.,?!]/g, "");
// 자막 속 말이 나오는 때 (장면 시작부터의 초). 못 찾으면 null
export function wordAt(s: Scene, say: string): number | null {
  const key = flat(say);
  if (!key) return null;
  const k = s.words.findIndex((x, i) => flat(s.words.slice(i, i + 5).map((y) => y.t).join("")).startsWith(key) || flat(x.t).includes(key));
  return k < 0 ? null : s.words[k].s - s.start;
}
// 표시가 찍히는 때: 첫 장면은 0초부터(적어 둔 때가 있으면 그때), 나머지는 0.3초 뒤부터 차례로
// 그림이 바뀌기 전에 적어도 SEEN초는 보인다 (2026-12-26 두 편 모두 when이 다음 그림의 cue와 같은 말이라 도장·화살표가 한 번도 안 보임)
const SEEN = 0.9;
export function markTimes(s: Scene, first: boolean): number[] {
  const last = Math.max(0, s.end - s.start - SEEN);
  return marksOf(s.visual).map((m, k) => {
    if (typeof m.when === "number") return clamp(m.when, 0, last);
    const w = m.when ? wordAt(s, m.when) : null;
    if (w !== null) return clamp(w - 0.04, 0, last);
    return first ? -1 : 0.3 + k * 0.45;
  });
}

// 이 자리를 짚는 표시(동그라미·화살표·네모)는 옮기면 뜻이 달라진다. 도장·X는 옮겨도 된다
export const points = (m: Mark) => !["stamp", "x"].includes(m.shape ?? "circle");
const within = (v: number, a: number, b: number) => (a > b ? (a + b) / 2 : clamp(v, a, b));

// low: 이 아래(자막 자리)로는 내려가지 않는다. 도장·X는 위로 올리고, 가리키는 자리가 정해진 동그라미·네모는 줄인다
// high·span: 보이는 창의 위 끝과 왼쪽·오른쪽 끝. 도장·X가 밖으로 잘리지 않게 안으로 들인다 (2026-12-26 "역대 최다" 도장이 "다"만 보임)
// tag: 왼쪽 아래 사진 설명표의 [오른쪽 끝, 위 끝]. 도장·X가 설명표와 겹치면 그 위로 올린다
export const MARK_LOW = 1318;
export const MarkView: React.FC<{m: Mark; x: number; y: number; w: number; lt: number; at: number; low: number; high?: number; span?: [number, number]; tag?: [number, number]}> = ({m, x: x0, y: y0, w, lt, at, low, high = 0, span = [0, w], tag}) => {
  const shape = m.shape ?? "circle";
  const p = at < 0 ? 1 : prog(lt, at, shape === "stamp" || shape === "x" ? 0.16 : 0.3);
  if (p <= 0) return null;
  const col = m.color ?? RED;
  const live = 1 + 0.025 * Math.sin(lt * 7); // 살짝 숨 쉬듯 (멈춰 보이지 않게)
  if (shape === "stamp") {
    const text = (m.text ?? "").slice(0, 7);
    const size = Math.min(230, (w * (m.size ?? 0.62)) / Math.max(1.6, text.length * 0.92 + 0.5));
    const [bw, bh] = [size * (emWidth(text) + 0.02 * text.length + 0.65), size * 1.46]; // 테두리와 안쪽 여백까지
    const [hx, hy] = [(bw * 0.982 + bh * 0.191) / 2, (bw * 0.191 + bh * 0.982) / 2]; // 11도 기운 네모의 반폭·반높이
    const x = within(x0, span[0] + hx, span[1] - hx);
    const y = Math.max(high + hy, Math.min(y0, low - size * 0.82 - size * text.length * 0.09, tag && x - hx < tag[0] - 14 ? tag[1] - hy - 8 : low));
    const jolt = at >= 0 && lt > at + 0.14 && lt < at + 0.34 ? Math.sin((lt - at) * 90) * 7 * (1 - (lt - at - 0.14) / 0.2) : 0;
    return (
      <div style={{position: "absolute", left: x, top: y, transform: `translate(-50%, -50%) translateX(${jolt}px) rotate(-11deg) scale(${2.3 - 1.3 * easeOut(p)})`, opacity: clamp(p * 5)}}>
        <div style={{fontFamily: FONT, fontWeight: 900, fontSize: size, lineHeight: 1, letterSpacing: "0.02em", color: col, border: `${Math.round(size * 0.085)}px solid ${col}`, borderRadius: size * 0.16, padding: `${size * 0.12}px ${size * 0.24}px ${size * 0.17}px`, whiteSpace: "nowrap", background: "rgba(255,255,255,0.93)", boxShadow: "0 18px 50px rgba(0,0,0,0.45)"}}>{text}</div>
      </div>
    );
  }
  const want = (w * (m.size ?? (shape === "arrow" ? 0.24 : 0.3))) / 2;
  // 화살표는 위에서 내려온다. 위에 자리가 모자라면 아래에서 올라오고, 그래도 모자라면 줄인다
  const under = shape === "arrow" && y0 - high < want * 2.4 && low - y0 > y0 - high;
  const room = under ? low - y0 : y0 - high;
  const r = shape === "circle" ? Math.min(want, Math.max(w * 0.07, (low - y0) / 1.06)) : shape === "box" ? Math.min(want, Math.max(w * 0.07, (low - y0) / 0.76)) : shape === "arrow" ? Math.min(want, Math.max(w * 0.07, room / 2.4)) : want;
  let [x, y] = [x0, y0];
  if (shape === "x") {
    x = within(x0, span[0] + r, span[1] - r);
    y = Math.max(high + r, Math.min(y0, low - r, tag && x - r < tag[0] - 14 ? tag[1] - r : low));
  } else if (shape === "arrow") {
    x = within(x0, span[0] + r * 0.6, span[1] - r * 0.6);
  } else {
    // 동그라미·네모가 창 끝에 걸리면, 짚은 자리가 안에 남는 만큼만 안으로 옮긴다
    const [ex, ey] = shape === "box" ? [r + 10, r * 0.7 + 10] : [r * 1.08 + 10, r * 1.1 + 10];
    const [dx, dy] = [within(x0, span[0] + ex, span[1] - ex) - x0, Math.max(0, high + ey - y0)];
    const share = Math.min(1, (r * 0.75) / (Math.hypot(dx, dy) || 1));
    [x, y] = [x0 + dx * share, y0 + dy * share];
  }
  const d = easeOut(p);
  const line: React.SVGProps<SVGPathElement> = {fill: "none", stroke: col, strokeLinecap: "round", strokeLinejoin: "round", pathLength: 1, strokeDasharray: 1.02, strokeDashoffset: 1.02 * (1 - d)};
  const glow = {filter: "drop-shadow(0 0 3px rgba(255,255,255,0.95)) drop-shadow(0 6px 14px rgba(0,0,0,0.55))"};
  if (shape === "arrow") {
    // 오른쪽 위에서 휘어 내려와 가리킨다 (자리가 화면 오른쪽이면 왼쪽에서). 끝이 살짝 까딱거린다
    const side = x > (span[0] + span[1]) / 2 + 100 ? -1 : 1;
    const k = 1 + 0.06 * Math.sin(lt * 9);
    return (
      <svg width={400} height={400} viewBox="-200 -200 400 400" style={{position: "absolute", left: x - 200, top: y - 200, overflow: "visible", ...glow}}>
        <g transform={`scale(${(side * r) / 100} ${((under ? -1 : 1) * r) / 100}) translate(0 ${-22 * k})`}>
          <path d="M 150 -205 C 40 -200 0 -140 0 -34" strokeWidth={24} {...line} />
          <path d="M -46 -74 L 0 -14 L 46 -74" strokeWidth={24} {...line} />
        </g>
      </svg>
    );
  }
  if (shape === "x") {
    const s = r * 0.86;
    return (
      <svg width={r * 3} height={r * 3} viewBox={`${-r * 1.5} ${-r * 1.5} ${r * 3} ${r * 3}`} style={{position: "absolute", left: x - r * 1.5, top: y - r * 1.5, overflow: "visible", transform: `scale(${1.5 - 0.5 * d})`, opacity: clamp(p * 5), ...glow}}>
        <path d={`M ${-s} ${-s} L ${s} ${s}`} strokeWidth={r * 0.26} {...line} strokeDashoffset={0} />
        <path d={`M ${s} ${-s * 1.04} L ${-s * 1.02} ${s}`} strokeWidth={r * 0.26} {...line} strokeDashoffset={0} />
      </svg>
    );
  }
  if (shape === "box") {
    return (
      <svg width={r * 3} height={r * 3} viewBox={`${-r * 1.5} ${-r * 1.5} ${r * 3} ${r * 3}`} style={{position: "absolute", left: x - r * 1.5, top: y - r * 1.5, overflow: "visible", ...glow}}>
        <path d={`M ${-r} ${-r * 0.7} L ${r} ${-r * 0.7} L ${r} ${r * 0.7} L ${-r} ${r * 0.7} Z`} strokeWidth={15} {...line} />
      </svg>
    );
  }
  // 동그라미: 한 바퀴 조금 넘게, 끝이 어긋나게 그려 손으로 두른 느낌
  return (
    <svg width={r * 3} height={r * 3} viewBox={`${-r * 1.5} ${-r * 1.5} ${r * 3} ${r * 3}`} style={{position: "absolute", left: x - r * 1.5, top: y - r * 1.5, overflow: "visible", transform: `scale(${live})`, ...glow}}>
      <path
        d={`M ${-r * 0.62} ${-r * 0.86} C ${r * 0.35} ${-r * 1.22} ${r * 1.16} ${-r * 0.55} ${r * 1.02} ${r * 0.18} C ${r * 0.9} ${r * 0.98} ${-r * 0.36} ${r * 1.2} ${-r * 0.88} ${r * 0.52} C ${-r * 1.26} ${-r * 0.02} ${-r * 0.86} ${-r * 0.92} ${r * 0.12} ${-r * 1.03}`}
        strokeWidth={17}
        {...line}
      />
    </svg>
  );
};
