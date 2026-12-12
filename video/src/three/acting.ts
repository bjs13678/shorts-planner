// 블록 캐릭터의 외모(직업별)와 동작 묶음. 동작은 장면 안 시간(lt)으로 자세를 만든다.
import {back, clamp, easeInOut, easeOut, lerp, prog} from "../anim";
import type {ActorSpec} from "../types";
import {blend, Hold, idle, Look, Pose, talkMouth, walk} from "./Blocky";

const SKIN = "#F1C9A5";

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

export function lookOf(a: Actor, accent: string): Look {
  const base = LOOKS[a.who ?? "host"] ?? LOOKS.host;
  const look = a.who === "host" || !LOOKS[a.who ?? ""] ? {...base, jacket: accent, shirt: accent} : {...base};
  if (a.colors?.jacket) look.jacket = a.colors.jacket;
  if (a.colors?.tie) look.tie = a.colors.tie;
  if (a.colors?.hair) look.hair = a.colors.hair;
  return look;
}

// 동작 결과: 자세 + 자리 이동(x, 높이 y) + 몸 돌리기(yaw), settle은 제자리 방향으로 돌아선 정도(걸어 들어올 때 0)
export type Acted = {pose: Pose; x: number; y: number; yaw: number; settle: number};
type Ctx = {lt: number; span: number; toward: 1 | -1; seed: number};

export const WALK = 1.3; // walk_in: 걸어 들어오는 시간
export const GAVEL_HITS = [0.55, 0.95, 1.35]; // gavel: 의사봉이 받침에 닿는 때 (효과음도 같은 때)
const TURN = 0.35;

const arm = (p: Partial<Pose>, side: 1 | -1, a: [number, number]): Partial<Pose> => (side === 1 ? {...p, rArm: a} : {...p, lArm: a});

// 말하는 손짓: 두 손이 번갈아 앞으로
function gesture(lt: number, seed: number): Partial<Pose> {
  const a = Math.max(0, Math.sin(lt * 2.6 + seed));
  const b = Math.max(0, Math.sin(lt * 2.6 + seed + 2.2));
  return {lArm: [-0.55 - 0.4 * a, 0.16], rArm: [-0.6 - 0.45 * b, 0.2], head: [0.03 * Math.sin(lt * 5.2 + seed), 0.08 * Math.sin(lt * 0.9 + seed), 0]};
}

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
  handshake: ({lt, toward}) => ({p: arm({smile: 0.9}, toward, [-1.2 + 0.1 * Math.sin(lt * 10) * (lt > 0.6 ? 1 : 0), -0.3]), k: easeOut(prog(lt, 0.05, 0.5))}),
};

export const ACTION_NAMES = Object.keys(ACTIONS);

// 어떤 물건을 기본으로 드는지
export function defaultHold(a: Actor): Hold | undefined {
  if (a.hold) return a.hold;
  if (a.do === "phone") return "phone";
  if (a.do === "hold_up") return "phone";
  if (a.do === "gavel") return "gavel";
  if (a.who === "reporter") return "mic";
  return undefined;
}

export function act(a: Actor, c: Ctx, t: number): Acted {
  const fn = ACTIONS[a.do ?? "talk"] ?? ACTIONS.talk;
  const r = fn(c);
  let pose = blend(idle(t, c.seed), MOODS[a.mood ?? "calm"] ?? MOODS.calm, 1);
  pose = blend(pose, r.p, r.k ?? 1);
  if (r.talk) pose.mouth = Math.max(pose.mouth, talkMouth(t + c.seed) * (c.lt < c.span ? 1 : 0) * (pose.hip > 0.2 ? 0 : 1));
  return {pose, x: r.x ?? 0, y: r.y ?? 0, yaw: r.yaw ?? 0, settle: r.settle ?? 1};
}

