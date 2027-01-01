// 사건 창고 넷째: 탁구공이 탁구대 위를 오감 (실제 크기 비율, 1칸 = 10cm, 느린 화면).
import {useThree} from "@react-three/fiber";
import React, {useMemo, useRef} from "react";
import * as THREE from "three";
import {easeInOut, lerp, prog} from "../../anim";
import {Cine, useStudio} from "./cine";
import {Bokeh, glide, Haze, phys, ShotProps, Sun, useCam, V3} from "./kit";
import {canvas, canvasMap, fbm} from "./maps";

const L = 13.7, W = 7.625, TOP = 7.6, NET = 1.525, R = 0.235; // 탁구대 반길이·반너비·높이, 네트 높이, 공 반지름
const SLOW = 0.6, G = 98.1 * SLOW * SLOW, FLY = 0.6, UP = 0.2, LEG = FLY + UP; // 친 뒤 탁구대에 닿기까지, 튀어서 라켓에 닿기까지
export const PING_HIT = 1.3; // 내 쪽 탁구대에 튀는 때 (소리도 같은 때)
const FAR0 = PING_HIT - FLY; // 건너편 선수가 치는 때
// 칠 때마다 조금씩 다른 자리로: [라켓 x, 높이, 튀는 x, 튀는 z]
const NEAR = [[3.1, 10.1, -3.6, 8.6], [3.9, 10.3, -1.6, 9.4], [2.6, 9.9, -4.4, 8.2], [3.5, 10.2, -2.4, 9.0]];
const FAR = [[-4.7, 10.3, 1.9, 6.6], [-3.1, 10.5, 2.7, 7.4], [-5.5, 10.1, 1.3, 6.2], [-3.9, 10.4, 2.3, 7.0]];
const pick = (a: number[][], n: number) => a[((n % 4) + 4) % 4];
const ZN = 15.2, ZF = 16.4;
const nearHit = (n: number): V3 => [pick(NEAR, n)[0], pick(NEAR, n)[1], ZN], farHit = (n: number): V3 => [pick(FAR, n)[0], pick(FAR, n)[1], -ZF];
const toss = (a: V3, b: V3, t: number, T: number): V3 => [lerp(a[0], b[0], t / T), a[1] + ((b[1] - a[1]) / T + (G * T) / 2) * t - (G * t * t) / 2, lerp(a[2], b[2], t / T)];
export function pingAt(t: number): V3 {
  const s = (t - FAR0) / (2 * LEG), n = Math.floor(s), d = (s - n) * 2 * LEG;
  const a = farHit(n), b = nearHit(n), c = farHit(n + 1), p: V3 = [pick(FAR, n)[2], TOP + R, pick(FAR, n)[3]], q: V3 = [pick(NEAR, n)[2], TOP + R, -pick(NEAR, n)[3]];
  return d < FLY ? toss(a, p, d, FLY) : d < LEG ? toss(p, b, d - FLY, UP) : d < LEG + FLY ? toss(b, q, d - LEG, FLY) : toss(q, c, d - LEG - FLY, UP);
}
// 라켓 길: 공을 맞히는 자리를 지나며 휘두르고 준비 자리로 돌아간다. side 1 = 내 쪽, -1 = 건너편
function bat(t: number, side: 1 | -1): {p: V3; turn: number} {
  const at0 = side === 1 ? FAR0 + LEG : FAR0, n = Math.round((t - at0) / (2 * LEG)), d = t - at0 - n * 2 * LEG, h = side === 1 ? nearHit(n) : farHit(n);
  const rest = (m: number): V3 => { const q = side === 1 ? nearHit(m) : farHit(m); return [lerp(q[0], side * 3, 0.5) + side * 0.9, 9.0, side * (ZN + 2.6)]; };
  const back: V3 = [h[0] + side * 1.9, h[1] - 1.5, h[2] + side * 2.7], done: V3 = [h[0] - side * 2.3, h[1] + 2.0, h[2] - side * 1.8];
  const mix = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  if (d < -0.22) return {p: mix(rest(n), back, easeInOut(prog(d, -0.72, 0.5))), turn: -0.35 * easeInOut(prog(d, -0.72, 0.5))};
  if (d < 0) { const k = ((d + 0.22) / 0.22) ** 1.5; return {p: mix(back, h, k), turn: lerp(-0.35, 0, k)}; }
  if (d < 0.22) { const k = 1 - (1 - d / 0.22) ** 2; return {p: mix(h, done, k), turn: 0.8 * k}; }
  const k = easeInOut(prog(d, 0.22, 0.55));
  return {p: mix(done, rest(n + 1), k), turn: 0.8 * (1 - k)};
}

const Bat: React.FC<{side: 1 | -1}> = ({side}) => {
  const m = useMemo(() => ({red: phys({color: "#B3141E", roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.5}), black: phys({color: "#101114", roughness: 0.55}), wood: phys({color: "#B98449", roughness: 0.55}), grip: phys({color: "#8A5A2E", roughness: 0.6}), sleeve: phys({color: side === 1 ? "#15233F" : "#B9C3D6", roughness: 0.85}), skin: phys({color: "#A8704E", roughness: 0.6})}), [side]);
  return (
    <group rotation={[0, 0, side === 1 ? -0.95 : 0.95]}>
      <mesh material={m.red} position={[0, 0, 0.055]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 1.05]} castShadow><cylinderGeometry args={[0.78, 0.78, 0.05, 72]} /></mesh>
      <mesh material={m.wood} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 1.05]} castShadow><cylinderGeometry args={[0.79, 0.79, 0.065, 72]} /></mesh>
      <mesh material={m.black} position={[0, 0, -0.055]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 1.05]}><cylinderGeometry args={[0.78, 0.78, 0.05, 72]} /></mesh>
      <mesh material={m.grip} position={[0, -1.2, 0]} castShadow><boxGeometry args={[0.28, 1.0, 0.22]} /></mesh>
      {/* 손과 소매: 초점 밖이라 어림만 한다 */}
      <mesh material={m.skin} position={[0, -1.3, 0]} castShadow><sphereGeometry args={[0.48, 24, 18]} /></mesh>
      {side === 1 && <><mesh material={m.skin} position={[0, -2.2, 0.3]} rotation={[-0.3, 0, 0]}><cylinderGeometry args={[0.3, 0.36, 1.6, 20]} /></mesh>
        <mesh material={m.sleeve} position={[0, -4.3, 1.0]} rotation={[-0.3, 0, 0]}><capsuleGeometry args={[0.55, 3.2, 8, 20]} /></mesh></>}
    </group>
  );
};

// 두 점을 잇는 팔·다리
const Limb: React.FC<{a: V3; b: V3; r: number; m: THREE.Material}> = ({a, b, r, m}) => {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), n = d.length();
  return <mesh material={m} position={A.clone().addScaledVector(d, 0.5)} quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())} scale={[r, n, r]} castShadow><cylinderGeometry args={[1, 1, 1, 20]} /></mesh>;
};

export const PingPong: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), ball = useRef<THREE.Group>(null), near = useRef<THREE.Group>(null), far = useRef<THREE.Group>(null);
  const m = useMemo(() => {
    const top = canvas(1024, 1840), g = top.g; // 윗면: 짙은 파랑에 아주 고운 결, 흰 줄
    const im = g.createImageData(1024, 1840);
    for (let y = 0; y < 1840; y++) for (let x = 0; x < 1024; x++) { const v = 0.9 + 0.2 * fbm(x / 7, y / 7, 2, 3), o = (y * 1024 + x) * 4; im.data[o] = 15 * v; im.data[o + 1] = 56 * v; im.data[o + 2] = 112 * v; im.data[o + 3] = 255; }
    g.putImageData(im, 0, 0);
    g.fillStyle = "#EEF2F6"; const e = (1024 / 152.5) * 2;
    g.fillRect(0, 0, 1024, e); g.fillRect(0, 1840 - e, 1024, e); g.fillRect(0, 0, e, 1840); g.fillRect(1024 - e, 0, e, 1840); g.fillRect(512 - 1.2, 0, 2.4, 1840);
    const n = canvas(64, 64); n.g.strokeStyle = "#0B0F16"; n.g.lineWidth = 9; n.g.strokeRect(0, 0, 64, 64);
    const net = canvasMap(n.c); net.wrapS = net.wrapT = THREE.RepeatWrapping; net.repeat.set(122, 10); net.anisotropy = 8;
    const mat = canvas(512, 512), gi = mat.g.createImageData(512, 512);
    for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) { const v = 0.75 + 0.5 * fbm(x / 5, y / 5, 9, 4), o = (y * 512 + x) * 4; gi.data[o] = 128 * v; gi.data[o + 1] = 26 * v; gi.data[o + 2] = 32 * v; gi.data[o + 3] = 255; }
    mat.g.putImageData(gi, 0, 0);
    const floor = canvasMap(mat.c); floor.wrapS = floor.wrapT = THREE.RepeatWrapping; floor.repeat.set(9, 9);
    return {
      top: phys({map: canvasMap(top.c), roughness: 0.36, clearcoat: 0.25, clearcoatRoughness: 0.4}), side: phys({color: "#0B2A5C", roughness: 0.5}), tape: phys({color: "#F4F6F8", roughness: 0.7}),
      net: new THREE.MeshStandardMaterial({map: net, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.9}), steel: phys({color: "#20242C", roughness: 0.35, metalness: 0.7}), floor: phys({map: floor, roughness: 0.75, envMapIntensity: 0.5}),
      ball: phys({color: "#FFFFFF", roughness: 0.42, clearcoat: 0.15, emissive: "#FFFFFF", emissiveIntensity: 0.16}), shirt: phys({color: "#C4CEE0", roughness: 0.85}), skin: phys({color: "#C98F6C", roughness: 0.7, emissive: "#8A5638", emissiveIntensity: 0.35}), dark: phys({color: "#171A24", roughness: 0.85}),
    };
  }, []);
  const cam = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  if (cam.far !== 260) { cam.near = 0.5; cam.far = 260; cam.updateProjectionMatrix(); } // 경기장이 커서 멀리까지 본다
  const now = pingAt(lt), nb = bat(lt, 1), fb = bat(lt, -1), sway = bat(lt - 0.06, -1).p[0] * 0.5 + 0.6, wrist = new THREE.Vector3(0, -1.4, 0).applyEuler(new THREE.Euler(0, 0, 0.95)).applyEuler(new THREE.Euler(0.25, fb.turn, 0)).add(new THREE.Vector3(...fb.p)).toArray() as V3;
  const body: V3 = [sway + 2.2, 0, -22.5], sh: V3 = [body[0] - 1.9, 13.4, body[2] + 1.4], elbow: V3 = [lerp(sh[0], wrist[0], 0.5) - 0.3, Math.min(sh[1], wrist[1]) - 0.6, lerp(sh[2], wrist[2], 0.45)];
  const move = {ball: (s: number) => ball.current?.position.set(...pingAt(lt + s)), near: (s: number) => { const q = bat(lt + s, 1); near.current?.position.set(...q.p); near.current?.rotation.set(-0.25, q.turn, 0); }, far: (s: number) => { const q = bat(lt + s, -1); far.current?.position.set(...q.p); far.current?.rotation.set(0.25, q.turn, 0); }};
  useStudio([{at: [-16, 30, 10], size: [22, 8], power: 34, color: "#FFF6E8"}, {at: [16, 30, 0], size: [22, 8], power: 32, color: "#F2F6FF"}, {at: [0, 26, -30], size: [30, 7], power: 20, color: "#DCE8FF"}], "#1A2238", 1.1);
  const follow = (now[2] + 2) * 0.02;
  useCam([lerp(8.6, 6.4, k), lerp(14.6, 13.2, k), lerp(29.5, 27.0, k)], [lerp(0.2, -0.1, k) + now[0] * 0.05, 7.9 + follow, lerp(1.5, 2.5, k)], 36);
  return (<>
    <color attach="background" args={["#090C16"]} /><fog attach="fog" args={["#101626", 60, 170]} />
    {/* 관중석과 광고판(글자 없음): 모두 초점 밖 */}
    <Haze at={[0, 26, -92]} size={[190, 70]} color="#3C62B8" a={0.4} />
    <Bokeh n={420} z={-86} w={150} y={[14, 62]} size={2.1} colors={["#FFD9A0", "#9DC4FF", "#FFF3D8", "#FF8A6B"]} a={0.32} />
    {[-3, -2, -1, 0, 1, 2, 3].map((i) => <mesh key={i} position={[i * 14.4, 3.6, -46]}><boxGeometry args={[14, 7.2, 0.4]} /><meshStandardMaterial color={i % 2 ? "#123C8C" : "#0E6E62"} roughness={0.8} emissive={i % 2 ? "#123C8C" : "#0E6E62"} emissiveIntensity={0.35} /></mesh>)}
    <mesh rotation={[-Math.PI / 2, 0, 0]} material={m.floor} receiveShadow><planeGeometry args={[220, 220]} /></mesh>
    <Sun at={[-9, 40, 12]} power={4.2} color="#FFF7EA" soft={1.5} box={24} map={4096} far={80} /><directionalLight position={[14, 24, -10]} intensity={1.5} color="#DDE8FF" />
    {/* 탁구대 */}
    <mesh material={m.top} position={[0, TOP, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[W * 2, L * 2]} /></mesh>
    <mesh material={m.side} position={[0, TOP - 0.16, 0]} castShadow><boxGeometry args={[W * 2, 0.3, L * 2]} /></mesh>
    <mesh material={m.steel} position={[0, TOP - 0.62, 0]}><boxGeometry args={[W * 2 - 1.6, 0.5, L * 2 - 2]} /></mesh>
    {[-1, 1].flatMap((a) => [-1, 1].map((b) => <mesh key={`${a}${b}`} material={m.steel} position={[a * 5.6, TOP / 2 - 0.3, b * 9]} castShadow><boxGeometry args={[0.55, TOP - 0.6, 0.55]} /></mesh>))}
    {/* 네트 */}
    <mesh material={m.net} position={[0, TOP + NET / 2, 0]}><planeGeometry args={[W * 2 + 3, NET]} /></mesh>
    <mesh material={m.tape} position={[0, TOP + NET, 0]} castShadow><boxGeometry args={[W * 2 + 3, 0.15, 0.05]} /></mesh>
    {[-1, 1].map((a) => <mesh key={a} material={m.steel} position={[a * (W + 1.5), TOP + NET / 2 - 0.1, 0]} castShadow><cylinderGeometry args={[0.11, 0.11, NET + 0.3, 20]} /></mesh>)}
    {/* 건너편 선수: 형체만 보이게 크게 흐린다 */}
    <group position={body} rotation={[0.16, 0, 0]}>
      <mesh material={m.shirt} position={[0, 11.0, 0]} scale={[1.15, 1, 0.75]} castShadow><capsuleGeometry args={[1.6, 3.4, 10, 28]} /></mesh><mesh material={m.shirt} position={[0, 13.3, 0]} rotation={[0, 0, Math.PI / 2]}><capsuleGeometry args={[0.78, 2.9, 8, 24]} /></mesh>
      <mesh material={m.skin} position={[0, 14.3, 0.15]}><cylinderGeometry args={[0.5, 0.6, 1.4, 20]} /></mesh><mesh material={m.skin} position={[0, 15.5, 0.35]} scale={[0.86, 1.12, 0.95]}><sphereGeometry args={[1.0, 28, 22]} /></mesh><mesh material={m.dark} position={[0, 15.95, -0.05]} rotation={[-0.35, 0, 0]} scale={[0.93, 1.0, 1.0]}><sphereGeometry args={[1.0, 28, 22, 0, Math.PI * 2, 0, 1.3]} /></mesh>
      {[-1, 1].map((x) => <mesh key={x} material={m.dark} position={[x * 1.0, 4.6, 0]}><capsuleGeometry args={[0.85, 7, 8, 18]} /></mesh>)}
    </group>
    <Limb a={sh} b={elbow} r={0.6} m={m.shirt} /><Limb a={elbow} b={wrist} r={0.36} m={m.skin} /><Limb a={[body[0] + 1.9, 13.4, body[2] + 1.4]} b={[body[0] + 3.0, 10.6, body[2] + 2.2]} r={0.58} m={m.shirt} /><Limb a={[body[0] + 3.0, 10.6, body[2] + 2.2]} b={[body[0] + 1.9, 10.4, body[2] + 4.4]} r={0.36} m={m.skin} />
    <group ref={far} position={fb.p} rotation={[0.25, fb.turn, 0]} userData={{shutter: move.far}}><Bat side={-1} /></group>
    <group ref={near} position={nb.p} rotation={[-0.25, nb.turn, 0]} userData={{shutter: move.near}}><Bat side={1} /></group>
    <group ref={ball} position={now} userData={{shutter: move.ball}}><mesh material={m.ball} castShadow><sphereGeometry args={[R, 48, 32]} /></mesh></group>
    <Cine samples={samples} focus={new THREE.Vector3(0.6, TOP + 0.6, 4.5)} aperture={0.34} exposure={1.1} bloom={0.45} threshold={1.9} frame={frame} />
  </>);
};
