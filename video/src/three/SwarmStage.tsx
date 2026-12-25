// swarm 장면: 숫자를 동전·사람 알갱이로 보여 준다.
// stack: 항목마다 동전 탑 (높이는 값에 비례)
// flow: 첫 항목의 동전 더미가 나머지 항목으로 값 비율대로 흘러감 (돈이 어디로 갔나)
// fill: total칸 중 part칸을 칠함 (100명 중 38명)
import React, {useLayoutEffect, useMemo, useRef} from "react";
import * as THREE from "three";
import {back, clamp, easeIn, easeInOut, easeOut, prog, rand} from "../anim";
import {Theme} from "../theme";
import type {Scene} from "../types";
import {useRoundedBox} from "./props";
import {textTexture} from "./textures";

type V3 = [number, number, number];
type Item = {label: string; value: number; text?: string};
const GOLD = "#F2B92B";
const DROP_TOP = 1.3; // 동전이 떨어지기 시작하는 높이 (위쪽 제목 꼬리표 아래). 높은 탑일수록 짧게 떨어진다

const Tag: React.FC<{lines: string[]; position: V3; scale: number; color: string; opacity?: number; size?: number; weight?: number}> = ({lines, position, scale, color, opacity = 1, size = 84, weight = 900}) => {
  const h = lines.length > 1 ? 280 : 150;
  const map = useMemo(() => textTexture(lines, {w: 512, h, size, weight, color}), [lines.join("|"), color, size, weight, h]);
  return (
    <sprite position={position} scale={[scale, (scale * h) / 512, 1]}>
      <spriteMaterial map={map} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
    </sprite>
  );
};

// 개수가 바뀌는 같은 모양 여러 개
const Many: React.FC<{geo: THREE.BufferGeometry; mat: THREE.Material; mats: THREE.Matrix4[]; cap: number; colors?: THREE.Color[]}> = ({geo, mat, mats, cap, colors}) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const n = Math.min(cap, mats.length);
    for (let i = 0; i < n; i++) m.setMatrixAt(i, mats[i]);
    if (colors) for (let i = 0; i < Math.min(n, colors.length); i++) m.setColorAt(i, colors[i]);
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, mat, cap]} frustumCulled={false} castShadow />;
};

const coinM = (x: number, y: number, z: number, ry = 0, rx = 0, s = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)), new THREE.Vector3(s, 1, s));

const itemsOf = (v: Scene["visual"]) =>
  (v.items ?? []).filter((x): x is Item => typeof x === "object" && x !== null && typeof (x as Item).value === "number" && Number.isFinite((x as Item).value)).slice(0, 4);

const fmt = (x: number) => (Math.abs(x) >= 1000 ? Math.round(x).toLocaleString("en-US") : String(x));

// ---------- 동전 탑 ----------
const Stack: React.FC<{items: Item[]; theme: Theme; lt: number}> = ({items, theme, lt}) => {
  const n = Math.max(1, items.length);
  const max = Math.max(...items.map((x) => Math.abs(x.value)), 1e-6);
  const gap = n <= 2 ? 1.25 : n === 3 ? 1.0 : 0.82;
  const r = n <= 2 ? 0.36 : n === 3 ? 0.3 : 0.25;
  const T = 0.085;
  const MAXC = 20;
  const base = -1.05;
  const plate = useRoundedBox(gap * n + 0.4, 0.16, 1.3, 0.06);
  const geo = useMemo(() => new THREE.CylinderGeometry(r, r, T * 0.9, 40), [r]);
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({color: GOLD, metalness: 1, roughness: 0.28, clearcoat: 0.5}), []);
  const counts = items.map((it) => clamp(Math.round((MAXC * Math.abs(it.value)) / max), 1, MAXC));
  const mats: THREE.Matrix4[] = [];
  items.forEach((_, i) => {
    const x = (i - (n - 1) / 2) * gap;
    for (let j = 0; j < counts[i]; j++) {
      const p = prog(lt, 0.25 + i * 0.2 + j * 0.045, 0.3);
      if (p <= 0) continue;
      const rest = base + T * (j + 0.5);
      const y = rest + (1 - easeIn(p) ** 0.5) * Math.min(1.8, Math.max(0.3, DROP_TOP - rest)) * (1 - p);
      mats.push(coinM(x + (rand(i * 97 + j) - 0.5) * 0.04, y, (rand(i * 31 + j) - 0.5) * 0.04, rand(j * 7 + i) * 6, 0, clamp(p * 6, 0.001)));
    }
  });
  const ink = theme.dark ? "#ffffff" : "#1F1A2E";
  return (
    <group rotation={[0.14, -0.32 + lt * 0.035, 0]}>
      <mesh geometry={plate} position={[0, base - 0.08, 0]} receiveShadow>
        <meshPhysicalMaterial color={theme.base} metalness={theme.metal} roughness={theme.rough} clearcoat={0.6} />
      </mesh>
      <Many geo={geo} mat={mat} mats={mats} cap={MAXC * 4} />
      {items.map((it, i) => {
        const x = (i - (n - 1) / 2) * gap;
        const done = prog(lt, 0.25 + i * 0.2 + counts[i] * 0.045 + 0.2, 0.3);
        return (
          <group key={i}>
            <Tag lines={[it.text ?? fmt(it.value)]} position={[x, base + counts[i] * T + 0.3, 0]} scale={(n >= 3 ? 0.88 : 1.1) * (0.7 + 0.3 * back(done, 2))} color={ink} opacity={done} size={110} />
            <Tag lines={[it.label]} position={[x, base - 0.42, 0.75]} scale={1.05} color={theme.dark ? "#C9D2E8" : "#4A4560"} opacity={clamp((lt - 0.1 - i * 0.2) / 0.3)} weight={800} />
          </group>
        );
      })}
    </group>
  );
};

// ---------- 흘러가는 동전 ----------
const Flow: React.FC<{items: Item[]; theme: Theme; lt: number}> = ({items, theme, lt}) => {
  const src = items[0];
  const dests = items.slice(1, 4);
  const nd = Math.max(1, dests.length);
  const r = 0.24;
  const N = 24;
  const sumD = dests.reduce((a, d) => a + Math.abs(d.value), 0);
  const denom = Math.max(Math.abs(src?.value ?? 0), sumD, 1e-6);
  const shares = dests.map((d) => Math.max(1, Math.round((N * Math.abs(d.value)) / denom)));
  const M = shares.reduce((a, b) => a + b, 0);
  const S0 = Math.max(N, M);
  const TS = 0.085;
  const TD = Math.min(0.085, 1.0 / Math.max(...shares, 1));
  const gap = nd <= 2 ? 1.3 : 1.0;
  const base = -1.05;
  const plate = useRoundedBox(gap * nd + 0.4, 0.16, 1.3, 0.06);
  const geo = useMemo(() => new THREE.CylinderGeometry(r, r, TS * 0.9, 40), []);
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({color: GOLD, metalness: 1, roughness: 0.28, clearcoat: 0.5}), []);
  // 비율대로 번갈아 보낼 순서
  const order = useMemo(() => {
    const out: number[] = [];
    const left = [...shares];
    const tot = M || 1;
    const got = shares.map(() => 0);
    for (let m = 0; m < M; m++) {
      let best = 0, bv = -1;
      left.forEach((l, k) => {
        if (l <= 0) return;
        const need = (shares[k] * (m + 1)) / tot - got[k];
        if (need > bv) { bv = need; best = k; }
      });
      out.push(best);
      left[best]--;
      got[best]++;
    }
    return out;
  }, [shares.join(","), M]);
  const srcPos = (q: number) => new THREE.Vector3(((q % 4) - 1.5) * 0.5, 0.25 + Math.floor(q / 4) * TS + TS / 2, -0.5);
  const destX = (k: number) => (k - (nd - 1) / 2) * gap;
  const step = Math.min(0.08, 1.8 / Math.max(M, 1));
  const FLY = 0.55;
  const mats: THREE.Matrix4[] = [];
  const arrived = shares.map(() => 0);
  const slot = shares.map(() => 0);
  const srcIn = prog(lt, 0.1, 0.4);
  for (let q = 0; q < S0; q++) {
    const m = S0 - 1 - q; // 맨 위 동전부터 떠남
    if (m < M && lt >= 0.7 + m * step) continue;
    const p = srcPos(q);
    mats.push(coinM(p.x, p.y + (1 - easeOut(srcIn)) * 1.2, p.z, rand(q) * 6, 0, Math.max(0.001, easeOut(srcIn))));
  }
  order.forEach((k, m) => {
    const j = slot[k]++;
    const t0 = 0.7 + m * step;
    const p = prog(lt, t0, FLY);
    if (p <= 0) return;
    const a = srcPos(S0 - 1 - m);
    const b = new THREE.Vector3(destX(k) + (rand(m * 13) - 0.5) * 0.03, base + TD * (j + 0.5), 0);
    if (p >= 1) {
      arrived[k]++;
      mats.push(coinM(b.x, b.y, b.z, rand(m) * 6, 0, 1));
      return;
    }
    const e = easeInOut(p);
    const mid = a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, 0.55, 0.3));
    const pos = new THREE.QuadraticBezierCurve3(a, mid, b).getPoint(e);
    mats.push(coinM(pos.x, pos.y, pos.z, rand(m) * 6, e * Math.PI * 3, 1));
  });
  const ink = theme.dark ? "#ffffff" : "#1F1A2E";
  const sub = theme.dark ? "#C9D2E8" : "#4A4560";
  const lastArrive = 0.7 + (M - 1) * step + FLY;
  return (
    <group rotation={[0.12, -0.18 + lt * 0.025, 0]}>
      <mesh geometry={plate} position={[0, base - 0.08, 0]} receiveShadow>
        <meshPhysicalMaterial color={theme.base} metalness={theme.metal} roughness={theme.rough} clearcoat={0.6} />
      </mesh>
      <Many geo={geo} mat={mat} mats={mats} cap={S0 + M + 4} />
      {src && <Tag lines={[src.label + (src.text ? ` ${src.text}` : "")]} position={[0, 1.0, -0.5]} scale={1.15} color={theme.accent} opacity={srcIn} />}
      <mesh position={[0, 0.2, -0.5]} rotation={[-Math.PI / 2, 0, 0]} scale={Math.max(0.001, easeOut(srcIn))}>
        <circleGeometry args={[1.15, 48]} />
        <meshStandardMaterial color={theme.base} metalness={theme.metal} roughness={theme.rough} transparent opacity={0.9} />
      </mesh>
      {dests.map((d, k) => (
        <group key={k}>
          <Tag lines={[d.label, d.text ?? fmt(d.value)]} position={[destX(k), base - 0.5, 0.75]} scale={nd >= 3 ? 0.95 : 1.1} color={arrived[k] >= shares[k] ? ink : sub} opacity={clamp((lt - 0.3 - k * 0.15) / 0.3)} size={76} />
          <mesh position={[destX(k), base + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[r * 1.05, r * 1.3, 40]} />
            <meshBasicMaterial color={theme.accent} transparent opacity={0.6 * clamp(1 - Math.abs(lt - lastArrive) * 2)} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

// ---------- N칸 중 몇 칸 ----------
const Fill: React.FC<{v: Scene["visual"]; theme: Theme; lt: number}> = ({v, theme, lt}) => {
  const total = clamp(Math.round(v.total ?? 100), 1, 100);
  const part = clamp(Math.round(v.part ?? 0), 0, total);
  const icon = v.icon ?? "person";
  // 칸 수가 적으면 그만큼 크게 그려 화면을 채운다 (10칸을 100칸 크기로 그리면 점처럼 보인다)
  const cols = total <= 20 ? 5 : 10;
  const rows = Math.ceil(total / cols);
  const colStep = Math.min(3.5 / cols, (3.1 / rows) * 0.9);
  const rowStep = Math.min(3.1 / rows, colStep * 1.3);
  const cy = -0.2;
  const body = useMemo(() => new THREE.CapsuleGeometry(0.22, 0.1, 6, 12), []);
  const head = useMemo(() => new THREE.SphereGeometry(0.15, 16, 12), []);
  const coin = useMemo(() => new THREE.CylinderGeometry(0.3, 0.3, 0.08, 32).rotateX(Math.PI / 2), []);
  const dot = useMemo(() => new THREE.SphereGeometry(0.3, 20, 16), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({roughness: 0.45, metalness: icon === "coin" ? 0.6 : 0.05}), [icon]);
  const accent = new THREE.Color(icon === "coin" ? GOLD : theme.accent);
  const muted = new THREE.Color(theme.dark ? "#3A4258" : "#B9B2CC");
  const fillDur = Math.min(1.6, 0.4 + part * 0.02);
  const bodies: THREE.Matrix4[] = [];
  const heads: THREE.Matrix4[] = [];
  const colors: THREE.Color[] = [];
  const unit = icon === "person" ? Math.min(rowStep * 1.08, colStep * 1.5) : Math.min(colStep, rowStep) * 1.62; // 아이콘 한 칸 크기
  for (let k = 0; k < total; k++) {
    const c = k % cols, r = Math.floor(k / cols);
    const x = (c - (cols - 1) / 2) * colStep;
    const y = cy + ((rows - 1) / 2 - r) * rowStep;
    const pin = back(prog(lt, 0.1 + k * 0.006, 0.35), 1.6);
    const on = k < part ? prog(lt, 0.6 + (k / Math.max(part, 1)) * fillDur, 0.2) : 0;
    const s = Math.max(0.001, pin * unit * (1 + 0.12 * on));
    const hop = on > 0 && on < 1 ? Math.sin(on * Math.PI) * rowStep * 0.25 : 0;
    colors.push(muted.clone().lerp(accent, on));
    if (icon === "person") {
      bodies.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.08 * s + hop, 0), new THREE.Quaternion(), new THREE.Vector3(s, s, s)));
      heads.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.33 * s + hop, 0), new THREE.Quaternion(), new THREE.Vector3(s, s, s)));
    } else {
      bodies.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + hop, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, icon === "coin" ? Math.sin(lt * 2 + k) * 0.4 : 0, 0)), new THREE.Vector3(s * 0.8, s * 0.8, s * 0.8)));
    }
  }
  return (
    <group rotation={[0.05, -0.22 + lt * 0.03, 0]}>
      <Many geo={icon === "person" ? body : icon === "coin" ? coin : dot} mat={mat} mats={bodies} cap={100} colors={colors} />
      {icon === "person" && <Many geo={head} mat={mat} mats={heads} cap={100} colors={colors} />}
    </group>
  );
};

export const SwarmStage: React.FC<{scene: Scene; theme: Theme; lt: number}> = ({scene, theme, lt}) => {
  const v = scene.visual;
  const mode = v.mode ?? (v.total ? "fill" : "stack");
  if (mode === "fill") return <Fill v={v} theme={theme} lt={lt} />;
  const items = itemsOf(v);
  if (mode === "flow" && items.length >= 2) return <Flow items={items} theme={theme} lt={lt} />;
  return <Stack items={items} theme={theme} lt={lt} />;
};
