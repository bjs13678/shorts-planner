// screen 장면: 시세표(ticker)·점수판(score)·휴대폰 알림(alerts)·설정 순서(settings)를 다시 그린다.
// 실제 앱·방송 화면을 흉내 내지 않은 일반 모양만 쓰고(로고·상표 없음), 숫자와 글은 기획안 값만 쓴다.
// 화면 구석에는 늘 "화면 재현"이라고 적는다 (Real.tsx의 RealText가 붙임).
import React from "react";
import {alertAt, back, clamp, easeInOut, easeOut, emWidth, prog} from "./anim";
import {FONT} from "./fonts";
import {wordAt} from "./Marks";
import {DOWN, Theme, UP} from "./theme";
import type {Scene, SettingsItem, SettingsPage, Visual} from "./types";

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
          const num = (x?: string) => (x ?? "").replace(/[^\d.%]/g, ""), once = !r.value || num(r.value) === num(r.change);   // 등락률만 아는 종목: 같은 숫자를 두 번 적지 않는다
          return (
            <div key={i} style={{display: "flex", alignItems: "center", height: rowH, borderTop: `2px solid ${c.line}`, opacity: on, transform: `translateX(${(1 - on) * 70}px)`}}>
              <div style={{flex: 1, minWidth: 0}}>
                <div style={{fontWeight: 800, fontSize: 44, color: c.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis"}}>{r.name}</div>
                {r.note && <div style={{fontWeight: 600, fontSize: 26, color: c.sub, marginTop: 2}}>{r.note}</div>}
              </div>
              {!once && <div style={{fontWeight: 900, fontSize: 46, color: sg ? col : c.ink, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap"}}>{countText(r.value, easeOut(prog(lt, at, 0.9)))}</div>}
              {r.change && !/^\s*[-−–]?\s*$/.test(r.change) && (
                <div style={{marginLeft: 22, minWidth: once ? 236 : 168, textAlign: "center", fontWeight: 900, fontSize: once ? 50 : 34, color: "#fff", background: col, borderRadius: 14, padding: "9px 14px", fontVariantNumeric: "tabular-nums", transform: `scale(${back(prog(lt, at + 0.45, 0.4), 2)})`}}>
                  {once ? countText(r.change, easeOut(prog(lt, at + 0.3, 0.8))) : r.change}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Tilt>
  );
};

// ---- 점수가 차례로 바뀌는 점수판 (score.steps): 15점 앞서다 동점이 되고 뒤집히는 흐름을 말에 맞춰 보여 준다 ----
export type ScoreBeat = {at: number; h: number; a: number; t?: string; gap: number; turn: "start" | "tie" | "flip" | "more"};
// 점수가 바뀌는 때(장면 시작부터의 초): when이 있으면 그 말을 하는 순간, 없으면 말하는 동안 고르게. 그림과 소리가 같이 쓴다
export function scoreBeats(s: Scene): ScoreBeat[] {
  const steps = (s.visual.score?.steps ?? []).slice(0, 5);
  const n = steps.length;
  if (n < 2) return [];
  const whole = s.end - s.start;
  const last = Math.max(0.75, Math.min(((s.speech_end || s.end) - s.start) * (n === 2 ? 0.45 : 0.78), whole - 0.9));
  const at: number[] = [0];
  for (let i = 1; i < n; i++) {
    const w = steps[i].when ? wordAt(s, steps[i].when as string) : null;
    const want = w !== null ? w - 0.04 : n === 2 ? last : 0.75 + ((last - 0.75) * (i - 1)) / (n - 2);
    at.push(Math.max(want, at[i - 1] + (i === 1 ? 0.6 : 0.55)));
  }
  for (let i = n - 1, end = whole - 0.6; i > 0; i--, end = at[i + 1] - 0.4) at[i] = Math.max(0.3, Math.min(at[i], end));
  let lead = 0;
  return steps.map((x, i) => {
    const gap = x.h - x.a;
    const turn = i === 0 ? "start" : gap === 0 ? "tie" : lead !== 0 && Math.sign(gap) !== lead ? "flip" : "more";
    if (gap !== 0) lead = Math.sign(gap);
    return {at: at[i], h: x.h, a: x.a, t: x.t, gap, turn};
  });
}

const ScoreFlow: React.FC<{v: Visual; theme: Theme; scene: Scene; lt: number; first?: boolean}> = ({v, theme, scene, lt, first}) => {
  const s = v.score!;
  const c = palette(theme);
  const beats = scoreBeats(scene);
  const unit = s.unit ?? "점", even = ["점", "골"].includes(unit) ? "동점" : "동률";
  const k = beats.reduce((m, b, i) => (lt >= b.at ? i : m), 0);
  const now = beats[k];
  const was = beats[Math.max(0, k - 1)];
  const len = clamp(((beats[k + 1]?.at ?? now.at + 2) - now.at) * 0.6, 0.25, 0.7); // 다음 점수가 오기 전에 다 센다
  const go = k ? easeOut(prog(lt, now.at, len)) : 1;
  const mix = (x: number, y: number) => x + (y - x) * go;
  const colors = {home: theme.accent, away: theme.dark ? "#8FA3CC" : "#6C7BA0"};
  const most = Math.max(1, ...beats.map((b) => Math.abs(b.gap)));
  const gap = mix(was.gap, now.gap);
  const bump = back(prog(lt, now.at, 0.4), 2.2);
  const word = k === 0 && !now.h && !now.a ? "" : now.turn === "tie" ? even : now.turn === "flip" ? `역전! ${Math.abs(now.gap)}${unit} 차` : now.gap === 0 ? even : `${Math.abs(now.gap)}${unit} 차`;
  const hot = now.turn === "tie" || now.turn === "flip";
  const Side: React.FC<{name: string; color: string; side: "home" | "away"}> = ({name, color, side}) => {
    const up = (side === "home" ? now.h - was.h : now.a - was.a) * (k ? 1 : 0);
    const shown = Math.round(side === "home" ? mix(was.h, now.h) : mix(was.a, now.a));
    const hit = up > 0 ? Math.max(0, 1 - Math.abs(go - 0.5) * 2) : 0;
    const fly = prog(lt, now.at, 1.1);
    return (
      <div style={{width: 400, textAlign: "center", position: "relative"}}>
        <div style={{display: "inline-flex", alignItems: "center", gap: 14, maxWidth: 400}}>
          <span style={{width: 62, height: 62, borderRadius: 99, background: color, color: "#fff", fontWeight: 900, fontSize: 32, display: "flex", alignItems: "center", justifyContent: "center", flex: "none"}}>{name.slice(0, 1)}</span>
          <span style={{fontWeight: 900, fontSize: Math.min(50, 310 / Math.max(1, emWidth(name))), color: c.ink, whiteSpace: "nowrap"}}>{name}</span>
        </div>
        <div style={{marginTop: 4, fontWeight: 900, fontSize: shown > 99 ? 190 : 230, lineHeight: 1.08, color: hit > 0.05 ? color : c.ink, fontVariantNumeric: "tabular-nums", letterSpacing: "-0.05em", transform: `scale(${1 + 0.1 * hit})`}}>{shown}</div>
        {up > 0 && fly < 1 && <div style={{position: "absolute", right: side === "home" ? -6 : 4, top: 112 - 38 * easeOut(fly), padding: "4px 18px", borderRadius: 99, background: color, color: "#fff", fontWeight: 900, fontSize: 44, opacity: clamp((1 - fly) * 3)}}>+{up}</div>}
      </div>
    );
  };
  const chip = Math.min(210, 850 / beats.length);
  return (
    <Tilt lt={first ? lt + 1 : lt} top={v.title ? 524 : 476}>
      <div style={{background: c.card, borderRadius: 40, padding: "30px 36px 34px", boxShadow: c.shadow}}>
        <div style={{display: "flex", alignItems: "center", justifyContent: "center", gap: 18, height: 60}}>
          {s.league && <span style={{fontWeight: 800, fontSize: 32, color: c.sub, whiteSpace: "nowrap"}}>{s.league}</span>}
          {now.t && <span style={{fontWeight: 900, fontSize: 36, color: "#fff", background: UP, padding: "6px 24px", borderRadius: 99, whiteSpace: "nowrap", transform: `scale(${k ? 0.8 + 0.2 * bump : 1})`}}>{now.t}</span>}
        </div>
        <div style={{display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 20}}>
          <Side name={s.home} color={colors.home} side="home" />
          <span style={{fontWeight: 900, fontSize: 110, color: c.sub, marginTop: 50}}>:</span>
          <Side name={s.away} color={colors.away} side="away" />
        </div>
        {/* 줄다리기 막대: 앞선 쪽으로 점수 차만큼 뻗는다 */}
        <div style={{position: "relative", height: 34, borderRadius: 99, background: c.line, marginTop: 26, overflow: "hidden"}}>
          <div style={{position: "absolute", top: 0, bottom: 0, left: gap >= 0 ? `${50 - 50 * (gap / most)}%` : "50%", width: `${(50 * Math.abs(gap)) / most}%`, background: gap >= 0 ? colors.home : colors.away}} />
          <div style={{position: "absolute", top: 0, bottom: 0, left: "50%", width: 6, marginLeft: -3, background: c.ink}} />
        </div>
        <div style={{textAlign: "center", marginTop: 16, height: 74}}>
          <span style={{display: "inline-block", fontWeight: 900, fontSize: hot ? 60 : 50, lineHeight: 1.2, color: hot ? UP : c.ink, transform: `scale(${k ? 0.7 + 0.3 * bump : 1})`, whiteSpace: "nowrap"}}>{word}</span>
        </div>
        <div style={{display: "flex", justifyContent: "center", gap: 12, marginTop: 18, borderTop: `2px solid ${c.line}`, paddingTop: 22}}>
          {beats.map((b, i) => {
            const on = i <= k;
            return (
              <div key={i} style={{width: chip, textAlign: "center", padding: "10px 0", borderRadius: 20, background: i === k ? c.line : "transparent", opacity: on ? 1 : 0.22}}>
                <div style={{fontWeight: 900, fontSize: Math.min(40, chip / 4.6), color: c.ink, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap"}}>{on ? `${b.h}:${b.a}` : "·"}</div>
                <div style={{marginTop: 2, fontWeight: 700, fontSize: Math.min(30, chip / Math.max(4, emWidth(b.t ?? "") + 0.5)), color: c.sub, whiteSpace: "nowrap", minHeight: 38}}>{b.t ?? ""}</div>
              </div>
            );
          })}
        </div>
      </div>
    </Tilt>
  );
};

const ScoreScreen: React.FC<{v: Visual; theme: Theme; lt: number}> = ({v, theme, lt}) => {
  const end = v.score?.steps?.slice(-1)[0];
  const s = v.score && {...v.score, h: v.score.h ?? end?.h ?? 0, a: v.score.a ?? end?.a ?? 0};
  if (!s) return null;
  const c = palette(theme);
  const ended = /종료|끝|FT/i.test(s.status ?? "");
  const num = (x: number | string, at: number) => {
    const n = typeof x === "number" ? x : parseInt(String(x), 10);
    if (!Number.isFinite(n)) return String(x);
    return String(Math.round(n * easeOut(prog(lt, at, 0.8))));
  };
  const pop = back(prog(lt, 1.35, 0.45), 2.4);
  const events = (s.events ?? []).slice(0, 4);
  const z = events.length <= 1 ? 1.36 : 1; // 사건이 하나뿐이면 키워서 아래 빈자리를 줄인다
  const Team: React.FC<{name: string; color: string}> = ({name, color}) => (
    <div style={{width: 260, textAlign: "center"}}>
      <div style={{width: 118 + 32 * z, height: 118 + 32 * z, borderRadius: 999, margin: "0 auto", background: color, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 52 + 14 * z, color: "#fff", boxShadow: `0 12px 30px ${color}55`}}>{name.slice(0, 1)}</div>
      <div style={{marginTop: 16 * z, fontWeight: 900, fontSize: Math.min(44 * z, 250 / Math.max(1, emWidth(name))), color: c.ink, whiteSpace: "nowrap"}}>{name}</div>
    </div>
  );
  return (
    <Tilt lt={lt} top={z > 1 ? 560 : 500}>
      <div style={{background: c.card, borderRadius: 40, padding: `${30 * z}px 36px ${34 * z}px`, boxShadow: c.shadow}}>
        {s.league && <div style={{textAlign: "center", fontWeight: 800, fontSize: 30 * z, color: c.sub}}>{s.league}</div>}
        <div style={{display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 22 * z}}>
          <Team name={s.home} color={theme.accent} />
          <div style={{fontWeight: 900, fontSize: 132, color: c.ink, fontVariantNumeric: "tabular-nums", transform: `scale(${0.9 + 0.1 * pop})`, whiteSpace: "nowrap"}}>
            {num(s.h, 0.5)}
            <span style={{color: c.sub, margin: "0 14px"}}>:</span>
            {num(s.a, 0.5)}
          </div>
          <Team name={s.away} color={theme.dark ? "#5B6B8C" : "#7C8AA8"} />
        </div>
        {s.status && (
          <div style={{textAlign: "center", marginTop: 14 * z}}>
            <span style={{display: "inline-flex", alignItems: "center", gap: 12, fontWeight: 900, fontSize: 32 * z, color: ended ? c.sub : "#fff", background: ended ? c.line : UP, padding: "8px 22px", borderRadius: 999}}>
              {!ended && <span style={{width: 14, height: 14, borderRadius: 99, background: "#fff", opacity: 0.4 + 0.6 * Math.abs(Math.sin(lt * 4))}} />}
              {s.status}
            </span>
          </div>
        )}
        {events.length > 0 && (
          <div style={{marginTop: 24 * z, borderTop: `2px solid ${c.line}`, paddingTop: 14 * z}}>
            {events.map((e, i) => {
              const on = easeOut(prog(lt, 1.2 + i * 0.3, 0.4));
              const right = e.side === "away";
              return (
                <div key={i} style={{display: "flex", justifyContent: right ? "flex-end" : "flex-start", gap: 14, alignItems: "center", fontSize: 32 * z, fontWeight: 700, color: c.ink, padding: "8px 6px", opacity: on, transform: `translateY(${(1 - on) * 16}px)`}}>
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

const AlertsScreen: React.FC<{v: Visual; theme: Theme; lt: number; dur: number}> = ({v, theme, lt, dur}) => {
  const list = (v.alerts ?? []).slice(0, 4);
  const dark = theme.dark;
  // 알림이 한두 개면 글자를 키운다 (휴대폰으로 봐도 읽히게). 한 줄을 넘칠 만큼은 키우지 않는다
  const em = (t = "") => [...t].reduce((n, ch) => n + (/[가-힣]/.test(ch) ? 0.94 : ch === " " ? 0.27 : 0.62), 0);
  const z = Math.max(1, Math.min([1, 1.55, 1.3][list.length] ?? 1, ...list.map((al) => 652 / (Math.max(em(al.title) * 34, em(al.text) * 28) + 52))));
  const hOf = (al: {text?: string}) => (al.text ? 196 : 132) * z;
  const ons = list.map((_, i) => easeOut(prog(lt, alertAt(i, list.length, dur), 0.45)));
  const wall = dark ? `linear-gradient(165deg, #222B5A 0%, #0B0E1C 55%, ${theme.accent}66 120%)` : `linear-gradient(165deg, #FFE6D2 0%, #ECE6FF 60%, ${theme.accent}55 130%)`;
  return (
    <Tilt lt={lt} top={500} left={170} width={740}>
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
                padding: `${22 * z}px ${26 * z}px`,
                background: dark ? "rgba(36,40,58,0.92)" : "rgba(255,255,255,0.92)",
                boxShadow: "0 14px 34px rgba(0,0,0,0.18)",
                opacity: on,
                transform: `translateY(${(1 - on) * -60}px) scale(${0.92 + 0.08 * on})`,
              }}
            >
              <div style={{display: "flex", alignItems: "center", gap: 14 * z}}>
                <div style={{width: 46 * z, height: 46 * z, borderRadius: 12 * z, background: theme.accent, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 26 * z, color: dark ? "#0B0D18" : "#fff"}}>{(al.app ?? "알림").slice(0, 1)}</div>
                <span style={{fontWeight: 700, fontSize: 26 * z, color: dark ? "#A9B0C4" : "#6F6B82"}}>{al.app ?? "알림"}</span>
                {al.time && <span style={{marginLeft: "auto", fontWeight: 600, fontSize: 24 * z, color: dark ? "#A9B0C4" : "#8A8698"}}>{al.time}</span>}
              </div>
              <div style={{marginTop: 12 * z, fontWeight: 900, fontSize: 34 * z, color: dark ? "#fff" : "#16141F", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis"}}>{al.title}</div>
              {al.text && <div style={{marginTop: 6 * z, fontWeight: 600, fontSize: 28 * z, lineHeight: 1.3, color: dark ? "#C9CEDC" : "#4A4658", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis"}}>{al.text}</div>}
            </div>
          );
        })}
      </div>
    </Tilt>
  );
};

// ---------- 설정 순서: 메뉴를 차례로 눌러 들어가는 폰(또는 컴퓨터 창) ----------
// 특정 회사 화면을 베끼지 않은 우리 디자인이다. 메뉴 이름은 기획안이 도움말에서 확인한 것만 쓴다.

const itemOf = (x: SettingsItem) => (typeof x === "string" ? {text: x} : x);
const tidy = (x: string) => x.replace(/\s/g, "");
const MAX_ROWS = 6;

// 화면에 놓을 항목 (누를 항목이 꼭 보이게 앞에서 자른다)
function rowsOf(pg: SettingsPage) {
  const all = pg.items.map(itemOf);
  const hit = pg.tap ? all.findIndex((x) => tidy(x.text) === tidy(pg.tap!)) : -1;
  if (all.length <= MAX_ROWS) return {rows: all, hit};
  const from = Math.max(0, Math.min(all.length - MAX_ROWS, hit - 3));
  return {rows: all.slice(from, from + MAX_ROWS), hit: hit < 0 ? -1 : hit - from};
}

export type Tap = {page: number; at: number; toggle: boolean};
// 말하는 길이에 맞춰 화면마다 누르는 시각을 나눈다 (효과음도 이 시각을 쓴다)
export function settingsTaps(path: SettingsPage[], span: number): Tap[] {
  const pages = path.slice(0, 4);
  const t0 = 0.55;
  const taps = pages.map((pg, i) => ({pg, i})).filter(({pg}) => rowsOf(pg).hit >= 0);
  const slot = clamp((Math.max(2, span) - t0) / Math.max(1, taps.length + 0.25), 0.8, 1.9);
  return taps.map(({pg, i}, k) => ({page: i, at: t0 + slot * (k + 0.62), toggle: !!rowsOf(pg).rows[rowsOf(pg).hit].toggle}));
}

const SettingsScreen: React.FC<{v: Visual; theme: Theme; lt: number; span: number; first?: boolean}> = ({v, theme, lt, span, first}) => {
  const path = (v.path ?? []).slice(0, 4);
  const taps = settingsTaps(path, span);
  const pc = v.device === "pc";
  const dark = theme.dark;
  const ink = dark ? "#F4F6FB" : "#16141F";
  const sub = dark ? "#98A0B6" : "#7A7790";
  const card = dark ? "#1B2136" : "#FFFFFF";
  const back0 = dark ? "#0C1020" : "#F1EFF7";
  const ring = "#FF2D46"; // 누르는 곳 표시
  const width = pc ? 940 : 640;
  const rowH = pc ? 92 : 92;
  const top0 = pc ? 172 : 206;
  const height = pc ? Math.max(480, top0 + Math.max(...path.map((pg) => rowsOf(pg).rows.length)) * (rowH + 12) + 40) : 800; // 컴퓨터 창은 줄 수만큼
  // 지금 보이는 화면: 누른 뒤 0.22초에 다음 화면이 옆에서 들어온다
  const slide = (i: number) => {
    const tp = taps.find((x) => x.page === i - 1);
    return i === 0 ? 1 : tp ? easeInOut(prog(lt, tp.at + 0.16, 0.34)) : 0;
  };
  const pages = path.map((pg, i) => ({pg, i, x: slide(i), gone: i < path.length - 1 ? slide(i + 1) : 0}));
  const next = taps.find((x) => lt < x.at + 0.42) ?? taps[taps.length - 1];
  const prev = next ? taps[taps.indexOf(next) - 1] : undefined;
  const spot = (tp?: Tap) => {
    if (!tp) return null;
    const {rows, hit} = rowsOf(path[tp.page]);
    return {x: rows[hit]?.toggle ? width - 96 : width * 0.66, y: top0 + hit * (rowH + 12) + rowH / 2};
  };
  const to = spot(next);
  const from = spot(prev) ?? {x: width * 0.8, y: height * 0.92};
  const go = next ? easeInOut(prog(lt, prev ? prev.at + 0.42 : 0.35, Math.max(0.25, next.at - (prev ? prev.at + 0.42 : 0.35) - 0.12))) : 1;
  const cx = to ? from.x + (to.x - from.x) * go : 0;
  const cy = to ? from.y + (to.y - from.y) * go : 0;
  const press = next ? Math.max(0, 1 - Math.abs(lt - next.at) / 0.12) : 0;
  const wave = next ? prog(lt, next.at, 0.45) : 0;
  const settle = next ? easeOut(prog(lt, next.at - 0.34, 0.2)) * (1 - easeOut(prog(lt, next.at + 0.3, 0.15))) : 0; // 빨간 동그라미
  return (
    <Tilt lt={first ? lt + 1 : lt} top={pc ? 900 - height / 2 : 500} left={(W - width) / 2} width={width}>
      <div style={{position: "relative", height, borderRadius: pc ? 26 : 84, border: pc ? `3px solid ${dark ? "#2C3552" : "#D9D4E8"}` : `14px solid ${dark ? "#39445F" : "#1D1B26"}`, background: back0, overflow: "hidden", boxShadow: palette(theme).shadow, boxSizing: "border-box"}}>
        {pc ? (
          <div style={{position: "absolute", left: 0, right: 0, top: 0, height: 56, background: dark ? "#161C30" : "#E6E2F1", display: "flex", alignItems: "center", gap: 12, paddingLeft: 24}}>
            {["#FF6B6B", "#FFC24B", "#4CD07D"].map((c) => <span key={c} style={{width: 18, height: 18, borderRadius: 99, background: c}} />)}
          </div>
        ) : (
          <div style={{position: "absolute", left: "50%", top: 16, width: 150, height: 40, marginLeft: -75, borderRadius: 99, background: "#05060B", zIndex: 5}} />
        )}
        {pages.map(({pg, i, x, gone}) => {
          if (x <= 0) return null;
          const {rows, hit} = rowsOf(pg);
          const tp = taps.find((q) => q.page === i);
          return (
            <div key={i} style={{position: "absolute", inset: 0, top: pc ? 56 : 0, background: back0, transform: `translateX(${(1 - x) * 100 - gone * 28}%)`, filter: gone ? `brightness(${1 - gone * 0.35})` : undefined, boxShadow: i > 0 ? "-20px 0 50px rgba(0,0,0,0.25)" : undefined}}>
              <div style={{position: "absolute", left: 34, right: 34, top: pc ? 32 : 84, display: "flex", alignItems: "center", gap: 14}}>
                {i > 0 && <span style={{fontWeight: 900, fontSize: 52, lineHeight: 1, color: theme.accent, marginTop: -6}}>‹</span>}
                <span style={{fontWeight: 900, fontSize: Math.min(54, (width - 270) / Math.max(1, pg.title.length * 0.86)), color: ink, whiteSpace: "nowrap"}}>{pg.title}</span>
                <span style={{marginLeft: "auto", fontWeight: 900, fontSize: 28, color: dark ? "#0B0D18" : "#fff", background: theme.accent, borderRadius: 99, padding: "4px 16px"}}>{i + 1}단계</span>
              </div>
              {rows.map((r, k) => {
                const mine = k === hit && tp;
                const lit = mine ? easeOut(prog(lt, tp.at - 0.3, 0.2)) : 0;
                const on = r.toggle ? (mine ? easeOut(prog(lt, tp.at + 0.03, 0.22)) : 0) : 0;
                return (
                  <div key={k} style={{position: "absolute", left: 26, right: 26, top: top0 - (pc ? 56 : 0) + k * (rowH + 12), height: rowH, boxSizing: "border-box", borderRadius: 24, background: card, border: `4px solid ${lit > 0.02 ? theme.accent : "transparent"}`, boxShadow: lit > 0.02 ? `0 0 ${34 * lit}px ${theme.accent}77` : "0 4px 14px rgba(0,0,0,0.06)", display: "flex", alignItems: "center", padding: "0 24px", transform: `scale(${1 + 0.03 * lit - (mine ? 0.05 * press : 0)})`, opacity: hit >= 0 && !mine ? 1 - 0.45 * (tp ? easeOut(prog(lt, tp.at - 0.3, 0.2)) : 0) : 1}}>
                    <span style={{flex: "none", width: 40, height: 40, borderRadius: 12, background: mine ? theme.accent : dark ? "#33405F" : "#D8D2EA", marginRight: 20}} />
                    <span style={{fontWeight: 800, fontSize: Math.min(38, (width - 250) / Math.max(1, r.text.length * 0.9)), color: ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis"}}>{r.text}</span>
                    <span style={{marginLeft: "auto", display: "flex", alignItems: "center", gap: 12, fontWeight: 700, fontSize: 30, color: sub, whiteSpace: "nowrap"}}>
                      {r.value}
                      {r.toggle ? (
                        <span style={{width: 88, height: 50, borderRadius: 99, background: on > 0.5 ? "#34C759" : dark ? "#3A435E" : "#CFCADD", position: "relative", display: "inline-block"}}>
                          <span style={{position: "absolute", top: 5, left: 5 + 38 * on, width: 40, height: 40, borderRadius: 99, background: "#fff", boxShadow: "0 3px 8px rgba(0,0,0,0.3)"}} />
                        </span>
                      ) : (
                        <span style={{fontWeight: 900, fontSize: 36}}>›</span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          );
        })}
        {next && to && (
          <>
            {/* 누를 곳: 빨간 동그라미 → 누르면 퍼지는 물결 */}
            <div style={{position: "absolute", left: to.x - 62, top: to.y - 62, width: 124, height: 124, borderRadius: 999, border: `9px solid ${ring}`, boxSizing: "border-box", opacity: settle, transform: `scale(${1.5 - 0.5 * settle})`, zIndex: 8}} />
            {wave > 0 && wave < 1 && <div style={{position: "absolute", left: to.x - 80, top: to.y - 80, width: 160, height: 160, borderRadius: 999, background: ring, opacity: 0.4 * (1 - wave), transform: `scale(${0.3 + wave})`, zIndex: 7}} />}
            {/* 손가락(휴대폰) 또는 화살표(컴퓨터) */}
            <svg width={120} height={150} viewBox="0 0 120 150" style={{position: "absolute", left: cx - (pc ? 10 : 42), top: cy - 8, zIndex: 9, opacity: easeOut(prog(lt, 0.35, 0.25)), transform: `scale(${1 - 0.14 * press})`, transformOrigin: "35% 5%", filter: "drop-shadow(0 10px 14px rgba(0,0,0,0.4))"}}>
              {pc ? (
                <path d="M10 6 L10 92 L32 72 L47 106 L63 99 L48 66 L78 64 Z" fill="#fff" stroke="#111" strokeWidth={6} strokeLinejoin="round" />
              ) : (
                <path d="M30 18 a12 12 0 0 1 24 0 V62 l4 0 a11 11 0 0 1 18 3 a11 11 0 0 1 17 5 a10 10 0 0 1 15 9 V104 c0 26 -14 42 -38 42 h-10 c-16 0 -25 -7 -33 -20 L10 96 c-5 -9 5 -17 13 -10 l7 7 Z" fill="#FFE1C7" stroke="#2A2030" strokeWidth={5} strokeLinejoin="round" />
              )}
            </svg>
          </>
        )}
      </div>
    </Tilt>
  );
};

export const screenKind = (v: Visual) => v.kind ?? (v.path ? "settings" : v.score ? "score" : v.alerts ? "alerts" : "ticker");

// 첫 장면이어도 0초에 다 나와 있지 않고 말에 맞춰 움직이는 화면
export const screenMoves = (v: Visual) => screenKind(v) === "settings" || (screenKind(v) === "score" && (v.score?.steps?.length ?? 0) > 1);

export const ScreenCard: React.FC<{v: Visual; theme: Theme; scene: Scene; lt: number; span: number; dur: number; first?: boolean}> = ({v, theme, scene, lt, span, dur, first}) => {
  const kind = screenKind(v);
  if (kind === "score" && screenMoves(v)) return <ScoreFlow v={v} theme={theme} scene={scene} lt={lt} first={first} />;
  if (kind === "score") return <ScoreScreen v={v} theme={theme} lt={lt} />;
  if (kind === "alerts") return <AlertsScreen v={v} theme={theme} lt={lt} dur={dur} />;
  if (kind === "settings") return <SettingsScreen v={v} theme={theme} lt={lt} span={span} first={first} />;
  return <TickerScreen v={v} theme={theme} lt={lt} />;
};
