// object 장면: 뉴스에 나온 물건(차, 로봇, 기기, 건물…)을 기본 도형 조각으로 지어 보여 준다.
// 모형 좌표: 앞(얼굴)이 +x, 위가 +y, 카메라는 +z 쪽에서 본다. 크기는 자동으로 화면에 맞춘다.
import React, {useMemo} from "react";
import * as THREE from "three";
import {clamp, easeInOut, easeOut, lerp, prog} from "../anim";
import {Theme} from "../theme";
import type {Callout, Part, Scene} from "../types";
import {Glow, useRoundedBox} from "./props";
import {boxOf, expandParts, groupCenters, jointMatrix, partGeometry} from "./parts";
import {glowTexture, textTexture} from "./textures";
import {plate, uiCanvas} from "./ui";

const DEG = Math.PI / 180;
const FIT_W = 2.6; // 모형이 들어갈 가로
const FIT_H = 2.1; // 세로
const BASE_Y = -1.0; // 받침 윗면 높이

// 조각 하나의 반 크기 (회전이 있으면 넉넉하게)
function halfOf(p: Part): [number, number, number] {
  const s = p.size ?? [1, 1, 1];
  let h: [number, number, number];
  switch (p.shape) {
    case "sphere":
      h = [s[0], s[0], s[0]];
      break;
    case "capsule":
      h = [s[0], (s[1] ?? 1) / 2 + s[0], s[0]];
      break;
    case "cylinder":
    case "cone":
      h = [s[0], (s[1] ?? 1) / 2, s[0]];
      break;
    case "torus":
      h = [s[0] + (s[1] ?? 0.2), s[0] + (s[1] ?? 0.2), s[1] ?? 0.2];
      break;
    case "lathe":
    case "extrude":
    case "loft":
    case "tube": {
      const b = boxOf([{...p, pos: undefined, rot: undefined}]); // 가운데가 아닌 쪽으로 치우친 모양이라 넉넉하게
      h = [Math.max(-b.min.x, b.max.x), Math.max(-b.min.y, b.max.y), Math.max(-b.min.z, b.max.z)];
      break;
    }
    case "wheel":
      h = [s[0], s[0], (s[1] ?? 0.3) / 2];
      break;
    default:
      h = [(s[0] ?? 1) / 2, (s[1] ?? 1) / 2, (s[2] ?? 0.1) / 2];
  }
  if (p.rot && p.rot.some((r) => Math.abs(r) > 1)) {
    // 돌린 상자의 꼭짓점 8개로 실제 범위를 잰다
    const e = new THREE.Euler(...(p.rot.map((r) => r * DEG) as [number, number, number]));
    const out: [number, number, number] = [0, 0, 0];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const v = new THREE.Vector3(sx * h[0], sy * h[1], sz * h[2]).applyEuler(e);
      out[0] = Math.max(out[0], Math.abs(v.x));
      out[1] = Math.max(out[1], Math.abs(v.y));
      out[2] = Math.max(out[2], Math.abs(v.z));
    }
    return out;
  }
  return h;
}

export function fitOf(parts: Part[]) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    if (p.shape === "lathe" || p.shape === "extrude" || p.shape === "tube" || p.shape === "loft") {   // 한쪽으로 치우친 모양은 실제 범위로
      const b = boxOf([p]);
      b.min.toArray().forEach((q, k) => (lo[k] = Math.min(lo[k], q)));
      b.max.toArray().forEach((q, k) => (hi[k] = Math.max(hi[k], q)));
      continue;
    }
    const c = p.pos ?? [0, 0, 0];
    const h = halfOf(p);
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], c[k] - h[k]);
      hi[k] = Math.max(hi[k], c[k] + h[k]);
    }
  }
  if (!isFinite(lo[0])) return {s: 1, c: [0, 0, 0] as [number, number, number], h: 1};
  const w = Math.max(hi[0] - lo[0], hi[2] - lo[2]);
  const hgt = hi[1] - lo[1];
  const s = Math.min(FIT_W / Math.max(w, 1e-3), FIT_H / Math.max(hgt, 1e-3));
  // 가로·깊이는 가운데, 세로는 바닥이 받침에 닿게
  return {s, c: [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2] as [number, number, number], h: hgt * s};
}

// 실사풍에서만 쓰는 재질은 가장 가까운 것으로
const TOY: Record<string, {finish: Part["finish"]; color?: string}> = {plastic: {finish: "matte"}, steel: {finish: "metal", color: "#C9CED6"}, chrome: {finish: "metal", color: "#E4E8EE"}, brushed: {finish: "metal", color: "#BFC5CE"}, gold: {finish: "metal", color: "#E8B04A"}, copper: {finish: "metal", color: "#C87B4E"}, wood: {finish: "matte", color: "#A8713F"}, concrete: {finish: "matte", color: "#A3A39E"}, fabric: {finish: "matte"}, leather: {finish: "matte"}, carbon: {finish: "gloss", color: "#1D2026"}};
const plain = (p: Part): Part => { const t = p.finish ? TOY[p.finish] : undefined; return t ? {...p, finish: t.finish, color: p.color ?? t.color} : p; };

// 돌려 만든 모양·밀어낸 모양·관
const ShapePart: React.FC<{p: Part}> = ({p}) => {
  const geo = useMemo(() => partGeometry(p), [JSON.stringify(p)]); // eslint-disable-line
  return (
    <mesh geometry={geo} castShadow receiveShadow>
      <Mat finish={p.finish} color={p.color ?? "#FFFFFF"} />
    </mesh>
  );
};

const Mat: React.FC<{finish?: Part["finish"]; color: string; map?: THREE.Texture | null}> = ({finish, color, map}) => {
  switch (finish) {
    case "metal":
      return <meshPhysicalMaterial color={color} metalness={0.9} roughness={0.22} clearcoat={0.4} />;
    case "glass":
      return <meshPhysicalMaterial color={color} metalness={0.15} roughness={0.03} transparent opacity={0.5} clearcoat={1} envMapIntensity={2.2} depthWrite={false} />;
    case "glow":
      return <meshBasicMaterial color={color} toneMapped={false} />;
    case "rubber":
      return <meshStandardMaterial color={color} roughness={0.92} metalness={0} />;
    case "matte":
      return <meshStandardMaterial color={color} roughness={0.78} metalness={0.02} />;
    default:
      return <meshPhysicalMaterial color={color} map={map ?? null} roughness={0.28} metalness={0.05} clearcoat={0.9} clearcoatRoughness={0.15} />;
  }
};

// 화면 조각: 글자 또는 "face"(눈 깜빡이며 웃는 얼굴)
function screenTexture(text: string, bg: string, fg: string, t: number, canvas: HTMLCanvasElement) {
  const g = canvas.getContext("2d")!;
  const W = canvas.width;
  const H = canvas.height;
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  if (text === "face") {
    const blink = (t % 3.1) < 0.14 ? 0.12 : 1;
    g.fillStyle = fg;
    for (const x of [W * 0.33, W * 0.67]) {
      g.beginPath();
      g.ellipse(x, H * 0.42, W * 0.07, H * 0.16 * blink, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = fg;
    g.lineWidth = W * 0.045;
    g.lineCap = "round";
    g.beginPath();
    g.arc(W / 2, H * 0.55, W * 0.16, 0.2 * Math.PI, 0.8 * Math.PI);
    g.stroke();
    return;
  }
  g.fillStyle = fg;
  g.textAlign = "center";
  g.textBaseline = "middle";
  let size = H * 0.5;
  g.font = `900 ${size}px Pretendard`;
  while (size > 10 && g.measureText(text).width > W * 0.86) {
    size -= 4;
    g.font = `900 ${size}px Pretendard`;
  }
  g.fillText(text, W / 2, H / 2);
}

const ScreenPart: React.FC<{p: Part; t: number}> = ({p, t}) => {
  const [w, h] = [p.size[0] ?? 1, p.size[1] ?? 0.6];
  const canvas = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = Math.max(64, Math.round((512 * h) / w));
    return c;
  }, [w, h]);
  const tex = useMemo(() => {
    const x = new THREE.CanvasTexture(canvas);
    x.colorSpace = THREE.SRGBColorSpace;
    return x;
  }, [canvas]);
  screenTexture(p.text ?? "", p.color ?? "#0E1426", p.ink ?? "#7FE7FF", t, canvas);
  tex.needsUpdate = true;
  return (
    <mesh>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial map={tex} toneMapped={false} side={THREE.DoubleSide} />
    </mesh>
  );
};

// 휴대폰 화면(빛남)과 종이(빛을 받음)
const UiPart: React.FC<{p: Part}> = ({p}) => {
  const id = JSON.stringify(p), geo = useMemo(() => plate(p.size[0] ?? 1, p.size[1] ?? 0.6, p.round), [id]); // eslint-disable-line
  const tex = useMemo(() => { const x = new THREE.CanvasTexture(uiCanvas(p)); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; return x; }, [id]); // eslint-disable-line
  return <mesh geometry={geo} receiveShadow={!!p.ui?.paper}>{p.ui?.paper ? <meshStandardMaterial map={tex} roughness={0.9} side={THREE.DoubleSide} /> : <meshBasicMaterial map={tex} toneMapped={false} />}</mesh>;
};

const RoundPart: React.FC<{p: Part}> = ({p}) => {
  const [w, h, d] = [p.size[0] ?? 1, p.size[1] ?? 1, p.size[2] ?? 1];
  const geo = useRoundedBox(w, h, d, Math.min(w, h, d) * 0.28);
  return (
    <mesh geometry={geo} castShadow receiveShadow>
      <Mat finish={p.finish} color={p.color ?? "#FFFFFF"} />
    </mesh>
  );
};

const PartMesh: React.FC<{p: Part; t: number; roll: number}> = ({p, t, roll}) => {
  const s = p.size ?? [1, 1, 1];
  const col = p.color ?? "#FFFFFF";
  const rot = (p.rot ?? [0, 0, 0]).map((r) => r * DEG) as [number, number, number];
  let body: React.ReactNode;
  switch (p.shape) {
    case "round":
      body = <RoundPart p={p} />;
      break;
    case "screen":
      body = p.ui ? <UiPart p={p} /> : <ScreenPart p={p} t={t} />;
      break;
    case "lathe":
    case "extrude":
    case "loft":
    case "tube":
      body = <ShapePart p={p} />;
      break;
    case "sphere":
      body = (
        <mesh castShadow receiveShadow>
          <sphereGeometry args={[s[0], 48, 32]} />
          <Mat finish={p.finish} color={col} />
        </mesh>
      );
      break;
    case "capsule":
      body = (
        <mesh castShadow receiveShadow>
          <capsuleGeometry args={[s[0], s[1] ?? 1, 12, 32]} />
          <Mat finish={p.finish} color={col} />
        </mesh>
      );
      break;
    case "cylinder":
      body = (
        <mesh castShadow receiveShadow>
          <cylinderGeometry args={[s[0], s[0], s[1] ?? 1, 48]} />
          <Mat finish={p.finish} color={col} />
        </mesh>
      );
      break;
    case "cone":
      body = (
        <mesh castShadow receiveShadow>
          <coneGeometry args={[s[0], s[1] ?? 1, 48]} />
          <Mat finish={p.finish} color={col} />
        </mesh>
      );
      break;
    case "torus":
      body = (
        <mesh castShadow>
          <torusGeometry args={[s[0], s[1] ?? 0.1, 20, 64]} />
          <Mat finish={p.finish} color={col} />
        </mesh>
      );
      break;
    case "wheel": {
      // 바퀴: 축이 z방향(옆면이 카메라를 봄). 고무 타이어 + 금속 휠, 달릴 때 굴러간다
      const r = s[0];
      const w = s[1] ?? r * 0.6;
      body = (
        <group rotation={[0, 0, -roll / Math.max(r, 0.05)]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[r, r, w, 40]} />
            <meshStandardMaterial color="#1B1C20" roughness={0.9} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[r * 0.62, r * 0.62, w * 1.04, 32]} />
            <meshPhysicalMaterial color={p.color ?? "#C9CED8"} metalness={0.85} roughness={0.25} />
          </mesh>
          {[0, 1, 2, 3, 4].map((k) => (
            <mesh key={k} rotation={[0, 0, (k * Math.PI * 2) / 5]} position={[0, 0, 0]}>
              <boxGeometry args={[r * 0.12, r * 1.15, w * 1.08]} />
              <meshStandardMaterial color="#2A2C33" roughness={0.5} />
            </mesh>
          ))}
        </group>
      );
      break;
    }
    default:
      body = (
        <mesh castShadow receiveShadow>
          <boxGeometry args={[s[0] ?? 1, s[1] ?? 1, s[2] ?? 1]} />
          <Mat finish={p.finish} color={col} />
        </mesh>
      );
  }
  return (
    <group position={p.pos ?? [0, 0, 0]} rotation={rot}>
      {body}
    </group>
  );
};

// 두 점을 잇는 가는 막대 (설명 선)
const Segment: React.FC<{a: THREE.Vector3; b: THREE.Vector3; color: string; opacity: number}> = ({a, b, color, opacity}) => {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = d.length();
  if (len < 1e-4) return null;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  return (
    <mesh position={mid} quaternion={q}>
      <cylinderGeometry args={[0.014, 0.014, len, 6]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} toneMapped={false} depthTest={false} />
    </mesh>
  );
};

const Label: React.FC<{text: string; theme: Theme; position: THREE.Vector3; opacity: number; scale: number}> = ({text, theme, position, opacity, scale}) => {
  const map = useMemo(
    () => textTexture([text], {w: 720, h: 150, size: 66, weight: 900, color: theme.dark ? "#FFFFFF" : "#1F1A2E", bg: theme.dark ? "rgba(10,14,30,0.88)" : "rgba(255,255,255,0.95)", radius: 40, padX: 36}),
    [text, theme.dark],
  );
  const w = 1.3 * scale;
  return (
    <sprite position={position} scale={[w, (w * 150) / 720, 1]} renderOrder={10}>
      <spriteMaterial map={map} transparent opacity={opacity} depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  );
};

export function calloutTimes(scene: Scene, n: number) {
  // 모형이 돌거나 달려 들어와 자리를 잡은 뒤부터 하나씩
  const span = scene.speech_end - scene.start;
  const first = Math.min(1.9, span * 0.4); // 2~3초짜리 짧은 장면에서도 읽을 틈이 있게
  return Array.from({length: n}, (_, i) => first + (i * Math.max(0.6, span - first - 0.6)) / Math.max(1, n));
}

// 모형이 놓이는 자세 (장면 안 시간 lt)
function poseOf(motion: string | undefined, lt: number, len = 9) {
  switch (motion) {
    case "drive": {
      // 왼쪽에서 달려 들어와 멈춘 뒤 비스듬히 돌아선다
      const k = easeOut(prog(lt, 0, 1.6));
      const x = lerp(-4.2, 0, k);
      const turn = easeInOut(prog(lt, 1.7, 0.9));
      return {x, y: 0, yaw: lerp(0, -0.55, turn) + 0.12 * Math.sin(lt * 0.5) * turn, roll: x, bank: 0};
    }
    case "fly": {
      const k = easeOut(prog(lt, 0, 1.5));
      return {x: lerp(-3, 0, k), y: lerp(-1.2, 0.25, k) + 0.08 * Math.sin(lt * 1.6), yaw: -0.4 + 0.15 * Math.sin(lt * 0.5), roll: 0, bank: lerp(0.35, 0.05, k) + 0.04 * Math.sin(lt * 1.3)};
    }
    case "float":
      return {x: 0, y: 0.15 + 0.1 * Math.sin(lt * 1.4), yaw: -0.5 + lt * 0.35, roll: 0, bank: 0.05 * Math.sin(lt)};
    default: {
      // turntable: 한 바퀴 돌며 등장한 뒤 비스듬한 각도에서 천천히 흔들린다. 짧은 장면(5초 미만)은 돌다가 끝나지 않게 조금만 돈다
      const spin = lerp(len < 5 ? -0.5 : -Math.PI * 2, 0, easeOut(prog(lt, 0, 2.0)));
      return {x: 0, y: 0, yaw: -0.55 + spin + 0.22 * Math.sin(lt * 0.55), roll: 0, bank: 0};
    }
  }
}

export const ObjectStage: React.FC<{scene: Scene; theme: Theme; lt: number}> = ({scene, theme, lt}) => {
  const v = scene.visual;
  const partsId = JSON.stringify(v.parts ?? []);
  const {parts, fit} = useMemo(() => {
    const flat = expandParts(v.parts ?? []).slice(0, 160).map(plain), f = fitOf(flat);
    if (v.view !== "top" || f.h > 0.3 || v.joints?.length) return {parts: flat, fit: f};
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 64 * DEG);   // 누워 있는 종이·카드는 글이 읽히게 카메라 쪽으로 세운다
    const up = flat.map((p) => {
      const e = new THREE.Euler().setFromQuaternion(q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...((p.rot ?? [0, 0, 0]).map((r) => r * DEG) as [number, number, number])))));
      return {...p, pos: new THREE.Vector3(...(p.pos ?? [0, 0, 0])).applyQuaternion(q).toArray() as [number, number, number], rot: [e.x / DEG, e.y / DEG, e.z / DEG] as [number, number, number]};
    });
    return {parts: up, fit: fitOf(up)};
  }, [partsId, v.view]); // eslint-disable-line
  const centers = useMemo(() => groupCenters(parts), [parts]);
  const joint = (group?: string) => jointMatrix(group, v.joints, (group && centers.get(group)) || new THREE.Vector3(), lt);
  const shadow = useMemo(() => glowTexture("#000000"), []);
  const halo = useMemo(() => glowTexture(theme.accent), [theme.accent]);
  const pose = poseOf(v.motion, lt, scene.end - scene.start);
  const callouts: Callout[] = (v.callouts ?? []).slice(0, 3);
  const times = calloutTimes(scene, callouts.length);
  const base = useRoundedBox(3.6, 0.22, 2.2, 0.1);

  // 모형 좌표 → 무대 좌표 (자세 q)
  const toStage = (p: [number, number, number], q = pose) => {
    const local = new THREE.Vector3((p[0] - fit.c[0]) * fit.s, (p[1] - fit.c[1]) * fit.s, (p[2] - fit.c[2]) * fit.s);
    local.applyEuler(new THREE.Euler(0, q.yaw, q.bank));
    return local.add(new THREE.Vector3(q.x, BASE_Y + q.y, 0));
  };
  const settled = poseOf(v.motion, 12);

  // 설명 꼬리표 자리: 가리키는 곳이 오른쪽이면 오른쪽, 같은 쪽끼리는 위아래로 벌린다
  const used: Record<string, number[]> = {L: [], R: []};
  const labels = callouts.map((c, i) => {
    const at = new THREE.Vector3(...c.at).applyMatrix4(joint(c.group)).toArray() as [number, number, number];
    const anchor = toStage(at);
    const rest = toStage(c.at, settled); // 꼬리표 쪽은 자리 잡은 자세 기준 (돌 때 왔다 갔다 하지 않게)
    const side = rest.x >= 0 ? "R" : "L";
    let y = clamp(rest.y + 0.45, -0.6, 1.1);
    for (const u of used[side]) if (Math.abs(u - y) < 0.42) y = u - 0.42;
    used[side].push(y);
    const pos = new THREE.Vector3(side === "R" ? 1.22 : -1.22, y, 0.9);
    return {c, anchor, pos, side, at: times[i]};
  });

  const isRoad = v.motion === "drive";
  return (
    <group>
      {theme.dark ? (
        <Glow color={theme.accent} size={5.5} opacity={0.32} z={-1.4} />
      ) : (
        // 밝은 배경에서는 빛을 더해도 안 보이므로 강조색 동그라미를 깔아 흰 모형이 떠 보이게 한다
        <mesh position={[0, 0.2, -1.4]}>
          <planeGeometry args={[6, 6]} />
          <meshBasicMaterial map={halo} transparent opacity={0.55} depthWrite={false} toneMapped={false} />
        </mesh>
      )}
      {/* 받침: 달리는 모형은 도로, 아니면 둥근 받침대 */}
      {isRoad ? (
        <group position={[0, BASE_Y - 0.06, 0]}>
          <mesh receiveShadow>
            <boxGeometry args={[9, 0.1, 2.2]} />
            <meshStandardMaterial color={theme.dark ? "#1E2233" : "#D9D4E6"} roughness={0.8} />
          </mesh>
          {Array.from({length: 9}, (_, k) => (
            <mesh key={k} position={[k * 1.1 - 4.4, 0.055, 0]}>
              <boxGeometry args={[0.5, 0.01, 0.07]} />
              <meshBasicMaterial color={theme.dark ? "#FFFFFF" : "#FFFFFF"} toneMapped={false} />
            </mesh>
          ))}
        </group>
      ) : (
        <group position={[0, BASE_Y - 0.11, 0]}>
          <mesh geometry={base} receiveShadow castShadow>
            <meshPhysicalMaterial color={theme.base} metalness={theme.metal} roughness={theme.rough} clearcoat={0.8} />
          </mesh>
          <mesh position={[0, 0.115, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[1.15, 1.2, 64]} />
            <meshBasicMaterial color={theme.accent} toneMapped={false} transparent opacity={0.85} />
          </mesh>
        </group>
      )}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[pose.x, BASE_Y + 0.005, 0]}>
        <planeGeometry args={[3.4, 2.0]} />
        <meshBasicMaterial map={shadow} transparent opacity={theme.dark ? 0.6 : 0.35} depthWrite={false} />
      </mesh>
      {/* 모형 */}
      <group position={[pose.x, BASE_Y + pose.y, 0]} rotation={[0, pose.yaw, pose.bank]}>
        <group scale={fit.s} position={[-fit.c[0] * fit.s, -fit.c[1] * fit.s, -fit.c[2] * fit.s]}>
          {parts.map((p, i) =>
            p.group && v.joints?.length ? (
              <group key={i} matrixAutoUpdate={false} ref={(g) => { if (g) { g.matrix.copy(joint(p.group)); g.matrixWorldNeedsUpdate = true; } }}>
                <PartMesh p={p} t={lt} roll={pose.roll / fit.s} />
              </group>
            ) : (
              <PartMesh key={i} p={p} t={lt} roll={pose.roll / fit.s} />
            ),
          )}
        </group>
      </group>
      {/* 설명 꼬리표 */}
      {labels.map(({c, anchor, pos, side, at}, i) => {
        const a = easeOut(prog(lt, at, 0.45));
        if (a <= 0) return null;
        const edge = pos.clone().add(new THREE.Vector3(side === "R" ? -0.56 : 0.56, 0, 0));
        const end = anchor.clone().lerp(edge, a);
        return (
          <group key={i}>
            <mesh position={anchor} renderOrder={9}>
              <sphereGeometry args={[0.06 + 0.02 * Math.sin(lt * 6), 16, 16]} />
              <meshBasicMaterial color={theme.accent} toneMapped={false} depthTest={false} />
            </mesh>
            <Segment a={anchor} b={end} color={theme.accent} opacity={a} />
            <Label text={c.text} theme={theme} position={pos} opacity={a} scale={0.85 + 0.15 * a} />
          </group>
        );
      })}
    </group>
  );
};
