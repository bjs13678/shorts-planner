// 3D 위에 얹는 글자들: 머리말, 장면 글자(숫자·문장), 단어 자막, 진행 막대
import React from "react";
import {AbsoluteFill} from "remotion";
import {back, clamp, easeIn, easeOut, emWidth, leadOf, leaving, prog, sceneAt, sceneRange, settled} from "./anim";
import {FONT} from "./fonts";
import {onAccent, Theme, trendColor} from "./theme";
import {MARK_LOW, MarkView, markTimes, marksOf} from "./Marks";
import {Credit, hasMedia, HEAD_END, MEDIA_SCENES, PILL_TOP, REAL_SCENES, RealText, sameAsTitle} from "./Real";
import {actPlace} from "./three/ActSet";
import {actFrame, actSlots} from "./three/ActStage";
import {isRacket, racketSpot} from "./three/racket";
import {teamColor} from "./three/TacticStage";
import type {Scene, ShortProps} from "./types";

const W = 1080;
const base: React.CSSProperties = {fontFamily: FONT, position: "absolute", letterSpacing: "-0.02em", wordBreak: "keep-all"};

// ---------- 머리말: 맨 위 두 줄 큰 제목 ----------
// 0초부터 끝까지 그대로 붙어 있다. 넘기다 멈춘 사람이 소리 없이도 무슨 이야기인지 알게 하는 유일한 큰 글자.
const HEAD_TOP = 146;
const HEAD_HOT: Record<string, string> = {politics: "#6BF7C8"}; // 정당 색과 겹치지 않게. 나머지는 노랑
const Header: React.FC<{p: ShortProps; onMedia: boolean}> = ({p, onMedia}) => {
  const raw = p.title_bar.split("\n").map((l) => l.trim()).filter(Boolean);
  const lines = raw.length > 2 ? [raw[0], raw.slice(1).join(" ")] : raw;
  const hot = HEAD_HOT[p.niche] ?? "#FFE234";
  const size = Math.min(lines.length === 1 ? 132 : 114, ...lines.map((l) => 1010 / Math.max(1, emWidth(l))));
  return (
    <>
      {/* 그림 위에서는 칼같이 끊고, 3D 장면에서는 부드럽게 이어지는 검은 띠 */}
      <div style={{position: "absolute", left: 0, top: 0, width: W, height: HEAD_END + (onMedia ? 0 : 90), background: onMedia ? "#000" : `linear-gradient(180deg, #000 0%, #000 ${(100 * (HEAD_END - 24)) / (HEAD_END + 90)}%, transparent 100%)`}} />
      <div style={{...base, left: 0, width: W, top: HEAD_TOP, height: HEAD_END - HEAD_TOP - 14, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center"}}>
        {lines.map((l, i) => (
          <div key={i} style={{color: i === lines.length - 1 ? hot : "#fff", fontWeight: 900, fontSize: size, lineHeight: 1.13, letterSpacing: "-0.035em", whiteSpace: "nowrap", WebkitTextStroke: `${size * 0.016}px ${i === lines.length - 1 ? hot : "#fff"}`}}>{l}</div>
        ))}
      </div>
    </>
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
                    <span style={{position: "relative", isolation: "isolate", display: "inline-block", padding: "0 10px", color: hlOn > 0.5 ? onAccent(theme.accent) : ink}}>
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
const SceneText: React.FC<{scene: Scene; theme: Theme; lt: number; out: number; first: boolean; title: string}> = ({scene, theme: base0, lt: clock, out, first, title}) => {
  const v = scene.visual;
  const onMedia = hasMedia(v);
  const theme = onMedia ? {...base0, dark: true, text: "#FFFFFF", sub: "#D5DAE6"} : base0;
  const lt = settled(first && ["hook", "message", "stat", "act", "headline"].includes(v.type), clock);
  const fade = 1 - out;
  const shadow = theme.dark ? "0 6px 30px rgba(0,0,0,0.65)" : "0 6px 24px rgba(255,255,255,0.8)";
  if (v.type === "hook" || v.type === "message") {
    if (sameAsTitle(v.lines, title)) return null;
    const lines = v.lines ?? [];
    const big = v.type === "hook" ? (lines.length >= 3 ? 104 : 124) : 100;
    const top = onMedia ? 860 - lines.length * 60 : v.type === "hook" ? (lines.length >= 3 ? 975 : 1025) : 940;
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
    const p = easeOut(prog(lt, 0.05, 0.6));
    const pill = back(prog(lt, 0.7, 0.3));
    return (
      <div style={{...base, left: 0, width: W, top: onMedia ? 660 : 976, textAlign: "center", opacity: fade}}>
        <div style={{fontWeight: 800, fontSize: onMedia ? 58 : 46, color: onMedia ? "#fff" : theme.sub, textShadow: onMedia ? shadow : "none", opacity: easeOut(prog(lt, 0.05, 0.25))}}>{v.label}</div>
        <div style={{display: "flex", justifyContent: "center", alignItems: "baseline", gap: 10, marginTop: 4}}>
          <span style={{fontWeight: 900, fontSize: onMedia ? Math.min(270, 760 / Math.max(1, emWidth(v.value ?? "") + emWidth(v.unit ?? "") * 0.5)) : 158, lineHeight: 1.05, color: v.trend ? col : theme.text, textShadow: theme.dark ? `0 0 40px ${col}66, ${shadow}` : shadow, fontVariantNumeric: "tabular-nums"}}>
            {countUp(v.value ?? "", p)}
          </span>
          {v.unit && <span style={{fontWeight: 900, fontSize: onMedia ? 112 : 80, color: v.trend ? col : theme.text, textShadow: onMedia ? shadow : "none"}}>{v.unit}</span>}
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
    const spots = slots.map((s) => (isRacket(v) ? racketSpot(v, s.x) : {left: 540 + s.x * px, drop: 0}));
    const pill: React.CSSProperties = {fontWeight: 900, fontSize: 38, padding: "6px 20px", borderRadius: 10, whiteSpace: "nowrap"};
    return (
      <>
        {v.title && (
          <div style={{...base, left: 0, width: W, top: PILL_TOP, textAlign: "center", opacity: a * fade, transform: `translateY(${(1 - a) * 20}px)`}}>
            <span style={{fontWeight: 900, fontSize: 42, color: theme.text, padding: "6px 22px", borderRadius: 14, background: theme.dark ? "rgba(10,13,26,0.78)" : "rgba(255,255,255,0.82)", border: `2px solid ${theme.accent}55`}}>{v.title}</span>
          </div>
        )}
        {slots.map((s, k) =>
          s.actor.name || (k === 0 && v.reenact) ? (
            <div key={k} style={{...base, left: spots[k].left, top: feet + spots[k].drop, transform: `translate(-50%, ${(1 - a) * 18}px)`, opacity: a * fade, display: "flex", gap: 8, alignItems: "center"}}>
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
          <div style={{...base, left: 0, width: W, top: PILL_TOP, textAlign: "center", opacity: a, transform: `translateY(${(1 - a) * 20}px)`}}>
            <span style={{fontWeight: 900, fontSize: 50, color: theme.text, padding: "8px 26px", borderRadius: 16, background: theme.dark ? "rgba(10,13,26,0.72)" : "rgba(255,255,255,0.85)", border: `2px solid ${theme.accent}88`}}>{v.title}</span>
          </div>
        )}
        {teams.length > 0 && (
          <div style={{...base, left: 0, width: W, top: PILL_TOP + 90, display: "flex", justifyContent: "center", gap: 34, opacity: b}}>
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
          <div style={{...base, left: 0, width: W, top: PILL_TOP, textAlign: "center", opacity: a * fade, transform: `translateY(${(1 - a) * 20}px)`}}>
            <span style={{fontWeight: 900, fontSize: 50, color: theme.text, padding: "8px 26px", borderRadius: 16, background: theme.dark ? (["map", "place", "scale"].includes(v.type) ? "rgba(10,13,26,0.78)" : "rgba(255,255,255,0.08)") : "rgba(255,255,255,0.75)", border: `2px solid ${theme.accent}55`}}>{v.title}</span>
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


export function pageAt(scene: Scene, t: number) {
  const {words, pages} = scene;
  let pi = -1;
  for (let k = 0; k < pages.length; k++) if (t >= words[pages[k][0]].s - 0.08) pi = k;
  return pi;
}

const CAP_TOP = 1342;
const CAP_H = 200;

const Captions: React.FC<{scene: Scene; theme: Theme; t: number; onMedia: boolean}> = ({scene, theme: base0, t, onMedia}) => {
  const theme = onMedia && !base0.dark ? {...base0, dark: true} : base0;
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
  // 큰 글자로 뽑고 남은 앞뒤 글자("항소하겠다고"의 "하겠다고")는 같은 상자 안에 작게 붙인다
  const SMALL = 0.56;
  const size = Math.min([140, 100, 80][sides], 860 / (emWidth(pop.t) + (emWidth(pop.pre ?? "") + emWidth(pop.post ?? "")) * SMALL));
  const small = sides === 2 ? 42 : 52;
  const jolt = t > at + 0.13 && t < at + 0.36 ? Math.sin((t - at) * 95) * 5 * (1 - (t - at - 0.13) / 0.23) : 0; // 찍힐 때 살짝 떨림
  return (
    <div style={wrap}>
      {/* 상자가 기울고 크게 찍히며 나와도 앞말·뒷말을 덮지 않게 사이를 띄우고 위에 그린다 */}
      {head.length > 0 && <div style={{position: "relative", zIndex: 2, opacity: a, transform: `translateY(${(1 - a) * 12}px)`, marginBottom: 14}}>{line(head, Math.min(small, 900 / wide(head)))}</div>}
      <div
        style={{
          fontWeight: 900,
          fontSize: size,
          lineHeight: 1.06,
          whiteSpace: "nowrap",
          fontVariantNumeric: "tabular-nums",
          padding: `${size * 0.02}px ${size * 0.2}px ${size * 0.06}px`,
          borderRadius: 18,
          color: onAccent(theme.accent),
          background: theme.accent,
          boxShadow: theme.dark ? `0 14px 44px rgba(0,0,0,0.55), 0 0 40px ${theme.accent}66` : `0 14px 34px ${theme.accent}55`,
          opacity: clamp(p * 4),
          transform: `translateX(${jolt}px) rotate(-1.6deg) scale(${(sides ? 1.5 : 1.9) - (sides ? 0.5 : 0.9) * easeOut(p)})`,
        }}
      >
        {pop.pre && <span style={{fontSize: `${SMALL}em`}}>{pop.pre}</span>}
        {pop.t}
        {pop.post && <span style={{fontSize: `${SMALL}em`, marginLeft: "0.03em"}}>{pop.post}</span>}
      </div>
      {tail.length > 0 && <div style={{position: "relative", zIndex: 2, opacity: easeOut(prog(t, words[tail[0]].s - 0.08, 0.12)), marginTop: 14}}>{line(tail, Math.min(small, 900 / wide(tail)))}</div>}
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

// 되감기: 첫 장면이 다시 나올 때 0.55초 동안 화면에 줄이 지나가고 ◀◀ 표시가 뜬다
export const REWIND = 0.55;
const Rewind: React.FC<{lt: number}> = ({lt}) => {
  if (lt >= REWIND) return null;
  const a = 1 - easeIn(prog(lt, REWIND - 0.18, 0.18));
  const bars = [0, 1, 2, 3, 4].map((k) => {
    const y = 1 - (((lt * (2.6 + k * 0.35) + k * 0.23) % 1) + 1) % 1; // 아래에서 위로 거꾸로 훑고 지나간다
    return <div key={k} style={{position: "absolute", left: 0, right: 0, top: `${y * 100}%`, height: 16 + ((k * 37) % 60), background: `rgba(255,255,255,${0.16 + 0.07 * (k % 3)})`, transform: `translateX(${Math.sin(lt * 70 + k) * 26}px)`, filter: "blur(1.5px)"}} />;
  });
  return (
    <AbsoluteFill style={{opacity: a, overflow: "hidden", background: "rgba(8,12,28,0.34)"}}>
      <AbsoluteFill style={{background: "repeating-linear-gradient(180deg, rgba(0,0,0,0.34) 0px, rgba(0,0,0,0.34) 3px, transparent 3px, transparent 8px)"}} />
      {bars}
      <div style={{position: "absolute", left: 0, width: W, top: 760, display: "flex", justifyContent: "center", filter: "drop-shadow(0 6px 22px rgba(0,0,0,0.75))"}}>
        <svg width={230} height={130} viewBox="0 0 230 130" style={{transform: `translateX(${-10 * Math.sin(lt * 26)}px)`}}>
          <path d="M 108 8 L 108 122 L 14 65 Z M 216 8 L 216 122 L 122 65 Z" fill="#fff" stroke="#fff" strokeWidth={10} strokeLinejoin="round" />
        </svg>
      </div>
    </AbsoluteFill>
  );
};

// 꼬리말(기준일·출처·알림)은 작아서 배경 위에서 묻히기 쉽다: 바닥이 깔린 장면은 더 진하게, 테두리 빛을 준다
const footLook = (media: boolean, onSet: boolean, theme: Theme): React.CSSProperties =>
  media || (onSet && theme.dark)
    ? {color: "rgba(255,255,255,0.8)", textShadow: "0 1px 5px rgba(0,0,0,0.75)", opacity: 0.95}
    : onSet
      ? {color: "#2B2542", textShadow: "0 0 7px rgba(255,255,255,0.75)", opacity: 0.95}
      : {color: theme.sub, opacity: 0.9};

// 장면이 바뀌는 순간 짧게 번쩍
const Flash: React.FC<{p: ShortProps; theme: Theme; t: number}> = ({p, theme, t}) => {
  let a = 0;
  for (let i = 1; i < p.scenes.length; i++) {
    if (p.scenes[i].cut || hasMedia(p.scenes[i].visual)) continue;
    const b = sceneRange(p.scenes, i, p.duration).start;
    a = Math.max(a, Math.exp(-Math.abs(t - b) * 26));
  }
  if (a < 0.02) return null;
  return <AbsoluteFill style={{background: theme.dark ? `radial-gradient(circle at 50% 38%, ${theme.accent}, transparent 70%)` : "#ffffff", opacity: a * (theme.dark ? 0.2 : 0.35), pointerEvents: "none"}} />;
};

export const Overlay: React.FC<{p: ShortProps; theme: Theme; t: number}> = ({p, theme, t}) => {
  const i = sceneAt(p.scenes, t, p.duration);
  const {start, end} = sceneRange(p.scenes, i, p.duration);
  const scene = p.scenes[i];
  const out = leaving(p, i, t, end);
  const first = i === 0;
  const media = hasMedia(scene.visual);
  const place = scene.visual.type === "act" && actPlace(scene.visual) !== null; // 인물이 장소에 서 있다: 바닥이 자막 뒤까지 온다
  const onSet = place || ["place", "map", "tactic", "scale"].includes(scene.visual.type);
  const pinned = media && MEDIA_SCENES.includes(scene.visual.type); // 사진·영상 장면의 표시는 사진에 붙어 함께 움직인다 (Real.tsx)
  const times = pinned ? [] : markTimes(scene, first);
  return (
    <AbsoluteFill>
      {scene.visual.rewind && <Rewind lt={t - start} />}
      <Header p={p} onMedia={media} />
      {REAL_SCENES.includes(scene.visual.type) ? (
        <RealText key={i} scene={scene} theme={theme} lt={t - start + leadOf(scene)} out={out} dur={end - start} niche={p.niche} first={first} title={p.title_bar} />
      ) : (
        <SceneText key={i} scene={scene} theme={theme} lt={t - start + leadOf(scene)} out={out} first={first} title={p.title_bar} />
      )}
      {media && !REAL_SCENES.includes(scene.visual.type) && <Credit text={scene.visual.media!.credit} theme={theme} a={1} tag={scene.visual.media!.cine ? "3D 그래픽" : "자료사진"} />}
      {!pinned && marksOf(scene.visual).map((m, k) => <MarkView key={`${i}-${k}`} m={m} x={(m.at?.[0] ?? 0.5) * W} y={(m.at?.[1] ?? 0.42) * 1920} w={W} lt={t - start} at={times[k]} low={MARK_LOW} high={scene.visual.title ? PILL_TOP + 96 : HEAD_END + 12} span={[16, W - 16]} />)}
      {/* 경기장·전술판처럼 밝은 바닥이 자막 뒤까지 오는 장면은 자막 자리를 어둡게 깔아 준다 */}
      {theme.dark && (place || ["place", "tactic", "scale"].includes(scene.visual.type)) && (
        <div style={{position: "absolute", left: 0, top: place ? 1270 : 1220, width: W, height: place ? 430 : 480, background: "linear-gradient(transparent, rgba(5,8,18,0.22) 16%, rgba(5,8,18,0.6) 36%, rgba(5,8,18,0.6) 66%, rgba(5,8,18,0.22) 84%, transparent)", opacity: easeOut(prog(t, start, 0.4))}} />
      )}
      <Captions scene={scene} theme={theme} t={t} onMedia={media} />
      {p.footnote && (
        <div style={{...base, left: 60, width: W - 120, top: 1592, textAlign: "center", fontWeight: onSet ? 600 : 500, fontSize: 24, ...footLook(media, onSet, theme)}}>{p.footnote}</div>
      )}
      {theme.id === "news" && <Ticker p={p} theme={theme} t={t} />}
      <Flash p={p} theme={theme} t={t} />
      <div style={{position: "absolute", left: 0, top: 0, height: 9, width: `${(100 * t) / p.duration}%`, background: theme.accent, boxShadow: `0 0 16px ${theme.accent}`}} />
    </AbsoluteFill>
  );
};
