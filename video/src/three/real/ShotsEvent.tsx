// 사건 창고: 도장 찍기, 자물쇠 터짐, 도미노, 무너지는 동전 탑, 경광등, 차단기, 휴대폰 파손, 충전 꽂기, 표결판.
// 물건을 보여 주는 장면이 아니라 "무슨 일이 벌어지는" 장면. 벌어지는 때(초)는 cine.json의 hit에 적는다.
import React, {useMemo} from "react";
import * as THREE from "three";
import {RoundedBoxGeometry} from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {clamp, easeInOut, easeOut, lerp, prog, rand} from "../../anim";
import {Cine, useStudio} from "./cine";
import {COIN_R, COIN_T, useCoin} from "./CoinShot";
import {Bokeh, Floor, glide, Haze, Inst, Mirror, phys, place, ShotProps, Sun, useCam, V3} from "./kit";
import {canvas, canvasMap, fbm, grayMap, noise3, normalMap, smooth} from "./maps";
import {usePhone} from "./ShotsTech";

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lathe = (p: [number, number][], n = 96) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), n);
// 부딪힌 뒤 화면이 떨리는 정도
const shake = (lt: number, hit: number, k = 0.03) => { const d = lt - hit; return d < 0 ? [0, 0] : [Math.sin(d * 71) * k * Math.exp(-d * 9), Math.sin(d * 57 + 1) * k * Math.exp(-d * 9)]; };
// 떨어지며 튀는 높이: hit에 바닥, 그 뒤로 점점 낮게
const drop = (lt: number, hit: number, h: number, fall: number, bounce = 0.25) => {
  if (lt < hit) return h * (1 - clamp(1 - (hit - lt) / fall) ** 2);
  let t = lt - hit, a = h * bounce ** 2, d = fall * 2 * bounce;
  for (let i = 0; i < 4; i++) { if (t < d) return a * 4 * (t / d) * (1 - t / d); t -= d; a *= bounce ** 2 * 2; d *= bounce * 1.42; }
  return 0;
};
// 튀는 조각: 처음 자리에서 던져져 바닥에 떨어진다
const flying = (n: number, seed: number, from: V3, speed: number, up: number, s: number, t: number, spread = 1) => Array.from({length: n}, (_, i) => {
  const a = rand(i + seed) * Math.PI * 2, v = speed * (0.25 + rand(i + seed + 40)), vy = up * (0.3 + rand(i + seed + 80)), y = Math.max(0.012, from[1] + vy * t - 4.9 * t * t);
  const stop = y <= 0.0121 ? 1 : 0, tt = stop ? (vy + Math.sqrt(vy * vy + 19.6 * from[1])) / 9.8 : t;
  return new THREE.Matrix4().compose(at(from[0] + Math.cos(a) * v * tt * spread, y, from[2] + Math.sin(a) * v * tt * spread), new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(i) * 9 + tt * 14, rand(i + 3) * 9 + tt * 11, 0)), at(1, 1, 1).multiplyScalar(s * (0.35 + rand(i + seed + 9) ** 2)));
});

// ---------- 도장이 서류를 쾅 ----------
const STAMP_HIT = 0.55;
export const Stamp: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), hit = lt >= STAMP_HIT;
  const paper = useMemo(() => {
    const W = 1024, H = 1448, {c, g} = canvas(W, H); g.fillStyle = "#F3EFE6"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#23222A"; g.fillRect(330, 120, 364, 34); g.fillStyle = "#6C6A72"; g.fillRect(400, 176, 224, 12);
    let y = 270; for (let p = 0; p < 4; p++) { const n = [5, 4, 6, 3][p]; g.fillStyle = "#3A3942"; g.fillRect(96, y, 150 + p * 28, 17); y += 42; for (let i = 0; i < n; i++) { let x = 96; const end = i === n - 1 ? 360 + rand(p * 9 + i) * 380 : 928; while (x < end) { const w = 26 + rand(p * 77 + i * 13 + x) * 88; g.fillStyle = "rgba(50,48,60,.62)"; g.fillRect(x, y, Math.min(w, end - x), 11); x += w + 13; } y += 30; } y += 38; }
    g.strokeStyle = "#55535C"; g.lineWidth = 3; g.beginPath(); g.moveTo(110, 1290); g.lineTo(440, 1290); g.moveTo(590, 1290); g.lineTo(920, 1290); g.stroke();
    g.strokeStyle = "#1D2B66"; g.lineWidth = 6; g.lineCap = "round"; g.beginPath(); g.moveTo(140, 1262); g.bezierCurveTo(180, 1150, 214, 1310, 240, 1226); g.bezierCurveTo(262, 1170, 276, 1296, 316, 1236); g.bezierCurveTo(346, 1196, 352, 1282, 420, 1216); g.stroke();
    const h = new Float32Array(256 * 256); for (let i = 0; i < h.length; i++) h[i] = fbm((i % 256) / 20, i / 256 / 20, 3, 4) + noise3((i % 256) / 2, i / 512, 2) * 0.2;
    return phys({map: canvasMap(c), normalMap: normalMap(h, 256, 256, 1.1, true), normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.82});
  }, []);
  const mark = useMemo(() => { // 가운데가 넓은 둥근 도장 자국 (글자는 화면 도장이 얹는다)
    const N = 1024, {c, g} = canvas(N, N), m = N / 2; g.translate(m, m); g.strokeStyle = g.fillStyle = "#C4141F"; g.lineWidth = 46; g.beginPath(); g.arc(0, 0, 452, 0, 7); g.stroke(); g.lineWidth = 10; g.beginPath(); g.arc(0, 0, 396, 0, 7); g.stroke();
    g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 92 : 236, a = -Math.PI / 2 + (i * Math.PI) / 5; g[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill();
    for (let i = 0; i < 44; i++) { const a = (i / 44) * Math.PI * 2; g.beginPath(); g.arc(Math.cos(a) * 352, Math.sin(a) * 352, 9, 0, 7); g.fill(); }
    g.setTransform(1, 0, 0, 1, 0, 0); const im = g.getImageData(0, 0, N, N); // 잉크가 고르게 묻지 않은 자국
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4; if (im.data[o + 3]) im.data[o + 3] *= clamp(0.62 + smooth(0.3, 0.52, fbm(x / 70, y / 70, 5, 5)) * 0.42 - (noise3(x / 5, y / 5, 8) > 0.82 ? 0.45 : 0)); } g.putImageData(im, 0, 0);
    return phys({map: canvasMap(c), transparent: true, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2});
  }, []);
  const wood = useMemo(() => { const N = 512, {c, g} = canvas(N, N), im = g.createImageData(N, N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const n = 0.5 + 0.5 * Math.sin(x / 9 + fbm(x / 60, y / 260, 4, 4) * 20), o = (y * N + x) * 4, d = 0.55 + n * 0.3 + fbm(x / 5, y / 130, 9, 3) * 0.3; im.data[o] = 96 * d; im.data[o + 1] = 40 * d; im.data[o + 2] = 22 * d; im.data[o + 3] = 255; } g.putImageData(im, 0, 0); return phys({map: canvasMap(c), roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.08}); }, []);
  const g = useMemo(() => ({paper: new RoundedBoxGeometry(2.1, 0.012, 2.97, 1, 0.004), handle: lathe([[0, 0.1], [0.45, 0.1], [0.46, 0.13], [0.46, 0.24], [0.42, 0.29], [0.2, 0.38], [0.14, 0.52], [0.13, 0.7], [0.19, 0.92], [0.25, 1.08], [0.25, 1.2], [0.18, 1.32], [0, 1.36]]), rubber: lathe([[0, 0], [0.44, 0], [0.45, 0.02], [0.45, 0.1], [0, 0.1]]), ring: lathe([[0.455, 0.12], [0.475, 0.12], [0.475, 0.17], [0.455, 0.17]]), pen: lathe([[0, 0], [0.012, 0.03], [0.05, 0.16], [0.052, 1.5], [0.045, 1.56], [0, 1.57]], 48), clip: new RoundedBoxGeometry(0.02, 0.42, 0.03, 2, 0.008)}), []);
  const m = useMemo(() => ({rubber: phys({color: "#7A1016", roughness: 0.6}), brass: phys({color: "#E2B04A", metalness: 1, roughness: 0.18}), pen: phys({color: "#10131C", roughness: 0.18, clearcoat: 1, metalness: 0.3})}), []);
  // 위에서 머물다 내리꽂고, 눌렀다가, 비켜난다
  const up = lt < 0.28 ? 0.62 + lt * 0.5 : lt < STAMP_HIT ? 0.76 * (1 - prog(lt, 0.28, 0.27) ** 2.4) : lt < 0.95 ? 0 : 1.75 * easeInOut(prog(lt, 0.95, 0.75)), away = easeInOut(prog(lt, 1.0, 0.9));
  const [sx, sy] = shake(lt, STAMP_HIT, 0.05), hop = hit ? Math.abs(Math.sin((lt - STAMP_HIT) * 16)) * 0.09 * Math.exp(-(lt - STAMP_HIT) * 7) : 0;
  useStudio([{at: [-6, 6, 1], size: [4, 8], power: 10, color: "#FFEBD2"}, {at: [6, 5, -4], size: [2, 8], power: 9, color: "#C9DAFF"}, {at: [0, 9, 1], size: [7, 3], power: 6}], "#15110E", 0.85);
  useCam([lerp(-0.35, 0.3, k) + sx, lerp(2.75, 2.35, k) + sy, lerp(3.0, 2.35, k)], [0.02 + sx, 0.05, 0.28], 40);
  return (<>
    <color attach="background" args={["#0E0A08"]} /><fog attach="fog" args={["#0E0A08", 5, 12]} />
    <Sun at={[-3, 5, 1.6]} power={3.4} color="#FFE9CC" soft={0.6} />
    <group rotation={[0, 0.13, 0]} position={[0, 0, -0.1]}><mesh geometry={g.paper} material={paper} position={[0, 0.006, 0]} castShadow receiveShadow /></group>
    <group position={[-0.24, 0, 0.05]} rotation={[0, -0.16, 0]}><mesh geometry={g.paper} material={paper} position={[-1.9, 0.004, -0.5]} receiveShadow /></group>
    {hit && <mesh material={mark} position={[0.02, 0.0135, 0.02]} rotation={[-Math.PI / 2, 0, 0.16]} receiveShadow><circleGeometry args={[0.47, 96]} /></mesh>}
    <group position={[0.02 + away * 1.5, up + 0.013, 0.02 - away * 0.9]} rotation={[lt < STAMP_HIT ? -0.2 * prog(up, 0.05, 0.6) : away * 0.3, 0.4, -away * 0.4]}><mesh geometry={g.handle} material={wood} castShadow receiveShadow /><mesh geometry={g.rubber} material={m.rubber} castShadow /><mesh geometry={g.ring} material={m.brass} castShadow /></group>
    <group position={[-0.98, 0.055 + hop, 0.62]} rotation={[Math.PI / 2, 0, 0.62]}><group position={[0, -0.8, 0]}><mesh geometry={g.pen} material={m.pen} castShadow /><mesh geometry={g.clip} material={m.brass} position={[0, 1.25, -0.06]} /></group></group>
    <Floor kind="wood" size={12} repeat={1.6} bump={0.35} turn={Math.PI / 2} />
    <Cine samples={samples} focus={at(0.02, 0.1, 0.2)} aperture={0.035} exposure={1.08} bloom={0.4} threshold={2} frame={frame} vignette={0.45} />
  </>);
};

// ---------- 자물쇠가 터져 열림 ----------
const LOCK_HIT = 0.8;
export const LockBreak: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), d = Math.max(0, lt - LOCK_HIT), open = lt < LOCK_HIT ? 0 : 1 - Math.exp(-d * 9) * Math.cos(d * 19), red = prog(lt, LOCK_HIT, 0.25);
  const g = useMemo(() => {
    const pts: THREE.Vector3[] = []; for (let i = 0; i <= 10; i++) pts.push(at(-0.34, lerp(-0.3, 0.32, i / 10), 0)); for (let i = 1; i < 24; i++) { const a = Math.PI - (i / 24) * Math.PI; pts.push(at(Math.cos(a) * 0.34, 0.32 + Math.sin(a) * 0.36, 0)); } for (let i = 0; i <= 6; i++) pts.push(at(0.34, lerp(0.32, 0.02, i / 6), 0));
    return {body: new RoundedBoxGeometry(1.16, 0.98, 0.44, 10, 0.09), rim: new RoundedBoxGeometry(1.2, 0.14, 0.48, 8, 0.05), sh: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 140, 0.082, 28, false), cap: new THREE.SphereGeometry(0.082, 28, 16), key: lathe([[0, 0], [0.15, 0], [0.155, 0.012], [0.155, 0.03], [0.13, 0.036], [0, 0.036]]), slot: new RoundedBoxGeometry(0.035, 0.03, 0.15, 2, 0.01), hole: new THREE.CylinderGeometry(0.042, 0.042, 0.03, 32), bit: new THREE.IcosahedronGeometry(1, 0), stud: new THREE.SphereGeometry(0.035, 24, 16)};
  }, []);
  const m = useMemo(() => {
    const N = 512, h = new Float32Array(N * N), r = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const b = noise3(x / 160, y * 1.4, 3), s = fbm(x / 70, y / 70, 8, 5), sc = noise3(x / 3 + y / 5, y / 90, 6) > 0.9 ? 1 : 0; h[y * N + x] = b * 0.3 - sc * 0.4 + s * 0.3; r[y * N + x] = 0.2 + b * 0.14 + smooth(0.45, 0.7, s) * 0.2 + sc * 0.12; }
    const n = normalMap(h, N, N, 1.2, true), ro = grayMap(r, N, N, true);
    return {brass: phys({color: "#C9963C", metalness: 1, roughness: 1, roughnessMap: ro, normalMap: n, normalScale: new THREE.Vector2(0.5, 0.5)}), steel: phys({color: "#C8CDD6", metalness: 1, roughness: 0.16}), dark: phys({color: "#08080A", roughness: 0.5}), bit: phys({color: "#E8C27A", metalness: 1, roughness: 0.25, emissive: "#FF8A2A", emissiveIntensity: 0})};
  }, []);
  m.bit.emissiveIntensity = 9 * Math.exp(-d * 3.2);
  const tremble = lt < LOCK_HIT ? Math.sin(lt * 92) * 0.012 * prog(lt, 0.1, 0.6) : 0, hop = lt < LOCK_HIT ? 0 : drop(lt, LOCK_HIT + 0.34, 0.17, 0.17, 0.4) * (d < 0.17 ? 1 : 1), jump = lt < LOCK_HIT ? 0 : d < 0.34 ? 0.17 * 4 * (d / 0.34) * (1 - d / 0.34) : hop * 0.4;
  const [sx, sy] = shake(lt, LOCK_HIT, 0.045), blue = new THREE.Color("#3E7BFF").lerp(new THREE.Color("#FF2418"), red);
  useStudio([{at: [-6, 4, 2], size: [2, 9], power: 14, color: "#FFF3E2"}, {at: [6, 3, 0], size: [1.4, 9], power: 14, color: red > 0.5 ? "#FF8A7A" : "#A9C6FF"}, {at: [0, 9, 1], size: [7, 2], power: 7}, {at: [0, 1, 9], size: [6, 1], power: 2.4}], "#080910", 0.9);
  useCam([lerp(-0.75, 0.75, k) + sx, lerp(0.85, 1.3, k) + sy, lerp(3.9, 3.5, k)], [sx, 0.86, 0], 38);
  const flash = Math.exp(-d * 11) * (lt >= LOCK_HIT ? 1 : 0);
  return (<>
    <color attach="background" args={["#05060B"]} /><fog attach="fog" args={["#05060B", 5, 13]} />
    <Haze at={[0, 1.5, -5]} size={[9, 7]} color={"#" + blue.getHexString()} a={0.5 + flash * 0.5} />
    {/* 뒤에 흐릿하게 깜빡이는 서버 불빛: 터지면 파랑에서 빨강으로 */}
    <Bokeh n={90} z={-5.5} w={9} y={[0.1, 4.6]} size={0.26} colors={red > 0.5 ? ["#FF3B2A", "#FF6A4A", "#C81E14"] : ["#3E8BFF", "#48D6C8", "#7FA8FF"]} a={0.5} blink={lt * 2} />
    <Sun at={[-3, 5, 3]} power={2.8} soft={0.7} /><pointLight position={[1.4, 1.6, -1.2]} intensity={5 + 6 * red} color={blue} /><pointLight position={[0.2, 1.25, 0.5]} intensity={26 * flash} color="#FFC27A" />
    <Mirror><group position={[tremble, 0.5 + jump, 0]} rotation={[0, 0.12, tremble * 1.5 + (lt >= LOCK_HIT ? 0.05 * Math.exp(-d * 5) * Math.sin(d * 24) : 0)]}>
      <mesh geometry={g.body} material={m.brass} castShadow receiveShadow /><mesh geometry={g.rim} material={m.steel} position={[0, 0.42, 0]} castShadow receiveShadow /><mesh geometry={g.rim} material={m.steel} position={[0, -0.42, 0]} castShadow receiveShadow />
      <group position={[0, -0.03, 0.22]} rotation={[Math.PI / 2, 0, 0]}><mesh geometry={g.key} material={m.steel} castShadow /><mesh geometry={g.hole} material={m.dark} position={[0, 0.028, -0.035]} /><mesh geometry={g.slot} material={m.dark} position={[0, 0.028, 0.04]} /></group>
      {[[-0.47, 0.42], [0.47, 0.42], [-0.47, -0.42], [0.47, -0.42]].map(([x, y]) => <mesh key={x + ":" + y} geometry={g.stud} material={m.steel} position={[x, y, 0.24]} castShadow />)}
      {/* 고리: 튀어 올라 한쪽 다리를 축으로 돌아간다 */}
      <group position={[-0.34, 0.5 + open * 0.27, 0]} rotation={[0, open * 0.95, open * 0.1]}><group position={[0.34, 0, 0]}><mesh geometry={g.sh} material={m.steel} castShadow receiveShadow /><mesh geometry={g.cap} material={m.steel} position={[0.34, 0.02, 0]} /></group></group>
    </group></Mirror>
    {lt >= LOCK_HIT && <Inst geo={g.bit} mat={m.bit} at={flying(70, 11, [0.34, 1.05, 0.1], 2.1, 3.6, 0.035, d)} />}
    <Floor kind="stone" size={16} repeat={1.6} mirror={0.26} bump={0.25} />
    <Cine samples={samples} focus={at(0, 0.8, 0.25)} aperture={0.032} exposure={1.05} bloom={0.65} threshold={1.6} frame={frame} />
  </>);
};

// ---------- 도미노: 멀리서부터 차례로 쓰러져 마지막 빨간 조각까지 ----------
const DN = 21, DP = 0.42, DH = 1, DD = 0.14, DW = 0.5, D0 = 0.1, DT = 0.135;
export const Domino: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len);
  const spots = useMemo(() => { // 휘어진 길 위에 같은 간격으로 (앞쪽이 마지막)
    const o: {x: number; z: number; a: number}[] = []; let z = 1.05, x = 0; const f = (q: number) => 1.15 * Math.sin((q - 1.05) * 0.42) * clamp((1.05 - q) / 2);
    for (let i = 0; i < DN; i++) { const s = (f(z) - f(z - 0.01)) / 0.01; o.push({x, z, a: Math.atan(s)}); z -= DP / Math.hypot(1, s); x = f(z); }
    return o.reverse();
  }, []);
  const ang = useMemo(() => { // 앞 조각에 기댄 각도까지 맞춘 쓰러짐
    const touch = Math.asin((DP - DD) / DH), a = new Array(DN).fill(0); const lead = clamp(Math.floor((lt - D0) / DT), -1, DN - 1);
    if (lead >= 0) {
      const u = (lt - D0 - lead * DT) / DT; a[lead] = lead === DN - 1 ? Math.min(Math.PI / 2, touch * 0.9 * u + 0.16 * u * u) : touch * Math.min(1, u) ** 1.25;
      if (lead === DN - 1 && a[lead] >= Math.PI / 2) a[lead] = Math.PI / 2;
      for (let i = lead - 1; i >= 0; i--) a[i] = Math.min(a[i + 1] + Math.asin(clamp((DP * Math.cos(a[i + 1]) - DD) / DH, -0.5, 1)), 1.32);
    }
    return a;
  }, [lt]);
  const g = useMemo(() => new RoundedBoxGeometry(DW, DH, DD, 6, 0.022), []);
  const m = useMemo(() => {
    const face = (hi: boolean) => { const W = 256, H = 512, {c, g: q} = canvas(W, H); q.fillStyle = hi ? "#C41420" : "#EDE8DC"; q.fillRect(0, 0, W, H); return c; };
    const pips = (hi: boolean, a: number, b: number) => { const c = face(hi), q = c.getContext("2d")!; q.fillStyle = hi ? "#FFF6EC" : "#15151A"; q.fillRect(28, 252, 200, 8); const P: Record<number, number[][]> = {1: [[128, 128]], 2: [[76, 76], [180, 180]], 3: [[70, 70], [128, 128], [186, 186]], 4: [[76, 76], [180, 76], [76, 180], [180, 180]], 5: [[70, 70], [186, 70], [128, 128], [70, 186], [186, 186]], 6: [[76, 62], [180, 62], [76, 128], [180, 128], [76, 194], [180, 194]]}; [[a, 0], [b, 256]].forEach(([n, y]) => P[n].forEach(([x, yy]) => { q.beginPath(); q.arc(x, yy + y, 21, 0, 7); q.fill(); })); return phys({map: canvasMap(c), roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05}); };
    const plain = phys({color: "#EDE8DC", roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05}), hot = phys({color: "#C41420", roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05});
    return Array.from({length: DN}, (_, i) => { const hi = i === DN - 1, p = hi ? hot : plain, f = pips(hi, 1 + Math.floor(rand(i + 3) * 6), 1 + Math.floor(rand(i + 31) * 6)); return [p, p, p, p, f, f]; });
  }, []);
  const end = D0 + (DN - 1) * DT + 0.42, [sx, sy] = shake(lt, end, 0.03);
  useStudio([{at: [-6, 6, 0], size: [4, 8], power: 11, color: "#FFF1DE"}, {at: [6, 4, -5], size: [2, 9], power: 12, color: "#BCD2FF"}, {at: [0, 9, 1], size: [8, 2], power: 7}], "#0A0B10", 0.9);
  useCam([lerp(1.0, 0.45, k) + sx, lerp(1.75, 1.45, k) + sy, lerp(4.9, 4.5, k)], [lerp(-0.02, 0.06, k) + sx, lerp(0.2, 0.12, k), 0.2], 36);
  return (<>
    <color attach="background" args={["#07080D"]} /><fog attach="fog" args={["#07080D", 6, 14]} />
    <Haze at={[0, 1.6, -8]} size={[13, 7]} color="#4A6FD0" a={0.42} />
    <Sun at={[-3.4, 6, 3]} power={3.4} color="#FFF0DC" soft={0.7} box={6} />
    <Mirror>{spots.map((s, i) => (
      <group key={i} position={[s.x, 0, s.z]} rotation={[0, s.a, 0]}><group position={[0, 0, DD / 2]} rotation={[ang[i], 0, 0]}><mesh geometry={g} material={m[i]} position={[0, DH / 2, -DD / 2]} castShadow receiveShadow /></group></group>
    ))}</Mirror>
    <Floor kind="stone" size={24} repeat={2.4} mirror={0.07} bump={0.2} />
    <Cine samples={samples} focus={at(0, 0.5, lerp(-2.2, 1.2, prog(lt, 0.2, 2.6)))} aperture={0.045} exposure={1.05} bloom={0.5} threshold={2} frame={frame} />
  </>);
};

// ---------- 동전 탑이 와르르 ----------
const FALL_AT = 0.6, CN = 25, FLOOR_N = 5;
type CoinPath = {p: Float32Array; q: Float32Array};
const STEP = 60; // 1초를 60칸으로 적어 둔다
function coinSim(): CoinPath[] {
  const dt = 1 / 480, secs = 6, run = (level: number[]) => Array.from({length: CN}, (_, i) => {
    const P = new Float32Array(secs * STEP * 3), Q = new Float32Array(secs * STEP * 4);
    const h = (i - FLOOR_N) / (CN - FLOOR_N), y0 = COIN_T / 2 + i * (COIN_T + 0.0015), side = rand(i + 5) - 0.5;
    const pos = at((rand(i) - 0.5) * 0.04, y0, (rand(i + 7) - 0.5) * 0.04), vel = at(side * (1.1 + h * 1.5), 0.15 + rand(i + 9) * 0.9, 0.45 + h * 2.3 + (rand(i + 15) - 0.5) * 0.9);
    const rot = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand(i + 2) * 6, 0)), w = at(1.5 + rand(i + 13) * 9 * h, (rand(i + 12) - 0.5) * 5, (rand(i + 11) - 0.5) * 8);
    const start = FALL_AT + (1 - h) * 0.16, fixed = i < FLOOR_N, n = at(0, 1, 0), tmp = new THREE.Quaternion(), base = level[i] * (COIN_T + 0.001);
    for (let f = 0, t = 0; f < secs * STEP; f++) {
      P.set([pos.x, pos.y, pos.z], f * 3); Q.set([rot.x, rot.y, rot.z, rot.w], f * 4);
      for (let s = 0; s < 480 / STEP; s++) {
        t += dt; if (fixed) continue;
        if (t < start) { pos.z += Math.max(0, t - 0.1) * h * h * 1.1 * dt; continue; } // 무너지기 전에 기운다
        vel.y -= 9.8 * dt; pos.addScaledVector(vel, dt);
        const a = w.length(); if (a > 1e-4) { tmp.setFromAxisAngle(w.clone().divideScalar(a), a * dt); rot.premultiply(tmp); }
        n.set(0, 1, 0).applyQuaternion(rot); const low = COIN_R * Math.sqrt(Math.max(0, 1 - n.y * n.y)) + (COIN_T / 2) * Math.abs(n.y), under = base + low - pos.y;
        if (under > 0) {
          pos.y += under; if (vel.y < 0) { const v = -vel.y; vel.y = v > 0.5 ? v * 0.34 : 0; const side = at(0, n.y > 0 ? 1 : -1, 0).cross(n).multiplyScalar(n.y > 0 ? -1 : 1); w.addScaledVector(side, Math.min(6, 2.2 * v)); }
          vel.x *= 1 - 3.2 * dt; vel.z *= 1 - 3.2 * dt; w.multiplyScalar(1 - 2.6 * dt);
          const up = at(0, n.y >= 0 ? 1 : -1, 0), tq = n.clone().cross(up); w.addScaledVector(tq, 60 * dt); // 넘어져 눕는다
          if (1 - Math.abs(n.y) < 0.004 && w.length() < 1.5) { w.multiplyScalar(0.94); vel.multiplyScalar(0.985); }
        }
      }
    }
    return {p: P, q: Q};
  });
  const last = secs * STEP - 1, first = run(new Array(CN).fill(0)), level = new Array(CN).fill(0), order = Array.from({length: CN}, (_, i) => i).sort((a, b) => (a < FLOOR_N ? -1 : b < FLOOR_N ? 1 : b - a));
  const done: number[] = []; for (let i = 0; i < FLOOR_N; i++) done.push(i);
  for (const i of order) { if (i < FLOOR_N) continue; const x = first[i].p[last * 3], z = first[i].p[last * 3 + 2]; let lv = 0; for (const j of done) { if (j < FLOOR_N) { if (Math.hypot(x, z) < COIN_R * 1.9) lv = Math.max(lv, FLOOR_N); continue; } if (Math.hypot(x - first[j].p[last * 3], z - first[j].p[last * 3 + 2]) < COIN_R * 1.9) lv = Math.max(lv, level[j] + 1); } level[i] = Math.min(lv, 4); done.push(i); }
  return run(level);
}
export const CoinsFall: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), {body, disc, gold} = useCoin(), sim = useMemo(coinSim, []), f = Math.min(6 * STEP - 1, Math.round(lt * STEP));
  useStudio([{at: [-6, 5, 2], size: [3, 8], power: 10, color: "#FFF1DC"}, {at: [6, 3, -3], size: [2, 9], power: 11, color: "#CFE0FF"}, {at: [0, 9, -1], size: [9, 3], power: 7}, {at: [2, 1.5, 8], size: [5, 1.2], power: 3, color: "#FFD9A6"}], "#0A0B10", 0.95);
  useCam([lerp(-0.7, 0.4, k), lerp(1.35, 2.2, k), lerp(5.3, 5.0, k)], [0, lerp(0.72, 0.1, easeInOut(prog(lt, FALL_AT, 1.4))), lerp(0, 0.5, k)], 38);
  return (<>
    <color attach="background" args={["#07080C"]} /><fog attach="fog" args={["#07080C", 5.5, 13]} />
    <Haze at={[0, 1.4, -6]} size={[10, 7]} color="#D8472E" a={0.12 + 0.34 * prog(lt, FALL_AT, 0.8)} />
    <Sun at={[-3, 5, 2.4]} power={0.8} color="#FFF0DA" soft={0.9} box={4} />
    <Mirror>{sim.map((c, i) => (
      <group key={i} position={[c.p[f * 3], c.p[f * 3 + 1], c.p[f * 3 + 2]]} quaternion={new THREE.Quaternion(c.q[f * 4], c.q[f * 4 + 1], c.q[f * 4 + 2], c.q[f * 4 + 3])}>
        <mesh geometry={body} material={gold.edge} castShadow receiveShadow /><mesh geometry={disc} material={gold.face} position={[0, COIN_T / 2, 0]} rotation={[-Math.PI / 2, 0, 0]} castShadow receiveShadow /><mesh geometry={disc} material={gold.face} position={[0, -COIN_T / 2, 0]} rotation={[Math.PI / 2, 0, Math.PI]} />
      </group>
    ))}</Mirror>
    <Floor kind="stone" size={16} repeat={1.6} mirror={0.2} bump={0.25} />
    <Cine samples={samples} focus={at(0, 0.7, 0.4)} aperture={0.028} exposure={1.05} bloom={0.32} threshold={3} frame={frame} vignette={0.42} />
  </>);
};

// ---------- 휴대폰이 떨어져 화면이 깨짐 ----------
const CRACK_HIT = 0.6;
const CRACK_FRAG = `varying vec2 vUv; uniform sampler2D c; uniform float r; uniform vec2 o; void main(){ vec4 k = texture2D(c, vUv); float d = distance(vUv * vec2(1.0, 2.1), o * vec2(1.0, 2.1)); float a = k.r * step(d, r); gl_FragColor = vec4(vec3(0.86, 0.92, 1.0) * (0.55 + k.g), a * 0.92); }`;
export const PhoneCrack: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), {g, m} = usePhone(), d = Math.max(0, lt - CRACK_HIT), o: [number, number] = [0.8, 0.86];
  const crack = useMemo(() => {
    const W = 1024, H = 2150, {c, g: q} = canvas(W, H); q.fillStyle = "#000"; q.fillRect(0, 0, W, H); q.lineCap = "round"; const X = o[0] * W, Y = (1 - o[1]) * H, rays: number[][][] = [];
    for (let i = 0; i < 26; i++) { let a = (i / 26) * Math.PI * 2 + (rand(i) - 0.5) * 0.2, x = X, y = Y; const L = 300 + rand(i + 4) ** 1.4 * 2300, line = [[x, y]]; let w = 9; for (let s = 0; s < L; s += 46) { a += (rand(i * 60 + s) - 0.5) * 0.34; const nx = x + Math.cos(a) * 46, ny = y + Math.sin(a) * 46; q.strokeStyle = `rgb(${150 + rand(s + i) * 105},${rand(s + i + 9) * 160},0)`; q.lineWidth = w; q.beginPath(); q.moveTo(x, y); q.lineTo(nx, ny); q.stroke(); if (rand(i * 7 + s) > 0.86) { let bx = nx, by = ny, ba = a + (rand(s) > 0.5 ? 0.8 : -0.8); for (let b = 0; b < 7; b++) { ba += (rand(s + b) - 0.5) * 0.5; const ex = bx + Math.cos(ba) * 38, ey = by + Math.sin(ba) * 38; q.lineWidth = Math.max(1, w * 0.6); q.beginPath(); q.moveTo(bx, by); q.lineTo(ex, ey); q.stroke(); bx = ex; by = ey; } } x = nx; y = ny; w = Math.max(2.8, w * 0.968); line.push([x, y]); } rays.push(line); }
    for (const r of [1, 2, 3, 5, 7, 10, 14]) for (let i = 0; i < 26; i++) { const A = rays[i][r], B = rays[(i + 1) % 26][r]; if (!A || !B || rand(r * 31 + i) > 0.82 || Math.hypot(A[0] - B[0], A[1] - B[1]) > 420) continue; q.strokeStyle = `rgb(${130 + rand(r + i) * 125},${rand(r + i) * 200},0)`; q.lineWidth = 4; q.beginPath(); q.moveTo(A[0], A[1]); q.quadraticCurveTo((A[0] + B[0]) / 2 + (X - A[0]) * 0.05, (A[1] + B[1]) / 2 + (Y - A[1]) * 0.05, B[0], B[1]); q.stroke(); }
    q.fillStyle = "rgb(235,220,0)"; for (let i = 0; i < 46; i++) { const a = rand(i) * 7, r = rand(i + 8) * 62; q.beginPath(); q.moveTo(X + Math.cos(a) * r, Y + Math.sin(a) * r); q.lineTo(X + Math.cos(a + 0.4) * (r + 26), Y + Math.sin(a + 0.4) * (r + 26)); q.lineTo(X + Math.cos(a - 0.2) * (r + 18), Y + Math.sin(a - 0.2) * (r + 18)); q.fill(); }
    const t = canvasMap(c, false); return new THREE.ShaderMaterial({uniforms: {c: {value: t}, r: {value: 0}, o: {value: new THREE.Vector2(...o)}}, vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: CRACK_FRAG, transparent: true, depthWrite: false});
  }, []); // eslint-disable-line
  crack.uniforms.r.value = lt < CRACK_HIT ? 0 : 0.35 + 2.4 * (1 - Math.exp(-d * 7));
  m.scr.uniforms.t.value = lt < CRACK_HIT ? lt * 1.6 : CRACK_HIT * 1.6 + Math.floor(d * 9) * 0.13 * Math.exp(-d);
  const shard = useMemo(() => ({g: new THREE.TetrahedronGeometry(1, 0), m: phys({color: "#DCE9FF", roughness: 0.04, transparent: true, opacity: 0.7, clearcoat: 1})}), []);
  const y = lt < CRACK_HIT ? 1.02 * (1 - clamp(lt / CRACK_HIT) ** 2.2) : drop(lt, CRACK_HIT, 1, 0.42, 0.2), air = lt < CRACK_HIT ? clamp(y / 1.02) : clamp(y * 0.8), [sx, sy] = shake(lt, CRACK_HIT, 0.05);
  useStudio([{at: [-6, 5, 0], size: [3, 9], power: 12, color: "#FFF1E0"}, {at: [6, 5, -4], size: [2, 9], power: 12, color: "#B9D0FF"}, {at: [0, 9, -3], size: [8, 3], power: 9}], "#0B0C12", 0.9);
  useCam([lerp(-0.55, 0.4, k) + sx, lerp(2.05, 1.75, k) + sy, lerp(2.15, 1.75, k)], [sx, lerp(0.3, 0.02, prog(lt, 0.1, 0.5)), 0], 40);
  return (<>
    <color attach="background" args={["#0A0B10"]} /><fog attach="fog" args={["#0A0B10", 4.5, 10]} />
    <Sun at={[-2.6, 5, 1.8]} power={3} color="#FFEFDC" soft={0.7} /><pointLight position={[1.6, 1.4, -1.4]} intensity={4} color="#6F9BFF" />
    <group position={[0, 0.045 + y, 0.02]} rotation={[-Math.PI / 2 + air * 0.75 + 0.02, air * -0.55, 0.2 + air * 0.65]}>
      <mesh geometry={g.body} material={m.ti} castShadow receiveShadow /><mesh geometry={g.scr} material={m.scr} position={[0, 0, 0.0432]} /><mesh geometry={g.glass} material={m.glass} position={[0, 0, 0.0438]} />
      {lt >= CRACK_HIT && <mesh geometry={g.scr} material={crack} position={[0, 0, 0.0446]} />}
      {[0.3, 0.12].map((q) => <mesh key={q} material={m.ti} position={[0.394, q, 0]}><boxGeometry args={[0.012, 0.13, 0.03]} /></mesh>)}
    </group>
    {lt >= CRACK_HIT && <Inst geo={shard.g} mat={shard.m} at={flying(90, 21, [0.12, 0.1, -0.55], 1.25, 2.4, 0.03, d)} />}
    <Floor kind="concrete" size={9} repeat={1} bump={0.7} env={0.8} />
    <Cine samples={samples} focus={at(0, 0.1, 0.05)} aperture={0.028} exposure={1.05} bloom={0.55} threshold={1.7} frame={frame} vignette={0.45} />
  </>);
};
