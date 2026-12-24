// tactic 장면: 위에서 비스듬히 내려다본 축구 전술판. 선수 말(등번호)이 놓이고 패스·크로스·슈팅 화살표가 차례로 그려지며
// 공이 그 길을 따라간다. 골이면 그물이 출렁인다. 공격은 늘 위쪽(먼 쪽) 골대로 한다.
// 자리와 길은 기획안이 보도의 설명을 옮긴 것이라, 화면에 "전술판 재연"이라고 늘 적는다 (Overlay.tsx).
import {useThree} from "@react-three/fiber";
import React, {useLayoutEffect, useMemo} from "react";
import * as THREE from "three";
import {back, clamp, easeInOut, easeOut, lerp, prog} from "../anim";
import {Theme} from "../theme";
import type {Scene, TacticAt, TacticMove, Visual} from "../types";
import {glowTexture, textTexture} from "./textures";

type P2 = [number, number]; // 경기장 자리: [왼쪽 0 ~ 오른쪽 100, 중앙선 0 ~ 골라인 100]

// 말로 적은 자리 → 좌표 (공격하는 쪽에서 본 왼쪽·오른쪽)
const ZONES: Record<string, P2> = {
  중앙선: [50, 4], 중앙: [50, 26], "왼쪽 중앙": [28, 28], "오른쪽 중앙": [72, 28],
  "왼쪽 측면": [9, 58], "오른쪽 측면": [91, 58], "왼쪽 깊은 측면": [10, 84], "오른쪽 깊은 측면": [90, 84],
  "왼쪽 코너": [2, 99], "오른쪽 코너": [98, 99],
  "박스 앞": [50, 60], "박스 왼쪽 앞": [30, 60], "박스 오른쪽 앞": [70, 60],
  "박스 왼쪽": [30, 80], "박스 오른쪽": [70, 80], "박스 안": [50, 77], "페널티 지점": [50, 79],
  "골문 앞": [50, 90], "왼쪽 골문 앞": [41, 90], "오른쪽 골문 앞": [59, 90], "골키퍼": [50, 97],
};
const flat = (x: string) => x.replace(/\s/g, "");
const zone = (name: string): P2 | null => {
  const k = Object.keys(ZONES).find((z) => flat(z) === flat(name));
  return k ? ZONES[k] : null;
};
const GOALS: Record<string, number> = {goal: 50, goal_left: 44.6, goal_right: 55.4, 골: 50, "골문 왼쪽": 44.6, "골문 오른쪽": 55.4};

// 경기장 절반: 가로 68m, 세로 52.5m → 1칸 = 10m
const PW = 6.8;
const PL = 5.25;
const X = (x: number) => (x / 100 - 0.5) * PW;
const Z = (y: number) => PL / 2 - (y / 100) * PL;
const GOAL_W = 1.3; // 잘 보이게 실제(0.73)보다 크게
const GOAL_H = 0.62;
const GOAL_D = 0.5;

export type Leg = {kind: TacticMove["do"]; at: number; dur: number; from: P2; to: P2; bend: number; lift: number; text?: string; who: string; n: number};
export type Plan = {legs: Leg[]; end: number; goal: boolean; hitX: number};

// 이름표 순서·시각·길을 한 번에 정한다 (그림과 효과음이 같은 시각을 쓴다)
export function tacticPlan(scene: Scene): Plan {
  const v = scene.visual;
  const moves = (v.moves ?? []).slice(0, 5);
  const span = Math.max(1.6, scene.speech_end - scene.start);
  const pos = new Map<string, P2>();
  (v.players ?? []).forEach((q) => {
    const at = Array.isArray(q.at) ? q.at : zone(q.at) ?? [50, 50];
    pos.set(q.id, [clamp(at[0], 0, 100), clamp(at[1], 0, 100)]);
  });
  const spot = (at: TacticAt, shot: boolean): P2 => {
    if (Array.isArray(at)) return [clamp(at[0], 0, 100), clamp(at[1], 0, 103)];
    if (at in GOALS) return [GOALS[at], 102.5];
    return pos.get(at) ?? zone(at) ?? (shot ? [50, 102.5] : [50, 80]);
  };
  // 같이 일어나는 움직임(with)은 앞 움직임과 한 묶음
  const groups: TacticMove[][] = [];
  moves.forEach((m) => (m.with && groups.length ? groups[groups.length - 1].push(m) : groups.push([m])));
  const t0 = 0.75;
  const slot = clamp((span - t0 - 0.35) / Math.max(1, groups.length), 0.55, 1.9);
  const legs: Leg[] = [];
  let n = 0;
  groups.forEach((g, k) => {
    const at = t0 + k * slot;
    const dur = Math.min(1.05, slot * 0.8);
    const before = new Map(pos);
    // 달리기·드리블로 옮겨 간 자리를 먼저 정하고, 패스는 그 자리로 보낸다
    g.filter((m) => m.do === "run" || m.do === "dribble").forEach((m) => pos.set(m.from, spot(m.to, false)));
    g.forEach((m) => {
      const moving = m.do === "run" || m.do === "dribble";
      const from = (moving ? before : pos).get(m.from) ?? zone(m.from) ?? [50, 50];
      const to = moving ? pos.get(m.from)! : spot(m.to, m.do === "shot" || m.do === "header");
      const side = to[0] >= from[0] ? 1 : -1;
      const bend = m.do === "cross" ? 0.16 * side : m.do === "run" ? -0.1 * side : m.do === "pass" || m.do === "through" ? 0.05 * side : 0;
      const lift = m.do === "cross" ? 0.95 : m.do === "header" ? 0.35 : m.do === "shot" ? 0.16 : 0.05;
      n += 1;
      const quick = m.do === "shot" || m.do === "header" ? 0.6 : 1;
      legs.push({kind: m.do, at, dur: dur * quick, from, to, bend, lift, text: m.text, who: m.from, n});
    });
  });
  const last = [...legs].reverse().find((l) => l.kind === "shot" || l.kind === "header");
  const isLast = !!last && last === legs.filter((l) => l.kind !== "run").slice(-1)[0];
  const end = last && isLast && last.to[1] >= 99 ? last.at + last.dur : 0;
  return {legs, end, goal: !!end && !!v.goal, hitX: last ? X(last.to[0]) : 0};
}

// 두 자리를 잇는 길 (살짝 휜 곡선)
function curve(l: Leg) {
  const a = new THREE.Vector3(X(l.from[0]), 0, Z(l.from[1]));
  const b = new THREE.Vector3(X(l.to[0]), 0, Z(l.to[1]));
  const d = b.clone().sub(a);
  const len = d.length();
  const side = new THREE.Vector3(d.z, 0, -d.x).normalize();
  // 말 위에서 시작하지 않고 가장자리에서 시작·끝
  const u = d.clone().normalize();
  const a1 = a.clone().addScaledVector(u, Math.min(0.26, len * 0.2));
  const b1 = b.clone().addScaledVector(u, l.to[1] >= 99 ? 0 : -Math.min(0.28, len * 0.2));
  const c = a1.clone().lerp(b1, 0.5).addScaledVector(side, -l.bend * len);
  return new THREE.QuadraticBezierCurve3(a1, c, b1);
}

// 잔디 위에 깔리는 띠 (진행률 p까지). dash면 점선, wave면 물결
function ribbon(cv: THREE.QuadraticBezierCurve3, p: number, width: number, dash: boolean, wave: boolean) {
  const N = 72;
  const pos: number[] = [];
  const idx: number[] = [];
  const len = cv.getLength();
  const at = (t: number) => {
    const q = cv.getPoint(t);
    const tg = cv.getTangent(t);
    const nx = -tg.z;
    const nz = tg.x;
    const w = wave ? Math.sin(t * len * 9) * 0.07 * Math.min(1, (1 - t) * 6) : 0;
    return {x: q.x + nx * w, z: q.z + nz * w, nx, nz};
  };
  const period = 0.26 / Math.max(0.3, len);
  let k = 0;
  for (let i = 0; i < N; i++) {
    const t0 = i / N;
    const t1 = (i + 1) / N;
    if (t0 >= p) break;
    if (dash && (t0 % period) / period > 0.58) continue;
    const a = at(t0);
    const b = at(Math.min(t1, p));
    const h = width / 2;
    pos.push(a.x - a.nx * h, 0, a.z - a.nz * h, a.x + a.nx * h, 0, a.z + a.nz * h, b.x - b.nx * h, 0, b.z - b.nz * h, b.x + b.nx * h, 0, b.z + b.nz * h);
    idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    k += 4;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

function headShape(cv: THREE.QuadraticBezierCurve3, p: number, size: number) {
  const q = cv.getPoint(p);
  const t = cv.getTangent(p);
  const g = new THREE.BufferGeometry();
  const tip = [q.x + t.x * size * 0.9, 0, q.z + t.z * size * 0.9];
  const l = [q.x - t.z * size * 0.62, 0, q.z + t.x * size * 0.62];
  const r = [q.x + t.z * size * 0.62, 0, q.z - t.x * size * 0.62];
  g.setAttribute("position", new THREE.Float32BufferAttribute([...tip, ...l, ...r], 3));
  g.setIndex([0, 1, 2]);
  return g;
}

function pitchTexture(dark: boolean) {
  const S = 220; // 1칸(10m) = 220px
  const c = document.createElement("canvas");
  c.width = Math.round(PW * S);
  c.height = Math.round(PL * S);
  const g = c.getContext("2d")!;
  const bands = 7;
  for (let i = 0; i < bands; i++) {
    g.fillStyle = dark ? (i % 2 ? "#15603A" : "#1A6F44") : i % 2 ? "#2F8A4C" : "#3A9A59";
    g.fillRect(0, (i * c.height) / bands, c.width, c.height / bands + 1);
  }
  g.strokeStyle = "rgba(255,255,255,0.92)";
  g.lineWidth = 7;
  const m = 6;
  const cx = c.width / 2;
  g.strokeRect(m, m, c.width - 2 * m, c.height - 2 * m);
  const box = (w: number, d: number) => g.strokeRect(cx - (w * S) / 20, m, (w * S) / 10, (d * S) / 10);
  box(40.3, 16.5);
  box(18.3, 5.5);
  g.fillStyle = "#fff";
  g.beginPath();
  g.arc(cx, m + 1.1 * S, 8, 0, Math.PI * 2);
  g.fill();
  g.beginPath(); // 페널티 아크
  const th = Math.asin(5.5 / 9.15);
  g.arc(cx, m + 1.1 * S, 0.915 * S, th, Math.PI - th);
  g.stroke();
  g.beginPath(); // 가운데 원
  g.arc(cx, c.height - m, 0.915 * S, Math.PI, Math.PI * 2);
  g.stroke();
  for (const [x, a] of [[m, 0], [c.width - m, Math.PI / 2]] as P2[]) {
    g.beginPath();
    g.arc(x, m, 0.12 * S, a, a + Math.PI / 2);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// 골대와 그물. 공이 닿으면(since ≥ 0) 맞은 곳이 뒤로 불룩했다가 출렁이며 돌아온다
const Goal: React.FC<{since: number; hitX: number; theme: Theme}> = ({since, hitX, theme}) => {
  const net = useMemo(() => {
    const nx = 18;
    const ny = 8;
    const push = since >= 0 ? Math.min(1, since / 0.07) * Math.exp(-since * 1.7) * Math.cos(since * 10) * 0.62 + 0.08 : 0;
    const P = (i: number, j: number): [number, number, number] => {
      const x = (i / nx - 0.5) * GOAL_W;
      const y = (j / ny) * GOAL_H;
      const g = Math.exp(-((x - clamp(hitX, -GOAL_W / 2, GOAL_W / 2)) ** 2) / 0.09 - (y - GOAL_H * 0.45) ** 2 / 0.07);
      const ripple = since >= 0 ? Math.sin(x * 11 - since * 16) * 0.06 * Math.exp(-since * 1.3) : 0;
      return [x, y, -GOAL_D * (1 - 0.35 * (j / ny)) - g * push - ripple];
    };
    const v: number[] = [];
    const seg = (a: number[], b: number[]) => v.push(...a, ...b);
    for (let i = 0; i <= nx; i++) for (let j = 0; j < ny; j++) seg(P(i, j), P(i, j + 1));
    for (let j = 0; j <= ny; j++) for (let i = 0; i < nx; i++) seg(P(i, j), P(i + 1, j));
    for (let i = 0; i <= nx; i++) seg(P(i, ny), [(i / nx - 0.5) * GOAL_W, GOAL_H, 0]); // 지붕
    for (const s of [0, nx]) for (let j = 0; j <= ny; j++) seg(P(s, j), [(s / nx - 0.5) * GOAL_W, (j / ny) * GOAL_H, 0]); // 옆
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    return g;
  }, [since, hitX]);
  const post = <meshStandardMaterial color="#FFFFFF" emissive="#FFFFFF" emissiveIntensity={theme.dark ? 0.45 : 0.1} roughness={0.35} />;
  return (
    <group position={[0, 0, Z(100)]}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[(s * GOAL_W) / 2, GOAL_H / 2, 0]} castShadow>
          <cylinderGeometry args={[0.03, 0.03, GOAL_H, 12]} />
          {post}
        </mesh>
      ))}
      <mesh position={[0, GOAL_H, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.03, 0.03, GOAL_W + 0.06, 12]} />
        {post}
      </mesh>
      <lineSegments geometry={net}>
        <lineBasicMaterial color={theme.dark ? "#FFFFFF" : "#6B7488"} transparent opacity={theme.dark ? 0.6 : 0.8} />
      </lineSegments>
    </group>
  );
};

function chipTexture(num: string, color: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = color;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(255,255,255,0.95)";
  g.lineWidth = 16;
  g.beginPath();
  g.arc(128, 128, 116, 0, Math.PI * 2);
  g.stroke();
  const t = textTexture([num], {w: 256, h: 256, size: num.length > 1 ? 132 : 150, weight: 900, color: "#ffffff"});
  g.drawImage(t.image as HTMLCanvasElement, 0, 6);
  const o = new THREE.CanvasTexture(c);
  o.colorSpace = THREE.SRGBColorSpace;
  o.anisotropy = 8;
  return o;
}

const Chip: React.FC<{at: THREE.Vector3; color: string; num: string; name?: string; grow: number; hot: number; theme: Theme; glow: THREE.Texture}> = ({at, color, num, name, grow, hot, theme, glow}) => {
  const face = useMemo(() => chipTexture(num, color), [num, color]);
  const tw = 70 + (name?.length ?? 0) * 78; // 글자 수에 맞춘 이름표 폭 (글자 크기는 늘 같다)
  const tag = useMemo(() => (name ? textTexture([name], {w: tw, h: 112, size: 80, weight: 900, color: "#fff", bg: "rgba(6,10,22,0.86)", radius: 34}) : null), [name, tw]);
  const r = 0.25;
  return (
    <group position={[at.x, (1 - grow) * 1.4, at.z]} scale={Math.max(0.0001, grow)}>
      {hot > 0.01 && (
        <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.25, 1.25]} />
          <meshBasicMaterial map={glow} color={theme.accent} transparent opacity={0.8 * hot} depthWrite={false} toneMapped={false} />
        </mesh>
      )}
      <mesh position={[0, 0.07, 0]} castShadow>
        <cylinderGeometry args={[r, r * 1.04, 0.14, 48]} />
        <meshPhysicalMaterial color={color} roughness={0.35} clearcoat={0.8} />
      </mesh>
      <mesh position={[0, 0.145, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[r * 0.97, 48]} />
        <meshBasicMaterial map={face} toneMapped={false} />
      </mesh>
      {tag && (
        <sprite position={[0, 0.1, r + 0.2]} scale={[(0.3 * tw) / 112, 0.3, 1]} renderOrder={12} center={new THREE.Vector2(0.5, 0.5)}>
          <spriteMaterial map={tag} transparent depthTest={false} depthWrite={false} toneMapped={false} />
        </sprite>
      )}
    </group>
  );
};

const LABEL: Record<string, string> = {pass: "패스", cross: "크로스", through: "침투 패스", dribble: "드리블", run: "침투", shot: "슈팅", header: "헤더"};

const MoveTag: React.FC<{l: Leg; at: THREE.Vector3; on: number; theme: Theme}> = ({l, at, on, theme}) => {
  const txt = l.text ?? LABEL[l.kind];
  const tw = 80 + txt.length * 80;
  const map = useMemo(() => textTexture([txt], {w: tw, h: 124, size: 84, weight: 900, color: theme.dark ? "#0A0D1A" : "#ffffff", bg: theme.accent, radius: 40}), [txt, theme, tw]);
  const h = l.kind === "shot" || l.kind === "header" ? 0.42 : 0.36;
  return (
    <sprite position={[at.x, l.to[1] >= 99 ? 0.75 : 0.4, at.z]} scale={[((h * tw) / 124) * on, h * on, 1]} renderOrder={20}>
      <spriteMaterial map={map} transparent opacity={clamp(on)} depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  );
};

export const teamColor = (v: Visual, k: 0 | 1, theme: Theme) => v.teams?.[k]?.color ?? (k === 0 ? "#2563EB" : theme.dark ? "#B4232F" : "#D1495B");

export const TacticStage: React.FC<{scene: Scene; theme: Theme; lt: number}> = ({scene, theme, lt}) => {
  const v = scene.visual;
  const {camera} = useThree();
  const plan = useMemo(() => tacticPlan(scene), [scene]);
  const curves = useMemo(() => plan.legs.map(curve), [plan]);
  const grass = useMemo(() => pitchTexture(theme.dark), [theme.dark]);
  const glow = useMemo(() => glowTexture("#ffffff"), []);
  const players = (v.players ?? []).slice(0, 8);
  const hasKeeper = players.some((q) => q.team === 1 && (Array.isArray(q.at) ? q.at[1] >= 93 : flat(q.at) === "골키퍼"));

  // 선수 자리: 처음 자리에서 달리기·드리블 길을 따라 옮겨 간다
  const place = (id: string, start: TacticAt) => {
    const at = Array.isArray(start) ? start : zone(start) ?? [50, 50];
    let q = new THREE.Vector3(X(clamp(at[0], 0, 100)), 0, Z(clamp(at[1], 0, 100)));
    plan.legs.forEach((l, k) => {
      if (l.who !== id || (l.kind !== "run" && l.kind !== "dribble") || lt < l.at) return;
      const to = new THREE.Vector3(X(l.to[0]), 0, Z(l.to[1]));
      const e = easeInOut(prog(lt, l.at, l.dur));
      const mid = curves[k].v1;
      const from = new THREE.Vector3(X(l.from[0]), 0, Z(l.from[1]));
      q = new THREE.QuadraticBezierCurve3(from, mid, to).getPoint(e);
    });
    return q;
  };

  // 공: 지금 진행 중인(또는 마지막으로 끝난) 공 움직임 위
  const ballLegs = plan.legs.map((l, k) => ({l, k})).filter(({l}) => l.kind !== "run");
  const first = ballLegs[0];
  let ball: THREE.Vector3 | null = null;
  let y = 0.1;
  if (first) {
    ball = new THREE.Vector3(X(first.l.from[0]), 0, Z(first.l.from[1])).add(new THREE.Vector3(0.2, 0, -0.2));
    for (const {l, k} of ballLegs) {
      if (lt < l.at) break;
      const p = prog(lt, l.at, l.dur);
      const e = l.kind === "shot" || l.kind === "header" ? p : easeOut(p * 0.9 + 0.1 * p);
      ball = curves[k].getPoint(e);
      if (l.kind === "dribble") ball = place(l.who, l.from as TacticAt).clone().add(new THREE.Vector3(0.16, 0, -0.24));
      y = 0.1 + Math.sin(Math.PI * clamp(e)) * l.lift + (l.to[1] >= 99 ? e * 0.12 : 0);
    }
  }
  const since = plan.end && lt >= plan.end ? lt - plan.end : -1;
  if (since >= 0 && ball) {
    // 골: 그물에 걸렸다가 떨어짐 / 아니면 골키퍼 앞에서 튕겨 나옴
    if (plan.goal) {
      ball.z = Z(100) - lerp(0.12, GOAL_D * 0.75, easeOut(since / 0.18));
      y = Math.max(0.1, 0.24 - since * 0.35);
    } else {
      ball.z = Z(100) + 0.25 + easeOut(since / 0.6) * 0.5;
      ball.x += easeOut(since / 0.6) * 0.7;
      y = 0.1 + Math.abs(Math.sin(Math.min(since, 0.9) * 6)) * 0.2 * Math.exp(-since * 2);
    }
  }

  // 카메라: 높이 떠서 시작해 살짝 내려오며, 슈팅 때 골대 쪽으로 다가간다
  const intro = easeOut(prog(lt, 0, 1.3));
  const push = plan.end ? easeInOut(prog(lt, plan.end - 0.55, 0.9)) : 0;
  useLayoutEffect(() => {
    const elev = lerp(1.32, 1.02, intro) - push * 0.4;
    const dist = lerp(25.5, 21.6, intro) - push * 8.2;
    const look = new THREE.Vector3(Math.sin(lt * 0.4) * 0.05 + plan.hitX * push * 0.4, -0.05, lerp(0.5, -0.95, push));
    const az = Math.sin(lt * 0.35 - 0.5) * 0.09;
    camera.position.set(look.x + Math.sin(az) * Math.cos(elev) * dist, Math.sin(elev) * dist, look.z + Math.cos(az) * Math.cos(elev) * dist);
    camera.lookAt(look);
  }, [camera, lt, intro, push, plan.hitX]);

  const flash = since >= 0 && plan.goal ? Math.exp(-since * 2.2) : 0;
  return (
    <group>
      {/* 판: 잔디와 두께가 있는 받침 */}
      <mesh position={[0, -0.16, 0]} receiveShadow castShadow>
        <boxGeometry args={[PW + 0.34, 0.3, PL + 0.34 + GOAL_D]} />
        <meshPhysicalMaterial color={theme.dark ? "#10182E" : "#E9E4F4"} roughness={0.4} metalness={theme.dark ? 0.4 : 0} clearcoat={0.6} />
      </mesh>
      <mesh position={[0, -0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[PW, PL]} />
        <meshStandardMaterial map={grass} roughness={0.9} />
      </mesh>
      <Goal since={since >= 0 && plan.goal ? since : -1} hitX={plan.hitX} theme={theme} />
      {flash > 0.02 && (
        <sprite position={[plan.hitX, 0.35, Z(100) - 0.1]} scale={[3.4 * (1.2 - flash * 0.4), 2.2, 1]}>
          <spriteMaterial map={glow} color={theme.accent} transparent opacity={flash * 0.9} depthWrite={false} blending={theme.dark ? THREE.AdditiveBlending : THREE.NormalBlending} toneMapped={false} />
        </sprite>
      )}
      {/* 화살표: 달리기는 점선, 드리블은 물결, 슈팅은 굵은 강조색 */}
      {plan.legs.map((l, k) => {
        const p = easeOut(prog(lt, l.at, l.dur));
        if (p <= 0.01) return null;
        const strong = l.kind === "shot" || l.kind === "header";
        const col = strong ? theme.accent : l.kind === "run" ? "#CFE8FF" : "#FFFFFF";
        const w = strong ? 0.13 : 0.085;
        const reach = l.to[1] >= 99 ? 0.96 : 1;
        const old = plan.legs.some((o) => o.at > l.at + 0.01 && lt > o.at) ? 0.55 : 1; // 지난 화살표는 옅게
        return (
          <group key={k} position={[0, 0.022 + k * 0.003, 0]}>
            <mesh geometry={ribbon(curves[k], p * reach, w, l.kind === "run", l.kind === "dribble")}>
              <meshBasicMaterial color={col} transparent opacity={0.95 * old} side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
            <mesh geometry={headShape(curves[k], Math.max(0.02, p * reach), strong ? 0.24 : 0.18)}>
              <meshBasicMaterial color={col} transparent opacity={0.98 * old} side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
          </group>
        );
      })}
      {!hasKeeper && <Chip at={new THREE.Vector3(since >= 0 ? lerp(0, plan.hitX * (plan.goal ? -0.6 : 0.9), easeOut(since / 0.25)) : 0, 0, Z(96.5))} color={teamColor(v, 1, theme)} num="GK" grow={back(prog(lt, 0.15, 0.4), 1.6)} hot={0} theme={theme} glow={glow} />}
      {players.map((q, i) => {
        const at = place(q.id, q.at);
        const busy = plan.legs.some((l) => l.who === q.id && lt >= l.at - 0.15 && lt <= l.at + l.dur + 0.25) ? 1 : 0;
        return <Chip key={q.id} at={at} color={teamColor(v, q.team ?? 0, theme)} num={(q.number ?? "").slice(0, 2)} name={q.name} grow={back(prog(lt, 0.2 + i * 0.09, 0.4), 1.6)} hot={busy} theme={theme} glow={glow} />;
      })}
      {ball && (
        <group position={[ball.x, y, ball.z]} scale={easeOut(prog(lt, 0.45, 0.3))}>
          <mesh castShadow rotation={[lt * 9, lt * 4, 0]}>
            <icosahedronGeometry args={[0.115, 3]} />
            <meshStandardMaterial color="#FFFFFF" emissive="#FFFFFF" emissiveIntensity={0.35} roughness={0.35} />
          </mesh>
          <mesh rotation={[lt * 9, lt * 4, 0]}>
            <icosahedronGeometry args={[0.118, 0]} />
            <meshBasicMaterial color="#1B2233" wireframe toneMapped={false} />
          </mesh>
        </group>
      )}
      {plan.legs.map((l, k) => {
        const on = back(prog(lt, l.at + l.dur * 0.25, 0.3), 1.8) * (1 - easeOut(prog(lt, l.at + l.dur + 0.9, 0.3)));
        const company = !l.text && l.kind === "run" && plan.legs.some((o, j) => j !== k && o.at === l.at); // 패스와 함께 뛰는 움직임은 점선만
        if (on <= 0.01 || company) return null;
        // 슛 꼬리표는 골대 옆에 세워 공과 그물을 가리지 않는다
        const at = l.to[1] >= 99 ? new THREE.Vector3((plan.hitX > 0 ? 1 : -1) * 1.56, 0, Z(100) - 0.12) : curves[k].getPoint(0.5);
        return <MoveTag key={k} l={l} at={at} on={on} theme={theme} />;
      })}
    </group>
  );
};
