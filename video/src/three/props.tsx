// 코드로 만드는 3D 소품들. 외부 모델 파일 없이 기본 도형으로 짓는다.
import React, {useMemo} from "react";
import * as THREE from "three";
import {RoundedBoxGeometry} from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {rand} from "../anim";
import {DOWN3 as DOWN, Theme, UP3 as UP} from "../theme";
import {glowTexture, lockTexture, textTexture} from "./textures";
import {useFontsReady} from "../fonts";

type P = {theme: Theme; t: number};

const GOLD = "#F2B92B";

export const Glow: React.FC<{color: string; size: number; opacity?: number; z?: number}> = ({color, size, opacity = 0.6, z = -0.6}) => {
  const map = useMemo(() => glowTexture(color), [color]);
  return (
    <mesh position={[0, 0, z]}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial map={map} transparent opacity={opacity} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </mesh>
  );
};

// ---------- 동전 ----------
export const Coin: React.FC<{symbol?: string; r?: number}> = ({symbol = "₩", r = 0.62}) => {
  const ready = useFontsReady();
  const face = useMemo(
    () => (ready ? textTexture([symbol], {w: 256, h: 256, size: 170, weight: 900, color: "#9A6A00"}) : null),
    [ready, symbol],
  );
  return (
    <group>
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[r, r, r * 0.22, 64]} />
        <meshPhysicalMaterial color={GOLD} metalness={1} roughness={0.26} clearcoat={0.5} />
      </mesh>
      {[1, -1].map((s) => (
        <group key={s} position={[0, 0, (s * r * 0.11)]} rotation={[0, s < 0 ? Math.PI : 0, 0]}>
          <mesh>
            <torusGeometry args={[r * 0.86, r * 0.055, 12, 64]} />
            <meshPhysicalMaterial color="#FFD35C" metalness={1} roughness={0.22} />
          </mesh>
          {face && (
            <mesh position={[0, 0, 0.004]}>
              <planeGeometry args={[r * 1.3, r * 1.3]} />
              <meshBasicMaterial map={face} transparent toneMapped={false} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
};

// ---------- 화살표 ----------
export const Arrow: React.FC<{dir?: "up" | "down"; color?: string; len?: number; theme: Theme}> = ({dir = "up", color, len = 1, theme}) => {
  const geo = useMemo(() => {
    const s = new THREE.Shape();
    const L = 1.0 * len;
    s.moveTo(-0.2, -L);
    s.lineTo(0.2, -L);
    s.lineTo(0.2, 0.25);
    s.lineTo(0.52, 0.25);
    s.lineTo(0, 1.0);
    s.lineTo(-0.52, 0.25);
    s.lineTo(-0.2, 0.25);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {depth: 0.26, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 4});
    g.translate(0, 0, -0.13);
    return g;
  }, [len]);
  const c = color ?? (dir === "up" ? UP : DOWN);
  return (
    <mesh geometry={geo} rotation={[0, 0, dir === "down" ? Math.PI : 0]} castShadow>
      <meshPhysicalMaterial color={c} metalness={0.15} roughness={0.25} clearcoat={1} clearcoatRoughness={0.15} emissive={c} emissiveIntensity={theme.emissive * 0.6} />
    </mesh>
  );
};

// ---------- 둥근 상자 ----------
export function useRoundedBox(w: number, h: number, d: number, r: number) {
  return useMemo(() => new RoundedBoxGeometry(w, h, d, 4, r), [w, h, d, r]);
}

// ---------- AI 칩 ----------
export const Chip: React.FC<P & {label?: string}> = ({theme, t, label = "AI"}) => {
  const ready = useFontsReady();
  const body = useRoundedBox(1.8, 1.8, 0.24, 0.14);
  const core = useRoundedBox(1.1, 1.1, 0.1, 0.08);
  const face = useMemo(
    () => (ready ? textTexture([label], {w: 256, h: 256, size: 130, weight: 900, color: "#ffffff"}) : null),
    [ready, label],
  );
  const pins = [];
  for (let side = 0; side < 4; side++) {
    for (let k = 0; k < 6; k++) {
      const off = -0.65 + k * 0.26;
      const a = (side * Math.PI) / 2;
      pins.push(
        <mesh key={`${side}-${k}`} position={[Math.cos(a) * 1.0 - Math.sin(a) * off, Math.sin(a) * 1.0 + Math.cos(a) * off, 0]} rotation={[0, 0, a]}>
          <boxGeometry args={[0.28, 0.09, 0.06]} />
          <meshPhysicalMaterial color={GOLD} metalness={1} roughness={0.3} />
        </mesh>,
      );
    }
  }
  const pulse = 0.6 + 0.4 * Math.sin(t * 3.2);
  return (
    <group>
      <Glow color={theme.accent} size={4.2} opacity={0.35 + 0.25 * pulse} />
      {pins}
      <mesh geometry={body} castShadow>
        <meshPhysicalMaterial color={theme.dark ? "#1B1E2B" : "#2B2F45"} metalness={0.7} roughness={0.32} clearcoat={0.6} />
      </mesh>
      <mesh geometry={core} position={[0, 0, 0.13]}>
        <meshPhysicalMaterial color={theme.accent} emissive={theme.accent} emissiveIntensity={0.5 + 0.6 * pulse} metalness={0.2} roughness={0.3} />
      </mesh>
      {face && (
        <mesh position={[0, 0, 0.19]}>
          <planeGeometry args={[0.95, 0.95]} />
          <meshBasicMaterial map={face} transparent toneMapped={false} />
        </mesh>
      )}
    </group>
  );
};

// ---------- 신경망 공 ----------
export const Neural: React.FC<P> = ({theme, t}) => {
  const {points, lines} = useMemo(() => {
    const g = new THREE.IcosahedronGeometry(1.15, 1);
    const pos = g.getAttribute("position");
    const uniq: THREE.Vector3[] = [];
    for (let i = 0; i < pos.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(pos, i);
      if (!uniq.some((u) => u.distanceTo(v) < 1e-3)) uniq.push(v);
    }
    return {points: uniq, lines: new THREE.EdgesGeometry(g)};
  }, []);
  return (
    <group rotation={[0.3, t * 0.4, 0]}>
      <Glow color={theme.accent} size={4} opacity={0.4} z={0} />
      <lineSegments geometry={lines}>
        <lineBasicMaterial color={theme.accent} transparent opacity={0.7} toneMapped={false} />
      </lineSegments>
      {points.map((p, i) => (
        <mesh key={i} position={p} scale={0.8 + 0.5 * Math.max(0, Math.sin(t * 4 + i))}>
          <sphereGeometry args={[0.06, 12, 12]} />
          <meshBasicMaterial color={i % 3 === 0 ? "#ffffff" : theme.accent} toneMapped={false} />
        </mesh>
      ))}
      <mesh>
        <sphereGeometry args={[0.45, 32, 32]} />
        <meshPhysicalMaterial color={theme.accent} emissive={theme.accent} emissiveIntensity={0.8} roughness={0.2} />
      </mesh>
    </group>
  );
};

// ---------- 휴대폰 ----------
export const Phone: React.FC<P & {screen?: THREE.Texture | null}> = ({theme, screen}) => {
  const body = useRoundedBox(1.6, 3.2, 0.18, 0.22);
  const lock = useMemo(() => (screen ? null : lockTexture(theme.accent)), [screen, theme.accent]);
  return (
    <group>
      <mesh geometry={body} castShadow>
        <meshPhysicalMaterial color="#14161D" metalness={0.8} roughness={0.25} clearcoat={1} />
      </mesh>
      <mesh position={[0, 0, 0.092]}>
        <planeGeometry args={[1.46, 3.04]} />
        <meshBasicMaterial map={screen ?? lock} toneMapped={false} />
      </mesh>
      <mesh position={[0, 1.43, 0.1]} rotation={[0, 0, Math.PI / 2]}>
        <capsuleGeometry args={[0.04, 0.26, 6, 12]} />
        <meshBasicMaterial color="#000" />
      </mesh>
    </group>
  );
};

// ---------- 지구본 ----------
export const Globe: React.FC<P> = ({theme, t}) => {
  const wire = useMemo(() => new THREE.EdgesGeometry(new THREE.SphereGeometry(1.01, 18, 12)), []);
  return (
    <group rotation={[0.35, t * 0.5, 0.15]}>
      <mesh castShadow>
        <sphereGeometry args={[1, 48, 48]} />
        <meshPhysicalMaterial color={theme.dark ? "#1D5FD1" : "#7FB6FF"} roughness={0.35} clearcoat={0.8} metalness={0.1} />
      </mesh>
      <lineSegments geometry={wire}>
        <lineBasicMaterial color="#ffffff" transparent opacity={0.35} />
      </lineSegments>
      <mesh rotation={[Math.PI / 2.4, 0, 0]}>
        <torusGeometry args={[1.38, 0.025, 8, 96]} />
        <meshPhysicalMaterial color={theme.accent} emissive={theme.accent} emissiveIntensity={0.6} />
      </mesh>
      {[0.4, 1.6, 2.7].map((a, i) => (
        <group key={i} rotation={[0.3 * i - 0.2, a, 0]}>
          <group position={[0, 0, 1.0]} rotation={[Math.PI / 2, 0, 0]} scale={0.28}>
            <Pin theme={theme} t={t} />
          </group>
        </group>
      ))}
    </group>
  );
};

// ---------- 지도 핀 ----------
export const Pin: React.FC<P> = () => (
  <group>
    <mesh position={[0, 0.45, 0]} castShadow>
      <sphereGeometry args={[0.5, 32, 32]} />
      <meshPhysicalMaterial color={UP} roughness={0.25} clearcoat={1} />
    </mesh>
    <mesh position={[0, -0.25, 0]} rotation={[Math.PI, 0, 0]} castShadow>
      <coneGeometry args={[0.36, 0.95, 32]} />
      <meshPhysicalMaterial color={UP} roughness={0.25} clearcoat={1} />
    </mesh>
    <mesh position={[0, 0.5, 0.36]}>
      <sphereGeometry args={[0.18, 24, 24]} />
      <meshPhysicalMaterial color="#ffffff" roughness={0.3} />
    </mesh>
  </group>
);

// ---------- 전구 ----------
export const Bulb: React.FC<P> = ({t}) => {
  const pulse = 0.75 + 0.25 * Math.sin(t * 3);
  return (
    <group>
      <Glow color="#FFD34D" size={4.4} opacity={0.55 * pulse} />
      <mesh position={[0, 0.35, 0]}>
        <sphereGeometry args={[0.8, 48, 48]} />
        <meshPhysicalMaterial color="#FFF6C9" emissive="#FFC93C" emissiveIntensity={0.9 * pulse} roughness={0.1} clearcoat={1} />
      </mesh>
      <mesh position={[0, -0.45, 0]}>
        <cylinderGeometry args={[0.36, 0.3, 0.32, 32]} />
        <meshPhysicalMaterial color="#C8CCD6" metalness={1} roughness={0.25} />
      </mesh>
      {[-0.58, -0.7, -0.82].map((y, i) => (
        <mesh key={i} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.29 - i * 0.02, 0.035, 10, 40]} />
          <meshPhysicalMaterial color="#AEB3BF" metalness={1} roughness={0.3} />
        </mesh>
      ))}
      <mesh position={[0, -0.98, 0]}>
        <sphereGeometry args={[0.16, 20, 20]} />
        <meshPhysicalMaterial color="#3A3F4B" metalness={0.8} roughness={0.4} />
      </mesh>
    </group>
  );
};

// ---------- 캔들 차트 ----------
export const Candles: React.FC<P & {trend?: string; grow?: number}> = ({theme, trend = "up", grow = 1}) => {
  const n = 7;
  const data = useMemo(() => {
    const out: Array<{o: number; c: number; hi: number; lo: number}> = [];
    let v = trend === "down" ? 1.6 : 0.2;
    for (let i = 0; i < n; i++) {
      const step = (trend === "down" ? -1 : 1) * (0.18 + rand(i) * 0.25);
      const wiggle = i % 3 === 1 ? -step * 0.6 : step;
      const o = v;
      const c = v + wiggle;
      out.push({o, c, hi: Math.max(o, c) + 0.12 + rand(i + 9) * 0.15, lo: Math.min(o, c) - 0.1 - rand(i + 4) * 0.12});
      v = c;
    }
    const lo = Math.min(...out.map((d) => d.lo));
    const hi = Math.max(...out.map((d) => d.hi));
    const k = 2.4 / (hi - lo);
    return out.map((d) => ({o: (d.o - lo) * k - 1.2, c: (d.c - lo) * k - 1.2, hi: (d.hi - lo) * k - 1.2, lo: (d.lo - lo) * k - 1.2}));
  }, [trend]);
  return (
    <group>
      {data.map((d, i) => {
        const up = d.c >= d.o;
        const col = up ? UP : DOWN;
        const k = Math.max(0, Math.min(1, grow * n - i));
        const h = Math.max(0.04, Math.abs(d.c - d.o)) * k;
        const x = -1.35 + i * 0.45;
        const mid = (d.o + d.c) / 2;
        return (
          <group key={i} position={[x, 0, 0]} visible={k > 0}>
            <mesh position={[0, (d.lo + d.hi) / 2, 0]}>
              <boxGeometry args={[0.04, (d.hi - d.lo) * k, 0.04]} />
              <meshStandardMaterial color={col} />
            </mesh>
            <mesh position={[0, mid, 0]} castShadow>
              <boxGeometry args={[0.28, h, 0.28]} />
              <meshPhysicalMaterial color={col} roughness={0.25} clearcoat={1} emissive={col} emissiveIntensity={theme.emissive * 0.5} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
};

// ---------- 체크 배지 ----------
export const Check: React.FC<P> = ({theme}) => {
  const geo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-0.42, 0.02);
    s.lineTo(-0.12, -0.28);
    s.lineTo(0.46, 0.3);
    s.lineTo(0.34, 0.42);
    s.lineTo(-0.12, -0.04);
    s.lineTo(-0.3, 0.14);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {depth: 0.12, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02, bevelSegments: 3});
    return g;
  }, []);
  return (
    <group>
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.95, 0.95, 0.24, 64]} />
        <meshPhysicalMaterial color={theme.accent} roughness={0.3} clearcoat={1} emissive={theme.accent} emissiveIntensity={theme.emissive * 0.5} />
      </mesh>
      <mesh geometry={geo} position={[0, 0, 0.12]}>
        <meshPhysicalMaterial color="#ffffff" roughness={0.3} clearcoat={1} />
      </mesh>
    </group>
  );
};

// ---------- 막대 ----------
export const Bar: React.FC<{h: number; color: string; w?: number; theme: Theme}> = ({h, color, w = 0.7, theme}) => {
  const geo = useRoundedBox(w, 1, w, 0.08);
  const hh = Math.max(0.02, h);
  return (
    <mesh geometry={geo} scale={[1, hh, 1]} position={[0, hh / 2, 0]} castShadow>
      <meshPhysicalMaterial color={color} roughness={0.28} metalness={0.1} clearcoat={1} clearcoatRoughness={0.2} emissive={color} emissiveIntensity={theme.emissive * 0.45} />
    </mesh>
  );
};


// ---------- 노트북 ----------
export const Laptop: React.FC<P> = ({theme, t}) => {
  const base = useRoundedBox(2.5, 0.1, 1.7, 0.05);
  const lid = useRoundedBox(2.5, 1.62, 0.07, 0.05);
  const screen = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 400;
    const g = c.getContext("2d")!;
    const grd = g.createLinearGradient(0, 0, 640, 400);
    grd.addColorStop(0, "#0E1222");
    grd.addColorStop(1, "#1C2342");
    g.fillStyle = grd;
    g.fillRect(0, 0, 640, 400);
    g.fillStyle = theme.accent;
    [[40, 60, 300], [40, 110, 420], [40, 160, 220], [40, 250, 520], [40, 300, 380]].forEach(([x, y, w], i) => {
      g.globalAlpha = i === 0 ? 1 : 0.55;
      g.fillRect(x, y, w, 22);
    });
    g.globalAlpha = 1;
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }, [theme.accent]);
  return (
    <group rotation={[0.35, -0.5 + Math.sin(t * 0.7) * 0.25, 0]} position={[0, -0.4, 0]}>
      <Glow color={theme.accent} size={4.5} opacity={0.3} z={-1.2} />
      <mesh geometry={base} castShadow>
        <meshPhysicalMaterial color="#C9CDD6" metalness={0.9} roughness={0.3} />
      </mesh>
      <group position={[0, 0.05, -0.83]} rotation={[-0.25, 0, 0]}>
        <mesh geometry={lid} position={[0, 0.81, 0]} castShadow>
          <meshPhysicalMaterial color="#C9CDD6" metalness={0.9} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.81, 0.04]}>
          <planeGeometry args={[2.32, 1.46]} />
          <meshBasicMaterial map={screen} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
};

// ---------- 비행기 ----------
export const Plane: React.FC<P> = ({theme, t}) => (
  <group rotation={[0.25, -0.6 + Math.sin(t * 0.8) * 0.2, Math.sin(t * 1.3) * 0.18]} position={[0, Math.sin(t * 1.6) * 0.1, 0]}>
    <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
      <capsuleGeometry args={[0.24, 2.0, 12, 32]} />
      <meshPhysicalMaterial color="#F7F8FB" roughness={0.3} clearcoat={1} />
    </mesh>
    <mesh position={[0.1, -0.05, 0]} castShadow>
      <boxGeometry args={[0.55, 0.05, 2.7]} />
      <meshPhysicalMaterial color="#E8EBF2" roughness={0.35} clearcoat={0.6} />
    </mesh>
    <mesh position={[-1.05, 0.3, 0]} rotation={[0, 0, 0.35]}>
      <boxGeometry args={[0.4, 0.55, 0.05]} />
      <meshPhysicalMaterial color={theme.accent} roughness={0.3} clearcoat={1} />
    </mesh>
    <mesh position={[-1.05, 0.02, 0]}>
      <boxGeometry args={[0.3, 0.04, 0.9]} />
      <meshPhysicalMaterial color="#E8EBF2" roughness={0.35} />
    </mesh>
    <mesh position={[0, 0.0, 0.0]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.245, 0.245, 0.12, 32]} />
      <meshPhysicalMaterial color={theme.accent} roughness={0.3} clearcoat={1} />
    </mesh>
    {[-0.75, 0.75].map((z) => (
      <mesh key={z} position={[0.2, -0.2, z]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.1, 0.1, 0.4, 20]} />
        <meshPhysicalMaterial color="#AEB4C2" metalness={0.8} roughness={0.3} />
      </mesh>
    ))}
  </group>
);

// ---------- 배터리 (점점 닳는다) ----------
export const Battery: React.FC<P> = ({theme, t}) => {
  const shell = useRoundedBox(1.15, 2.1, 0.62, 0.16);
  const level = Math.max(0.16, 0.92 - t * 0.18);
  const col = level < 0.35 ? UP : "#0FB35C";
  const h = 1.8 * level;
  const frame = theme.dark ? "#C9D1E3" : "#4A5268";
  return (
    <group rotation={[0.12, -0.5 + Math.sin(t * 0.9) * 0.25, 0]}>
      <Glow color={col} size={4} opacity={0.3} z={-0.8} />
      <mesh position={[0, -0.9 + h / 2, 0]} castShadow>
        <boxGeometry args={[0.92, h, 0.42]} />
        <meshStandardMaterial color={col} emissive={col} emissiveIntensity={0.25} roughness={0.5} />
      </mesh>
      <mesh geometry={shell} scale={1.045}>
        <meshBasicMaterial color={frame} side={THREE.BackSide} />
      </mesh>
      <mesh position={[0, 1.15, 0]}>
        <boxGeometry args={[0.42, 0.2, 0.32]} />
        <meshPhysicalMaterial color={frame} metalness={0.6} roughness={0.3} />
      </mesh>
    </group>
  );
};

// ---------- 돔 건물 (특정 건물이 아닌 일반적인 의사당 모양) ----------
export const Dome: React.FC<P> = ({theme}) => {
  const stone = theme.dark ? "#DCE3EF" : "#FFFFFF";
  const step = theme.dark ? "#9AA6BD" : "#E2DEEB";
  const cols = Array.from({length: 8}, (_, i) => -1.05 + i * 0.3);
  return (
    <group position={[0, -0.2, 0]}>
      <mesh position={[0, -0.92, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.1, 0.16, 1.7]} />
        <meshStandardMaterial color={step} roughness={0.6} />
      </mesh>
      <mesh position={[0, -0.78, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.85, 0.14, 1.5]} />
        <meshStandardMaterial color={step} roughness={0.6} />
      </mesh>
      <mesh position={[0, -0.27, -0.12]} castShadow>
        <boxGeometry args={[2.5, 0.9, 1.05]} />
        <meshStandardMaterial color={stone} roughness={0.5} />
      </mesh>
      {cols.map((x) => (
        <mesh key={x} position={[x, -0.27, 0.55]} castShadow>
          <cylinderGeometry args={[0.065, 0.075, 0.9, 16]} />
          <meshStandardMaterial color={stone} roughness={0.45} />
        </mesh>
      ))}
      <mesh position={[0, 0.24, 0]} castShadow>
        <boxGeometry args={[2.75, 0.12, 1.35]} />
        <meshStandardMaterial color={stone} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.43, -0.08]} castShadow>
        <cylinderGeometry args={[0.78, 0.82, 0.26, 48]} />
        <meshStandardMaterial color={stone} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.56, -0.08]} castShadow>
        <sphereGeometry args={[0.8, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshPhysicalMaterial color="#3FA796" roughness={0.35} metalness={0.2} clearcoat={0.6} />
      </mesh>
      <mesh position={[0, 1.5, -0.08]}>
        <cylinderGeometry args={[0.025, 0.025, 0.32, 8]} />
        <meshStandardMaterial color="#C9CDD6" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[0, 1.68, -0.08]}>
        <sphereGeometry args={[0.065, 16, 16]} />
        <meshStandardMaterial color={GOLD} metalness={1} roughness={0.25} />
      </mesh>
    </group>
  );
};

// ---------- 투표함 (종이가 투입구로 계속 들어간다) ----------
function ballotFace(accent: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.strokeStyle = accent;
  g.lineWidth = 18;
  g.beginPath();
  g.arc(128, 128, 92, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 24;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(80, 132);
  g.lineTo(115, 167);
  g.lineTo(178, 94);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const Ballot: React.FC<P> = ({theme, t}) => {
  const body = useRoundedBox(1.7, 1.45, 1.2, 0.12);
  const lid = useRoundedBox(1.84, 0.14, 1.34, 0.05);
  const face = useMemo(() => ballotFace(theme.accent), [theme.accent]);
  const k = (t % 1.6) / 1.6;
  const drop = k < 0.55 ? 0 : Math.min(1, (k - 0.55) / 0.35) ** 2;
  const show = k > 0.08;
  return (
    <group position={[0, -0.25, 0]}>
      <mesh geometry={body} castShadow receiveShadow>
        <meshPhysicalMaterial color={theme.dark ? "#DCE3EF" : "#FFFFFF"} roughness={0.4} clearcoat={0.5} />
      </mesh>
      <mesh geometry={lid} position={[0, 0.79, 0]} castShadow>
        <meshPhysicalMaterial color={theme.accent} roughness={0.35} clearcoat={0.6} />
      </mesh>
      <mesh position={[0, 0.865, 0]}>
        <boxGeometry args={[0.8, 0.02, 0.09]} />
        <meshBasicMaterial color="#111318" />
      </mesh>
      <mesh position={[0, -0.02, 0.602]}>
        <planeGeometry args={[0.95, 0.95]} />
        <meshBasicMaterial map={face} transparent toneMapped={false} />
      </mesh>
      {show && (
        <group position={[0, 1.38 - drop * 1.06 + Math.sin(k * 9) * 0.02 * (1 - drop), 0]} rotation={[0, 0, Math.sin(k * 5) * 0.06 * (1 - drop)]}>
          <mesh castShadow>
            <boxGeometry args={[0.62, 0.8, 0.012]} />
            <meshStandardMaterial color="#FAFAF7" roughness={0.8} />
          </mesh>
          <mesh position={[0.12, -0.1, 0.008]}>
            <ringGeometry args={[0.06, 0.09, 24]} />
            <meshBasicMaterial color="#D83A3A" />
          </mesh>
        </group>
      )}
    </group>
  );
};

// ---------- 의사봉 (받침을 탕 두드린다) ----------
export const Gavel: React.FC<P> = ({t}) => {
  const p = (t % 1.3) / 1.3;
  const lift = p < 0.6 ? 1 - (1 - p / 0.6) ** 2 : p < 0.8 ? 1 : p < 0.9 ? 1 - ((p - 0.8) / 0.1) ** 2 : 0;
  const hit = p >= 0.9 ? Math.exp(-(p - 0.9) * 40) : 0;
  const WOOD = "#8A5A36";
  return (
    <group position={[0, -0.1, 0]} rotation={[0.25, -0.5, 0]}>
      <mesh position={[-0.3, -0.85, 0]} castShadow receiveShadow scale={[1 + hit * 0.04, 1 - hit * 0.08, 1 + hit * 0.04]}>
        <cylinderGeometry args={[0.62, 0.66, 0.2, 48]} />
        <meshPhysicalMaterial color={WOOD} roughness={0.35} clearcoat={0.7} />
      </mesh>
      <group position={[1.15, -0.35, 0]} rotation={[0, 0, -0.6 * lift]}>
        <mesh position={[-0.72, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.065, 0.08, 1.45, 16]} />
          <meshPhysicalMaterial color={WOOD} roughness={0.35} clearcoat={0.7} />
        </mesh>
        <group position={[-1.45, 0, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.26, 0.26, 0.8, 32]} />
            <meshPhysicalMaterial color={WOOD} roughness={0.35} clearcoat={0.7} />
          </mesh>
          {[-0.3, 0.3].map((y) => (
            <mesh key={y} position={[0, y, 0]}>
              <torusGeometry args={[0.265, 0.025, 8, 40]} />
              <meshStandardMaterial color={GOLD} metalness={1} roughness={0.25} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
};

// ---------- 트로피 (금색 우승컵, 특정 대회 트로피가 아닌 일반 모양) ----------
export const Trophy: React.FC<{small?: boolean}> = ({small}) => {
  const cup = useMemo(() => {
    const pts = [
      [0.0, 0.0], [0.12, 0.0], [0.16, 0.05], [0.2, 0.2], [0.34, 0.42], [0.5, 0.72], [0.58, 1.02], [0.6, 1.12], [0.55, 1.12], [0.5, 1.0], [0.0, 0.98],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.LatheGeometry(pts, 48);
  }, []);
  return (
    <group position={[0, small ? 0 : -0.75, 0]}>
      {!small && (
        <>
          <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.95, 0.32, 0.95]} />
            <meshPhysicalMaterial color="#1E1F25" roughness={0.35} clearcoat={0.8} />
          </mesh>
          <mesh position={[0, 0.2, 0.481]}>
            <planeGeometry args={[0.6, 0.12]} />
            <meshStandardMaterial color={GOLD} metalness={1} roughness={0.3} />
          </mesh>
        </>
      )}
      <group position={[0, small ? 0 : 0.32, 0]}>
        <mesh position={[0, 0.06, 0]} castShadow>
          <cylinderGeometry args={[0.3, 0.36, 0.12, 40]} />
          <meshPhysicalMaterial color={GOLD} metalness={1} roughness={0.22} clearcoat={0.6} />
        </mesh>
        <mesh position={[0, 0.34, 0]} castShadow>
          <cylinderGeometry args={[0.07, 0.11, 0.48, 24]} />
          <meshPhysicalMaterial color={GOLD} metalness={1} roughness={0.22} clearcoat={0.6} />
        </mesh>
        <mesh position={[0, 0.56, 0]}>
          <sphereGeometry args={[0.12, 24, 16]} />
          <meshPhysicalMaterial color={GOLD} metalness={1} roughness={0.22} clearcoat={0.6} />
        </mesh>
        <mesh geometry={cup} position={[0, 0.6, 0]} castShadow>
          <meshPhysicalMaterial color={GOLD} metalness={1} roughness={0.18} clearcoat={0.8} side={THREE.DoubleSide} />
        </mesh>
        {[1, -1].map((sd) => (
          <mesh key={sd} position={[sd * 0.6, 1.08, 0]} rotation={[0, 0, sd === 1 ? -0.55 * Math.PI : 0.45 * Math.PI]}>
            <torusGeometry args={[0.2, 0.045, 12, 32, Math.PI * 1.1]} />
            <meshPhysicalMaterial color={GOLD} metalness={1} roughness={0.22} clearcoat={0.6} />
          </mesh>
        ))}
      </group>
    </group>
  );
};

// 정이십면체 꼭짓점 12개 (축구공 오각형 자리)
const ICO = (() => {
  const g = (1 + Math.sqrt(5)) / 2;
  const v: [number, number, number][] = [];
  for (const a of [-1, 1]) for (const b of [-g, g]) v.push([0, a, b], [a, b, 0], [b, 0, a]);
  return v.map((p) => new THREE.Vector3(...p).normalize());
})();

// ---------- 축구공 (흰 공 + 검은 오각형 12개) ----------
export const SoccerBall: React.FC<{r?: number}> = ({r = 0.85}) => {
  const patches = useMemo(
    () =>
      ICO.map((n) => {
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
        return {q};
      }),
    [r],
  );
  return (
    <group>
      <mesh castShadow>
        <sphereGeometry args={[r, 48, 32]} />
        <meshPhysicalMaterial color="#F7F7F4" roughness={0.45} clearcoat={0.5} />
      </mesh>
      {patches.map((p, i) => (
        <mesh key={i} quaternion={p.q}>
          {/* 공 표면을 덮는 오각형 조각 (가로 분할 5개 = 오각형 테두리) */}
          <sphereGeometry args={[r * 1.03, 5, 2, 0, Math.PI * 2, 0, 0.37]} />
          <meshStandardMaterial color="#17181C" roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
};

// ---------- 야구공 (흰 공 + 빨간 실밥 곡선) ----------
export const Baseball: React.FC<{r?: number}> = ({r = 0.8}) => {
  const seam = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 96; i++) {
      const t = (i / 96) * Math.PI * 2;
      const p = new THREE.Vector3(0.75 * Math.cos(t) + 0.25 * Math.cos(3 * t), 0.75 * Math.sin(t) - 0.25 * Math.sin(3 * t), 0.866 * Math.sin(2 * t));
      pts.push(p.normalize().multiplyScalar(r * 1.01));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 192, r * 0.035, 6, true);
  }, [r]);
  return (
    <group>
      <mesh castShadow>
        <sphereGeometry args={[r, 48, 32]} />
        <meshPhysicalMaterial color="#F6F3EA" roughness={0.6} clearcoat={0.2} />
      </mesh>
      <mesh geometry={seam}>
        <meshStandardMaterial color="#D2322D" roughness={0.6} />
      </mesh>
    </group>
  );
};

// ---------- 농구공 (주황 공 + 검은 줄) ----------
export const Basketball: React.FC<{r?: number}> = ({r = 0.8}) => (
  <group>
    <mesh castShadow>
      <sphereGeometry args={[r, 48, 32]} />
      <meshPhysicalMaterial color="#E8702A" roughness={0.62} clearcoat={0.15} />
    </mesh>
    {[0, Math.PI / 2].map((a, i) => (
      <mesh key={i} rotation={[0, a, 0]}>
        <torusGeometry args={[r * 1.005, r * 0.028, 8, 64]} />
        <meshStandardMaterial color="#1A1210" roughness={0.6} />
      </mesh>
    ))}
    <mesh rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[r * 1.005, r * 0.028, 8, 64]} />
      <meshStandardMaterial color="#1A1210" roughness={0.6} />
    </mesh>
    {[-1, 1].map((sd) => (
      <mesh key={sd} position={[sd * r * 0.42, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[r * 0.905, r * 0.028, 8, 64]} />
        <meshStandardMaterial color="#1A1210" roughness={0.6} />
      </mesh>
    ))}
  </group>
);

// ---------- 농구 골대: 기둥·백보드·림·그물 (림 가운데가 원점) ----------
export const Hoop: React.FC<{swish: number; accent: string}> = ({swish, accent}) => {
  // swish: 공이 그물을 지난 뒤 흐른 시간(초), 음수면 아직. 그물이 아래로 늘었다 돌아온다
  const k = swish >= 0 && swish < 1.2 ? Math.exp(-swish * 4) * Math.sin(swish * 22) : 0;
  const stretch = 1 + 0.35 * Math.max(0, k) + (swish >= 0 && swish < 0.25 ? 0.3 * (1 - swish / 0.25) : 0);
  const board = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 360;
    c.height = 240;
    const g = c.getContext("2d")!;
    g.fillStyle = "rgba(255,255,255,0.92)";
    g.fillRect(0, 0, 360, 240);
    g.strokeStyle = "#E23B3B";
    g.lineWidth = 12;
    g.strokeRect(10, 10, 340, 220);
    g.strokeRect(120, 110, 120, 90);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  return (
    <group>
      {/* 기둥과 팔 */}
      <mesh position={[0.62, -1.6, -0.55]} castShadow>
        <cylinderGeometry args={[0.07, 0.09, 4.4, 16]} />
        <meshStandardMaterial color="#3A3F4B" roughness={0.4} metalness={0.6} />
      </mesh>
      <mesh position={[0.5, 0.62, -0.3]} rotation={[0.9, 0, 0]}>
        <boxGeometry args={[0.08, 0.08, 0.6]} />
        <meshStandardMaterial color="#3A3F4B" roughness={0.4} metalness={0.6} />
      </mesh>
      {/* 백보드: 선수를 향해 비스듬히 */}
      <group position={[0.36, 0.5, 0]} rotation={[0, -Math.PI / 2 + 0.35, 0]}>
        <mesh>
          <boxGeometry args={[1.2, 0.8, 0.04]} />
          <meshPhysicalMaterial color="#FFFFFF" map={board} roughness={0.2} clearcoat={1} transparent opacity={0.95} />
        </mesh>
      </group>
      {/* 림 */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.3, 0.028, 12, 48]} />
        <meshStandardMaterial color="#F05A1A" roughness={0.35} metalness={0.4} />
      </mesh>
      <mesh position={[0.32, 0, 0]}>
        <boxGeometry args={[0.1, 0.05, 0.12]} />
        <meshStandardMaterial color="#F05A1A" roughness={0.35} metalness={0.4} />
      </mesh>
      {/* 그물 */}
      <group position={[0, -0.21 * stretch, 0]} scale={[1, stretch, 1]}>
        <mesh>
          <cylinderGeometry args={[0.29, 0.19, 0.42, 14, 3, true]} />
          <meshBasicMaterial color="#FFFFFF" wireframe transparent opacity={0.9} />
        </mesh>
      </group>
      <pointLight position={[0, 0.4, 0.6]} intensity={swish >= 0 && swish < 0.6 ? 6 * (1 - swish / 0.6) : 0} distance={3} color={accent} />
    </group>
  );
};

// ---------- 농구 코트 바닥 (나무 무늬 + 라인), 가운데가 원점 ----------
export function courtTexture(accent: string) {
  const c = document.createElement("canvas");
  c.width = 1200;
  c.height = 600;
  const g = c.getContext("2d")!;
  for (let i = 0; i < 24; i++) {
    const l = 0.5 + 0.5 * rand(i * 3.1);
    g.fillStyle = `rgb(${Math.round(196 + 22 * l)}, ${Math.round(140 + 18 * l)}, ${Math.round(84 + 14 * l)})`;
    g.fillRect(0, i * 25, 1200, 25);
    g.fillStyle = "rgba(90,50,20,0.18)";
    g.fillRect(0, i * 25 + 24, 1200, 1);
  }
  g.fillStyle = accent + "AA";
  g.fillRect(860, 170, 340, 260);
  g.strokeStyle = "#FFFFFF";
  g.lineWidth = 8;
  g.strokeRect(860, 170, 340, 260);
  g.beginPath();
  g.arc(1200, 300, 470, Math.PI * 0.5, Math.PI * 1.5);
  g.stroke();
  g.beginPath();
  g.arc(860, 300, 110, Math.PI * 0.5, Math.PI * 1.5);
  g.stroke();
  // 가장자리를 투명하게 (배경에 녹아들게)
  g.globalCompositeOperation = "destination-in";
  const fade = g.createRadialGradient(650, 300, 150, 650, 300, 640);
  fade.addColorStop(0, "rgba(0,0,0,1)");
  fade.addColorStop(0.7, "rgba(0,0,0,0.9)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, 1200, 600);
  const lin = g.createLinearGradient(0, 0, 0, 600);
  lin.addColorStop(0, "rgba(0,0,0,0)");
  lin.addColorStop(0.18, "rgba(0,0,0,1)");
  lin.addColorStop(0.62, "rgba(0,0,0,1)");
  lin.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = lin;
  g.fillRect(0, 0, 1200, 600);
  g.globalCompositeOperation = "source-over";
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// 분야·유형에 맞는 기본 소품
export function defaultProp(niche: string, type: string, trend?: string) {
  if (type === "chat") return "phone";
  if (type === "message") return niche === "ai" ? "neural" : niche === "leisure" ? "pin" : "bulb";
  if (type === "stat") {
    if (trend === "up" || trend === "down") return "arrow";
    return {market: "coins", ai: "neural", tech: "battery", leisure: "pin", politics: "ballot", sports: "trophy"}[niche] ?? "bulb";
  }
  return {market: "candles", ai: "chip", tech: "phone", leisure: "globe", politics: "dome", sports: "trophy"}[niche] ?? "bulb";
}

// 한 영상 안에서 같은 소품이 두 번 나오지 않게 장면별 소품을 정한다 (훅·수치·마무리 장면)
const ALT: Record<string, string[]> = {
  market: ["candles", "coins", "arrow_up", "globe"],
  ai: ["chip", "neural", "laptop", "phone"],
  tech: ["phone", "laptop", "battery", "chip"],
  leisure: ["globe", "plane", "pin"],
  politics: ["dome", "ballot", "gavel", "globe"],
  sports: ["trophy", "check"], // 종목이 다른 공으로 바뀌지 않게 공은 넣지 않는다
};
const propKey = (n: string) => (n.startsWith("arrow") ? "arrow" : n);
export function resolveProps(scenes: {visual: {type: string; prop?: string; trend?: string}}[], niche: string) {
  const used = new Set<string>();
  return scenes.map((sc) => {
    const v = sc.visual;
    if (!["hook", "stat", "message"].includes(v.type)) return v.prop;
    if (v.type === "stat" && !v.prop && (v.trend === "up" || v.trend === "down")) {
      used.add("arrow");
      return undefined; // 받침대에서 화살표가 솟는 기본 연출
    }
    let name = v.prop ?? defaultProp(niche, v.type, v.trend);
    if (used.has(propKey(name))) {
      const pool = v.type === "message" ? ["bulb", "check", ...(ALT[niche] ?? [])] : [...(ALT[niche] ?? []), "bulb", "check"];
      name = pool.find((n) => !used.has(propKey(n)) && !(v.type === "message" && n.startsWith("arrow"))) ?? name;
    }
    used.add(propKey(name));
    return name;
  });
}

export const Prop: React.FC<P & {name: string; trend?: string; grow?: number}> = ({name, theme, t, trend, grow = 1}) => {
  switch (name) {
    case "coins":
      return (
        <group>
          {[0, 1, 2].map((i) => (
            <group key={i} position={[(i - 1) * 0.95, Math.sin(t * 2 + i) * 0.08 + (i === 1 ? 0.35 : -0.1), i === 1 ? 0.3 : 0]} rotation={[0.15, t * 1.4 + i * 0.9, 0]}>
              <Coin />
            </group>
          ))}
        </group>
      );
    case "coin":
      return (
        <group rotation={[0.1, t * 1.6, 0]} scale={1.5}>
          <Coin />
        </group>
      );
    case "arrow":
    case "arrow_up":
    case "arrow_down": {
      const dir = name === "arrow_down" || trend === "down" ? "down" : "up";
      return (
        <group rotation={[0, Math.sin(t * 1.2) * 0.5, 0]}>
          <Glow color={dir === "up" ? UP : DOWN} size={4} opacity={0.35} />
          <Arrow dir={dir} theme={theme} />
        </group>
      );
    }
    case "chip":
      return (
        <group rotation={[-0.35 + Math.sin(t) * 0.05, Math.sin(t * 0.8) * 0.35, 0]}>
          <Chip theme={theme} t={t} />
        </group>
      );
    case "neural":
    case "brain":
      return <Neural theme={theme} t={t} />;
    case "phone":
      return (
        <group rotation={[-0.1, -0.45 + Math.sin(t * 0.9) * 0.2, 0.05]} scale={0.6}>
          <Phone theme={theme} t={t} />
        </group>
      );
    case "globe":
      return <Globe theme={theme} t={t} />;
    case "battery":
      return (
        <group scale={0.75} position={[0, -0.1, 0]}>
          <Battery theme={theme} t={t} />
        </group>
      );
    case "laptop":
      return (
        <group scale={0.7} position={[0, -0.15, 0]}>
          <Laptop theme={theme} t={t} />
        </group>
      );
    case "plane":
      return (
        <group scale={1.3}>
          <Plane theme={theme} t={t} />
        </group>
      );
    case "pin":
      return (
        <group rotation={[0, t * 1.2, 0]} position={[0, Math.abs(Math.sin(t * 2.4)) * 0.2, 0]}>
          <Pin theme={theme} t={t} />
        </group>
      );
    case "bulb":
      return (
        <group rotation={[0, Math.sin(t) * 0.3, Math.sin(t * 0.7) * 0.08]}>
          <Bulb theme={theme} t={t} />
        </group>
      );
    case "check":
      return (
        <group rotation={[0, Math.sin(t * 1.1) * 0.4, 0]}>
          <Check theme={theme} t={t} />
        </group>
      );
    case "dome":
      return (
        <group rotation={[0.05, -0.35 + Math.sin(t * 0.5) * 0.2, 0]}>
          <Dome theme={theme} t={t} />
        </group>
      );
    case "ballot":
      return (
        <group rotation={[0.12, -0.4 + Math.sin(t * 0.7) * 0.15, 0]}>
          <Ballot theme={theme} t={t} />
        </group>
      );
    case "gavel":
      return <Gavel theme={theme} t={t} />;
    case "trophy":
      return (
        <group position={[0, -0.05, 0]} rotation={[0.08, t * 0.8, 0]} scale={0.75}>
          <Trophy />
        </group>
      );
    case "soccer":
      return (
        <group position={[0, Math.abs(Math.sin(t * 3.2)) * 0.35 - 0.15, 0]} rotation={[t * 1.3, t * 0.7, 0]}>
          <SoccerBall />
        </group>
      );
    case "baseball":
      return (
        <group rotation={[0.3, t * 1.5, 0.4]}>
          <Baseball />
        </group>
      );
    case "basketball":
      return (
        <group position={[0, Math.abs(Math.sin(t * 3.2)) * 0.35 - 0.15, 0]} rotation={[t * 1.3, t * 0.7, 0]}>
          <Basketball />
        </group>
      );
    case "candles":
    default:
      return (
        <group rotation={[0.08, -0.35 + Math.sin(t * 0.6) * 0.15, 0]}>
          <Candles theme={theme} t={t} trend={trend} grow={grow} />
        </group>
      );
  }
};
