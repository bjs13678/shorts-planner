// 3D 위에 얹는 글자들: 머리말, 장면 글자(숫자·문장), 단어 자막, 진행 막대
import React from "react";
import {AbsoluteFill} from "remotion";
import {back, clamp, easeIn, easeOut, EXIT, prog, sceneAt, sceneRange} from "./anim";
import {FONT} from "./fonts";
import {Theme, trendColor} from "./theme";
import {REAL_SCENES, RealText} from "./Real";
import {actFrame, actSlots} from "./three/ActStage";
import {teamColor} from "./three/TacticStage";
import type {Scene, ShortProps} from "./types";

const W = 1080;
const base: React.CSSProperties = {fontFamily: FONT, position: "absolute", letterSpacing: "-0.02em", wordBreak: "keep-all"};

// ---------- 머리말 ----------
const Header: React.FC<{p: ShortProps; theme: Theme; t: number}> = ({p, theme, t}) => {
  const a = easeOut(prog(t, 0.05, 0.5));
  const lines = p.title_bar.split("\n");
  const d = new Date(p.date + "T00:00:00");
  const dateTxt = isNaN(d.getTime()) ? "" : `${d.getMonth() + 1}.${d.getDate()} (${"일월화수목금토"[d.getDay()]})`;
  if (theme.id === "news") {
    return (
      <div style={{...base, left: 56, top: 118, width: W - 112, opacity: a, transform: `translateX(${(1 - a) * -40}px)`}}>
        <div style={{display: "flex", gap: 12, alignItems: "center"}}>
          <div style={{background: "#E8233B", color: "#fff", fontWeight: 900, fontSize: 30, padding: "6px 16px", borderRadius: 6}}>LIVE</div>
          <div style={{background: theme.accent, color: "#04122B", fontWeight: 800, fontSize: 32, padding: "6px 18px", borderRadius: 6}}>{p.label}</div>
          <div style={{color: theme.sub, fontWeight: 700, fontSize: 30, marginLeft: 6}}>{dateTxt}</div>
        </div>
        <div style={{marginTop: 18, background: "rgba(255,255,255,0.96)", borderLeft: `14px solid ${theme.accent}`, padding: "14px 24px", borderRadius: 8, boxShadow: "0 18px 40px rgba(0,0,0,0.35)"}}>
          {lines.map((l, i) => (
            <div key={i} style={{color: "#071A3A", fontWeight: 900, fontSize: 56, lineHeight: 1.16}}>{l}</div>
          ))}
        </div>
      </div>
    );
  }
  const chip: React.CSSProperties = theme.id === "clay"
    ? {background: "#fff", color: theme.accent, boxShadow: "0 8px 24px rgba(80,60,140,0.16)"}
    : {background: theme.accent, color: "#0A0D1A", boxShadow: `0 0 30px ${theme.accent}66`};
  return (
    <div style={{...base, left: 64, top: 126, width: W - 128, opacity: a, transform: `translateY(${(1 - a) * -30}px)`}}>
      <div style={{display: "flex", gap: 14, alignItems: "center"}}>
        <div style={{...chip, fontWeight: 800, fontSize: 32, padding: "8px 20px", borderRadius: 999}}>{p.label}</div>
        <div style={{color: theme.sub, fontWeight: 700, fontSize: 30}}>{dateTxt}</div>
      </div>
      <div style={{marginTop: 18}}>
        {lines.map((l, i) => (
          <div key={i} style={{color: theme.text, fontWeight: 900, fontSize: 60, lineHeight: 1.14, textShadow: theme.dark ? "0 4px 24px rgba(0,0,0,0.5)" : "none"}}>{l}</div>
        ))}
      </div>
    </div>
  );
};

// ---------- 강조 글자 ----------
const Highlighted: React.FC<{text: string; hl?: string; theme: Theme; on: number}> = ({text, hl, theme, on}) => {
  if (!hl || !text.includes(hl)) return <>{text}</>;
  const [a, b] = text.split(hl);
  const style: React.CSSProperties = theme.id === "clay"
    ? {
        backgroundImage: `linear-gradient(transparent 58%, ${theme.accent}55 58%)`,
        backgroundSize: `${on * 100}% 100%`,
        backgroundRepeat: "no-repeat",
        color: theme.accent,
      }
    : {color: theme.accent, textShadow: `0 0 ${30 * on}px ${theme.accent}`};
  return (
    <>
      {a}
      <span style={style}>{hl}</span>
      {b}
    </>
  );
};

// ---------- 숫자 올라가기 ----------
function countUp(value: string, p: number) {
  const m = value.match(/^([+\-−]?)([\d,]*\.?\d+)(.*)$/);
  if (!m) return value;
  const [, sign, num, rest] = m;
  const target = parseFloat(num.replace(/,/g, ""));
  const decimals = (num.split(".")[1] ?? "").length;
  const from = target >= 100 ? target * 0.9 : 0;
  const v = from + (target - from) * p;
  let s = v.toFixed(decimals);
  if (num.includes(",")) {
    const [ip, dp] = s.split(".");
    s = ip.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (dp ? "." + dp : "");
  }
  return sign + s + rest;
}

// ---------- headline: 기사 핵심을 큰 글자로 때려 박는 키네틱 타이포 ----------
export function headlineTimes(n: number) {
  const lines = Array.from({length: n}, (_, i) => 0.2 + i * 0.22);
  return {lines, hl: 0.2 + n * 0.22 + 0.15, sub: 0.2 + n * 0.22 + 0.45};
}

const Headline: React.FC<{scene: Scene; theme: Theme; lt: number; out: number}> = ({scene, theme, lt, out}) => {
  const v = scene.visual;
  const lines = (v.lines ?? []).slice(0, 3);
  const tm = headlineTimes(lines.length);
  const fade = 1 - out;
  const big = lines.some((l) => l.length > 7) ? 108 : 124;
  const ink = theme.dark ? "#FFFFFF" : "#16122A";
  const hlOn = easeOut(prog(lt, tm.hl, 0.35));
  const ghost = (lines[0] ?? "").repeat(3);
  const shake = lt > tm.hl && lt < tm.hl + 0.18 ? Math.sin(lt * 140) * 6 * (1 - (lt - tm.hl) / 0.18) : 0;
  return (
    <div style={{position: "absolute", inset: 0, opacity: fade}}>
      {/* 뒤에 크게 흐르는 윤곽 글자 */}
      {[0, 1].map((r) => (
        <div
          key={r}
          style={{
            ...base,
            top: r === 0 ? 470 : 1090,
            left: (r === 0 ? -1 : 1) * ((lt * 90) % 900) - (r === 0 ? 0 : 900),
            whiteSpace: "nowrap",
            fontWeight: 900,
            fontSize: 200,
            color: "transparent",
            WebkitTextStroke: `3px ${theme.accent}`,
            opacity: 0.16 * easeOut(prog(lt, 0, 0.6)),
          }}
        >
          {ghost} {ghost}
        </div>
      ))}
      <div style={{...base, left: 70, width: W - 140, top: lines.length >= 3 ? 600 : 680, transform: `translateX(${shake}px)`}}>
        {v.kicker && (
          <div style={{display: "inline-flex", alignItems: "center", gap: 14, marginBottom: 22, opacity: easeOut(prog(lt, 0.05, 0.3)), transform: `translateY(${(1 - easeOut(prog(lt, 0.05, 0.3))) * 20}px)`}}>
            <span style={{width: 20, height: 20, borderRadius: 99, background: "#E8233B", boxShadow: "0 0 18px #E8233B", opacity: 0.55 + 0.45 * Math.abs(Math.sin(lt * 4))}} />
            <span style={{fontWeight: 800, fontSize: 40, color: theme.sub, letterSpacing: "0.02em"}}>{v.kicker}</span>
          </div>
        )}
        {lines.map((l, i) => {
          const p = easeOut(prog(lt, tm.lines[i], 0.42));
          const hasHl = !!v.highlight && l.includes(v.highlight);
          const [a, b] = hasHl ? l.split(v.highlight!) : [l, ""];
          return (
            <div key={i} style={{overflow: "hidden", paddingBottom: 6}}>
              <div style={{fontWeight: 900, fontSize: big, lineHeight: 1.12, color: ink, transform: `translateY(${(1 - p) * 105}%) skewY(${(1 - p) * 6}deg)`, textShadow: theme.dark ? "0 8px 30px rgba(0,0,0,0.55)" : "none"}}>
                {hasHl ? (
                  <>
                    {a}
                    <span style={{position: "relative", isolation: "isolate", display: "inline-block", padding: "0 10px", color: hlOn > 0.5 ? (theme.dark ? "#0B0D18" : "#FFFFFF") : ink}}>
                      <span style={{position: "absolute", left: 0, right: 0, top: "8%", bottom: "4%", background: theme.accent, transform: `scaleX(${hlOn})`, transformOrigin: "left", borderRadius: 10, zIndex: -1, boxShadow: `0 10px 40px ${theme.accent}66`}} />
                      <span style={{textShadow: hlOn > 0 && hlOn < 0.9 ? `4px 0 0 #E8233B88, -4px 0 0 #2B6BFF88` : "none"}}>{v.highlight}</span>
                    </span>
                    {b}
                  </>
                ) : (
                  l
                )}
              </div>
            </div>
          );
        })}
        <div style={{height: 8, marginTop: 18, width: `${easeOut(prog(lt, tm.hl, 0.6)) * 46}%`, background: theme.accent, borderRadius: 4}} />
        {v.sub && (
          <div style={{marginTop: 22, fontWeight: 800, fontSize: 46, color: theme.dark ? "#E7ECF7" : "#3F3A55", opacity: easeOut(prog(lt, tm.sub, 0.4)), transform: `translateY(${(1 - easeOut(prog(lt, tm.sub, 0.4))) * 16}px)`}}>
            {v.sub}
          </div>
        )}
      </div>
    </div>
  );
};

// ---------- 장면 글자 ----------
const SceneText: React.FC<{scene: Scene; theme: Theme; lt: number; out: number}> = ({scene, theme, lt, out}) => {
  const v = scene.visual;
  const fade = 1 - out;
  const shadow = theme.dark ? "0 6px 30px rgba(0,0,0,0.65)" : "0 6px 24px rgba(255,255,255,0.8)";
  if (v.type === "hook" || v.type === "message") {
    const lines = v.lines ?? [];
    const big = v.type === "hook" ? (lines.length >= 3 ? 104 : 124) : 100;
    const top = v.type === "hook" ? (lines.length >= 3 ? 975 : 1025) : 905;
    const hlAt = 0.15 + lines.length * 0.32 + 0.15;
    return (
      <div style={{...base, left: 0, width: W, top, textAlign: "center", opacity: fade}}>
        {lines.map((l, i) => {
          const p = prog(lt, 0.15 + i * 0.32, 0.45);
          return (
            <div
              key={i}
              style={{
                fontWeight: 900,
                fontSize: big,
                lineHeight: 1.12,
                color: theme.text,
                opacity: clamp(p * 3),
                transform: `scale(${1.5 - 0.5 * back(p, 2)})`,
                filter: `blur(${(1 - easeOut(p)) * 10}px)`,
                textShadow: shadow,
              }}
            >
              <Highlighted text={l} hl={v.highlight} theme={theme} on={easeOut(prog(lt, hlAt, 0.4))} />
            </div>
          );
        })}
      </div>
    );
  }
  if (v.type === "stat") {
    const col = trendColor(v.trend, theme);
    const p = easeOut(prog(lt, 0.1, 0.9));
    const pill = back(prog(lt, 1.1, 0.4));
    return (
      <div style={{...base, left: 0, width: W, top: 960, textAlign: "center", opacity: fade}}>
        <div style={{fontWeight: 800, fontSize: 46, color: theme.sub, opacity: easeOut(prog(lt, 0.1, 0.4))}}>{v.label}</div>
        <div style={{display: "flex", justifyContent: "center", alignItems: "baseline", gap: 10, marginTop: 4}}>
          <span style={{fontWeight: 900, fontSize: 158, lineHeight: 1.05, color: v.trend ? col : theme.text, textShadow: theme.dark ? `0 0 40px ${col}66, ${shadow}` : shadow, fontVariantNumeric: "tabular-nums"}}>
            {countUp(v.value ?? "", p)}
          </span>
          {v.unit && <span style={{fontWeight: 900, fontSize: 80, color: v.trend ? col : theme.text}}>{v.unit}</span>}
        </div>
        {v.delta && (
          <div style={{display: "inline-block", marginTop: 6, background: col, color: "#fff", fontWeight: 900, fontSize: 48, padding: "6px 26px", borderRadius: 999, transform: `scale(${pill})`, boxShadow: `0 10px 30px ${col}55`}}>
            {v.trend === "up" ? "▲ " : v.trend === "down" ? "▼ " : ""}
            {v.delta.replace(/^[+-]/, "")}
          </div>
        )}
        {v.note && <div style={{fontWeight: 700, fontSize: 36, color: theme.sub, marginTop: 8, opacity: easeOut(prog(lt, 1.4, 0.5))}}>{v.note}</div>}
      </div>
    );
  }
  if (v.type === "act") {
    // 이름표: 캐릭터 발밑에 직함·이름, 실제 일을 따라 한 장면이면 "재연" 꼬리표
    const a = easeOut(prog(lt, 0.25, 0.4));
    const slots = actSlots(v);
    const fr = actFrame(v);
    const px = fr.s * 304; // 무대 1칸 = 화면 픽셀
    const feet = 960 - (1.25 + fr.y - 0.3) * 304 + 12;
    const pill: React.CSSProperties = {fontWeight: 900, fontSize: 38, padding: "6px 20px", borderRadius: 10, whiteSpace: "nowrap"};
    return (
      <>
        {v.title && (
          <div style={{...base, left: 0, width: W, top: 372, textAlign: "center", opacity: easeOut(prog(lt, 0.05, 0.4)) * fade}}>
            <span style={{fontWeight: 900, fontSize: 50, color: theme.text, padding: "8px 26px", borderRadius: 16, background: theme.dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.75)", border: `2px solid ${theme.accent}55`}}>{v.title}</span>
          </div>
        )}
        {slots.map((s, k) =>
          s.actor.name || (k === 0 && v.reenact) ? (
            <div key={k} style={{...base, left: 540 + s.x * px, top: feet, transform: `translate(-50%, ${(1 - a) * 18}px)`, opacity: a * fade, display: "flex", gap: 8, alignItems: "center"}}>
              {v.reenact && k === 0 && <span style={{...pill, fontSize: 30, background: "#E8233B", color: "#fff"}}>재연</span>}
              {s.actor.name && <span style={{...pill, background: theme.dark ? "rgba(8,12,28,0.85)" : "#ffffff", color: theme.dark ? "#ffffff" : "#1F1A2E", border: `3px solid ${theme.accent}`, boxShadow: "0 8px 24px rgba(0,0,0,0.25)"}}>{s.actor.name}</span>}
            </div>
          ) : null,
        )}
      </>
    );
  }
  if (v.type === "tactic") {
    // 전술판: 제목, 두 팀 이름과 색, "전술판 재연" 꼬리표
    const a = easeOut(prog(lt, 0.05, 0.4));
    const b = easeOut(prog(lt, 0.35, 0.4));
    const teams = (v.teams ?? []).slice(0, 2);
    return (
      <div style={{opacity: fade}}>
        {v.title && (
          <div style={{...base, left: 0, width: W, top: 372, textAlign: "center", opacity: a, transform: `translateY(${(1 - a) * 20}px)`}}>
            <span style={{fontWeight: 900, fontSize: 50, color: theme.text, padding: "8px 26px", borderRadius: 16, background: theme.dark ? "rgba(10,13,26,0.72)" : "rgba(255,255,255,0.85)", border: `2px solid ${theme.accent}88`}}>{v.title}</span>
          </div>
        )}
        {teams.length > 0 && (
          <div style={{...base, left: 0, width: W, top: 462, display: "flex", justifyContent: "center", gap: 34, opacity: b}}>
            {teams.map((tm, k) => (
              <span key={k} style={{display: "inline-flex", alignItems: "center", gap: 12, fontWeight: 800, fontSize: 34, color: theme.text, textShadow: theme.dark ? "0 3px 12px rgba(0,0,0,0.8)" : "none"}}>
                <span style={{width: 28, height: 28, borderRadius: 99, background: teamColor(v, k as 0 | 1, theme), border: "4px solid #fff", boxSizing: "border-box", boxShadow: "0 2px 8px rgba(0,0,0,0.35)"}} />
                {tm.name}
              </span>
            ))}
          </div>
        )}
        <div style={{...base, left: 40, width: W - 80, top: 1290, display: "flex", justifyContent: "space-between", alignItems: "center", opacity: b}}>
          <span style={{fontWeight: 800, fontSize: 26, padding: "4px 14px", borderRadius: 8, background: "#E8233B", color: "#fff"}}>전술판 재연</span>
          <span style={{fontWeight: 600, fontSize: 24, color: "rgba(255,255,255,0.94)", background: "rgba(0,0,0,0.55)", padding: "4px 12px", borderRadius: 8}}>{v.note ?? "보도 설명을 옮긴 그림 · 실제 위치와 다를 수 있음"}</span>
        </div>
      </div>
    );
  }
  if (v.type === "headline") return <Headline scene={scene} theme={theme} lt={lt} out={out} />;
  if (["compare", "points", "chat", "object", "flow", "map", "place", "swarm", "scale"].includes(v.type)) {
    const a = easeOut(prog(lt, 0.05, 0.4));
    return (
      <>
        {v.title && (
          <div style={{...base, left: 0, width: W, top: 372, textAlign: "center", opacity: a * fade, transform: `translateY(${(1 - a) * 20}px)`}}>
            <span style={{fontWeight: 900, fontSize: 50, color: theme.text, padding: "8px 26px", borderRadius: 16, background: theme.dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.75)", border: `2px solid ${theme.accent}55`}}>{v.title}</span>
          </div>
        )}
        {v.note && (
          <div style={{...base, left: 60, width: W - 120, top: 1240, textAlign: "center", fontWeight: 800, fontSize: 40, color: theme.dark ? "#E7ECF7" : "#3F3A55", opacity: easeOut(prog(lt, 1.4, 0.5)) * fade, textShadow: shadow}}>
            {v.note}
          </div>
        )}
      </>
    );
  }
  return null;
};

// ---------- 단어 자막 ----------
// 한 줄에 2~4단어씩. 핵심 단어(pops: 숫자·이름)는 그 말을 하는 순간 색 상자에 큰 글자로 쾅 찍힌다.

// 글자 폭 어림 (1 = 글자 크기): 한글 0.88, 숫자 0.62 …
export const emWidth = (x: string) => [...x].reduce((n, c) => n + (/[가-힣]/.test(c) ? 0.88 : /[0-9]/.test(c) ? 0.62 : /\s/.test(c) ? 0.26 : /[.,'"‘’“”!·]/.test(c) ? 0.3 : /[A-Z%MW]/.test(c) ? 0.74 : 0.6), 0);

export function pageAt(scene: Scene, t: number) {
  const {words, pages} = scene;
  let pi = -1;
  for (let k = 0; k < pages.length; k++) if (t >= words[pages[k][0]].s - 0.08) pi = k;
  return pi;
}

const CAP_TOP = 1342;
const CAP_H = 200;

const Captions: React.FC<{scene: Scene; theme: Theme; t: number}> = ({scene, theme, t}) => {
  const {words, pages} = scene;
  const pi = pageAt(scene, t);
  if (pi < 0) return null;
  const page = pages[pi];
  const pop = scene.pops?.[pi] ?? null;
  const pageStart = words[page[0]].s - 0.08;
  const lastEnd = words[page[page.length - 1]].e;
  if (pi === pages.length - 1 && t > Math.max(lastEnd + 0.5, scene.speech_end + 0.2)) return null;
  const a = easeOut(prog(t, pageStart, 0.12));
  let cur = -1;
  for (const j of page) if (t >= words[j].s) cur = j;
  const boxed = theme.id === "news";
  const clay = theme.id === "clay";
  const line = (ids: number[], size: number) => (
    <div style={{display: "flex", whiteSpace: "nowrap", justifyContent: "center", columnGap: size * (clay ? 0.34 : 0.24)}}>
      {ids.map((j) => {
        const on = j === cur;
        const hit = on ? back(prog(t, words[j].s, 0.18), 2.5) : 1;
        const color = on ? (clay ? "#fff" : theme.accent) : theme.dark ? "#FFFFFF" : "#1F1A2E";
        return (
          <span
            key={j}
            style={{
              fontWeight: 900,
              fontSize: size,
              lineHeight: 1.22,
              color,
              opacity: t >= words[j].s ? 1 : theme.dark ? 0.62 : 0.72,
              transform: `scale(${on ? 0.92 + 0.12 * hit : 1})`,
              display: "inline-block",
              padding: clay ? "0 10px" : 0,
              margin: clay ? "0 -10px" : 0,
              borderRadius: 14,
              background: on && clay ? theme.accent : "transparent",
              textShadow: theme.dark
                ? on
                  ? `0 0 26px ${theme.accent}AA, 0 4px 16px rgba(0,0,0,0.8)`
                  : "0 4px 16px rgba(0,0,0,0.85), 0 0 2px rgba(0,0,0,0.9)"
                : on
                  ? "none"
                  : "0 2px 10px rgba(255,255,255,0.9)",
            }}
          >
            {words[j].t}
          </span>
        );
      })}
    </div>
  );
  const wide = (ids: number[]) => emWidth(ids.map((j) => words[j].t).join(" "));
  const wrap: React.CSSProperties = {...base, left: 40, width: W - 80, top: CAP_TOP, height: CAP_H, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center"};
  if (!pop) {
    return (
      <div style={{...wrap, opacity: a, transform: `translateY(${(1 - a) * 16}px)`}}>
        <div style={{padding: boxed ? "10px 28px" : 0, background: boxed ? "rgba(3,14,36,0.86)" : "transparent", borderLeft: boxed ? `10px solid ${theme.accent}` : undefined, borderRadius: boxed ? 10 : 0}}>
          {line(page, Math.min(82, (boxed ? 880 : 940) / wide(page)))}
        </div>
      </div>
    );
  }
  const head = page.filter((j) => j < pop.a);
  const tail = page.filter((j) => j > pop.b);
  const at = words[pop.a].s - 0.04;
  const p = prog(t, at, 0.2);
  // 앞말·뒷말이 함께 있으면 줄여서 아래 안내문(1548)과 겹치지 않게 한다
  const sides = (head.length ? 1 : 0) + (tail.length ? 1 : 0);
  const size = Math.min([140, 106, 84][sides], 860 / emWidth(pop.t));
  const small = sides === 2 ? 42 : 52;
  const jolt = t > at + 0.13 && t < at + 0.36 ? Math.sin((t - at) * 95) * 5 * (1 - (t - at - 0.13) / 0.23) : 0; // 찍힐 때 살짝 떨림
  return (
    <div style={wrap}>
      {head.length > 0 && <div style={{opacity: a, transform: `translateY(${(1 - a) * 12}px)`, marginBottom: 2}}>{line(head, Math.min(small, 900 / wide(head)))}</div>}
      <div
        style={{
          fontWeight: 900,
          fontSize: size,
          lineHeight: 1.06,
          whiteSpace: "nowrap",
          fontVariantNumeric: "tabular-nums",
          padding: `${size * 0.02}px ${size * 0.2}px ${size * 0.06}px`,
          borderRadius: 18,
          color: theme.dark ? "#0A0D1A" : "#fff",
          background: theme.accent,
          boxShadow: theme.dark ? `0 14px 44px rgba(0,0,0,0.55), 0 0 40px ${theme.accent}66` : `0 14px 34px ${theme.accent}55`,
          opacity: clamp(p * 4),
          transform: `translateX(${jolt}px) rotate(-1.6deg) scale(${1.9 - 0.9 * easeOut(p)})`,
        }}
      >
        {pop.t}
      </div>
      {tail.length > 0 && <div style={{opacity: easeOut(prog(t, words[tail[0]].s - 0.08, 0.12)), marginTop: 2}}>{line(tail, Math.min(small, 900 / wide(tail)))}</div>}
    </div>
  );
};

// ---------- 뉴스 띠 ----------
const Ticker: React.FC<{p: ShortProps; theme: Theme; t: number}> = ({p, theme, t}) => {
  const msg = `${p.label} · ${p.title_bar.replace(/\n/g, " ")} · ${p.footnote || "핵심만 짧게"} · `;
  const text = msg.repeat(4);
  return (
    <div style={{...base, left: 0, top: 1608, width: W, height: 58, background: theme.accent, overflow: "hidden", display: "flex", alignItems: "center"}}>
      <div style={{whiteSpace: "nowrap", fontWeight: 800, fontSize: 32, color: "#04122B", transform: `translateX(${-((t * 120) % 1400)}px)`}}>{text}</div>
    </div>
  );
};

// 장면이 바뀌는 순간 짧게 번쩍
const Flash: React.FC<{p: ShortProps; theme: Theme; t: number}> = ({p, theme, t}) => {
  let a = 0;
  for (let i = 1; i < p.scenes.length; i++) {
    const b = sceneRange(p.scenes, i, p.duration).start;
    a = Math.max(a, Math.exp(-Math.abs(t - b) * 22));
  }
  if (a < 0.02) return null;
  return <AbsoluteFill style={{background: theme.dark ? `radial-gradient(circle at 50% 38%, ${theme.accent}, transparent 70%)` : "#ffffff", opacity: a * (theme.dark ? 0.28 : 0.45), pointerEvents: "none"}} />;
};

export const Overlay: React.FC<{p: ShortProps; theme: Theme; t: number}> = ({p, theme, t}) => {
  const i = sceneAt(p.scenes, t, p.duration);
  const {start, end} = sceneRange(p.scenes, i, p.duration);
  const scene = p.scenes[i];
  const out = i === p.scenes.length - 1 ? 0 : easeIn(prog(t, end - EXIT, EXIT));
  return (
    <AbsoluteFill>
      <Header p={p} theme={theme} t={t} />
      {REAL_SCENES.includes(scene.visual.type) ? (
        <RealText key={i} scene={scene} theme={theme} lt={t - start} out={out} dur={end - start} niche={p.niche} />
      ) : (
        <SceneText key={i} scene={scene} theme={theme} lt={t - start} out={out} />
      )}
      {/* 경기장·전술판처럼 밝은 바닥이 자막 뒤까지 오는 장면은 자막 자리를 어둡게 깔아 준다 */}
      {theme.dark && ["place", "tactic", "scale"].includes(scene.visual.type) && (
        <div style={{position: "absolute", left: 0, top: 1220, width: W, height: 480, background: "linear-gradient(transparent, rgba(5,8,18,0.22) 16%, rgba(5,8,18,0.6) 36%, rgba(5,8,18,0.6) 66%, rgba(5,8,18,0.22) 84%, transparent)", opacity: easeOut(prog(t, start, 0.4))}} />
      )}
      <Captions scene={scene} theme={theme} t={t} />
      {p.footnote && (
        <div style={{...base, left: 60, width: W - 120, top: 1548, textAlign: "center", fontWeight: 500, fontSize: 28, color: theme.sub, opacity: 0.9}}>{p.footnote}</div>
      )}
      {theme.id === "news" && <Ticker p={p} theme={theme} t={t} />}
      <Flash p={p} theme={theme} t={t} />
      <div style={{position: "absolute", left: 0, top: 0, height: 9, width: `${(100 * t) / p.duration}%`, background: theme.accent, boxShadow: `0 0 16px ${theme.accent}`}} />
    </AbsoluteFill>
  );
};
