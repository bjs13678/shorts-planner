// flow 장면: 원인 → 결과를 단계 카드와 빛나는 관으로 잇는다 (왜 올랐나·그래서 무엇이 바뀌나)
import React, {useMemo} from "react";
import * as THREE from "three";
import {back, clamp, easeOut, prog} from "../anim";
import {FONT} from "../fonts";
import {Theme} from "../theme";
import type {Scene, Step} from "../types";
import {Glow, useRoundedBox} from "./props";
import {glowTexture} from "./textures";

export function flowReveal(scene: Scene, n: number) {
  const span = scene.speech_end - scene.start;
  return Array.from({length: n}, (_, i) => 0.25 + (i * span * 0.8) / Math.max(1, n));
}

export function flowLayout(n: number) {
  const step = n >= 4 ? 0.78 : n === 3 ? 1.05 : 1.2;
  const h = n >= 4 ? 0.6 : 0.72;
  return Array.from({length: n}, (_, i) => ({x: (i % 2 === 0 ? -1 : 1) * 0.42, y: ((n - 1) / 2 - i) * step, h}));
}

const stepText = (s: Step) => (typeof s === "string" ? {text: s, sub: ""} : {text: s.text, sub: s.sub ?? ""});

function faceTexture(i: number, text: string, sub: string, o: {w: number; h: number; accent: string; bg: string; color: string; last: boolean; dark: boolean}) {
  const c = document.createElement("canvas");
  c.width = o.w;
  c.height = o.h;
  const g = c.getContext("2d")!;
  const r = o.h * 0.24;
  g.fillStyle = o.last ? o.accent : o.bg;
  g.beginPath();
  g.roundRect(0, 0, o.w, o.h, r);
  g.fill();
  // 왼쪽 단계 표시: 원인(1) → … → 결과
  const cx = o.h * 0.52;
  g.fillStyle = o.last ? (o.dark ? "#0B0D18" : "#FFFFFF") : o.accent;
  g.beginPath();
  g.arc(cx, o.h / 2, o.h * 0.3, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = o.last ? o.accent : o.dark ? "#0B0D18" : "#FFFFFF";
  g.font = `900 ${Math.round(o.h * 0.34)}px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(i + 1), cx, o.h / 2 + 2);
  const tx = o.h * 0.98;
  const maxW = o.w - tx - o.h * 0.25;
  const fg = o.last ? (o.dark ? "#0B0D18" : "#FFFFFF") : o.color;
  g.textAlign = "left";
  let size = Math.round(o.h * (sub ? 0.36 : 0.42));
  g.font = `900 ${size}px ${FONT}`;
  while (size > 16 && g.measureText(text).width > maxW) {
    size -= 2;
    g.font = `900 ${size}px ${FONT}`;
  }
  g.fillStyle = fg;
  g.fillText(text, tx, sub ? o.h * 0.38 : o.h / 2 + 2);
  if (sub) {
    let s2 = Math.round(o.h * 0.22);
    g.font = `700 ${s2}px ${FONT}`;
    while (s2 > 12 && g.measureText(sub).width > maxW) {
      s2 -= 2;
      g.font = `700 ${s2}px ${FONT}`;
    }
    g.globalAlpha = 0.78;
    g.fillText(sub, tx, o.h * 0.7);
    g.globalAlpha = 1;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const FlowCard: React.FC<{i: number; step: Step; theme: Theme; w: number; h: number; last: boolean}> = ({i, step, theme, w, h, last}) => {
  const body = useRoundedBox(w, h, 0.16, 0.12);
  const {text, sub} = stepText(step);
  const bg = theme.id === "clay" ? "#FFFFFF" : theme.id === "news" ? "#0F2A55" : "#1A1F35";
  const face = useMemo(
    () => faceTexture(i, text, sub, {w: 1024, h: Math.round((1024 * h) / w), accent: theme.accent, bg, color: theme.dark ? "#FFFFFF" : "#1F1A2E", last, dark: theme.dark}),
    [i, text, sub, theme, w, h, last],
  );
  return (
    <group>
      <mesh geometry={body} castShadow>
        <meshPhysicalMaterial color={last ? theme.accent : bg} metalness={theme.dark ? 0.35 : 0} roughness={0.4} clearcoat={0.8} />
      </mesh>
      <mesh position={[0, 0, 0.082]}>
        <planeGeometry args={[w * 0.985, h * 0.97]} />
        <meshBasicMaterial map={face} transparent toneMapped={false} />
      </mesh>
    </group>
  );
};

// 카드 사이를 잇는 관: 그려지는 정도 p(0~1), 그 뒤로 빛 알갱이가 흐른다
const Pipe: React.FC<{a: THREE.Vector3; b: THREE.Vector3; p: number; lt: number; color: string}> = ({a, b, p, lt, color}) => {
  const curve = useMemo(() => {
    const mid = new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, 0.3);
    return new THREE.CatmullRomCurve3([a, mid, b]);
  }, [a.x, a.y, b.x, b.y]);
  const geo = useMemo(() => new THREE.TubeGeometry(curve, 48, 0.035, 8, false), [curve]);
  const spark = useMemo(() => glowTexture("#ffffff"), []);
  const count = geo.index ? geo.index.count : 0;
  geo.setDrawRange(0, Math.floor(count * clamp(p)));
  const tip = curve.getPointAt(clamp(p));
  const tan = curve.getTangentAt(clamp(Math.max(p, 0.01)));
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan.normalize());
  return (
    <group>
      <mesh geometry={geo}>
        <meshBasicMaterial color={color} toneMapped={false} transparent opacity={0.9} />
      </mesh>
      {p > 0.02 && (
        <mesh position={tip} quaternion={q}>
          <coneGeometry args={[0.1, 0.2, 16]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
      )}
      {p >= 1 &&
        [0, 1, 2].map((k) => {
          const u = (lt * 0.7 + k / 3) % 1;
          const pt = curve.getPointAt(u);
          return (
            <sprite key={k} position={pt} scale={[0.28, 0.28, 1]}>
              <spriteMaterial map={spark} color={color} transparent opacity={0.95} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
            </sprite>
          );
        })}
    </group>
  );
};

export const FlowStage: React.FC<{scene: Scene; theme: Theme; lt: number}> = ({scene, theme, lt}) => {
  const steps = (scene.visual.steps ?? scene.visual.items ?? []).slice(0, 4) as Step[];
  const n = steps.length;
  const lay = flowLayout(n);
  const reveal = flowReveal(scene, n);
  const w = 2.6;
  return (
    <group rotation={[-0.04, -0.12 + Math.sin(lt * 0.4) * 0.05, 0]}>
      <Glow color={theme.accent} size={6} opacity={theme.dark ? 0.25 : 0.18} z={-1.2} />
      {steps.map((st, i) => {
        const p = prog(lt, reveal[i], 0.55);
        const e = back(p, 1.4);
        const L = lay[i];
        const active = lt >= reveal[i] && (i === n - 1 || lt < reveal[i + 1]);
        return (
          <group key={i} position={[L.x + (1 - e) * (L.x > 0 ? 3 : -3), L.y, active ? 0.22 : 0]} rotation={[0, (1 - e) * (L.x > 0 ? 1.2 : -1.2), 0]} scale={(p > 0 ? 1 : 0.0001) * (active ? 1.04 : 0.97)}>
            <FlowCard i={i} step={st} theme={theme} w={w} h={L.h} last={i === n - 1 && n > 1} />
          </group>
        );
      })}
      {steps.slice(0, -1).map((_, i) => {
        const A = lay[i];
        const B = lay[i + 1];
        const a = new THREE.Vector3(A.x * 0.6, A.y - A.h / 2 - 0.04, 0.05);
        const b = new THREE.Vector3(B.x * 0.6, B.y + B.h / 2 + 0.16, 0.05);
        const p = easeOut(prog(lt, reveal[i] + 0.35, Math.max(0.3, reveal[i + 1] - reveal[i] - 0.35)));
        return p > 0 ? <Pipe key={i} a={a} b={b} p={p} lt={lt} color={theme.accent} /> : null;
      })}
    </group>
  );
};
