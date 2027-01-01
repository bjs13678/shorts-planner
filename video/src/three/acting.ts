// 블록 캐릭터의 외모(직업별)와 동작 묶음. 동작은 장면 안 시간(lt)으로 자세를 만든다.
import {back, clamp, easeIn, easeInOut, easeOut, lerp, prog} from "../anim";
import type {ActorSpec} from "../types";
import {blend, Hold, idle, Look, Pose, talkMouth, walk} from "./Blocky";
import {faceOf, kitOf, RacketSport, swingOf} from "./racket";

const SKIN = "#F2BD92";

export const LOOKS: Record<string, Look> = {
  politician: {skin: SKIN, hair: "#0F0D0C", hairStyle: "side", jacket: "#1E2B4D", shirt: "#F4F6FA", tie: "#C8243A", pants: "#1A2440", shoes: "#151515"},
  politician_f: {skin: SKIN, hair: "#1A1412", hairStyle: "bun", jacket: "#3B4466", shirt: "#F4F6FA", pants: "#2C334D", shoes: "#151515"},
  elder: {skin: "#EBC09B", hair: "#B9BCC4", hairStyle: "bald", jacket: "#2A2F3A", shirt: "#F4F6FA", tie: "#2F5FB3", pants: "#22262F", shoes: "#151515", glasses: true},
  official: {skin: SKIN, hair: "#14110F", hairStyle: "short", jacket: "#1B1D22", shirt: "#F4F6FA", tie: "#2B4C8C", pants: "#1B1D22", shoes: "#111111", glasses: true},
  ceo: {skin: SKIN, hair: "#2A211C", hairStyle: "side", jacket: "#3A3F4A", shirt: "#FFFFFF", pants: "#2E323B", shoes: "#1B1B1B"},
  tech_ceo: {skin: SKIN, hair: "#1C1714", hairStyle: "short", jacket: "#16171B", shirt: "#16171B", pants: "#2B3446", shoes: "#EDEDED", glasses: true},
  engineer: {skin: SKIN, hair: "#2B211B", hairStyle: "short", jacket: "#5B6477", shirt: "#5B6477", pants: "#2E3A52", shoes: "#E9E9E9", glasses: true},
  worker: {skin: SKIN, hair: "#16120F", hairStyle: "short", jacket: "#EEF1F6", shirt: "#EEF1F6", tie: "#22355E", pants: "#2A3142", shoes: "#151515"},
  student: {skin: SKIN, hair: "#1A1411", hairStyle: "long", jacket: "#3BA776", shirt: "#3BA776", pants: "#2E3A52", shoes: "#F2F2F2"},
  investor: {skin: SKIN, hair: "#17120F", hairStyle: "side", jacket: "#24324F", shirt: "#BFD6F2", tie: "#E7B416", pants: "#24324F", shoes: "#151515"},
  reporter: {skin: SKIN, hair: "#2A1E17", hairStyle: "long", jacket: "#C8A876", shirt: "#FFFFFF", pants: "#3A3F4A", shoes: "#2A2A2A"},
  traveler: {skin: "#E9BC94", hair: "#2A1E17", hairStyle: "cap", cap: "#2F80ED", jacket: "#F28C38", shirt: "#F28C38", pants: "#D9C7A6", shoes: "#FFFFFF"},
  host: {skin: SKIN, hair: "#3A2A20", hairStyle: "short", jacket: "#6C5CE7", shirt: "#6C5CE7", pants: "#2B3446", shoes: "#FFFFFF"},
  // 스포츠: 특정 구단 유니폼·로고를 따라 하지 않는다 (기본은 테마 색)
  athlete: {skin: SKIN, hair: "#17120F", hairStyle: "short", jacket: "#6C5CE7", shirt: "#6C5CE7", pants: "#F4F6FA", shoes: "#151515"},
  athlete_cap: {skin: SKIN, hair: "#17120F", hairStyle: "cap", cap: "#6C5CE7", jacket: "#F4F6FA", shirt: "#F4F6FA", pants: "#F4F6FA", shoes: "#151515"},
  coach: {skin: "#EBC09B", hair: "#3A3530", hairStyle: "side", jacket: "#22283A", shirt: "#E9ECF2", pants: "#22283A", shoes: "#F2F2F2"},
  basketball: {skin: SKIN, hair: "#17120F", hairStyle: "short", jacket: "#6C5CE7", shirt: "#FFFFFF", pants: "#6C5CE7", shoes: "#F4F4F4", jersey: true, shorts: true},
  soccer: {skin: SKIN, hair: "#17120F", hairStyle: "short", jacket: "#6C5CE7", shirt: "#FFFFFF", pants: "#FFFFFF", shoes: "#151515", shorts: true},
  racket: {skin: SKIN, hair: "#17120F", hairStyle: "short", jacket: "#6C5CE7", shirt: "#FFFFFF", pants: "#1B2030", shoes: "#F4F4F4", jersey: true, shorts: true},
};

export type Mood = "calm" | "happy" | "serious" | "worried" | "angry" | "surprised";
const MOODS: Record<string, Partial<Pose>> = {
  calm: {brow: 0, smile: 0.3},
  happy: {brow: 0.05, smile: 0.95},
  serious: {brow: 0.4, smile: 0.05},
  worried: {brow: -0.75, smile: 0},
  angry: {brow: 1, smile: 0},
  surprised: {brow: -1, smile: 0},
};

export type Actor = ActorSpec;

const TEAM = new Set(["host", "athlete", "basketball", "soccer", "racket"]); // 기본 옷 색이 테마 색인 외모

export function lookOf(a: Actor, accent: string): Look {
  const base = LOOKS[a.who ?? "host"] ?? LOOKS.host;
  const look: Look = TEAM.has(a.who ?? "") || !LOOKS[a.who ?? ""] ? {...base, jacket: accent, shirt: a.who === "basketball" || a.who === "soccer" || a.who === "racket" ? "#FFFFFF" : accent} : {...base};
  if (a.who === "basketball") look.pants = accent;
  if (a.who === "athlete_cap") look.cap = accent;
  if (a.number) look.number = a.number.slice(0, 2);
  if (a.colors?.cap) look.cap = a.colors.cap;
  if (a.colors?.jacket) {
    look.jacket = a.colors.jacket;
    if (a.who === "athlete") look.shirt = a.colors.jacket;
  }
  if (a.colors?.tie) look.tie = a.colors.tie;
  if (a.colors?.hair) look.hair = a.colors.hair;
  if (a.look) {
    const l = a.look as Partial<Look>;
    for (const k of Object.keys(l) as (keyof Look)[]) if (l[k] !== undefined && l[k] !== null) (look as Record<string, unknown>)[k] = l[k];
    if (a.look.jacket && a.who === "athlete") look.shirt = a.look.jacket;
    if (a.who === "athlete_cap") look.hairStyle = "cap"; // 머리 모양을 적어도 모자는 벗기지 않는다 (모자가 이 인물의 특징)
  }
  if (a.who === "athlete_cap" && !look.trim) look.trim = look.cap; // 띠 색은 모자 색을 따른다
  return look;
}

// 동작 결과: 자세 + 자리 이동(x, 높이 y) + 몸 돌리기(yaw), settle은 제자리 방향으로 돌아선 정도(걸어 들어올 때 0)
export type Acted = {pose: Pose; x: number; y: number; yaw: number; settle: number};
type Ctx = {lt: number; span: number; toward: 1 | -1; seed: number; sport?: RacketSport; mine?: number}; // sport·mine: 라켓 경기 종류와 내가 처음 공을 맞히는 때

export const WALK = 1.3; // walk_in: 걸어 들어오는 시간
export const GAVEL_HITS = [0.55, 0.95, 1.35]; // gavel: 의사봉이 받침에 닿는 때 (효과음도 같은 때)
export const KICK_AT = 0.75; // kick: 발이 공에 닿는 때
export const SWING_AT = 0.85; // swing: 방망이가 공을 맞히는 때
export const THROW_AT = 0.8; // throw: 공이 손을 떠나는 때
export const DRIBBLE_T = 0.5; // dribble: 공이 한 번 튀었다 손으로 돌아오는 시간
export const SHOOT_AT = 0.72; // shoot: 공이 손을 떠나는 때
export const SHOOT_FLIGHT = 0.85; // 손을 떠나 림에 닿기까지
export const BALL_R = 0.22; // 농구공 반지름 (캐릭터 키 약 3.3)
const SPORT_END = 1.9; // 스포츠 동작이 끝나고 정면으로 돌아서 말하기 시작하는 때

// 점프슛 높이 (발이 바닥에서 뜬 정도)
export function jumpY(lt: number) {
  const u = prog(lt, 0.42, 0.62);
  return u > 0 && u < 1 ? 0.5 * Math.sin(Math.PI * u) : 0;
}
const TURN = 0.35;

const arm = (p: Partial<Pose>, side: 1 | -1, a: [number, number]): Partial<Pose> => (side === 1 ? {...p, rArm: a} : {...p, lArm: a});

// 말하는 손짓: 두 손이 번갈아 앞으로
function gesture(lt: number, seed: number): Partial<Pose> {
  const a = Math.max(0, Math.sin(lt * 2.6 + seed));
  const b = Math.max(0, Math.sin(lt * 2.6 + seed + 2.2));
  return {lArm: [-0.55 - 0.4 * a, 0.16], rArm: [-0.6 - 0.45 * b, 0.2], head: [0.03 * Math.sin(lt * 5.2 + seed), 0.08 * Math.sin(lt * 0.9 + seed), 0]};
}

// 라켓 경기: 자세는 racket.ts가 정하고 여기서는 몸에 입힌다 (공이 맞는 자리와 같은 계산을 쓴다)
const racketAct = (doing: string) => ({lt, toward, sport = "tabletennis", mine = 0.42}: Ctx) => {
  const k = swingOf(doing, sport, lt, mine), joy = Math.max(0, k.joy), sad = Math.max(0, -k.joy);
  const pump = joy * (0.5 + 0.5 * Math.sin((lt - 1.6) * 9));
  const free: [number, number] = [lerp(-0.95, -2.75, joy) + 0.5 * pump, lerp(0.45, 0.5, joy)]; // 빈손: 균형을 잡다가, 이기면 주먹을 불끈
  const p: Partial<Pose> = {
    hip: k.hip * (1 - joy), racket: k.dir, head: [-0.1 - k.hip * 0.5 + 0.5 * sad, toward * 0.1, 0], look: [0.4 * toward, -0.2],
    lLeg: -0.24 - 0.3 * k.lunge * (toward === 1 ? 0 : 1), rLeg: 0.2 - 0.9 * k.lunge * (toward === 1 ? 1 : 0),
    brow: lerp(0.6, 0.1, joy) - 1.3 * sad, smile: 0.1 + 0.9 * joy, mouth: 0.5 * pump,
  };
  return {p: toward === 1 ? {...p, rArm: k.arm, lArm: free} : {...p, lArm: k.arm, rArm: free}, k: 1, y: k.y - 0.03 * (1 - joy), x: toward * 0.35 * k.lunge, yaw: faceOf(toward) * (1 - 0.3 * joy) + toward * k.turn * (1 - joy), settle: 0};
};

const ACTIONS: Record<string, (c: Ctx) => {p: Partial<Pose>; k?: number; talk?: boolean; x?: number; y?: number; yaw?: number; settle?: number}> = {
  talk: ({lt, seed}) => ({p: gesture(lt, seed), talk: true}),
  point: ({lt, seed, toward}) => {
    const k = easeOut(prog(lt, 0.35, 0.35));
    const g = gesture(lt, seed);
    const ga = toward === 1 ? g.rArm! : g.lArm!;
    const pt: [number, number] = [-1.3 + 0.05 * Math.sin(lt * 4), 0.9];
    return {p: arm({...g, head: [0.02, 0.3 * toward * k, 0], look: [0.8 * toward * k, 0]}, toward, [lerp(ga[0], pt[0], k), lerp(ga[1], pt[1], k)]), talk: true};
  },
  bow: ({lt, seed}) => {
    const b = Math.sin(Math.PI * prog(lt, 0.1, 1.2));
    const g = gesture(lt, seed);
    if (b > 0) return {p: {hip: 0.55 * b, head: [0.12 * b, 0, 0], lArm: [0.1 * b, 0.03], rArm: [0.1 * b, 0.03], brow: -0.3, smile: 0}, k: 1, talk: false};
    return {p: g, talk: lt > 1.3};
  },
  walk_in: ({lt, seed, toward}) => {
    if (lt < WALK) {
      const ph = lt * Math.PI * 2 * 0.95;
      return {p: walk(ph), x: lerp(-2.6 * toward, 0, easeOut(lt / WALK) * 0.4 + (lt / WALK) * 0.6), y: Math.abs(Math.sin(ph)) * 0.06, yaw: (toward * Math.PI) / 2, settle: 0};
    }
    const k = easeInOut(prog(lt, WALK, TURN));
    return {p: gesture(lt, seed), yaw: lerp((toward * Math.PI) / 2, 0, k), settle: k, talk: lt > WALK + TURN};
  },
  wave: ({lt, toward}) => ({p: arm({smile: 0.95, brow: 0.05, head: [0, 0.1 * toward, 0.06 * Math.sin(lt * 3)]}, toward, [-2.75, 0.45 + 0.35 * Math.sin(lt * 9)]), k: easeOut(prog(lt, 0.1, 0.3))}),
  cheer: ({lt}) => {
    const j = Math.abs(Math.sin(lt * 6));
    return {p: {lArm: [-3.0 + 0.15 * j, 0.5], rArm: [-3.0 + 0.15 * j, 0.5], smile: 1, brow: 0.1, mouth: 0.55, head: [-0.12, 0, 0]}, k: easeOut(prog(lt, 0.05, 0.25)), y: 0.14 * j};
  },
  clap: ({lt}) => ({p: {lArm: [-1.25, -0.54 + 0.14 * Math.sin(lt * 16)], rArm: [-1.25, -0.54 + 0.14 * Math.sin(lt * 16)], smile: 0.85}, k: easeOut(prog(lt, 0.05, 0.3))}),
  nod: ({lt}) => ({p: {head: [0.2 * Math.max(0, Math.sin(lt * 6)), 0, 0], smile: 0.5}}),
  listen: ({lt, seed}) => ({p: {head: [0.12 * Math.max(0, Math.sin(lt * 2.4 + seed)) ** 3, 0.05, 0.05], lArm: [-0.15, -0.1], rArm: [-0.15, -0.1]}}),
  shake_head: ({lt}) => ({p: {head: [0.05, 0.32 * Math.sin(lt * 8) * (1 - prog(lt, 1.8, 0.6)), 0], brow: 0.5, smile: 0}}),
  shrug: ({lt}) => ({p: {lArm: [-0.45, 0.62], rArm: [-0.45, 0.62], head: [0, 0, 0.18], brow: -0.6, smile: 0.1}, k: easeOut(prog(lt, 0.1, 0.35)), y: 0.04 * Math.sin(Math.PI * prog(lt, 0.1, 0.5))}),
  think: ({lt, toward}) => ({p: arm({head: [-0.12, 0.05 * toward, 0.1], look: [0.4, -1], brow: -0.25, smile: 0}, toward, [-2.1, -0.8]), k: easeOut(prog(lt, 0.1, 0.45))}),
  facepalm: ({lt, toward}) => ({p: arm({head: [0.28, 0, 0], brow: -0.6, smile: 0, blink: 1}, toward, [-2.4, -0.72]), k: easeOut(prog(lt, 0.1, 0.35))}),
  worry: ({lt}) => ({p: {lArm: [-2.85, -0.25], rArm: [-2.85, -0.25], head: [0.05, 0.12 * Math.sin(lt * 3), 0], brow: -0.9, smile: 0, mouth: 0.25}, k: easeOut(prog(lt, 0.1, 0.35))}),
  angry: ({lt, seed, toward}) => {
    const pound = Math.abs(Math.sin(lt * 5));
    return {p: arm({...gesture(lt, seed), hip: 0.08, brow: 1, smile: 0}, toward, [-0.85 + 0.45 * pound, 0.1]), talk: true};
  },
  surprised: ({lt}) => {
    const j = easeOut(prog(lt, 0.15, 0.2));
    return {p: {lArm: [-0.9, 0.7], rArm: [-0.9, 0.7], hip: -0.12, brow: -1, smile: 0, mouth: 0.85, head: [-0.1, 0, 0]}, k: j, y: 0.1 * Math.sin(Math.PI * prog(lt, 0.15, 0.35))};
  },
  sign: ({lt, toward}) => ({p: arm({head: [0.35, 0, 0], look: [0, 0.9], lArm: [-0.75, -0.05], rArm: [-0.75, -0.05], smile: 0.1}, toward, [-0.75 + 0.06 * Math.sin(lt * 14), -0.15 + 0.05 * Math.sin(lt * 9)])}),
  phone: ({lt, toward}) => ({p: arm({head: [0, 0, 0.12 * toward]}, toward, [-2.75, -0.27]), k: easeOut(prog(lt, 0.05, 0.35)), talk: true}),
  type: ({lt}) => ({p: {head: [0.22, 0, 0], look: [0, 0.9], lArm: [-0.85 + 0.05 * Math.sin(lt * 21), -0.12], rArm: [-0.85 + 0.05 * Math.sin(lt * 19 + 1), -0.12], smile: 0.2}}),
  hold_up: ({lt, toward}) => ({p: arm({smile: 0.85, brow: 0.1}, toward, [-2.2 + 0.05 * Math.sin(lt * 2), 0.25]), k: back(prog(lt, 0.15, 0.45), 1.6), talk: true}),
  gavel: ({lt, seed, toward}) => {
    // 의사봉 세 번(0.55·0.95·1.35초에 탕), 그다음 단호하게 말하기
    if (lt < GAVEL_HITS[2] + 0.15) {
      // 한 번 = 0.4초: (처음 빼고) 들어 올리기 → 잠깐 멈춤 → 내리치기
      const q = (lt - 0.15) / 0.4;
      let lift = 0;
      if (q < 0) lift = lt / 0.15;
      else if (q < 3) {
        const n = Math.floor(q);
        const l = q - n;
        const up = n === 0 ? 1 : 1 - (1 - Math.min(1, l / 0.45)) ** 2;
        lift = l < 0.75 ? up : 1 - ((l - 0.75) / 0.25) ** 2;
      }
      return {p: arm({head: [0.18, 0, 0], look: [0, 0.6], brow: 0.5, smile: 0}, toward, [-0.75 - 0.6 * clamp(lift), -0.05])};
    }
    const k = easeOut(prog(lt, GAVEL_HITS[2] + 0.15, 0.4));
    const g = gesture(lt, seed);
    const ga = toward === 1 ? g.rArm! : g.lArm!;
    return {p: arm({...g, brow: 0.4, smile: 0.05}, toward, [lerp(-0.75, ga[0], k), lerp(-0.05, ga[1], k)]), talk: true};
  },
  kick: ({lt, seed, toward}) => {
    // 옆으로 서서 공을 뒤로 뺐다가 힘껏 찬다 (몸을 옆으로 돌려 차는 다리가 보이게)
    if (lt < SPORT_END) {
      const leg =
        lt < 0.35 ? 0
        : lt < KICK_AT - 0.12 ? 0.85 * easeOut(prog(lt, 0.35, KICK_AT - 0.47))
        : lt < KICK_AT + 0.1 ? lerp(0.85, -1.45, easeOut(prog(lt, KICK_AT - 0.12, 0.22)))
        : lerp(-1.45, 0, easeInOut(prog(lt, KICK_AT + 0.1, 0.7)));
      const swing = clamp(-leg / 1.45);
      return {
        p: {rLeg: leg, lLeg: 0.12 * swing, hip: -0.12 * swing, lArm: [-1.1, 0.55], rArm: [0.55, 0.35], brow: 0.5, smile: 0.2, mouth: 0.3 * swing, head: [0.15, 0, 0]},
        k: easeOut(prog(lt, 0, 0.3)),
        yaw: toward * 1.2,
        y: 0.06 * Math.sin(Math.PI * prog(lt, KICK_AT - 0.05, 0.4)),
      };
    }
    const k = easeInOut(prog(lt, SPORT_END, TURN));
    return {p: gesture(lt, seed), yaw: lerp(toward * 1.2, 0, k), talk: lt > SPORT_END + TURN};
  },
  throw: ({lt, seed, toward}) => {
    // 투구: 다리 들기 → 팔을 뒤로 → 앞으로 뿌리기. 던지는 팔은 카메라 쪽 팔
    const side = -toward as 1 | -1;
    if (lt < SPORT_END) {
      const wind = easeInOut(prog(lt, 0.25, 0.4));
      const whip = easeIn(prog(lt, 0.62, THROW_AT - 0.62));
      const follow = easeOut(prog(lt, THROW_AT, 0.35));
      const a0 = lt < 0.62 ? lerp(-0.2, 2.5, wind) : lt < THROW_AT ? lerp(2.5, -1.5, whip) : lerp(-1.5, -0.5, follow);
      const a1 = lt < THROW_AT ? 0.35 : lerp(0.35, -0.35, follow);
      const knee = Math.sin(Math.PI * prog(lt, 0.25, 0.5));
      const lean = lt < THROW_AT ? 0.35 * whip : lerp(0.35, 0.45, follow) * (1 - prog(lt, 1.3, 0.5));
      const p: Partial<Pose> = {lLeg: -1.1 * knee * (side === 1 ? 1 : 0), rLeg: -1.1 * knee * (side === -1 ? 1 : 0), hip: lean, brow: 0.6, smile: 0.05, head: [-0.1, 0, 0]};
      const other: [number, number] = [-1.3 * wind * (1 - follow), 0.3];
      return {p: side === 1 ? {...p, rArm: [a0, a1], lArm: other} : {...p, lArm: [a0, a1], rArm: other}, k: easeOut(prog(lt, 0, 0.25)), yaw: toward * 1.15};
    }
    const k = easeInOut(prog(lt, SPORT_END, TURN));
    return {p: gesture(lt, seed), yaw: lerp(toward * 1.15, 0, k), talk: lt > SPORT_END + TURN};
  },
  swing: ({lt, toward}) => {
    // 타격: 방망이를 어깨에 메고 기다리다가 몸을 돌리며 수평으로 휘두른다
    const load = easeInOut(prog(lt, 0.3, 0.3));
    const sw = easeIn(prog(lt, 0.6, SWING_AT - 0.6));
    const fol = easeOut(prog(lt, SWING_AT, 0.45));
    const ret = easeInOut(prog(lt, SPORT_END, 0.5));
    const yaw = lt < 0.6 ? -toward * 0.35 * load : lt < SWING_AT ? lerp(-toward * 0.35, toward * 0.8, sw) : lerp(toward * 0.8, toward * 1.25, fol) * (1 - ret);
    const arms: [number, number] = lt < 0.6 ? [-1.75, -0.35] : lt < SWING_AT ? [lerp(-1.75, -1.4, sw), lerp(-0.35, -0.15, sw)] : [lerp(-1.4, -2.2, fol), lerp(-0.15, -0.45, fol)];
    const tool = lt < 0.6 ? 0 : lt < SWING_AT ? sw : 1 + fol * (1 - ret);
    const rest: [number, number] = [-1.2, -0.3];
    const arm2 = ret > 0 ? ([lerp(arms[0], rest[0], ret), lerp(arms[1], rest[1], ret)] as [number, number]) : arms;
    return {
      p: {lArm: arm2, rArm: arm2, tool: ret > 0 ? lerp(tool, 0, ret) : tool, lLeg: -0.3 * Math.sin(Math.PI * prog(lt, 0.3, 0.45)), hip: 0.1 * load * (1 - ret), brow: 0.7 * (1 - ret), smile: 0.1 + 0.6 * ret, head: [0.05, -toward * 0.35 * (1 - fol), 0]},
      k: easeOut(prog(lt, 0, 0.25)),
      yaw,
      talk: lt > SPORT_END + 0.4,
    };
  },
  dribble: ({lt, toward}) => {
    // 낮은 자세로 공을 튀기며 좌우로 흔든다 (튀기는 손은 카메라 쪽 앞손)
    const ph = (lt % DRIBBLE_T) / DRIBBLE_T;
    const push = Math.cos(2 * Math.PI * ph);
    const a0 = -0.62 - 0.22 * (1 - push) * 0.5;
    const sway = 0.12 * Math.sin(lt * 2.2);
    const p: Partial<Pose> = {hip: 0.24, lLeg: -0.28, rLeg: 0.22, head: [-0.18, 0.12 * toward, 0], brow: 0.55, smile: 0.15, look: [0.3 * toward, -0.3]};
    const guard: [number, number] = [-1.05, 0.55];
    return {p: toward === 1 ? {...p, rArm: [a0, 0.2], lArm: guard} : {...p, lArm: [a0, 0.2], rArm: guard}, k: easeOut(prog(lt, 0, 0.3)), x: sway, y: -0.05 - 0.04 * Math.abs(push), yaw: toward * 0.3};
  },
  shoot: ({lt, seed, toward}) => {
    // 점프슛: 공을 가슴에 모았다가 뛰어오르며 머리 위에서 던지고, 팔을 뻗은 채 착지
    const face = toward * 0.95;
    if (lt < SPORT_END + 0.3) {
      const gather = easeOut(prog(lt, 0, 0.35));
      const lift = easeInOut(prog(lt, 0.38, SHOOT_AT - 0.38));
      const after = easeOut(prog(lt, SHOOT_AT, 0.25));
      const down = easeInOut(prog(lt, 1.45, 0.5));
      const up0 = lerp(-1.25, -2.75, lift);
      const shootArm: [number, number] = lt < SHOOT_AT ? [up0, lerp(-0.18, 0.05, lift)] : [lerp(-2.75, -2.45, after) * (1 - down) + -0.3 * down, 0.05];
      const guide: [number, number] = lt < SHOOT_AT ? [up0 + 0.1, lerp(-0.2, 0.25, lift)] : [lerp(-2.6, -1.9, after) * (1 - down) + -0.3 * down, 0.3];
      const crouch = Math.sin(Math.PI * prog(lt, 0.2, 0.3));
      const p: Partial<Pose> = {hip: 0.2 * crouch, head: [-0.22 * lift * (1 - down), 0, 0], look: [0, -0.8 * lift * (1 - down)], brow: 0.6, smile: lt > 1.6 ? 0.9 : 0.1, lLeg: 0.1 * crouch, rLeg: 0.1 * crouch};
      return {p: toward === 1 ? {...p, rArm: shootArm, lArm: guide} : {...p, lArm: shootArm, rArm: guide}, k: gather, y: jumpY(lt) - 0.08 * crouch, yaw: face};
    }
    const k = easeInOut(prog(lt, SPORT_END + 0.3, TURN));
    return {p: {...gesture(lt, seed), smile: 0.9}, yaw: lerp(face, 0, k), talk: lt > SPORT_END + 0.3 + TURN};
  },
  rally: racketAct("rally"),
  smash: racketAct("smash"),
  miss: racketAct("miss"),
  handshake: ({lt, toward}) => ({p: arm({smile: 0.9}, toward, [-1.2 + 0.1 * Math.sin(lt * 10) * (lt > 0.6 ? 1 : 0), -0.3]), k: easeOut(prog(lt, 0.05, 0.5))}),
};

export const ACTION_NAMES = Object.keys(ACTIONS);

// 농구공이 바닥·그물에 닿는 때 (효과음): 장면 안 시간
export function bballHits(a: Actor, span: number, rimY = 3.25): {bounce: number[]; swish: number[]} {
  if (a.do === "dribble") {
    const out: number[] = [];
    for (let t = DRIBBLE_T * 0.5; t < span + 0.5; t += DRIBBLE_T) out.push(t);
    return {bounce: out, swish: []};
  }
  if (a.do === "shoot") {
    const at = SHOOT_AT + SHOOT_FLIGHT;
    const tFall = Math.sqrt((2 * (rimY + 0.05 - BALL_R)) / 9.0);
    const t2 = (2 * 9.0 * tFall * 0.55) / 9.0;
    return {bounce: [at + tFall, at + tFall + t2], swish: [at + 0.04]};
  }
  return {bounce: [], swish: []};
}

// 어떤 물건을 기본으로 드는지
export function defaultHold(a: Actor, sport?: RacketSport): Hold | undefined {
  if (sport && ["rally", "smash", "miss"].includes(a.do ?? "")) return kitOf(sport).hold;
  if (a.hold) return a.hold;
  if (a.do === "phone") return "phone";
  if (a.do === "hold_up") return "phone";
  if (a.do === "gavel") return "gavel";
  if (a.do === "swing") return "bat";
  if (a.do === "throw") return "baseball";
  if (a.who === "reporter") return "mic";
  return undefined;
}

// 물건을 드는 손: 투구는 카메라 쪽 팔
export function holdSideOf(a: Actor, toward: 1 | -1): 1 | -1 {
  return a.do === "throw" ? (-toward as 1 | -1) : toward;
}

// 차거나 던지거나 맞힌 공의 위치 (캐릭터 자리 기준, 공이 없으면 null)
export function ballOf(a: Actor, lt: number, toward: 1 | -1, hoopDx = 2.35, rimY = 3.25, hs = 1): {kind: "soccer" | "baseball" | "basketball"; pos: [number, number, number]; spin: number} | null {
  if (a.do === "dribble") {
    const ph = (lt % DRIBBLE_T) / DRIBBLE_T;
    const top = 1.02 * hs;
    const y = BALL_R + (top - BALL_R) * Math.abs(Math.cos(Math.PI * ph));
    const yaw = toward * 0.3;
    const lx = toward * 0.86 * hs, lz = 0.78 * hs;
    return {kind: "basketball", pos: [lx * Math.cos(yaw) + lz * Math.sin(yaw), y, -lx * Math.sin(yaw) + lz * Math.cos(yaw)], spin: lt * 9};
  }
  if (a.do === "shoot") {
    const face = toward * 0.95;
    const rot = (lx: number, ly: number, lz: number): [number, number, number] => [lx * Math.cos(face) + lz * Math.sin(face), ly, -lx * Math.sin(face) + lz * Math.cos(face)];
    if (lt < SHOOT_AT) {
      // 가슴 앞 → 머리 위로 들어 올림
      const lift = easeInOut(prog(lt, 0.38, SHOOT_AT - 0.38));
      const p = rot(0, lerp(1.95, 3.55, lift) * hs, lerp(0.62, 0.32, lift) * hs);
      return {kind: "basketball", pos: [p[0], p[1] + jumpY(lt), p[2]], spin: 0};
    }
    const r0 = rot(0, 3.55 * hs, 0.32 * hs);
    const y0 = r0[1] + jumpY(SHOOT_AT);
    const u = (lt - SHOOT_AT) / SHOOT_FLIGHT;
    if (u <= 1) {
      // 포물선: 림 가운데로 떨어진다
      const x = lerp(r0[0], toward * hoopDx, u);
      const z = lerp(r0[2], 0, u);
      const y = lerp(y0, rimY + 0.05, u) + 4 * 1.1 * u * (1 - u);
      return {kind: "basketball", pos: [x, y, z], spin: -u * 14 * toward};
    }
    // 그물을 지나 바닥으로 떨어져 튄다
    const w = lt - SHOOT_AT - SHOOT_FLIGHT;
    const g = 9.0;
    const drop = rimY + 0.05 - BALL_R;
    const tFall = Math.sqrt((2 * drop) / g);
    let y: number;
    if (w < tFall) y = rimY + 0.05 - 0.5 * g * w * w;
    else {
      const v1 = g * tFall * 0.55;
      const w2 = w - tFall;
      const t2 = (2 * v1) / g;
      if (w2 < t2) y = BALL_R + v1 * w2 - 0.5 * g * w2 * w2;
      else {
        const v2 = v1 * 0.5;
        const w3 = (w2 - t2) % ((2 * v2) / g);
        y = w2 - t2 < 1.2 ? BALL_R + v2 * w3 - 0.5 * g * w3 * w3 : BALL_R;
      }
    }
    if (w > 3.5) return null;
    return {kind: "basketball", pos: [toward * (hoopDx - 0.25 * Math.min(w, 1.2)), Math.max(BALL_R, y), 0.25 * Math.min(w, 1.2)], spin: -w * 10 * toward};
  }
  if (a.do === "kick") {
    const yaw = toward * 1.2;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    // 차는 오른발 앞
    const x0 = 0.25 * Math.cos(yaw) + 0.75 * fx, z0 = -0.25 * Math.sin(yaw) + 0.75 * fz;
    if (lt < KICK_AT) return {kind: "soccer", pos: [x0, 0.28, z0], spin: 0};
    const u = lt - KICK_AT;
    if (u > 1.2) return null;
    return {kind: "soccer", pos: [x0 + fx * 4.5 * u, 0.28 + 4.2 * u - 2.2 * u * u, z0 + fz * 4.5 * u], spin: u * 14};
  }
  if (a.do === "throw") {
    if (lt < THROW_AT) return null; // 손에 들고 있다
    const u = lt - THROW_AT;
    if (u > 0.8) return null;
    const yaw = toward * 1.15;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const sx = -toward * 0.6 * Math.cos(yaw), sz = toward * 0.6 * Math.sin(yaw);
    return {kind: "baseball", pos: [sx + fx * (1.1 + 5.5 * u), 2.05 - 0.6 * u, sz + fz * (1.1 + 5.5 * u)], spin: u * 30};
  }
  if (a.do === "swing") {
    const hit: [number, number, number] = [toward * 1.05, 1.75, 0.75];
    if (lt < SWING_AT - 0.45) return null;
    if (lt < SWING_AT) {
      const u = SWING_AT - lt;
      return {kind: "baseball", pos: [hit[0] + toward * 10 * u, hit[1] + 0.5 * u, hit[2] + 1.5 * u], spin: u * 25};
    }
    const u = lt - SWING_AT;
    if (u > 1.0) return null;
    return {kind: "baseball", pos: [hit[0] + toward * 6 * u, hit[1] + 7 * u - 3 * u * u, hit[2] - 2.5 * u], spin: u * 30};
  }
  return null;
}

export function act(a: Actor, c: Ctx, t: number): Acted {
  const fn = ACTIONS[a.do ?? "talk"] ?? ACTIONS.talk;
  const r = fn(c);
  let pose = blend(idle(t, c.seed), MOODS[a.mood ?? "calm"] ?? MOODS.calm, 1);
  pose = blend(pose, r.p, r.k ?? 1);
  if (r.talk) pose.mouth = Math.max(pose.mouth, talkMouth(t + c.seed) * (c.lt < c.span ? 1 : 0) * (pose.hip > 0.2 ? 0 : 1));
  return {pose, x: r.x ?? 0, y: r.y ?? 0, yaw: r.yaw ?? 0, settle: r.settle ?? 1};
}

