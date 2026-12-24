// 실사풍 장면들이 같이 쓰는 재료: 카메라, 해(그림자 빛), 바닥, 여러 개 찍기, 거울 바닥
import {useThree} from "@react-three/fiber";
import React, {useLayoutEffect, useMemo} from "react";
import * as THREE from "three";
import {clamp, easeInOut, lerp, prog, rand} from "../../anim";
import {glowTexture} from "../textures";
import {canvas, canvasMap, fbm, grayMap, noise3, normalMap, smooth} from "./maps";

export type ShotProps = {lt: number; frame: number; samples: number; len: number};
export type V3 = [number, number, number];
export const phys = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(o);
export const v2 = (n: number) => new THREE.Vector2(n, n);
export const mix3 = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
// 처음부터 끝까지 멈추지 않고 부드럽게 (끝에서 살짝 느려짐)
export const glide = (lt: number, len: number) => { const p = prog(lt, 0, len); return 0.55 * p + 0.45 * easeInOut(p); };

export function useCam(pos: V3, look: V3, fov: number) {
  const {camera} = useThree();
  useLayoutEffect(() => {
    camera.position.set(...pos); camera.lookAt(...look);
    (camera as THREE.PerspectiveCamera).fov = fov; camera.updateProjectionMatrix();
  }, [camera, ...pos, ...look, fov]); // eslint-disable-line
}

export const Sun: React.FC<{at: V3; power: number; color?: string; soft?: number; box?: number; map?: number; far?: number}> = ({at, power, color = "#FFFFFF", soft = 0.7, box = 3.4, map = 2048, far = 30}) => (
  <directionalLight position={at} intensity={power} color={color} castShadow userData={{soft}} shadow-mapSize-width={map} shadow-mapSize-height={map} shadow-camera-left={-box} shadow-camera-right={box} shadow-camera-top={box} shadow-camera-bottom={-box} shadow-camera-near={0.3} shadow-camera-far={far} shadow-bias={-0.0005} shadow-normalBias={0.008 * (box / 3.4)} />
);

export const place = (x: number, y: number, z: number, ry = 0, s: number | V3 = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), typeof s === "number" ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));
export const Inst: React.FC<{geo: THREE.BufferGeometry; mat: THREE.Material; at: THREE.Matrix4[]; colors?: string[]; shadow?: boolean}> = ({geo, mat, at, colors, shadow = true}) => {
  const mesh = useMemo(() => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, at.length));
    at.forEach((x, i) => m.setMatrixAt(i, x));
    if (colors) at.forEach((_, i) => m.setColorAt(i, new THREE.Color(colors[i % colors.length])));
    m.castShadow = m.receiveShadow = shadow; m.frustumCulled = false; return m;
  }, [geo, mat, at, colors, shadow]);
  return <primitive object={mesh} />;
};

// 두 점을 잇는 막대 행렬 (철탑·전선)
export const bar = (a: V3, b: V3, w: number) => {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p);
  return new THREE.Matrix4().compose(p.clone().add(q).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), new THREE.Vector3(w, d.length(), w));
};

type FloorKind = "stone" | "wood" | "parquet" | "concrete" | "dirt";
export function useFloor(kind: FloorKind) {
  return useMemo(() => {
    const N = 1024, h = new Float32Array(N * N), r = new Float32Array(N * N), {c, g} = canvas(N, N), im = g.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, o = ((N - 1 - y) * N + x) * 4;
      let col: V3 = [14, 15, 20], hh = 0, rr = 0.4;
      const f = noise3(x / 3, y / 3, 4);
      if (kind === "stone") { const n = fbm(x / 90, y / 90, 9, 5); hh = n * 0.6 + f * 0.05; rr = 0.15 + smooth(0.4, 0.62, fbm(x / 160 + 40, y / 160, 2, 4)) * 0.28 + f * 0.05; col = [13 + n * 8, 14 + n * 8, 19 + n * 9]; }
      else if (kind === "concrete") { const n = fbm(x / 130, y / 130, 3, 5); hh = n * 0.5 + f * 0.12; const wet = smooth(0.38, 0.74, fbm(x / 210 + 9, y / 210, 5, 4)); rr = lerp(0.8, 0.12, wet); const b = lerp(70 + n * 50, 34 + n * 24, wet); col = [b, b, b * 1.03]; hh *= 1 - wet * 0.8; }
      else if (kind === "dirt") { const n = fbm(x / 60, y / 60, 6, 6); hh = n + f * 0.45; rr = 0.95; col = [112 + n * 62 + f * 20, 66 + n * 42 + f * 14, 40 + n * 26 + f * 9]; }
      else { // 나무: 널빤지마다 색이 조금씩 다르고 결이 길게 흐른다
        const pw = kind === "parquet" ? 64 : 256, ph = kind === "parquet" ? 512 : 4096, row = Math.floor(x / pw), yy = y + rand(row * 7 + 1) * 997, k = Math.floor(yy / ph), id = row * 31 + k * 17, tone = rand(id + 5);
        const gr = fbm(x / 9 + id * 3, y / 170 + id, 2, 4), ring = 0.5 + 0.5 * Math.sin((x / 13 + fbm(x / 70 + id, y / 260, 7, 3) * 14 + id));
        const gap = Math.min(x % pw, pw - (x % pw)) < 1.2 || (kind === "parquet" && yy % ph < 2) ? 1 : 0;
        hh = gr * 0.12 - gap * 1.2; rr = (kind === "parquet" ? 0.13 : 0.3) + gr * 0.12 + gap * 0.3;
        const d = 0.72 + tone * 0.26 + (gr - 0.5) * 0.35 + ring * 0.08 - gap * 0.6, B: V3 = kind === "parquet" ? [196, 136, 78] : [104, 58, 32];
        col = [B[0] * d, B[1] * d, B[2] * d];
      }
      h[i] = hh; r[i] = rr; im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2]; im.data[o + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    const map = canvasMap(c), nor = normalMap(h, N, N, {stone: 1.6, concrete: 2.2, dirt: 5, wood: 2, parquet: 1.4}[kind], true), ro = grayMap(r, N, N, true);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    return {map, nor, ro};
  }, [kind]);
}
export const Floor: React.FC<{kind: FloorKind; size?: number; repeat?: number; mirror?: number; bump?: number; env?: number; y?: number; turn?: number; tint?: string}> = ({kind, size = 16, repeat = 1, mirror = 0, bump = 0.4, env = 1, y = 0, turn = 0, tint = "#FFFFFF"}) => {
  const f = useFloor(kind);
  useMemo(() => [f.map, f.nor, f.ro].forEach((t) => { t.repeat.set(repeat, repeat); if (kind === "dirt") { t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.offset.set(0.37, 0.21); } }), [f, repeat, kind]);
  return ( // mirror: 바닥을 조금 비치게 해 아래에 뒤집어 놓은 물건이 반사처럼 보이게 한다
    <mesh rotation={[-Math.PI / 2, 0, turn]} position={[0, y, 0]} receiveShadow renderOrder={1}>
      <planeGeometry args={[size, size]} />
      <meshPhysicalMaterial map={f.map} normalMap={f.nor} normalScale={v2(bump)} roughnessMap={f.ro} roughness={1} color={tint} envMapIntensity={env} transparent={mirror > 0} opacity={1 - mirror} />
    </mesh>
  );
};
export const Mirror: React.FC<{children: React.ReactNode}> = ({children}) => (<><group>{children}</group><group scale={[1, -1, 1]}>{children}</group></>);

// 뒤에서 번지는 빛, 빛망울
export const Haze: React.FC<{at: V3; size: [number, number]; color: string; a: number}> = ({at, size, color, a}) => {
  const t = useMemo(() => glowTexture("#ffffff"), []);
  return <sprite position={at} scale={[size[0], size[1], 1]}><spriteMaterial map={t} color={color} transparent opacity={a} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} fog={false} /></sprite>;
};
export const Bokeh: React.FC<{n: number; z: number; w: number; y: [number, number]; size: number; colors: string[]; a?: number; seed?: number; blink?: number}> = ({n, z, w, y, size, colors, a = 0.3, seed = 0, blink}) => {
  const tex = useMemo(() => {
    const {c, g} = canvas(128, 128); const r = g.createRadialGradient(64, 64, 0, 64, 64, 63);
    r.addColorStop(0, "rgba(255,255,255,.6)"); r.addColorStop(0.85, "rgba(255,255,255,.78)"); r.addColorStop(0.94, "#fff"); r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
  }, []);
  return <>{Array.from({length: n}, (_, i) => {
    const s = size * (0.5 + rand(i + seed + 9)), on = blink === undefined ? 1 : clamp(1 - Math.abs(((blink * (0.5 + rand(i + seed + 3)) + rand(i + seed) * 9) % 3) - 0.1) * 9) * 5;
    return <sprite key={i} position={[(rand(i + seed) - 0.5) * w, lerp(y[0], y[1], rand(i + seed + 50)), z - rand(i + seed + 70)]} scale={[s, s, 1]}>
      <spriteMaterial map={tex} color={new THREE.Color(colors[i % colors.length]).multiplyScalar((0.4 + rand(i + seed + 30)) * 1.6 * on)} transparent opacity={a} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} fog={false} />
    </sprite>;
  })}</>;
};
