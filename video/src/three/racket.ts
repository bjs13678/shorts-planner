// 라켓 경기(탁구·테니스·배드민턴) 재연의 계산: 자세, 라켓이 공에 닿는 자리, 공이 오가는 길, 소리 나는 때.
// 공 길은 라켓 한가운데가 실제로 있는 자리에서 시작하고 끝난다 → 그림·공·소리가 늘 맞는다.
import * as THREE from "three";
import {clamp, easeInOut, easeOut, lerp, prog} from "../anim";

export type RacketSport = "tabletennis" | "tennis" | "badminton";
export type RacketHold = "paddle" | "racket" | "shuttle_racket";
type P3 = [number, number, number];
type Key = {arm: [number, number]; dir: P3; turn: number; hip: number}; // 팔, 라켓이 뻗은 쪽(몸 기준), 몸통 돌리기, 숙임
type Kit = {hold: RacketHold; reach: number; leg: number; r: number; top: number; net: number; half: number; keys: [Key, Key, Key, Key]; arc: [number, number]};

// keys: 준비 → 뒤로 뺌 → 맞힘 → 휘두른 끝
const KITS: Record<RacketSport, Kit> = {
  tabletennis: {hold: "paddle", reach: 0.44, leg: 0.5, r: 0.12, top: 1.22, net: 0.3, half: 1.95, arc: [0.22, 0.3], keys: [
    {arm: [-1.0, 0.1], dir: [0.35, 0.75, 0.3], turn: 0, hip: 0.24}, {arm: [-0.5, 0.5], dir: [0.8, 0.35, -0.1], turn: -0.4, hip: 0.26},
    {arm: [-1.12, 0.3], dir: [0.55, 0.6, 0.25], turn: 0.08, hip: 0.22}, {arm: [-1.75, -0.2], dir: [-0.1, 0.9, 0.3], turn: 0.38, hip: 0.16}]},
  tennis: {hold: "racket", reach: 0.98, leg: 0.8, r: 0.15, top: 0, net: 1.0, half: 3.2, arc: [0.75, 0.45], keys: [
    {arm: [-1.0, 0.05], dir: [-0.2, 0.85, 0.5], turn: 0, hip: 0.16}, {arm: [-0.35, 0.85], dir: [0.75, 0.5, -0.5], turn: -0.6, hip: 0.14},
    {arm: [-1.0, 0.45], dir: [0.85, 0.2, 0.45], turn: 0.05, hip: 0.14}, {arm: [-2.1, -0.35], dir: [-0.7, 0.65, -0.3], turn: 0.5, hip: 0.06}]},
  badminton: {hold: "shuttle_racket", reach: 1.0, leg: 0.85, r: 0.15, top: 0, net: 1.9, half: 3.1, arc: [1.1, 0], keys: [
    {arm: [-1.35, 0.1], dir: [-0.1, 0.9, 0.4], turn: 0, hip: 0.12}, {arm: [-2.5, 0.6], dir: [0.35, 0.7, -0.75], turn: -0.5, hip: -0.06},
    {arm: [-2.7, 0.15], dir: [0.1, 0.95, 0.3], turn: 0.1, hip: 0.04}, {arm: [-1.0, -0.25], dir: [-0.35, -0.25, 0.9], turn: 0.45, hip: 0.22}]},
};
// 강한 스매시: 머리 위에서 내리꽂는다 (세 종목 모두 같은 몸짓, 라켓만 다르다)
const SMASH: [Key, Key, Key, Key] = [
  {arm: [-1.1, 0.1], dir: [0.1, 0.85, 0.4], turn: 0, hip: 0.18}, {arm: [-2.6, 0.55], dir: [0.3, 0.7, -0.7], turn: -0.55, hip: -0.12},
  {arm: [-2.5, 0.12], dir: [0.1, 0.85, 0.5], turn: 0.12, hip: 0.08}, {arm: [-0.55, -0.2], dir: [-0.3, -0.5, 0.8], turn: 0.55, hip: 0.34}];

export const RACKET_DO = ["rally", "smash", "miss"];
export const FIRST_HIT = 0.42; // rally: 첫 공을 맞히는 때
export const SMASH_AT = 0.9; // smash: 내리꽂는 때
const SMASH_LEG = [0.17, 0.34]; // 맞고 바닥까지, 튀어 나가기까지
const ANGLE = 0.42; // 무대를 비스듬히 돌려 네트와 탁구대가 보이게

type Who = {do?: string};
type Vis = Who & {sport?: string; with?: Who};
export const isRacket = (v: Vis) => RACKET_DO.includes(v.do ?? "") || RACKET_DO.includes(v.with?.do ?? "");
export const sportOf = (v: Vis): RacketSport => (v.sport && v.sport in KITS ? (v.sport as RacketSport) : "tabletennis");
export const kitOf = (s: RacketSport) => KITS[s];
// 둘이면 네트가 가운데, 혼자면 네트와 상대 쪽은 오른쪽으로 빠져나간다
export const racketLay = (v: Vis) => {
  const s = sportOf(v), far = s === "tabletennis" ? 2.45 : 2.85;
  return v.with ? {x: -far, x2: far, net: 0, s: s === "tabletennis" ? 0.5 : 0.45, y: -1.82, turn: ANGLE} : {x: -1.45, x2: 1e9, net: s === "tabletennis" ? 1.3 : 1.5, s: s === "tabletennis" ? 0.6 : 0.56, y: -1.82, turn: ANGLE};
};
export const faceOf = (toward: 1 | -1) => (toward === 1 ? 0.62 : -1.02); // 돌린 무대 위에서 둘 다 얼굴이 보이는 방향

const mixKey = (a: Key, b: Key, k: number): Key & {n?: number} => ({arm: [lerp(a.arm[0], b.arm[0], k), lerp(a.arm[1], b.arm[1], k)], dir: [0, 1, 2].map((i) => lerp(a.dir[i], b.dir[i], k)) as P3, turn: lerp(a.turn, b.turn, k), hip: lerp(a.hip, b.hip, k)});
// 맞히기 전후의 시간(초, 맞힘 = 0) → 자세. rest는 준비 자세로 돌아온 뒤
function swingKey(keys: Kit["keys"], d: number, leg: number): Key {
  const back = -Math.min(0.5, leg * 0.62), pull = Math.min(0.26, leg * 0.36), hit = -Math.min(0.15, leg * 0.24), end = 0.16, home = Math.min(0.62, leg * 0.95);
  if (d < hit) return mixKey(keys[0], keys[1], easeInOut(prog(d, back, pull)));
  if (d < 0) return mixKey(keys[1], keys[2], ((d - hit) / -hit) ** 1.6);
  if (d < end) return mixKey(keys[2], keys[3], easeOut(d / end));
  return mixKey(keys[3], keys[0], easeInOut(prog(d, end, home - end)));
}
export type Swing = Key & {y: number; lunge: number; joy: number};

// 이 순간의 자세. mine = 내가 공을 맞히는 첫 때(초)
export function swingOf(doing: string, sport: RacketSport, lt: number, mine: number): Swing {
  const kit = KITS[sport];
  if (doing === "smash") {
    const k = swingKey(SMASH, lt - SMASH_AT, 0.95);
    const u = prog(lt, SMASH_AT - 0.3, 0.6);
    return {...k, y: 0.42 * Math.sin(Math.PI * u) - 0.1 * Math.sin(Math.PI * prog(lt, SMASH_AT - 0.55, 0.28)), lunge: 0, joy: easeOut(prog(lt, SMASH_AT + 0.75, 0.3))};
  }
  if (doing === "miss") {
    // 몸을 던져 뻗어 보지만 늦는다 → 고개를 떨군다
    const late = easeOut(prog(lt, SMASH_AT + 0.08, 0.22)), sad = easeInOut(prog(lt, SMASH_AT + 0.9, 0.5));
    const k = mixKey(mixKey(kit.keys[0], {arm: [-1.3, 0.75], dir: [0.8, 0.1, 0.5], turn: 0.1, hip: 0.42}, late), {arm: [-0.1, 0.12], dir: [0.15, -0.6, 0.75], turn: 0.1, hip: 0.18}, sad);
    return {...k, y: 0, lunge: late * (1 - sad), joy: -sad};
  }
  const every = kit.leg * 2, n = Math.max(0, Math.round((lt - mine) / every));
  return {...swingKey(kit.keys, lt - mine - n * every, kit.leg), y: 0.05 * Math.abs(Math.sin((Math.PI * (lt - mine)) / kit.leg)), lunge: 0, joy: 0};
}

// 라켓 한가운데의 자리 (선수 발밑 기준, 무대 좌표)
export function sweetSpot(k: Swing, sport: RacketSport, toward: 1 | -1, hs = 1): P3 {
  const [a0, a1] = k.arm, yaw = faceOf(toward) + toward * k.turn, d = new THREE.Vector3(toward * k.dir[0], k.dir[1], k.dir[2]).normalize().multiplyScalar(KITS[sport].reach);
  const v = new THREE.Vector3(0, -1.02, 0).applyEuler(new THREE.Euler(a0, 0, toward * a1)).add(new THREE.Vector3(toward * 0.72, 1.0, 0)).add(d);
  v.applyAxisAngle(new THREE.Vector3(1, 0, 0), k.hip).add(new THREE.Vector3(0, 1.1, 0)).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiplyScalar(hs);
  return [v.x, v.y + k.y, v.z];
}
// 라켓의 방향: 손잡이 → 머리가 dir, 면은 몸 앞쪽을 본다
export function racketQuat(dir: P3, side: number) {
  const y = new THREE.Vector3(side * dir[0], dir[1], dir[2]).normalize();
  const z = new THREE.Vector3(0, 0, 1).addScaledVector(y, -y.z);
  if (z.lengthSq() < 0.02) z.set(0, 1, 0).addScaledVector(y, -y.y);
  z.normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
}

const arc = (a: P3, b: P3, u: number, h: number): P3 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u) + 4 * h * u * (1 - u), lerp(a[2], b[2], u)];
// 한 번 오가기: 배드민턴은 높이 떠서, 탁구·테니스는 상대 쪽에 한 번 튀어서
function trip(from: P3, to: P3, sport: RacketSport, net: number, u: number): P3 {
  const k = KITS[sport];
  if (sport === "badminton") return arc(from, to, 1 - (1 - u) ** 1.35, k.arc[0]);
  const side = Math.sign(to[0] - net), cut = sport === "tabletennis" ? 0.6 : 0.68;
  const spot: P3 = [net + side * Math.min(Math.abs(to[0] - net) * 0.72, k.half * 0.62), k.top + k.r, lerp(from[2], to[2], 0.6)];
  return u < cut ? arc(from, spot, u / cut, k.arc[0]) : arc(spot, to, (u - cut) / (1 - cut), k.arc[1]);
}

export type Point = {x: number; hs: number}; // 선수 자리와 키
// 공의 자리 (무대 좌표, 화면에 없으면 null). a = 왼쪽 선수, b = 오른쪽 선수(없으면 네트 건너 거울 자리)
export function racketBall(v: Vis, lt: number, a: Point, b?: Point): P3 | null {
  const sport = sportOf(v), {net} = racketLay(v), kit = KITS[sport], smash = v.do === "smash";
  const spot = (p: Point, toward: 1 | -1, doing: string, at: number): P3 => { const q = sweetSpot(swingOf(doing, sport, at, at), sport, toward, p.hs); return [p.x + q[0], q[1], q[2]]; };
  const A = spot(a, 1, smash ? "smash" : "rally", smash ? SMASH_AT : FIRST_HIT);
  const other = spot(a, 1, "rally", FIRST_HIT);
  const B: P3 = b ? spot(b, -1, "rally", FIRST_HIT) : [2 * net - other[0], other[1], other[2]];
  if (smash) {
    if (lt < SMASH_AT) { const u = 1 - (SMASH_AT - lt) / 1.15; return u < 0 ? null : arc(B, A, u, 1.0); }
    const d = lt - SMASH_AT, hit: P3 = [net + Math.min(kit.half * 0.62, Math.abs(B[0] - net) * 0.8), kit.top + kit.r, B[2] * 0.6];
    if (d < SMASH_LEG[0]) return arc(A, hit, d / SMASH_LEG[0], 0);
    const u = (d - SMASH_LEG[0]) / SMASH_LEG[1];
    if (sport === "badminton") return hit; // 셔틀콕은 튀지 않고 떨어져 있다
    return u > 2.4 ? null : [hit[0] + 2.6 * u, hit[1] + 1.5 * u - 0.55 * u * u, hit[2] - 0.5 * u];
  }
  const s = (lt - FIRST_HIT) / kit.leg, n = Math.floor(s);
  return n % 2 === 0 ? trip(A, B, sport, net, s - n) : trip(B, A, sport, net, s - n);
}

// 소리 나는 때: 라켓에 맞는 순간과 탁구대·바닥에 튀는 순간 (혼자일 때 화면 밖 상대의 소리는 작게)
export function racketHits(v: Vis, span: number): {hit: {t: number; far: boolean}[]; bounce: number[]} {
  const sport = sportOf(v), {leg} = KITS[sport];
  if (v.do === "smash") return {hit: [{t: SMASH_AT, far: false}], bounce: sport === "badminton" ? [] : [SMASH_AT + SMASH_LEG[0]]};
  const hit: {t: number; far: boolean}[] = [], bounce: number[] = [], cut = sport === "tabletennis" ? 0.6 : 0.68;
  for (let n = -1; FIRST_HIT + n * leg < span; n++) {
    const t = FIRST_HIT + n * leg;
    if (t > 0) hit.push({t, far: n % 2 !== 0 && !v.with});
    if (sport !== "badminton" && t + cut * leg > 0 && t + cut * leg < span) bounce.push(t + cut * leg);
  }
  return {hit, bounce};
}

// 선수 발밑이 화면 어디인지 (이름표 자리): 무대를 돌린 만큼 가까운 선수는 아래·바깥으로 간다
export function racketSpot(v: Vis, x: number): {left: number; drop: number} {
  const l = racketLay(v), xw = x * Math.cos(l.turn) * l.s, zw = -x * Math.sin(l.turn) * l.s, yw = 1.25 + l.y;
  const p = (y: number, z: number) => { const d = (10 - z) * 0.9917 + (1.6 - y) * 0.1289; return {x: (3044 * xw) / d, y: (3044 * ((1.6 - y) * 0.9917 - (10 - z) * 0.1289)) / d}; };
  const q = p(yw, zw), o = p(yw, 0);
  return {left: 540 + q.x, drop: clamp(q.y - o.y, -60, 90)};
}
