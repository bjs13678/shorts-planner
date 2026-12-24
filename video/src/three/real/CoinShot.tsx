// 금화: 테두리 톱니·돋을새김·잔흠집까지 새긴 동전이 어두운 돌 위에서 돌다가 쌓인 더미 옆에 멈춘다. (실제 화폐가 아닌 가상의 동전)
import {useThree} from "@react-three/fiber";
import React, {useLayoutEffect, useMemo} from "react";
import * as THREE from "three";
import {easeInOut, lerp, prog, rand} from "../../anim";
import {Cine, useStudio} from "./cine";
import {blurField, canvas, fbm, grayMap, heightOf, noise3, normalMap, smooth} from "./maps";

const R = 0.5, T = 0.075;

function faceMaps() {
  const N = 1024;
  const {c, g} = canvas(N, N);
  const m = N / 2;
  g.fillStyle = "#000"; g.fillRect(0, 0, N, N);
  g.fillStyle = "#fff"; g.strokeStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineCap = "round";
  // 가장자리 턱과 구슬 줄
  g.lineWidth = 26; g.beginPath(); g.arc(m, m, m - 18, 0, 7); g.stroke();
  for (let i = 0; i < 96; i++) { const a = (i / 96) * Math.PI * 2; g.beginPath(); g.arc(m + Math.cos(a) * (m - 54), m + Math.sin(a) * (m - 54), 7.5, 0, 7); g.fill(); }
  // 둥글게 도는 글자
  const word = "MARKET  ECONOMY  ★  TRUST  ★  ";
  g.font = "800 54px Pretendard, sans-serif";
  [...word].forEach((ch, i) => { const a = (i / word.length) * Math.PI * 2 - Math.PI * 0.93; g.save(); g.translate(m + Math.cos(a) * (m - 104), m + Math.sin(a) * (m - 104)); g.rotate(a + Math.PI / 2); g.fillText(ch, 0, 0); g.restore(); });
  // 가운데: 오르는 막대와 화살표
  [[-150, 90], [-62, 150], [26, 215], [114, 290]].forEach(([x, h]) => { g.beginPath(); g.roundRect(m + x, m + 150 - h, 62, h, 10); g.fill(); });
  g.lineWidth = 24; g.lineJoin = "round"; g.beginPath(); g.moveTo(m - 190, m - 10); g.lineTo(m - 80, m - 95); g.lineTo(m, m - 60); g.lineTo(m + 128, m - 212); g.stroke();
  g.beginPath(); g.moveTo(m + 60, m - 214); g.lineTo(m + 134, m - 218); g.lineTo(m + 132, m - 144); g.stroke();
  // 월계 잎
  for (const s of [-1, 1]) for (let i = 0; i < 11; i++) { const a = Math.PI / 2 + s * (0.18 + i * 0.13); g.save(); g.translate(m + Math.cos(a) * 292, m + Math.sin(a) * 292); g.rotate(a + s * 0.75); g.beginPath(); g.ellipse(0, 0, 12, 34, 0, 0, 7); g.fill(); g.restore(); }
  const crisp = heightOf(c);
  const soft = blurField(crisp, N, N, 3, 2);
  const wide = blurField(crisp, N, N, 12, 2);
  const h = new Float32Array(N * N), ro = new Float32Array(N * N);
  // 잔흠집: 짧고 가는 선 수백 개
  const sc = canvas(N, N); sc.g.fillStyle = "#000"; sc.g.fillRect(0, 0, N, N);
  for (let i = 0; i < 520; i++) { const x = rand(i) * N, y = rand(i + 999) * N, a = rand(i + 77) * 7, l = 10 + rand(i + 5) ** 3 * 190; sc.g.strokeStyle = `rgba(255,255,255,${0.1 + rand(i + 3) * 0.5})`; sc.g.lineWidth = 0.6 + rand(i + 8) * 1.1; sc.g.beginPath(); sc.g.moveTo(x, y); sc.g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 3, y + Math.sin(a) * l * 0.5 - 3, x + Math.cos(a) * l, y + Math.sin(a) * l); sc.g.stroke(); }
  const scr = heightOf(sc.c);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const n = fbm(x / 60, y / 60, 3, 4);
    h[i] = soft[i] * 0.75 + wide[i] * 0.25 + noise3(x / 5, y / 5, 1) * 0.012 - scr[i] * 0.05;
    const low = 1 - smooth(0.1, 0.8, soft[i]); // 오목한 곳은 때가 껴서 덜 반짝인다
    ro[i] = 0.13 + low * 0.14 + smooth(0.4, 0.8, n) * 0.05 + scr[i] * 0.22;
  }
  return {nor: normalMap(h, N, N, 7), rough: grayMap(ro, N, N), };
}

function sideNormal() { // 옆면 톱니
  const W = 64, H = 32, h = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) h[y * W + x] = smooth(-0.5, 0.5, Math.sin((x / W) * Math.PI * 2)) * smooth(0, 0.14, y / H) * smooth(0, 0.14, 1 - y / H);
  const t = normalMap(h, W, H, 9, true); t.repeat.set(110, 1); return t;
}

function coinBody() { // 모서리를 둥글린 동전 옆면
  const pts: THREE.Vector2[] = []; const b = 0.012;
  for (let i = 0; i <= 5; i++) { const a = -Math.PI / 2 + (i / 5) * (Math.PI / 2); pts.push(new THREE.Vector2(R - b + Math.cos(a) * b, -T / 2 + b + Math.sin(a) * b)); }
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * (Math.PI / 2); pts.push(new THREE.Vector2(R - b + Math.cos(a) * b, T / 2 - b + Math.sin(a) * b)); }
  return new THREE.LatheGeometry(pts, 160);
}

// 동전 한 닢의 모양과 재질 (다른 장면에서도 쓴다)
export const COIN_R = R, COIN_T = T;
export function useCoin() {
  return useMemo(() => {
    const m = faceMaps(), base = {color: "#F2B84B", metalness: 1, envMapIntensity: 1};
    return {
      body: coinBody(), disc: new THREE.CircleGeometry(R - 0.0118, 128),
      gold: {
        face: new THREE.MeshPhysicalMaterial({...base, normalMap: m.nor, normalScale: new THREE.Vector2(1, 1), roughnessMap: m.rough, roughness: 1}),
        edge: new THREE.MeshPhysicalMaterial({...base, normalMap: sideNormal(), roughness: 0.22}),
      },
    };
  }, []);
}
export const CoinShot: React.FC<{lt: number; frame: number; samples: number}> = ({lt, frame, samples}) => {
  const {camera} = useThree();
  const {body, disc, gold} = useCoin();
  const stone = useMemo(() => { // 젖은 듯 반들거리는 검은 돌
    const N = 1024, h = new Float32Array(N * N), r = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const n = fbm(x / 90, y / 90, 9, 6), f = noise3(x / 3, y / 3, 4); h[y * N + x] = n * 0.6 + f * 0.05; r[y * N + x] = 0.16 + smooth(0.4, 0.62, fbm(x / 160 + 40, y / 160, 2, 5)) * 0.3 + f * 0.05; }
    return {n: normalMap(h, N, N, 1.6), r: grayMap(r, N, N)};
  }, []);
  useStudio(
    [
      {at: [-6, 5, 2], size: [3, 8], power: 13, color: "#FFF1DC"}, {at: [6, 3, -3], size: [2, 9], power: 15, color: "#CFE0FF"},
      {at: [0, 9, -1], size: [9, 3], power: 9, color: "#FFFFFF"}, {at: [2, 1.5, 8], size: [5, 1.2], power: 3, color: "#FFD9A6"},
    ], "#0A0B10", 0.95, lt * 0.12,
  );
  const Coin: React.FC<{pos: [number, number, number]; rot?: [number, number, number]; q?: THREE.Quaternion}> = ({pos, rot, q}) => (
    <group position={pos} rotation={rot} quaternion={q}>
      <mesh geometry={body} material={gold.edge} castShadow receiveShadow />
      <mesh geometry={disc} material={gold.face} position={[0, T / 2, 0]} rotation={[-Math.PI / 2, 0, 0]} castShadow receiveShadow />
      <mesh geometry={disc} material={gold.face} position={[0, -T / 2, 0]} rotation={[Math.PI / 2, 0, Math.PI]} />
    </group>
  );
  // 세워져 돌던 동전이 기울다 멈춘다
  const p = easeInOut(prog(lt, 0, 4.4));
  const spin = 10.5 * (1 - (1 - prog(lt, 0, 4.4)) ** 2.2) + 0.5;
  const lean = 0.07 + 0.05 * Math.sin(lt * 5) * (1 - p);
  const hero = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, spin - 10.75, 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - lean, 0, 0)));
  const stacks = useMemo(() => {
    const o: {pos: [number, number, number]; rot: [number, number, number]}[] = [];
    [[-1.15, -1.0, 9], [-0.1, -1.55, 13], [1.05, -1.2, 6]].forEach(([x, z, n], k) => { for (let i = 0; i < n; i++) o.push({pos: [x + (rand(i + k * 40) - 0.5) * 0.05, T / 2 + i * (T + 0.002), z + (rand(i + k * 40 + 7) - 0.5) * 0.05], rot: [0, rand(i + k * 9) * 6, 0]}); });
    o.push({pos: [1.02, 0.04, 0.5], rot: [0, 1.0, 0]}, {pos: [-1.05, 0.04, 0.1], rot: [0, 2.2, 0]}, {pos: [-0.72, 0.105, 0.42], rot: [0.0, 0.4, 0.14]}, {pos: [1.6, 0.04, -0.1], rot: [0, 4, 0]});
    return o;
  }, []);
  const k = easeInOut(prog(lt, 0, 5));
  useLayoutEffect(() => {
    camera.position.set(lerp(-0.85, 0.7, k), lerp(0.7, 1.12, k), lerp(3.5, 3.6, k));
    camera.lookAt(0, lerp(0.5, 0.56, k), -0.15);
    (camera as THREE.PerspectiveCamera).fov = 36;
    camera.updateProjectionMatrix();
  }, [camera, k]);
  return (
    <>
      <color attach="background" args={["#07080C"]} />
      <fog attach="fog" args={["#07080C", 4.5, 11]} />
      <directionalLight position={[-3, 5, 2.4]} intensity={2.6} color="#FFF0DA" castShadow userData={{soft: 0.9}} shadow-mapSize-width={2048} shadow-mapSize-height={2048} shadow-camera-left={-3} shadow-camera-right={3} shadow-camera-top={3} shadow-camera-bottom={-3} shadow-camera-near={0.5} shadow-camera-far={14} shadow-bias={-0.0006} shadow-normalBias={0.008} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[14, 14]} />
        <meshPhysicalMaterial color="#0C0D12" roughnessMap={stone.r} roughness={1} normalMap={stone.n} normalScale={new THREE.Vector2(0.35, 0.35)} clearcoat={0.6} clearcoatRoughness={0.18} />
      </mesh>
      {stacks.map((c, i) => <Coin key={i} {...c} />)}
      <Coin pos={[0, R * Math.cos(lean) + (T / 2) * Math.sin(lean), 0.25]} q={hero} />
      <Cine samples={samples} focus={new THREE.Vector3(0, 0.5, 0.3)} aperture={0.03} exposure={1.05} bloom={0.6} threshold={2.2} frame={frame} vignette={0.45} />
    </>
  );
};
