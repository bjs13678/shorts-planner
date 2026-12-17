// screen 장면: 시세표(ticker)·점수판(score)·휴대폰 알림(alerts)을 다시 그린다.
// 실제 앱·방송 화면을 흉내 내지 않은 일반 모양만 쓰고(로고·상표 없음), 숫자와 글은 기획안 값만 쓴다.
// 화면 구석에는 늘 "화면 재현"이라고 적는다 (Real.tsx의 RealText가 붙임).
import React from "react";
import {back, clamp, easeInOut, easeOut, prog} from "./anim";
import {FONT} from "./fonts";
import {DOWN, Theme, UP} from "./theme";
import type {Visual} from "./types";

const W = 1080;
const base: React.CSSProperties = {fontFamily: FONT, position: "absolute", letterSpacing: "-0.02em", wordBreak: "keep-all"};

const sign = (s?: string) => {
  const t = (s ?? "").trim();
  return /^[+▲↑]/.test(t) ? 1 : /^[-−▼↓]/.test(t) ? -1 : 0;
};

// 글자 속 첫 숫자를 0부터 세어 올린다 ("5,039.69", "1,350원", "3.2%")
export function countText(s: string, frac: number) {
  const m = s.match(/-?\d[\d,]*(\.\d+)?/);
  if (!m || frac >= 1) return s;
  const raw = m[0];
  const n = parseFloat(raw.replace(/,/g, ""));
  if (!Number.isFinite(n)) return s;
  const digits = (raw.split(".")[1] ?? "").length;
  const cur = n * clamp(frac);
  let t = Math.abs(cur).toFixed(digits);
  if (raw.includes(",")) {
    const [i, d] = t.split(".");
    t = i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (d ? "." + d : "");
  }
  return s.replace(raw, (cur < 0 ? "-" : "") + t);
}

function palette(theme: Theme) {
  const dark = theme.dark;
  return {
    card: dark ? "#111626" : "#FFFFFF",
    ink: dark ? "#F4F6FB" : "#16141F",
    sub: dark ? "#8C93A8" : "#7A7790",
    line: dark ? "rgba(255,255,255,0.08)" : "#EEECF4",
    shadow: dark ? `0 50px 110px rgba(0,0,0,0.6), 0 0 0 2px ${theme.accent}44` : "0 40px 90px rgba(60,40,120,0.22)",
  };
}

// 비스듬히 놓인 화면이 천천히 정면으로 돌아옴
const Tilt: React.FC<{lt: number; top: number; left?: number; width?: number; children: React.ReactNode}> = ({lt, top, left = 70, width = W - 140, children}) => {
  const a = easeOut(prog(lt, 0.05, 0.5));
  const k = 1 - easeInOut(prog(lt, 0, 4)) * 0.65;
  return (
    <div style={{...base, left, top, width, perspective: 1800, opacity: a}}>
      <div style={{transform: `translateY(${(1 - a) * 70}px) rotateX(${9 * k}deg) rotateY(${-13 * k}deg) scale(${0.96 + 0.04 * a})`, transformOrigin: "50% 40%"}}>{children}</div>
    </div>
  );
};

const TickerScreen: React.FC<{v: Visual; theme: Theme; lt: number}> = ({v, theme, lt}) => {
  const rows = (v.rows ?? []).slice(0, 6);
  const c = palette(theme);
  const rowH = rows.length > 4 ? 116 : 136;
  return (
    <Tilt lt={lt} top={500}>
      <div style={{background: c.card, borderRadius: 40, padding: "30px 40px 16px", boxShadow: c.shadow}}>
        <div style={{display: "flex", alignItems: "center", gap: 14, paddingBottom: 12}}>
          <div style={{width: 14, height: 14, borderRadius: 99, background: theme.accent, opacity: 0.5 + 0.5 * Math.abs(Math.sin(lt * 3))}} />
          <span style={{fontWeight: 800, fontSize: 32, color: c.sub}}>{v.text ?? "시세"}</span>
          {v.date && <span style={{marginLeft: "auto", fontWeight: 700, fontSize: 28, color: c.sub}}>{v.date}</span>}
        </div>
        {rows.map((r, i) => {
          const at = 0.35 + i * 0.22;
          const on = easeOut(prog(lt, at, 0.45));
          const sg = sign(r.change);
          const col = sg > 0 ? UP : sg < 0 ? DOWN : c.sub;
          return (
            <div key={i} style={{display: "flex", alignItems: "center", height: rowH, borderTop: `2px solid ${c.line}`, opacity: on, transform: `translateX(${(1 - on) * 70}px)`}}>
              <div style={{flex: 1, minWidth: 0}}>
                <div style={{fontWeight: 800, fontSize: 44, color: c.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis"}}>{r.name}</div>
                {r.note && <div style={{fontWeight: 600, fontSize: 26, color: c.sub, marginTop: 2}}>{r.note}</div>}
              </div>
              <div style={{fontWeight: 900, fontSize: 46, color: sg ? col : c.ink, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap"}}>{countText(r.value, easeOut(prog(lt, at, 0.9)))}</div>
              {r.change && !/^\s*[-−–]?\s*$/.test(r.change) && (
                <div style={{marginLeft: 22, minWidth: 168, textAlign: "center", fontWeight: 900, fontSize: 34, color: "#fff", background: col, borderRadius: 14, padding: "9px 14px", fontVariantNumeric: "tabular-nums", transform: `scale(${back(prog(lt, at + 0.45, 0.4), 2)})`}}>
                  {r.change}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Tilt>
  );
};

const ScoreScreen: React.FC<{v: Visual; theme: Theme; lt: number}> = ({v, theme, lt}) => {
  const s = v.score;
  if (!s) return null;
  const c = palette(theme);
  const ended = /종료|끝|FT/i.test(s.status ?? "");
  const num = (x: number | string, at: number) => {
    const n = typeof x === "number" ? x : parseInt(String(x), 10);
    if (!Number.isFinite(n)) return String(x);
    return String(Math.round(n * easeOut(prog(lt, at, 0.8))));
  };
  const pop = back(prog(lt, 1.35, 0.45), 2.4);
  const Team: React.FC<{name: string; color: string}> = ({name, color}) => (
    <div style={{width: 260, textAlign: "center"}}>
      <div style={{width: 132, height: 132, borderRadius: 999, margin: "0 auto", background: color, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 60, color: "#fff", boxShadow: `0 12px 30px ${color}55`}}>{name.slice(0, 1)}</div>
      <div style={{marginTop: 16, fontWeight: 900, fontSize: 44, color: c.ink, whiteSpace: "nowrap"}}>{name}</div>
    </div>
  );
  const events = (s.events ?? []).slice(0, 4);
  return (
    <Tilt lt={lt} top={500}>
      <div style={{background: c.card, borderRadius: 40, padding: "30px 36px 34px", boxShadow: c.shadow}}>
        {s.league && <div style={{textAlign: "center", fontWeight: 800, fontSize: 30, color: c.sub}}>{s.league}</div>}
        <div style={{display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 22}}>
          <Team name={s.home} color={theme.accent} />
          <div style={{fontWeight: 900, fontSize: 132, color: c.ink, fontVariantNumeric: "tabular-nums", transform: `scale(${0.9 + 0.1 * pop})`, whiteSpace: "nowrap"}}>
            {num(s.h, 0.5)}
            <span style={{color: c.sub, margin: "0 14px"}}>:</span>
            {num(s.a, 0.5)}
          </div>
          <Team name={s.away} color={theme.dark ? "#5B6B8C" : "#7C8AA8"} />
        </div>
        {s.status && (
          <div style={{textAlign: "center", marginTop: 14}}>
            <span style={{display: "inline-flex", alignItems: "center", gap: 12, fontWeight: 900, fontSize: 32, color: ended ? c.sub : "#fff", background: ended ? c.line : UP, padding: "8px 22px", borderRadius: 999}}>
              {!ended && <span style={{width: 14, height: 14, borderRadius: 99, background: "#fff", opacity: 0.4 + 0.6 * Math.abs(Math.sin(lt * 4))}} />}
              {s.status}
            </span>
          </div>
        )}
        {events.length > 0 && (
          <div style={{marginTop: 24, borderTop: `2px solid ${c.line}`, paddingTop: 14}}>
            {events.map((e, i) => {
              const on = easeOut(prog(lt, 1.2 + i * 0.3, 0.4));
              const right = e.side === "away";
              return (
                <div key={i} style={{display: "flex", justifyContent: right ? "flex-end" : "flex-start", gap: 14, alignItems: "center", fontSize: 32, fontWeight: 700, color: c.ink, padding: "8px 6px", opacity: on, transform: `translateY(${(1 - on) * 16}px)`}}>
                  {e.min && <span style={{fontWeight: 900, color: theme.accent, fontVariantNumeric: "tabular-nums"}}>{e.min}</span>}
                  <span>{e.text}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Tilt>
  );
};

const AlertsScreen: React.FC<{v: Visual; theme: Theme; lt: number}> = ({v, theme, lt}) => {
  const list = (v.alerts ?? []).slice(0, 4);
  const dark = theme.dark;
  const hOf = (al: {text?: string}) => (al.text ? 196 : 132);
  const ons = list.map((_, i) => easeOut(prog(lt, 0.45 + i * 0.55, 0.45)));
  const wall = dark ? `linear-gradient(165deg, #222B5A 0%, #0B0E1C 55%, ${theme.accent}66 120%)` : `linear-gradient(165deg, #FFE6D2 0%, #ECE6FF 60%, ${theme.accent}55 130%)`;
  return (
    <Tilt lt={lt} top={470} left={170} width={740}>
      <div style={{position: "relative", height: 820, borderRadius: 84, border: `14px solid ${dark ? "#05060B" : "#1D1B26"}`, background: wall, overflow: "hidden", boxShadow: palette(theme).shadow}}>
        <div style={{position: "absolute", left: "50%", top: 18, width: 170, height: 46, marginLeft: -85, borderRadius: 99, background: "#05060B"}} />
        <div style={{position: "absolute", left: 0, right: 0, top: 92, textAlign: "center", fontWeight: 800, fontSize: 30, color: dark ? "rgba(255,255,255,0.75)" : "rgba(30,25,50,0.6)"}}>{v.date ?? ""}</div>
        {list.map((al, i) => {
          // 새 알림이 위로 들어오고, 먼저 온 알림은 아래로 밀린다
          const y = 150 + list.reduce((acc, other, j) => (j > i ? acc + ons[j] * (hOf(other) + 16) : acc), 0);
          const on = ons[i];
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: 26,
                right: 26,
                top: y,
                height: hOf(al),
                boxSizing: "border-box",
                borderRadius: 36,
                padding: "22px 26px",
                background: dark ? "rgba(36,40,58,0.92)" : "rgba(255,255,255,0.92)",
                boxShadow: "0 14px 34px rgba(0,0,0,0.18)",
                opacity: on,
                transform: `translateY(${(1 - on) * -60}px) scale(${0.92 + 0.08 * on})`,
              }}
            >
              <div style={{display: "flex", alignItems: "center", gap: 14}}>
                <div style={{width: 46, height: 46, borderRadius: 12, background: theme.accent, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 26, color: dark ? "#0B0D18" : "#fff"}}>{(al.app ?? "알림").slice(0, 1)}</div>
                <span style={{fontWeight: 700, fontSize: 26, color: dark ? "#A9B0C4" : "#6F6B82"}}>{al.app ?? "알림"}</span>
                {al.time && <span style={{marginLeft: "auto", fontWeight: 600, fontSize: 24, color: dark ? "#A9B0C4" : "#8A8698"}}>{al.time}</span>}
              </div>
              <div style={{marginTop: 12, fontWeight: 900, fontSize: 34, color: dark ? "#fff" : "#16141F", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis"}}>{al.title}</div>
              {al.text && <div style={{marginTop: 6, fontWeight: 600, fontSize: 28, lineHeight: 1.3, color: dark ? "#C9CEDC" : "#4A4658", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis"}}>{al.text}</div>}
            </div>
          );
        })}
      </div>
    </Tilt>
  );
};

export const ScreenCard: React.FC<{v: Visual; theme: Theme; lt: number}> = ({v, theme, lt}) => {
  const kind = v.kind ?? (v.score ? "score" : v.alerts ? "alerts" : "ticker");
  if (kind === "score") return <ScoreScreen v={v} theme={theme} lt={lt} />;
  if (kind === "alerts") return <AlertsScreen v={v} theme={theme} lt={lt} />;
  return <TickerScreen v={v} theme={theme} lt={lt} />;
};
