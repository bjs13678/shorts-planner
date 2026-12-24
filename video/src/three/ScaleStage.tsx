// scale 장면: 크기를 실제 비율로 나란히 세운다 (사람 vs 건물, 1억 vs 1조 지폐 더미 ...).
// 카메라가 맨 앞(보통 가장 작은 것)에서 시작해 크레인처럼 올라가며 가장 큰 것까지 보여 준다.
// 높이는 value 비율 그대로다. 300배가 넘게 차이 나면 작은 것은 보이도록 최소 크기로 그린다.
import {useThree} from "@react-three/fiber";
import React, {useLayoutEffect, useMemo} from "react";
import * as THREE from "three";
import {back, clamp, easeInOut, easeOut, lerp, prog, rand} from "../anim";
import {Theme} from "../theme";
import type {Scene} from "../types";
import {textTexture} from "./textures";

type Item = {label: string; value: number; text?: string; shape?: string};
const GOLD = "#F2B92B";
const ASPECT: Record<string, number> = {person: 0.26, building: 0.42, tower: 0.2, bills: 0.45, coins: 0.4, box: 1, bar: 0.35};
export const SCALE_GROW = 0.7;
export const SCALE_CRANE = {at: 0.9, dur: 2.6};

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const windows = (dark: boolean) =>
  canvasTex(128, 320, (g) => {
    g.fillStyle = dark ? "#2C3550" : "#E6E1F0";
    g.fillRect(0, 0, 128, 320);
    for (let r = 0; r < 20; r++)
      for (let c = 0; c < 6; c++) {
        const lit = rand(r * 17 + c * 5) > 0.45;
        g.fillStyle = dark ? (lit ? "#FFD27A" : "#1A2034") : lit ? "#9EC3F0" : "#C9D6EA";
        g.fillRect(8 + c * 20, 6 + r * 16, 12, 9);
      }
  });

const stripes = (a: string, b: string, n: number) =>
  canvasTex(64, 512, (g) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = i % 2 ? a : b;
      g.fillRect(0, (i * 512) / n, 64, 512 / n + 1);
    }
  });

const Shape: React.FC<{shape: string; color: string; theme: Theme}> = ({shape, color, theme}) => {
  const dark = theme.dark;
  const win = useMemo(() => (shape === "building" ? windows(dark) : null), [shape, dark]);
  const tex = useMemo(() => (shape === "coins" ? stripes("#C9901A", GOLD, 60) : shape === "bills" ? stripes("#7FBF86", "#E9F3DD", 90) : null), [shape]);
  const std = {roughness: 0.45, metalness: dark ? 0.3 : 0.05};
  if (shape === "person")
    return (
      <group>
        <mesh position={[0, 0.38, 0]} castShadow>
          <capsuleGeometry args={[0.13, 0.5, 8, 16]} />
          <meshStandardMaterial color={color} {...std} />
        </mesh>
        <mesh position={[0, 0.86, 0]} castShadow>
          <sphereGeometry args={[0.11, 20, 16]} />
          <meshStandardMaterial color="#F1CFAF" roughness={0.6} />
        </mesh>
      </group>
    );
  if (shape === "building")
    return (
      <mesh position={[0, 0.5, 0]} castShadow>
        <boxGeometry args={[0.42, 1, 0.42]} />
        <meshStandardMaterial map={win} emissive={dark ? "#FFB84D" : "#000000"} emissiveMap={win} emissiveIntensity={dark ? 0.35 : 0} {...std} />
      </mesh>
    );
  if (shape === "tower")
    return (
      <group>
        <mesh position={[0, 0.42, 0]} castShadow>
          <cylinderGeometry args={[0.035, 0.1, 0.84, 24]} />
          <meshStandardMaterial color={color} {...std} />
        </mesh>
        <mesh position={[0, 0.66, 0]}>
          <sphereGeometry args={[0.065, 20, 14]} />
          <meshStandardMaterial color={dark ? "#E8ECF6" : "#FFFFFF"} emissive={theme.accent} emissiveIntensity={dark ? 0.4 : 0.1} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.92, 0]}>
          <cylinderGeometry args={[0.004, 0.012, 0.16, 8]} />
          <meshStandardMaterial color="#CCD3E0" metalness={0.8} roughness={0.3} />
        </mesh>
      </group>
    );
  if (shape === "bills" || shape === "coins")
    return (
      <mesh position={[0, 0.5, 0]} castShadow>
        {shape === "coins" ? <cylinderGeometry args={[0.2, 0.2, 1, 40]} /> : <boxGeometry args={[0.45, 1, 0.22]} />}
        <meshStandardMaterial map={tex} roughness={0.5} metalness={shape === "coins" ? 0.7 : 0} />
      </mesh>
    );
  if (shape === "box")
    return (
      <mesh position={[0, 0.5, 0]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={color} {...std} />
      </mesh>
    );
  return (
    <mesh position={[0, 0.5, 0]} castShadow>
      <boxGeometry args={[0.35, 1, 0.35]} />
      <meshStandardMaterial color={color} {...std} />
    </mesh>
  );
};

const Tag: React.FC<{lines: string[]; position: THREE.Vector3; scale: number; color: string; bg: string; opacity: number}> = ({lines, position, scale, color, bg, opacity}) => {
  const map = useMemo(() => textTexture(lines, {w: 512, h: 260, size: 84, weight: 900, color, bg, radius: 40}), [lines.join("|"), color, bg]);
  return (
    <sprite position={position} scale={[scale, scale * (260 / 512), 1]} renderOrder={10}>
      <spriteMaterial map={map} transparent opacity={opacity} depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  );
};

export const ScaleStage: React.FC<{scene: Scene; theme: Theme; lt: number}> = ({scene, theme, lt}) => {
  const v = scene.visual;
  const items = (v.items ?? [])
    .filter((x): x is Item => typeof x === "object" && x !== null && typeof (x as Item).value === "number" && (x as Item).value > 0)
    .slice(0, 4);
  const {camera} = useThree();
  const lay = useMemo(() => {
    const max = Math.max(...items.map((x) => x.value), 1e-9);
    const min = Math.min(...items.map((x) => x.value), max);
    const ratio = max / min;
    const H = clamp(0.3 * ratio, 4, 60);
    const hs = items.map((it) => Math.max((H * it.value) / max, H / 300));
    const ws = items.map((it, i) => hs[i] * (ASPECT[it.shape ?? "bar"] ?? 0.35));
    const xs: number[] = [];
    items.forEach((_, i) => {
      if (i === 0) xs.push(0);
      else xs.push(xs[i - 1] + ws[i - 1] / 2 + ws[i] / 2 + Math.max(0.25 * Math.max(ws[i - 1], ws[i]), 0.06 * hs[i - 1], 0.04 * hs[i]));
    });
    const left = xs[0] - (ws[0] ?? 0) / 2;
    const right = (xs[xs.length - 1] ?? 0) + (ws[ws.length - 1] ?? 0) / 2;
    const cx = (left + right) / 2;
    const totalW = right - left;
    // 제목(위)과 자막(아래) 사이 띠(이름표가 꼬리표에 닿지 않게 화면 720~1350px, 높이의 32.5%)에 들어오게
    // 처음: 첫 항목만, 끝: 전체
    const d0 = Math.max(hs[0] / (0.63 * 0.325), ws[0] / (0.355 * 0.6), 0.6);
    const dF = Math.max(H / (0.63 * 0.325), totalW / (0.355 * 0.82));
    return {H, hs, ws, xs, cx, d0, dF};
  }, [items.map((x) => `${x.value}${x.shape}`).join(",")]);
  const e = easeInOut(prog(lt, SCALE_CRANE.at, SCALE_CRANE.dur));
  const d = Math.exp(lerp(Math.log(lay.d0), Math.log(lay.dF), e));
  const f = lay.dF === lay.d0 ? 1 : (d - lay.d0) / (lay.dF - lay.d0);
  const look = new THREE.Vector3(lerp(lay.xs[0] ?? 0, lay.cx, f), lerp((lay.hs[0] ?? 1) * 0.5, lay.H * 0.5, f) + 0.028 * d, 0);
  const az = -0.32 + lt * 0.02;
  useLayoutEffect(() => {
    camera.position.set(look.x + Math.sin(az) * d, look.y + d * 0.1, Math.cos(az) * d);
    camera.lookAt(look);
    const pc = camera as THREE.PerspectiveCamera;
    pc.near = Math.max(0.01, d * 0.02);
    pc.far = Math.max(200, d * 12);
    pc.updateProjectionMatrix();
    return () => {
      pc.near = 0.1;
      pc.far = 100;
      pc.updateProjectionMatrix();
    };
  });
  const ground = useMemo(
    () =>
      canvasTex(256, 256, (g) => {
        g.fillStyle = theme.dark ? "#0D1220" : "#F1EDF7";
        g.fillRect(0, 0, 256, 256);
        g.strokeStyle = theme.dark ? theme.accent + "40" : "#D6CFE6";
        g.lineWidth = 3;
        g.strokeRect(0, 0, 256, 256);
      }),
    [theme],
  );
  const G = lay.dF * 6;
  ground.wrapS = ground.wrapT = THREE.RepeatWrapping;
  ground.repeat.set(G / (lay.H * 0.1), G / (lay.H * 0.1));
  // 이름표: 위치가 겹치면 위로 쌓고 가는 선으로 잇는다
  const tagW = 0.24 * 0.355 * d;
  const tagH = tagW * (260 / 512);
  const tags: THREE.Vector3[] = [];
  items.forEach((_, i) => {
    const grow = back(prog(lt, i === 0 ? 0.1 : SCALE_CRANE.at + i * 0.35, SCALE_GROW), 1.3);
    let y = lay.hs[i] * Math.max(grow, 0.001) + tagH * 0.75;
    const x = lay.xs[i];
    for (const o of tags) if (Math.abs(o.x - x) < tagW * 1.05 && Math.abs(o.y - y) < tagH * 1.1) y = o.y + tagH * 1.15;
    tags.push(new THREE.Vector3(x, y, 0));
  });
  const ink = theme.dark ? "#FFFFFF" : "#1F1A2E";
  const pill = theme.dark ? "rgba(10,12,24,0.82)" : "rgba(255,255,255,0.92)";
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[lay.cx, 0, 0]} receiveShadow>
        <planeGeometry args={[G, G]} />
        <meshStandardMaterial map={ground} roughness={0.9} />
      </mesh>
      {items.map((it, i) => {
        const grow = back(prog(lt, i === 0 ? 0.1 : SCALE_CRANE.at + i * 0.35, SCALE_GROW), 1.3);
        const s = lay.hs[i] * Math.max(grow, 0.0001);
        const col = i === items.length - 1 ? theme.accent : theme.dark ? "#56698C" : "#A79FC0";
        const tp = tags[i];
        const top = lay.hs[i] * Math.max(grow, 0.001);
        const lineLen = Math.max(0, tp.y - tagH / 2 - top);
        const on = easeOut(prog(lt, (i === 0 ? 0.1 : SCALE_CRANE.at + i * 0.35) + SCALE_GROW * 0.7, 0.3));
        return (
          <group key={i}>
            <group position={[lay.xs[i], 0, 0]} scale={[s, s, s]}>
              <Shape shape={it.shape ?? "bar"} color={col} theme={theme} />
            </group>
            {lineLen > tagH * 0.2 && (
              <mesh position={[lay.xs[i], top + lineLen / 2, 0]}>
                <boxGeometry args={[d * 0.003, lineLen, d * 0.003]} />
                <meshBasicMaterial color={theme.accent} transparent opacity={on} toneMapped={false} />
              </mesh>
            )}
            <Tag lines={[it.label, it.text ?? String(it.value)]} position={tp} scale={tagW} color={i === items.length - 1 ? theme.accent : ink} bg={pill} opacity={on} />
          </group>
        );
      })}
      <directionalLight position={[lay.cx + lay.H, lay.H * 1.5, lay.H]} intensity={theme.dark ? 1.2 : 1.6} />
    </group>
  );
};
