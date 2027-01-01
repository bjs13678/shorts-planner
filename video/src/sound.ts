// 소리: 장면 전환·글자에 맞춘 짧은 효과음(cues)과 장면 내내 깔리는 배경 소리(beds).
// 파일은 public/sfx/. 모두 earshot(퍼블릭 도메인 녹음에서 배운 소리를 코드로 만듦, 상업 이용 가능·출처 표기 불필요)으로 만들었다.
// 목소리는 약 -21 LUFS로 들어온다. 배경 소리는 -24 LUFS로 맞춰 두고 0.2~0.3배로 깔아, 말보다 14dB쯤 작게 들린다.
import {alertAt, HUSH, leadOf, sceneRange, twistAt} from "./anim";
import {headlineTimes} from "./Overlay";
import {CHART_DRAW, cinePlay, SOURCE_HL_AT} from "./Real";
import {isRacket, racketHits, sportOf} from "./three/racket";
import {scoreBeats, screenKind, settingsTaps} from "./Screens";
import {markTimes, marksOf} from "./Marks";
import {flashTimes} from "./three/ActStage";
import {bballHits, GAVEL_HITS, KICK_AT, SWING_AT, THROW_AT} from "./three/acting";
import {flowReveal} from "./three/FlowStage";
import {mapFlowTimes} from "./three/MapStage";
import {calloutTimes} from "./three/ObjectStage";
import {SCALE_CRANE, SCALE_GROW} from "./three/ScaleStage";
import {tacticPlan} from "./three/TacticStage";
import {pointsReveal} from "./three/World";
import type {Scene, ShortProps} from "./types";

export type Cue = {at: number; sfx: string; vol: number; len?: number};
export type Bed = {start: number; end: number; sfx: string; vol: number};

// 새로 만든 소리는 mp3, 처음부터 있던 것은 wav
const MP3 = ["whistle", "coins", "coin", "cash", "typing", "tap", "switch", "stamp", "paper", "vibrate", "boo", "heartbeat", "drumroll", "boom", "riser", "jet", "siren", "roar", "crowd", "city", "factory", "room", "rain", "clock", "rewind", "clank"];
export const sfxFile = (name: string) => `sfx/${name}.${MP3.includes(name) ? "mp3" : "wav"}`;

// 장면 내내 깔리는 소리와 크기
const BEDS: Record<string, number> = {crowd: 0.3, city: 0.26, factory: 0.24, room: 0.22, rain: 0.24, clock: 0.26, heartbeat: 0.34};
// 기획이 부를 수 있는 짧은 소리와 크기
const SHOTS: Record<string, number> = {
  roar: 0.36, cheer: 0.35, boo: 0.32, whistle: 0.35, coins: 0.45, coin: 0.4, cash: 0.35, typing: 0.25, paper: 0.45, stamp: 0.6, vibrate: 0.35, drumroll: 0.3, boom: 0.7,
  riser: 0.3, jet: 0.3, siren: 0.22, kick: 0.6, bat: 0.55, bounce: 0.45, swish: 0.55, clap: 0.4, gavel: 0.55, shutter: 0.35, steps: 0.45, tap: 0.7, switch: 0.55,
};
const LENGTH: Record<string, number> = {roar: 4, cheer: 2.5, boo: 3.5, cash: 2.8, typing: 2.5, drumroll: 2.6, jet: 5.5, siren: 5, clap: 2.1, vibrate: 1.6};
const KO: Record<string, string> = {
  관중: "crowd", 함성: "roar", 환호: "cheer", 야유: "boo", 호루라기: "whistle", 동전: "coins", 동전하나: "coin", 계산대: "cash", 타자: "typing", 종이: "paper", 도장: "stamp", 진동: "vibrate",
  북소리: "drumroll", 쿵: "boom", 긴장: "riser", 비행기: "jet", 사이렌: "siren", 거리: "city", 공장: "factory", 웅성거림: "room", 비: "rain", 시계: "clock", 심장: "heartbeat", 박수: "clap", 의사봉: "gavel", 셔터: "shutter",
};

// 스톡 영상 검색어·꼬리말 → 어울리는 배경 소리 (화면에 보이는 것의 소리만)
const CLIP_BED: Array<[RegExp, string]> = [
  [/\b(stadium|crowd|fans?|spectators?|soccer|football|baseball|basketball|arena|match)\b/i, "crowd"],
  [/\b(factory|assembly line|manufactur\w*|welding|industrial|machine|semiconductor|wafer)\b/i, "factory"],
  [/\b(rain|rainy|umbrella)\b/i, "rain"],
  [/\b(street|traffic|city|cars?|road|highway|downtown|crosswalk|seoul)\b/i, "city"],
  [/\b(shop|store|market|restaurant|cafe|mall|office|meeting|conference|press|parliament|congress|airport|station)\b/i, "room"],
];
const CLIP_SHOT: Array<[RegExp, string]> = [
  [/\b(keyboard|typing|laptop|computer code|programming)\b/i, "typing"],
  [/\b(coins?|cash|money|banknotes?)\b/i, "coins"],
  [/\b(airplane|aircraft|plane|jet)\b/i, "jet"],
];

// 말하는 동안 배경 소리와 긴 효과음(함성 등)을 낮추는 비율. 쉬는 틈에는 원래 크기로 돌아온다
export function ducker(p: ShortProps) {
  const spans: Array<[number, number]> = [];
  p.scenes.forEach((s) => s.words.forEach((w) => {
    const last = spans[spans.length - 1];
    if (last && w.s - last[1] < 0.35) last[1] = Math.max(last[1], w.e);
    else spans.push([w.s, w.e]);
  }));
  const RAMP = 0.14;
  return (t: number) => {
    let near = 1; // 0 = 말하는 중, 1 = 조용
    for (const [a, b] of spans) near = Math.min(near, t < a ? (a - t) / RAMP : t > b ? (t - b) / RAMP : 0);
    return 0.45 + 0.55 * Math.min(1, near);
  };
}
export const isLong = (c: Cue) => (c.len ?? 0) >= 1.5; // 말과 겹칠 만큼 긴 소리

type Asked = {name: string; at: number; vol?: number};

// 장면의 "sfx": 소리 이름 목록 (["crowd", {"name":"whistle","at":"종료"}]). at은 자막 속 말이거나 장면 시작부터의 초
function asked(s: Scene): Asked[] {
  const flat = (x: string) => x.replace(/[\s'"‘’“”.,?!]/g, "");
  return (s.sfx ?? []).flatMap((q) => {
    const o = typeof q === "string" ? {name: q} : q;
    const name = KO[o.name] ?? o.name;
    if (!(name in BEDS) && !(name in SHOTS)) return [];
    const at = (o as {at?: string | number}).at;
    let when = s.start + 0.2;
    const pop = (s.pops ?? []).find((k) => k);
    if (typeof at === "number") when = s.start + at;
    else if (at) {
      const w = s.words.find((x, k) => flat(s.words.slice(k, k + 4).map((y) => y.t).join("")).startsWith(flat(at)) || flat(x.t).includes(flat(at)));
      if (w) when = w.s;
    } else if (pop) when = s.words[pop.a].s;
    const vol = (o as {vol?: number}).vol;
    return [{name, at: when, vol: vol === undefined ? undefined : Math.min(1, Math.max(0, vol))}];
  });
}

function bedOf(s: Scene): string | null {
  const own = asked(s).find((q) => BEDS[q.name]);
  if (own) return own.name;
  if (s.sfx && s.sfx.length === 0) return null; // "sfx": [] 이면 배경 소리를 깔지 않는다
  const v = s.visual;
  if (v.type === "tactic") return "crowd";
  if (v.type === "place") return ({stadium: "crowd", factory: "factory", exchange: "room", assembly: "room"} as Record<string, string>)[v.place ?? ""] ?? null;
  if (v.type === "clip" && v.media) {
    const q = v.media.asset?.query || "";
    return CLIP_BED.find(([re]) => re.test(q))?.[1] ?? null;
  }
  return null;
}

export function beds(p: ShortProps): Bed[] {
  const out: Bed[] = [];
  p.scenes.forEach((s, i) => {
    const {start, end} = sceneRange(p.scenes, i, p.duration);
    const name = bedOf(s);
    if (!name) return;
    const last = out[out.length - 1];
    if (last && last.sfx === name && Math.abs(last.end - start) < 0.3) last.end = end; // 이어지는 장면은 끊지 않고 하나로
    else out.push({start, end, sfx: name, vol: BEDS[name]});
  });
  return out;
}

// 3D 사건 영상(cine)의 소리: 사건이 일어나는 때(hit)를 장면 안의 때로 바꿔 놓는다. also는 그 앞뒤로 한 번 더 나는 소리 (by: hit에서 떨어진 초)
type CineSfx = {sfx: string; vol: number; len?: number};
const CINE_SFX: Record<string, CineSfx & {also?: Array<CineSfx & {by: number}>}> = {
  gavel: {sfx: "gavel", vol: 0.6, len: 0.4}, baseball: {sfx: "hit", vol: 0.4}, basketball: {sfx: "bounce", vol: 0.45, len: 0.4}, soccer: {sfx: "kick", vol: 0.4, len: 0.4},
  stamp: {sfx: "stamp", vol: 0.95, len: 0.5}, blackout: {sfx: "switch", vol: 0.8, len: 0.5}, lock: {sfx: "hit", vol: 0.6, len: 0.6}, domino: {sfx: "boom", vol: 0.55, len: 1.2}, coins_fall: {sfx: "coins", vol: 0.7, len: 2.2}, crack: {sfx: "hit", vol: 0.7, len: 0.6},
  siren: {sfx: "siren", vol: 0.16, len: 4}, gate: {sfx: "boom", vol: 0.55, len: 1}, vote: {sfx: "tick", vol: 0.5}, balance: {sfx: "boom", vol: 0.4, len: 0.9}, goal: {sfx: "roar", vol: 0.42, len: 3.5}, swish: {sfx: "swish", vol: 0.75}, rim_out: {sfx: "clank", vol: 0.6, len: 0.9, also: [{by: -0.64, sfx: "clank", vol: 0.85, len: 0.6}]},
  // 탁구: 1.6초마다 되풀이 (건너편이 침 → 내 쪽에 튐 → 내가 침 → 건너편에 튐)
  pingpong: {sfx: "tabletick", vol: 0.6, len: 0.15, also: [-1, 0, 1, 2].flatMap((n) => [{by: n * 1.6 - 0.6, sfx: "paddle", vol: 0.32, len: 0.16}, ...(n ? [{by: n * 1.6, sfx: "tabletick", vol: 0.6, len: 0.15}] : []), {by: n * 1.6 + 0.2, sfx: "paddle", vol: 0.75, len: 0.16}, {by: n * 1.6 + 0.8, sfx: "tabletick", vol: 0.3, len: 0.15}])}, bat_hit: {sfx: "bat", vol: 0.8}, plug: {sfx: "switch", vol: 0.7, len: 0.4},
};
function cineSounds(s: Scene, dur: number): Cue[] {
  const m = s.visual.media;
  const c = m?.cine && m.asset?.id ? CINE_SFX[String(m.asset.id)] : undefined;
  if (!m || !c || m.hit === undefined) return [];
  const {rate, skip} = cinePlay(m, dur);
  const hit = m.hit;
  return [...(c.also ?? []), {...c, by: 0}].map((q) => ({at: (hit + q.by - skip) / rate, sfx: q.sfx, vol: q.vol, len: q.len}))
    .filter((q) => q.at >= 0 && q.at < dur - 0.1).map((q) => ({...q, at: Math.max(0, q.at - 0.03)}));
}

// 효과음 자리: 장면 전환 휙, 글자·카드 등장 톡, 강조 쿵
export function cues(p: ShortProps): Cue[] {
  const out: Cue[] = [];
  const twist = twistAt(p);
  // 장면 종류와 상관없이 붙는 소리
  const more = (s: Scene, i: number) => {
    const {start, end} = sceneRange(p.scenes, i, p.duration);
    const v = s.visual;
    if (v.type === "clip" && v.media && !(s.sfx && s.sfx.length === 0)) {
      const hit = CLIP_SHOT.find(([re]) => re.test(v.media?.asset?.query ?? ""));
      if (hit) out.push({at: start + 0.5, sfx: hit[1], vol: SHOTS[hit[1]] * 0.8, len: LENGTH[hit[1]] ?? 1.5});
    }
    // 만들어 둔 3D 사건 영상: 사건이 일어나는 순간의 소리
    cineSounds(s, end - start).forEach((c) => out.push({...c, at: start + c.at}));
    // 자막의 핵심 단어가 큰 글자로 찍히는 순간 (그림만 바뀐 장면들은 같은 자막을 나눠 가지므로 제 시간의 것만)
    (s.pops ?? []).forEach((k) => k && s.words[k.a].s >= start - 0.05 && s.words[k.a].s < end - 0.05 && out.push({at: s.words[k.a].s + 0.05, sfx: "stamp", vol: 0.5, len: 0.36}));
    // 기획이 장면에 직접 넣은 소리
    asked(s).forEach((q) => {
      if (!BEDS[q.name]) out.push({at: q.at, sfx: q.name, vol: q.vol ?? SHOTS[q.name] ?? 0.45, len: LENGTH[q.name] ?? 1.5});
    });
  };
  p.scenes.forEach((s, i) => {
    const {start: t0, end} = sceneRange(p.scenes, i, p.duration);
    const start = t0 - leadOf(s); // 화면 동작이 앞당겨진 만큼 소리도 앞당긴다
    const v = s.visual;
    if (v.rewind) out.push({at: t0 - 0.03, sfx: "rewind", vol: 0.75, len: 0.62}); // 첫 장면으로 되감기
    else if (i > 0 && t0 === twist) out.push({at: t0 - 0.02, sfx: "boom", vol: 1, len: 1.4}, {at: t0 - 0.02, sfx: "hit", vol: 0.4, len: 0.6}); // 반전: 조용해졌다가 쿵
    else if (i > 0) out.push(s.cut ? {at: t0 - 0.04, sfx: "whoosh_soft", vol: 0.16} : {at: t0 - 0.05, sfx: "whoosh", vol: 0.38});
    // 표시가 찍히는 소리: 도장·X는 쿵, 동그라미·화살표는 톡
    const mt = markTimes(s, i === 0);
    marksOf(v).forEach((m, k) => mt[k] >= 0 && out.push(m.shape === "stamp" || m.shape === "x" ? {at: t0 + mt[k] + 0.1, sfx: "stamp", vol: 0.8, len: 0.4} : {at: t0 + mt[k], sfx: "pop", vol: 0.45}));
    if (i === 0) {
      out.push({at: 0, sfx: "boom", vol: 0.75}); // 첫 화면은 0초에 완성돼 있고 쿵 하고 시작한다
      if (["hook", "message", "stat", "headline", "photo", "clip", "source", "quote"].includes(v.type)) return more(s, i);
    }
    const sports = p.niche === "sports";
    if (v.type === "hook" || v.type === "message") {
      const n = v.lines?.length ?? 0;
      for (let k = 0; k < n; k++) out.push({at: start + 0.15 + k * 0.32, sfx: "pop", vol: 0.55});
      if (v.highlight) out.push({at: start + 0.15 + n * 0.32 + 0.1, sfx: v.type === "hook" ? "hit" : "glint", vol: 0.45});
    } else if (v.type === "stat") {
      out.push({at: start + 1.25, sfx: "glint", vol: 0.35});
      if (v.delta) out.push({at: start + 1.1, sfx: "pop", vol: 0.5});
    } else if (v.type === "compare") {
      (v.items ?? []).forEach((_, k) => out.push({at: start + 0.25 + k * 0.35, sfx: "pop", vol: 0.45}));
    } else if (v.type === "points") {
      pointsReveal(s, v.items?.length ?? 0).forEach((r) => out.push({at: start + r, sfx: "whoosh_soft", vol: 0.32}));
    } else if (v.type === "chat") {
      (v.messages ?? []).forEach((_, k) => out.push({at: start + 0.3 + (k * (s.speech_end - s.start) * 0.8) / Math.max(1, v.messages!.length), sfx: "pop", vol: 0.4}));
    } else if (v.type === "act") {
      // 재연 장면: 걸어 들어오는 발소리, 단상 카메라 셔터, 박수·환호, 의사봉, 공 차기·타격·투구
      const acts = [v.do, v.with?.do];
      if (acts.includes("walk_in")) out.push({at: start + 0.05, sfx: "steps", vol: 0.55, len: 1.4});
      if (acts.includes("clap")) out.push({at: start + 0.1, sfx: "clap", vol: 0.45, len: 2.1});
      if (acts.includes("cheer") && !sports) out.push({at: start + 0.05, sfx: "cheer", vol: 0.35, len: 2.5});
      flashTimes(s).forEach((f) => out.push({at: start + f - 0.04, sfx: "shutter", vol: 0.3, len: 0.5}));
      if (acts.includes("gavel")) GAVEL_HITS.forEach((h) => out.push({at: start + h - 0.03, sfx: "gavel", vol: 0.6, len: 0.4}));
      if (acts.includes("kick")) out.push({at: start + KICK_AT - 0.02, sfx: "kick", vol: 0.7, len: 0.4});
      if (acts.includes("swing")) out.push({at: start + SWING_AT - 0.01, sfx: "bat", vol: 0.6, len: 0.5});
      if (acts.includes("throw")) out.push({at: start + THROW_AT - 0.05, sfx: "whoosh_soft", vol: 0.45});
      const span = s.speech_end - s.start;
      if (isRacket(v)) {
        // 라켓 경기: 라켓에 맞는 소리와 탁구대·바닥에 튀는 소리 (종목마다 다르다)
        const [beat, land] = {tabletennis: ["paddle", "tabletick"], tennis: ["tennis", "tennisbounce"], badminton: ["racket", ""]}[sportOf(v)], smash = v.do === "smash";
        const r = racketHits(v, end - start - 0.1);
        r.hit.forEach((h) => out.push({at: start + h.t - 0.01, sfx: beat, vol: smash ? 0.95 : (h.far ? 0.3 : 0.6) * (h.t < 1.2 ? 1 : 0.6), len: 0.33}));
        if (land) r.bounce.forEach((t) => out.push({at: start + t - 0.01, sfx: land, vol: smash ? 0.6 : t < 1.2 ? 0.4 : 0.25, len: 0.24}));
        if (smash) out.push({at: start + r.hit[0].t - 0.24, sfx: "whoosh_soft", vol: 0.5}, {at: start + r.hit[0].t + 0.35, sfx: "roar", vol: 0.28, len: 2.4});
      }
      const hits = bballHits({do: v.do}, span);
      hits.bounce.forEach((h) => out.push({at: start + h - 0.01, sfx: "bounce", vol: v.do === "dribble" ? 0.4 : 0.5, len: 0.4}));
      hits.swish.forEach((h) => out.push({at: start + h - 0.03, sfx: "swish", vol: 0.6, len: 0.4}));
      if (sports && acts.includes("cheer")) out.push({at: start + 0.05, sfx: "roar", vol: 0.32, len: 3});
      if (v.do === "shoot") out.push({at: start + hits.swish[0] + 0.1, sfx: "cheer", vol: 0.3, len: 2.2});
    } else if (v.type === "object") {
      if (v.motion === "drive" || v.motion === "fly") out.push({at: start + 0.05, sfx: "whoosh", vol: 0.45});
      calloutTimes(s, Math.min(3, v.callouts?.length ?? 0)).forEach((c) => out.push({at: start + c, sfx: "pop", vol: 0.45}));
    } else if (v.type === "headline") {
      const tm = headlineTimes(Math.min(3, v.lines?.length ?? 0));
      tm.lines.forEach((c) => out.push({at: start + c, sfx: "whoosh_soft", vol: 0.35}));
      if (v.highlight) out.push({at: start + tm.hl, sfx: "hit", vol: 0.5});
    } else if (v.type === "photo") {
      out.push({at: start + 0.02, sfx: "shutter", vol: 0.3, len: 0.5});
      const n = v.lines?.length ?? 0;
      for (let k = 0; k < n; k++) out.push({at: start + 0.15 + k * 0.3, sfx: k === n - 1 && i === 0 ? "boom" : "pop", vol: k === n - 1 && i === 0 ? 0.7 : 0.45});
    } else if (v.type === "clip") {
      // 첫 장면은 마지막 줄이 쿵 하고 찍힌다 (첫 3초의 힘)
      const n = v.lines?.length ?? 0;
      for (let k = 0; k < n; k++) out.push({at: start + 0.15 + k * 0.3, sfx: k === n - 1 && i === 0 ? "boom" : "pop", vol: k === n - 1 && i === 0 ? 0.7 : 0.45});
    } else if (v.type === "source") {
      out.push({at: start + 0.12, sfx: "pop", vol: 0.5});
      if (v.highlight) out.push({at: start + SOURCE_HL_AT, sfx: "glint", vol: 0.4});
    } else if (v.type === "quote") {
      out.push({at: start + 0.1, sfx: "pop", vol: 0.5});
      out.push({at: start + 0.5, sfx: "typing", vol: 0.22, len: Math.min(2.2, Math.max(0.8, (end - start) * 0.45))}); // 말이 타자 치듯 나온다
    } else if (v.type === "chart") {
      out.push({at: start + CHART_DRAW.at, sfx: "whoosh_soft", vol: 0.35});
      out.push({at: start + CHART_DRAW.at + CHART_DRAW.dur, sfx: "glint", vol: 0.4});
    } else if (v.type === "map") {
      // 지도: 날아 들어가는 휙, 흐름마다 톡, 마지막에 반짝
      out.push({at: start + 0.05, sfx: "whoosh_soft", vol: 0.4});
      const ft = mapFlowTimes(s, Math.min(3, v.flows?.length ?? 0));
      ft.forEach((c, k) => out.push(v.flows?.[k]?.kind === "money" ? {at: start + c, sfx: "coins", vol: 0.4} : {at: start + c, sfx: "pop", vol: 0.45}));
      if (ft.length) out.push({at: start + ft[ft.length - 1] + 0.9, sfx: "glint", vol: 0.35});
    } else if (v.type === "place") {
      out.push({at: start + 0.05, sfx: "whoosh", vol: 0.45});
      if (v.place === "stadium") out.push({at: start + 0.6, sfx: "roar", vol: 0.26, len: 3.2});
      if (v.place === "exchange") out.push({at: start + 0.5, sfx: "typing", vol: 0.2, len: 2.6});
    } else if (v.type === "screen") {
      const kind = screenKind(v);
      if (kind === "ticker") {
        (v.rows ?? []).slice(0, 6).forEach((_, k) => out.push({at: start + 0.35 + k * 0.22, sfx: "pop", vol: 0.4}));
        out.push({at: start + 0.4, sfx: "tick", vol: 0.22, len: 0.9});
      } else if (kind === "score" && scoreBeats(s).length) {
        // 점수가 바뀔 때마다 똑, 동점·역전에는 쿵과 함성
        scoreBeats(s).forEach((b, k, all) => {
          if (!k) return;
          const big = b.turn === "tie" || b.turn === "flip";
          out.push({at: start + b.at, sfx: "tick", vol: 0.34, len: 0.35});
          if (big || k === all.length - 1) out.push({at: start + b.at + 0.1, sfx: "hit", vol: big ? 0.5 : 0.36});
          if (big && sports) out.push({at: start + b.at + 0.1, sfx: "roar", vol: 0.24, len: 2.2});
        });
      } else if (kind === "score") {
        out.push({at: start + 0.5, sfx: "tick", vol: 0.25, len: 0.8});
        out.push({at: start + 1.35, sfx: "hit", vol: 0.45});
        if (sports) out.push({at: start + 1.4, sfx: "roar", vol: 0.24, len: 2.6});
      } else if (kind === "settings") {
        // 폰을 누르는 톡, 화면이 넘어가는 휙, 스위치 켜는 딸깍
        const taps = settingsTaps(v.path ?? [], s.speech_end - s.start);
        taps.forEach((tp) => {
          out.push({at: start + tp.at - 0.07, sfx: "tap", vol: 0.5, len: 0.35});
          out.push(tp.toggle ? {at: start + tp.at + 0.05, sfx: "switch", vol: 0.55, len: 0.3} : {at: start + tp.at + 0.12, sfx: "whoosh_soft", vol: 0.25});
          if (tp.toggle) out.push({at: start + tp.at + 0.3, sfx: "glint", vol: 0.35});
        });
      } else {
        out.push({at: start + 0.35, sfx: "vibrate", vol: 0.3, len: 0.9});
        (v.alerts ?? []).slice(0, 4).forEach((_, k, all) => out.push({at: start + alertAt(k, all.length, end - t0), sfx: "glint", vol: 0.35}));
      }
    } else if (v.type === "swarm") {
      const mode = v.mode ?? (v.total ? "fill" : "stack");
      if (mode !== "fill") out.push({at: start + (mode === "flow" ? 0.8 : 0.35), sfx: "coins", vol: 0.45}, {at: start + (mode === "flow" ? 1.7 : 1.0), sfx: "coins", vol: 0.3});
      if (mode === "fill") {
        out.push({at: start + 0.6, sfx: "tick", vol: 0.25, len: 1.2});
        out.push({at: start + 2.0, sfx: "glint", vol: 0.35});
      } else if (mode === "flow") {
        out.push({at: start + 0.7, sfx: "whoosh_soft", vol: 0.35});
        out.push({at: start + 2.9, sfx: "glint", vol: 0.35});
      } else {
        (v.items ?? []).slice(0, 4).forEach((_, k) => out.push({at: start + 0.25 + k * 0.2, sfx: "tick", vol: 0.25, len: 0.8}));
      }
    } else if (v.type === "scale") {
      const n = Math.min(4, v.items?.length ?? 0);
      out.push({at: start + 0.1, sfx: "pop", vol: 0.4});
      out.push({at: start + SCALE_CRANE.at, sfx: "whoosh_soft", vol: 0.4});
      for (let k = 1; k < n; k++) out.push({at: start + SCALE_CRANE.at + k * 0.35 + SCALE_GROW * 0.7, sfx: "pop", vol: 0.45});
      out.push({at: start + SCALE_CRANE.at + SCALE_CRANE.dur, sfx: "hit", vol: 0.4});
    } else if (v.type === "tactic") {
      // 전술판: 시작 호루라기, 공을 찰 때마다 퍽, 골이면 그물과 관중 함성
      const pl = tacticPlan(s);
      out.push({at: start + 0.12, sfx: "whistle", vol: 0.22, len: 0.6});
      pl.legs.forEach((l) => {
        if (l.kind === "run") out.push({at: start + l.at, sfx: "steps", vol: 0.3, len: Math.min(1.2, l.dur)});
        else if (l.kind === "dribble") out.push({at: start + l.at, sfx: "bounce", vol: 0.25, len: 0.3});
        else out.push({at: start + l.at - 0.03, sfx: "kick", vol: l.kind === "shot" || l.kind === "header" ? 0.75 : 0.5, len: 0.4});
      });
      if (pl.end) {
        out.push({at: start + pl.end - 0.02, sfx: pl.goal ? "swish" : "hit", vol: 0.55, len: 0.4});
        if (pl.goal) out.push({at: start + pl.end + 0.02, sfx: "roar", vol: 0.46, len: 4});
      }
    } else if (v.type === "flow") {
      const steps = (v.steps ?? v.items ?? []).slice(0, 4);
      flowReveal(s, steps.length).forEach((c, k) => out.push({at: start + c, sfx: k === steps.length - 1 ? "glint" : "pop", vol: 0.45}));
    }
    more(s, i);
  });
  // 반전 직전 한 박자에는 새 소리가 나지 않는다
  const quiet = (at: number) => twist !== null && at > twist - HUSH && at < twist - 0.06;
  return out.map((c) => ({...c, at: Math.max(0, c.at)})).filter((c) => c.at < p.duration - 0.05 && !quiet(c.at));
}
