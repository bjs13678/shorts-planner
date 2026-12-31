// 사건 창고 둘째: 경광등, 차단기, 충전 꽂기, 표결판, 저울, 골망, 림 통과, 배트에 맞는 공.
import React, {useMemo} from "react";
import * as THREE from "three";
import {RoundedBoxGeometry} from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {clamp, easeInOut, easeOut, lerp, prog, rand} from "../../anim";
import {ballMaps} from "./BallShot";
import {Cine, useStudio} from "./cine";
import {COIN_T, useCoin} from "./CoinShot";
import {bar, Bokeh, Floor, glide, Haze, Inst, Mirror, phys, place, ShotProps, Sun, useCam, V3} from "./kit";
import {canvas, canvasMap, fbm, grayMap, noise3, normalMap} from "./maps";
import {Ball, BaseballBall, useBasketball} from "./ShotsTech";
import {glowTexture} from "../textures";

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lathe = (p: [number, number][], n = 96) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), n);
const shake = (lt: number, hit: number, k = 0.03) => { const d = lt - hit; return d < 0 ? [0, 0] : [Math.sin(d * 71) * k * Math.exp(-d * 9), Math.sin(d * 57 + 1) * k * Math.exp(-d * 9)]; };

// ---------- 빨간 경광등 (경고·긴급·리콜) ----------
export const Siren: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), turn = lt * 6.4 + 0.4;
  const g = useMemo(() => ({base: lathe([[0, 0], [0.62, 0], [0.64, 0.03], [0.64, 0.13], [0.6, 0.17], [0.54, 0.18], [0.54, 0.24], [0, 0.24]]), dome: lathe([[0.5, 0.22], [0.5, 0.62], [0.48, 0.76], [0.4, 0.89], [0.27, 0.97], [0.12, 1.005], [0, 1.01]]), rib: new THREE.TorusGeometry(0.503, 0.012, 12, 96), cup: new THREE.SphereGeometry(0.27, 48, 32, 0, Math.PI, 0.35, Math.PI - 0.7), bulb: new THREE.CapsuleGeometry(0.055, 0.12, 8, 20), beam: new THREE.ConeGeometry(1.5, 5.2, 48, 1, true), bolt: new THREE.CylinderGeometry(0.035, 0.035, 0.03, 6)}), []);
  const m = useMemo(() => ({
    base: phys({color: "#15161B", roughness: 0.4, clearcoat: 0.5}), dome: phys({color: "#FF1A12", roughness: 0.05, transparent: true, opacity: 0.42, clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide, depthWrite: false, emissive: "#FF1206", emissiveIntensity: 0.35}), cup: phys({color: "#F4F4F6", metalness: 1, roughness: 0.08, side: THREE.DoubleSide}), steel: phys({color: "#B8BDC7", metalness: 1, roughness: 0.25}),
    beam: new THREE.ShaderMaterial({vertexShader: "varying vec3 p; varying vec3 n; varying vec3 e; void main(){ p = position; n = normalize(normalMatrix * normal); vec4 q = modelViewMatrix * vec4(position, 1.0); e = normalize(-q.xyz); gl_Position = projectionMatrix * q; }", uniforms: {f: {value: 1}}, fragmentShader: "uniform float f; varying vec3 p; varying vec3 n; varying vec3 e; void main(){ float d = (2.6 - p.y) / 5.2; float a = pow(abs(dot(n, e)), 1.6) * pow(max(0.0, 1.0 - d), 1.8) * 0.9 * f; gl_FragColor = vec4(vec3(3.4, 0.22, 0.1) * a, a); }", transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending}),
  }), []);
  const toCam = Math.max(0, Math.cos(turn - 1.25)) ** 14; // 빛줄기가 카메라를 스칠 때 번쩍
  useStudio([{at: [-6, 5, 1], size: [2, 8], power: 7, color: "#FFE1D2"}, {at: [6, 4, -4], size: [1.6, 8], power: 7, color: "#9FB6FF"}, {at: [0, 9, 0], size: [6, 2], power: 3}], "#0A0608", 0.75);
  useCam([lerp(0.7, -0.45, k), lerp(0.95, 1.2, k), lerp(4.0, 3.4, k)], [0, 0.66, 0], 38);
  // 카메라 쪽(앞)을 향하는 빛줄기는 옅게
  const beams = useMemo(() => [m.beam, m.beam.clone()], [m]);
  const Beam: React.FC<{a: number; i: number}> = ({a, i}) => <group position={[0, 0.62, 0]} rotation={[0, a, 0]}><mesh geometry={g.beam} material={beams[i]} position={[2.7, 0, 0]} rotation={[0, 0, Math.PI / 2]} /></group>;
  return (<>
    <color attach="background" args={["#08050A"]} /><fog attach="fog" args={["#0A0508", 4, 12]} />
    <Haze at={[0, 1.2, -4]} size={[9, 7]} color="#FF2A18" a={0.3 + 0.35 * Math.max(0, Math.cos(turn + 1.6)) ** 6} /><Haze at={[0, 0.66, 0.3]} size={[3.2 + toCam * 3, 3.2 + toCam * 3]} color="#FF3A20" a={0.3 + toCam * 0.7} />
    {[0, Math.PI].map((a, i) => { beams[i].uniforms.f.value = clamp(1.05 - 1.5 * Math.max(0, Math.cos(turn + a))); return <React.Fragment key={a}><Beam i={i} a={turn + a - Math.PI / 2} /><spotLight position={[0, 0.62, 0]} angle={0.42} penumbra={0.8} distance={12} intensity={70} color="#FF2412" target-position={[Math.sin(turn + a) * 4, 0.1, Math.cos(turn + a) * 4]} /></React.Fragment>; })}
    {/* 돌아가는 빛이 바닥을 훑는 자국 */}
    {[0, Math.PI].map((a) => <mesh key={"f" + a} rotation={[-Math.PI / 2, 0, 0]} position={[Math.sin(turn + a) * 1.9, 0.006, Math.cos(turn + a) * 1.9]} renderOrder={3}><planeGeometry args={[4, 4]} /><meshBasicMaterial map={glowTexture("#ffffff")} color="#FF2A14" transparent opacity={0.5} blending={THREE.AdditiveBlending} depthWrite={false} /></mesh>)}
    <Mirror><mesh geometry={g.base} material={m.base} castShadow receiveShadow />{Array.from({length: 8}, (_, i) => <mesh key={i} geometry={g.bolt} material={m.steel} position={[Math.cos(i * 0.785) * 0.59, 0.185, Math.sin(i * 0.785) * 0.59]} />)}
      <group position={[0, 0.62, 0]} rotation={[0, turn, 0]}><mesh geometry={g.bulb}><meshBasicMaterial color={new THREE.Color("#FFD9C2").multiplyScalar(14)} toneMapped={false} /></mesh><mesh geometry={g.cup} material={m.cup} rotation={[0, Math.PI, 0]} /></group>
      <mesh geometry={g.dome} material={m.dome} renderOrder={4} />{[0.36, 0.5, 0.64].map((y) => <mesh key={y} geometry={g.rib} material={m.dome} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} renderOrder={5} />)}</Mirror>
    <Sun at={[-3, 5, 3]} power={0.9} soft={0.7} />
    <Floor kind="concrete" size={11} repeat={1} mirror={0.2} bump={0.6} />
    <Cine samples={samples} focus={at(0, 0.62, 0.4)} aperture={0.03} exposure={1.05} bloom={0.75} threshold={1.4} frame={frame} />
  </>);
};

// ---------- 차단기가 내려와 막힘 (금지·규제·제재) ----------
const GATE_HIT = 0.75;
export const Gate: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), d = Math.max(0, lt - GATE_HIT), ang = lt < GATE_HIT ? 0.5 * (1 - prog(lt, 0.1, GATE_HIT - 0.1) ** 2.2) : 0.11 * Math.abs(Math.sin(d * 11)) * Math.exp(-d * 4.6);
  const g = useMemo(() => ({arm: new RoundedBoxGeometry(4.2, 0.17, 0.07, 4, 0.02), box: new RoundedBoxGeometry(0.5, 1.25, 0.5, 6, 0.04), cap: new RoundedBoxGeometry(0.56, 0.08, 0.56, 4, 0.03), disc: new THREE.CylinderGeometry(0.46, 0.46, 0.035, 96), rim: new THREE.TorusGeometry(0.46, 0.022, 16, 96), hinge: new THREE.CylinderGeometry(0.13, 0.13, 0.2, 48), weight: new RoundedBoxGeometry(0.42, 0.3, 0.16, 4, 0.03), lamp: new THREE.SphereGeometry(0.075, 32, 20), cont: new RoundedBoxGeometry(2.6, 1.1, 1.1, 2, 0.02), pole: new THREE.CylinderGeometry(0.035, 0.035, 0.9, 24)}), []);
  const m = useMemo(() => {
    const stripe = (() => { const W = 2048, H = 96, {c, g: q} = canvas(W, H); q.fillStyle = "#F2F0EA"; q.fillRect(0, 0, W, H); q.fillStyle = "#D3141C"; for (let i = 0; i < 9; i++) { const x = i * 240; q.beginPath(); q.moveTo(x, 0); q.lineTo(x + 120, 0); q.lineTo(x + 80, H); q.lineTo(x - 40, H); q.fill(); } for (let i = 0; i < 900; i++) { q.fillStyle = `rgba(30,24,20,${rand(i) * 0.16})`; q.fillRect(rand(i + 1) * W, rand(i + 2) * H, 2 + rand(i + 3) * 26, 1 + rand(i + 4) * 2); } return phys({map: canvasMap(c), roughness: 0.32, clearcoat: 0.7}); })();
    const sign = (() => { const N = 768, {c, g: q} = canvas(N, N); q.fillStyle = "#D0121B"; q.fillRect(0, 0, N, N); q.fillStyle = "#FBFAF6"; q.beginPath(); q.roundRect(120, 318, 528, 132, 14); q.fill(); for (let i = 0; i < 260; i++) { q.fillStyle = `rgba(20,16,14,${rand(i) * 0.12})`; q.fillRect(rand(i + 1) * N, rand(i + 2) * N, 1 + rand(i + 3) * 60, 1 + rand(i + 4) * 2); } const t = canvasMap(c); t.center.set(0.5, 0.5); t.rotation = Math.PI / 2; return phys({map: t, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.1}); })();
    const box = (() => { const N = 512, {c, g: q} = canvas(N, N); q.fillStyle = "#E9A51A"; q.fillRect(0, 0, N, N); q.fillStyle = "#17171B"; for (let i = -4; i < 6; i++) { q.beginPath(); q.moveTo(i * 120, 370); q.lineTo(i * 120 + 60, 370); q.lineTo(i * 120 - 10, 460); q.lineTo(i * 120 - 70, 460); q.fill(); } for (let i = 0; i < 500; i++) { q.fillStyle = `rgba(50,30,10,${rand(i) * 0.2})`; q.fillRect(rand(i + 1) * N, rand(i + 2) * N, 1 + rand(i + 3) * 22, 1 + rand(i + 4) * 3); } return phys({map: canvasMap(c), roughness: 0.45, clearcoat: 0.4}); })();
    return {stripe, sign, box, steel: phys({color: "#A8AEB9", metalness: 1, roughness: 0.3}), dark: phys({color: "#1B1D23", roughness: 0.5, metalness: 0.4}), cont: phys({color: "#ffffff", roughness: 0.6})};
  }, []);
  const yard = useMemo(() => { const a: THREE.Matrix4[] = [], c: string[] = [], pal = ["#7E2A22", "#1F4A78", "#2E6A4F", "#9A6A1E", "#56606E", "#83351D"]; for (let i = 0; i < 14; i++) for (let j = 0; j < 4; j++) { if (rand(i * 9 + j) < 0.16 + j * 0.12) continue; a.push(place(-9.2 + i * 2.72 + (i > 6 ? -18 : 0), 0.55 + j * 1.12, -7.2 - (i > 6 ? 3.4 : 0) + rand(i + j) * 0.1)); c.push(pal[Math.floor(rand(i * 5 + j * 3) * 6)]); } return {a, c}; }, []);
  const [sx, sy] = shake(lt, GATE_HIT, 0.04), blink = lt < GATE_HIT ? 0.3 : 0.25 + 0.75 * (Math.sin((lt - GATE_HIT) * 9) > -0.2 ? 1 : 0);
  useStudio([{at: [-6, 6, 2], size: [5, 6], power: 7, color: "#FFE2C4"}, {at: [7, 4, -3], size: [2, 8], power: 8, color: "#A9C4FF"}, {at: [0, 9, 2], size: [8, 3], power: 5}], "#10131C", 0.85);
  useCam([lerp(0.95, 0.15, k) + sx, lerp(0.8, 1.05, k) + sy, lerp(4.0, 3.55, k)], [lerp(0.1, 0.18, k) + sx, 0.98, 0], 40);
  return (<>
    <color attach="background" args={["#1A2234"]} /><fog attach="fog" args={["#222B3F", 5, 17]} />
    <Haze at={[2.4, 3, -11]} size={[16, 8]} color="#F2A15E" a={0.5} />
    <Bokeh n={36} z={-10} w={15} y={[2.4, 6]} size={0.5} colors={["#FFD9A0", "#FFF1D6", "#FF9A5B"]} a={0.45} />
    <Sun at={[-3.4, 5, 3.4]} power={3.2} color="#FFE6CB" soft={0.6} box={5} />
    <Inst geo={g.cont} mat={m.cont} at={yard.a} colors={yard.c} />
    <Mirror>
      <mesh geometry={g.box} material={m.box} position={[-1.5, 0.62, -0.1]} castShadow receiveShadow /><mesh geometry={g.cap} material={m.dark} position={[-1.5, 1.28, -0.1]} castShadow /><mesh geometry={g.lamp} position={[-1.5, 1.38, -0.1]}><meshBasicMaterial color={new THREE.Color("#FF2A1C").multiplyScalar(0.3 + 9 * blink)} toneMapped={false} /></mesh>
      <group position={[-1.5, 1.02, 0.24]} rotation={[0, 0, ang]}><mesh geometry={g.hinge} material={m.steel} rotation={[Math.PI / 2, 0, 0]} castShadow /><mesh geometry={g.weight} material={m.dark} position={[-0.42, 0, 0]} castShadow /><mesh geometry={g.arm} material={m.stripe} position={[2.0, 0, 0.02]} castShadow receiveShadow />
        <group position={[1.7, 0, 0.1]} rotation={[Math.PI / 2, 0, 0]}><mesh geometry={g.disc} material={[m.steel, m.sign, m.dark]} castShadow receiveShadow /><mesh geometry={g.rim} material={m.steel} rotation={[Math.PI / 2, 0, 0]} /></group>
        {[0.9, 2.5, 3.6].map((x) => <mesh key={x} geometry={g.lamp} position={[x, 0.13, 0.02]} scale={0.6}><meshBasicMaterial color={new THREE.Color("#FF2A1C").multiplyScalar(0.3 + 9 * blink)} toneMapped={false} /></mesh>)}</group>
    </Mirror>
    <pointLight position={[-1.4, 1.55, 0.7]} intensity={5 * blink} distance={4} color="#FF3020" />
    <Floor kind="concrete" size={22} repeat={1.8} mirror={0.16} bump={0.8} />
    <Cine samples={samples} focus={at(0.2, 1.02, 0.34)} aperture={0.045} exposure={1.05} bloom={0.55} threshold={1.6} frame={frame} />
  </>);
};

// ---------- 충전 케이블이 단자에 꽂힘 ----------
const PLUG_HIT = 0.85;
export const Plug: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), d = Math.max(0, lt - PLUG_HIT), gap = lt < PLUG_HIT ? 0.8 * (1 - easeInOut(prog(lt, 0.05, PLUG_HIT - 0.05))) : 0.012 * Math.sin(d * 40) * Math.exp(-d * 12), on = prog(lt, PLUG_HIT + 0.08, 0.5);
  const slot = (w: number, h: number) => { const r = h / 2, q = new THREE.Shape(); q.moveTo(-w / 2 + r, -r); q.lineTo(w / 2 - r, -r); q.absarc(w / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2, false); q.lineTo(-w / 2 + r, r); q.absarc(-w / 2 + r, 0, r, Math.PI / 2, Math.PI * 1.5, false); return q; };
  const g = useMemo(() => {
    // 휴대폰 아래쪽 모서리: 구멍 뚫린 판 (단자·스피커 구멍)
    const face = slot(3.4, 0.62); const hole = new THREE.Path(slot(0.72, 0.25).getPoints(40).reverse()); face.holes.push(hole);
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const h = new THREE.Path(); h.absarc(s * (0.72 + i * 0.15), 0, 0.044, 0, Math.PI * 2, true); face.holes.push(h); }
    const edge = new THREE.ExtrudeGeometry(face, {depth: 0.5, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 5, curveSegments: 36});
    const ex = (w: number, h: number, dp: number, b = 0.012) => new THREE.ExtrudeGeometry(slot(w, h), {depth: dp, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 4, curveSegments: 32});
    const shell = slot(0.64, 0.2); shell.holes.push(new THREE.Path(slot(0.57, 0.13).getPoints(40).reverse()));
    return {edge, body: ex(3.42, 0.64, 5, 0.03), inner: ex(0.72, 0.25, 0.02, 0.002), tongue: new RoundedBoxGeometry(0.44, 0.045, 0.4, 3, 0.015), pin: new THREE.BoxGeometry(0.018, 0.004, 0.24), shell: new THREE.ExtrudeGeometry(shell, {depth: 0.52, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3, curveSegments: 32}), grip: ex(0.86, 0.4, 0.78, 0.045), neck: lathe([[0, 0], [0.17, 0], [0.16, 0.12], [0.13, 0.42], [0.105, 0.5], [0, 0.5]], 48), cable: new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0, 0, 0), at(0, -0.02, 0.8), at(0.25, -0.12, 1.8), at(1.1, -0.2, 2.9), at(2.6, -0.2, 3.6)]), 90, 0.095, 20)};
  }, []);
  const m = useMemo(() => { const N = 256, h = new Float32Array(N * N); for (let i = 0; i < h.length; i++) { const x = i % N, y = Math.floor(i / N); h[i] = Math.sin((x + y) * 0.39) * 0.5 + Math.sin((x - y) * 0.39) * 0.5; } const braid = normalMap(h, N, N, 1.6, true); braid.repeat.set(26, 2);
    return {ti: phys({color: "#9A9CA4", metalness: 1, roughness: 0.28}), side: phys({color: "#1B2233", roughness: 0.3, metalness: 0.3, clearcoat: 0.8}), dark: phys({color: "#050608", roughness: 0.6}), steel: phys({color: "#D3D7DE", metalness: 1, roughness: 0.14}), gold: phys({color: "#EDBB55", metalness: 1, roughness: 0.2}), grip: phys({color: "#5B616E", roughness: 0.42, clearcoat: 0.25}), cable: phys({color: "#5B616E", roughness: 0.75, normalMap: braid})}; }, []);
  // 화면: 꺼져 있다가 꽂히면 켜져 배터리가 차오른다
  const scr = useMemo(() => { const W = 1024, H = 1320, {c, g: q} = canvas(W, H); return {c, q, t: canvasMap(c), W, H}; }, []);
  const fill = 0.12 + 0.5 * easeOut(prog(lt, PLUG_HIT + 0.2, 3.2));
  useMemo(() => { const {q, W, H} = scr; q.globalAlpha = 1; q.fillStyle = "#04060A"; q.fillRect(0, 0, W, H); if (on > 0) { q.globalAlpha = on; const gr = q.createRadialGradient(W / 2, H * 0.55, 40, W / 2, H * 0.55, 700); gr.addColorStop(0, "rgba(36,190,110,.42)"); gr.addColorStop(1, "rgba(6,30,24,0)"); q.fillStyle = gr; q.fillRect(0, 0, W, H); const x = W / 2 - 190, y = H * 0.55 - 330, w = 380, h = 660; q.strokeStyle = "#EFFFF6"; q.lineWidth = 22; q.beginPath(); q.roundRect(x, y, w, h, 66); q.stroke(); q.fillStyle = "#EFFFF6"; q.beginPath(); q.roundRect(W / 2 - 78, y - 58, 156, 40, 14); q.fill(); q.fillStyle = "#2BEB84"; const f = (h - 60) * fill; q.beginPath(); q.roundRect(x + 30, y + h - 30 - f, w - 60, f, 40); q.fill(); q.fillStyle = "#FFFFFF"; q.beginPath(); const bx = W / 2, by = y + h / 2; q.moveTo(bx + 34, by - 150); q.lineTo(bx - 92, by + 26); q.lineTo(bx - 8, by + 26); q.lineTo(bx - 34, by + 150); q.lineTo(bx + 92, by - 28); q.lineTo(bx + 8, by - 28); q.closePath(); q.fill(); } scr.t.needsUpdate = true; }, [lt]); // eslint-disable-line
  const c = new THREE.Color("#39F08A"), [sx, sy] = shake(lt, PLUG_HIT, 0.018);
  useStudio([{at: [-6, 5, 3], size: [3, 8], power: 7, color: "#FFF4E6"}, {at: [6, 3, 0], size: [1.6, 9], power: 14, color: "#BFD4FF"}, {at: [0, 9, -6], size: [8, 2], power: 5}], "#0A0C12", 0.95);
  useCam([lerp(1.35, 0.55, k) + sx, lerp(2.9, 3.9, k) + sy, lerp(3.3, 2.7, k)], [lerp(0.1, 0, k) + sx, 0.2, lerp(-0.6, -2.0, easeInOut(prog(lt, PLUG_HIT, 1.3)))], 42);
  return (<>
    <color attach="background" args={["#070910"]} /><fog attach="fog" args={["#070910", 5, 12]} />
    <Haze at={[-1.5, 1.4, -5]} size={[10, 7]} color="#3E62D8" a={0.42} /><Haze at={[0, 0.42, 0.25]} size={[3.2, 1.7]} color="#39F08A" a={0.24 * on * (0.8 + 0.2 * Math.sin(lt * 5))} />
    <Sun at={[-3, 5, 3]} power={2.6} color="#FFF1DE" soft={0.7} />
    <Mirror><group position={[0, 0.4, 0]}>
      <mesh geometry={g.body} material={m.side} position={[0, 0, -5.5]} castShadow receiveShadow /><mesh geometry={g.edge} material={m.ti} position={[0, 0, -0.5]} castShadow receiveShadow /><mesh geometry={g.inner} material={m.dark} position={[0, 0, -0.46]} /><mesh geometry={g.tongue} material={m.dark} position={[0, 0, -0.22]} />
      {Array.from({length: 10}, (_, i) => <mesh key={i} geometry={g.pin} material={m.gold} position={[(i - 4.5) * 0.04, 0.025, -0.14]} />)}
      <group position={[0, 0, 0.03 + gap]}><mesh geometry={g.shell} material={m.steel} position={[0, 0, -0.47]} castShadow /><mesh geometry={g.grip} material={m.grip} position={[0, 0, 0.09]} castShadow receiveShadow /><mesh geometry={g.neck} material={m.grip} position={[0, 0, 0.9]} rotation={[Math.PI / 2, 0, 0]} castShadow /><mesh geometry={g.cable} material={m.cable} position={[0, 0, 1.24]} castShadow /></group>
      <mesh position={[0, 0.352, -2.72]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[3.16, 4.07]} /><meshPhysicalMaterial color="#000000" emissive="#ffffff" emissiveMap={scr.t} emissiveIntensity={1.25} roughness={0.08} clearcoat={1} clearcoatRoughness={0.03} /></mesh>
    </group></Mirror>
    <Floor kind="stone" size={14} repeat={1.5} mirror={0.2} bump={0.2} />
    <Cine samples={samples} focus={at(0, 0.42, 0.15)} aperture={0.035} exposure={1.05} bloom={0.6} threshold={1.7} frame={frame} />
  </>);
};

// ---------- 표결판에 불이 켜짐 (특정 국회를 그대로 그린 것 아님) ----------
export const Vote: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), C = 22, R = 15;
  const g = useMemo(() => ({cell: new RoundedBoxGeometry(0.2, 0.115, 0.03, 2, 0.012), name: new THREE.BoxGeometry(0.13, 0.016, 0.004), panel: new RoundedBoxGeometry(5.6, 2.75, 0.16, 4, 0.04), frame: new RoundedBoxGeometry(5.8, 2.95, 0.1, 4, 0.05), seat: new RoundedBoxGeometry(0.34, 0.42, 0.1, 4, 0.05), desk: new RoundedBoxGeometry(0.42, 0.05, 0.24, 3, 0.015)}), []);
  const m = useMemo(() => ({panel: phys({color: "#0B0E15", roughness: 0.85}), frame: phys({color: "#7A5232", roughness: 0.35, clearcoat: 0.6}), wood: phys({color: "#5A3A24", roughness: 0.4, clearcoat: 0.5}), seat: phys({color: "#20304E", roughness: 0.7}), led: new THREE.MeshBasicMaterial({toneMapped: false})}), []);
  const cells = useMemo(() => { const im = new THREE.InstancedMesh(g.cell, m.led, C * R), nm = new THREE.InstancedMesh(g.name, new THREE.MeshBasicMaterial({color: "#0A0C10"}), C * R); for (let i = 0; i < C * R; i++) { const x = ((i % C) - (C - 1) / 2) * 0.243, y = ((R - 1) / 2 - Math.floor(i / C)) * 0.168; im.setMatrixAt(i, place(x, y, 0.09)); nm.setMatrixAt(i, place(x, y, 0.108)); im.setColorAt(i, new THREE.Color()); } im.frustumCulled = nm.frustumCulled = false; return {im, nm}; }, [g, m]);
  const yes = new THREE.Color("#06B858"), no = new THREE.Color("#E8190F"), off = new THREE.Color("#2B3650");
  for (let i = 0; i < C * R; i++) { const x = (i % C) / C, t0 = 0.3 + rand(i + 5) ** 1.6 * 2.3 + x * 0.25, on = prog(lt, t0, 0.05), pop = 1 + 1.6 * Math.exp(-Math.max(0, lt - t0) * 7) * on; cells.im.setColorAt(i, off.clone().lerp((rand(i + 90) > 0.36 ? yes : no).clone().multiplyScalar(1.05 * pop), on)); }
  cells.im.instanceColor!.needsUpdate = true;
  const seats = useMemo(() => { const s: THREE.Matrix4[] = [], d: THREE.Matrix4[] = []; for (let r = 0; r < 5; r++) for (let i = -7; i <= 7; i++) { const a = i * 0.13, q = 2.4 + r * 0.62; s.push(place(Math.sin(a) * q * 1.6, 0.32 + r * 0.1, -2.6 + Math.cos(a) * q * 0.9, a)); d.push(place(Math.sin(a) * (q - 0.24) * 1.6, 0.42 + r * 0.1, -2.6 + Math.cos(a) * (q - 0.24) * 0.9, a)); } return {s, d}; }, []);
  useStudio([{at: [-6, 7, 2], size: [4, 4], power: 6, color: "#FFE7C8"}, {at: [6, 7, 2], size: [4, 4], power: 6, color: "#FFE7C8"}, {at: [0, 9, -2], size: [9, 2], power: 7}], "#0C0B10", 0.7);
  useCam([lerp(-1.6, 0.7, k), lerp(1.7, 2.0, k), lerp(3.6, 2.5, k)], [lerp(-0.4, 0.15, k), lerp(1.75, 1.95, k), -2.8], 42);
  return (<>
    <color attach="background" args={["#0B0A10"]} /><fog attach="fog" args={["#0D0B12", 6, 14]} />
    <Haze at={[0, 2.4, -3.4]} size={[9, 6]} color="#C98A4A" a={0.34} /><Haze at={[0, 2.35, -2.3]} size={[7, 4.4]} color="#4AE08A" a={0.28 * prog(lt, 0.6, 2)} />
    <Sun at={[-2, 7, 4]} power={1.8} color="#FFE9CC" soft={0.9} box={6} />
    <group position={[0, 2.35, -2.9]}><mesh geometry={g.frame} material={m.frame} position={[0, 0, -0.05]} castShadow receiveShadow /><mesh geometry={g.panel} material={m.panel} receiveShadow /><primitive object={cells.im} /><primitive object={cells.nm} /></group>
    <Inst geo={g.seat} mat={m.seat} at={seats.s} /><Inst geo={g.desk} mat={m.wood} at={seats.d} />
    <pointLight position={[0, 1.1, -0.9]} intensity={7 * prog(lt, 0.4, 2)} color="#4AE08A" distance={5} /><pointLight position={[-2.4, 3.6, 0.5]} intensity={14} color="#FFD9A8" distance={9} />
    <mesh position={[0, 3, -3.2]} receiveShadow><planeGeometry args={[14, 8]} /><meshPhysicalMaterial color="#3A2A20" roughness={0.6} /></mesh>
    <Floor kind="wood" size={16} repeat={2} bump={0.2} mirror={0.1} tint="#C9B8A8" />
    <Cine samples={samples} focus={at(0, 2.3, -2.8)} aperture={0.03} exposure={1.0} bloom={0.45} threshold={0.9} frame={frame} />
  </>);
};

// ---------- 저울이 한쪽으로 기욺 (비교·판결·유불리) ----------
const BAL_HIT = 0.7;
export const Balance: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), d = Math.max(0, lt - BAL_HIT), tilt = lt < BAL_HIT ? 0.02 * Math.sin(lt * 5) : 0.3 * (1 - Math.exp(-d * 2.6) * Math.cos(d * 6.2)), {body, disc, gold} = useCoin();
  const g = useMemo(() => ({base: lathe([[0, 0], [0.62, 0], [0.64, 0.03], [0.62, 0.08], [0.46, 0.12], [0.4, 0.17], [0.14, 0.21], [0.075, 0.3], [0.055, 0.7], [0.09, 0.95], [0.06, 1.05], [0.05, 1.75], [0.085, 1.86], [0.05, 1.96], [0, 2.02]]), beam: (() => { const q = new THREE.Shape(); q.moveTo(-1.02, 0.02); q.quadraticCurveTo(-0.5, 0.13, 0, 0.1); q.quadraticCurveTo(0.5, 0.13, 1.02, 0.02); q.lineTo(1.02, -0.03); q.quadraticCurveTo(0.5, 0.03, 0, -0.06); q.quadraticCurveTo(-0.5, 0.03, -1.02, -0.03); return new THREE.ExtrudeGeometry(q, {depth: 0.05, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 4, curveSegments: 40}); })(), pan: lathe([[0, 0], [0.2, 0.012], [0.38, 0.06], [0.45, 0.13], [0.46, 0.14], [0.44, 0.14], [0.37, 0.075], [0.2, 0.028], [0, 0.016]]), rod: new THREE.CylinderGeometry(1, 1, 1, 10), knob: new THREE.SphereGeometry(0.06, 32, 20), iron: lathe([[0, 0], [0.26, 0], [0.28, 0.03], [0.28, 0.36], [0.25, 0.4], [0.1, 0.43], [0.07, 0.5], [0.12, 0.55], [0.13, 0.61], [0.08, 0.66], [0, 0.67]])}), []);
  const m = useMemo(() => { const N = 256, r = new Float32Array(N * N); for (let i = 0; i < r.length; i++) r[i] = 0.16 + fbm((i % N) / 30, i / N / 30, 3, 4) * 0.22; return {brass: phys({color: "#D9A545", metalness: 1, roughness: 1, roughnessMap: grayMap(r, N, N, true)}), iron: phys({color: "#2A2D35", metalness: 0.9, roughness: 0.42})}; }, []);
  const arm = (s: 1 | -1) => at(s * 0.84 * Math.cos(tilt), 1.86 - s * 0.84 * Math.sin(tilt), 0), hang = 1.02, sway = (s: number) => Math.sin(d * 5 + s) * 0.06 * Math.exp(-d * 1.4) * (lt < BAL_HIT ? 0 : 1);
  const y = lt < BAL_HIT ? 0.95 * (1 - prog(lt, 0.12, BAL_HIT - 0.12) ** 2) : 0;
  const Pan: React.FC<{s: 1 | -1; children?: React.ReactNode}> = ({s, children}) => { const p = arm(s), w = sway(s); return <group position={p} rotation={[0, 0, w]}><mesh geometry={g.knob} material={m.brass} castShadow />{[0, 1, 2].map((i) => { const a = i * 2.094 + 0.5, o = bar([0, 0, 0], [Math.cos(a) * 0.38, -hang + 0.13, Math.sin(a) * 0.38], 0.008); return <mesh key={i} geometry={g.rod} material={m.brass} matrixAutoUpdate={false} matrix={o} castShadow />; })}<group position={[0, -hang, 0]} scale={[0.86, 1, 0.86]}><mesh geometry={g.pan} material={m.brass} castShadow receiveShadow />{children}</group></group>; };
  const [sx, sy] = shake(lt, BAL_HIT, 0.02);
  useStudio([{at: [-6, 5, 1], size: [3, 8], power: 12, color: "#FFEBCF"}, {at: [6, 4, -3], size: [2, 9], power: 12, color: "#C3D5FF"}, {at: [0, 9, 1], size: [8, 2], power: 7}, {at: [0, 2, 9], size: [6, 2], power: 2}], "#0D0B0D", 0.95);
  useCam([lerp(-1.1, 0.8, k) + sx, lerp(1.35, 1.65, k) + sy, lerp(6.7, 6.3, k)], [sx, lerp(0.95, 0.88, k), 0], 38);
  return (<>
    <color attach="background" args={["#0A0809"]} /><fog attach="fog" args={["#0A0809", 7, 15]} />
    <Haze at={[0, 1.8, -5]} size={[10, 8]} color="#B9762E" a={0.36} /><Bokeh n={14} z={-6} w={11} y={[0.6, 4.4]} size={0.8} colors={["#FFC27A", "#FFDFB0"]} a={0.16} />
    <Sun at={[-3, 6, 3.4]} power={3} color="#FFE9CC" soft={0.7} box={4.4} />
    <Mirror><mesh geometry={g.base} material={m.brass} castShadow receiveShadow /><group position={[0, 1.86, -0.025]} rotation={[0, 0, -tilt]}><mesh geometry={g.beam} material={m.brass} scale={[0.84, 1, 1]} castShadow /></group>
      <Pan s={-1}>{Array.from({length: 7}, (_, i) => <group key={i} position={[(rand(i) - 0.5) * 0.04, 0.05 + i * COIN_T * 0.5, (rand(i + 4) - 0.5) * 0.04]} scale={0.5} rotation={[0, i, 0]}><mesh geometry={body} material={gold.edge} castShadow receiveShadow /><mesh geometry={disc} material={gold.face} position={[0, COIN_T / 2, 0]} rotation={[-Math.PI / 2, 0, 0]} /></group>)}</Pan>
      <Pan s={1}><mesh geometry={g.iron} material={m.iron} position={[0, 0.03 + y, 0]} castShadow receiveShadow /></Pan></Mirror>
    <Floor kind="wood" size={13} repeat={1.7} mirror={0.12} bump={0.3} turn={Math.PI / 2} />
    <Cine samples={samples} focus={at(0, 1.2, 0.3)} aperture={0.035} exposure={1.05} bloom={0.5} threshold={2} frame={frame} vignette={0.42} />
  </>);
};

// ---------- 공이 골망을 흔듦 (골대 뒤에서 본 모습, 공 반지름 0.5) ----------
const GOAL_HIT = 0.62;
export const useNet = (n: number) => useMemo(() => { const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), phys({color: "#F4F6FA", roughness: 0.6}), n); im.frustumCulled = false; im.castShadow = true; return im; }, [n]);
export const lace = (im: THREE.InstancedMesh, segs: [V3, V3][], w: number) => { segs.forEach(([a, b], i) => im.setMatrixAt(i, bar(a, b, w))); im.count = segs.length; im.instanceMatrix.needsUpdate = true; };
export const Goal: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), d = Math.max(0, lt - GOAL_HIT), maps = useMemo(ballMaps, []);
  const H: V3 = [0.35, 5.35, 0], X0 = -6.6, X1 = 2.9, TOP = 7.5, CELL = 0.5, nx = Math.round((X1 - X0) / CELL), ny = Math.round(TOP / CELL), DEEP = 2.6;
  // 그물이 밀려난 깊이: 확 늘었다가 출렁이며 돌아온다
  const push = lt < GOAL_HIT ? 0 : 2.7 * (d < 0.16 ? easeOut(d / 0.16) : 0.2 + 0.8 * Math.exp(-(d - 0.16) * 1.9) * (0.5 + 0.5 * Math.cos((d - 0.16) * 6.4)));
  const fall = clamp((d - 0.35) / 1.0), by = lt < GOAL_HIT ? H[1] : Math.max(0.5, H[1] - 5.4 * Math.max(0, d - 0.22) ** 2), bz = lt < GOAL_HIT ? lerp(15, 0.35, prog(lt, 0, GOAL_HIT) ** 0.92) : -push * 0.86 + 0.32 + (by <= 0.5 ? Math.min(1.6, (d - 1.15) * 0.8) : 0), bx = lt < GOAL_HIT ? lerp(-2.6, H[0], prog(lt, 0, GOAL_HIT)) : H[0] + 0.12 * d;
  const zAt = (x: number, y: number) => { const r2 = (x - H[0]) ** 2 + (y - (lt < GOAL_HIT ? H[1] : lerp(H[1], Math.max(by, 1.5), fall))) ** 2, r = Math.sqrt(r2), edge = Math.min(1, (TOP - y) / 1.1) * Math.min(1, (X1 - x) / 0.9); return (-push * Math.exp(-r2 / 3.1) - (lt < GOAL_HIT ? 0 : 0.24 * Math.sin(r * 2.1 - d * 13) * Math.exp(-d * 1.15 - r * 0.16) * Math.min(1, d * 5))) * Math.max(0, edge) - 0.22 * Math.sin((y / TOP) * Math.PI) ; };
  const net = useNet(4200);
  useMemo(() => {
    const s: [V3, V3][] = [], P = (i: number, j: number): V3 => { const x = X0 + i * CELL, y = j * CELL; return [x, y, zAt(x, y)]; };
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { if (i < nx) s.push([P(i, j), P(i + 1, j)]); if (j < ny) s.push([P(i, j), P(i, j + 1)]); }
    for (let i = 0; i <= nx; i++) for (let q = 0; q < 5; q++) { const x = X0 + i * CELL, a = q * (DEEP / 5), b = (q + 1) * (DEEP / 5); s.push([[x, TOP, a], [x, TOP, b]]); if (i < nx) s.push([[x, TOP, b], [x + CELL, TOP, b]]); }
    for (let j = 0; j <= ny; j++) for (let q = 0; q < 5; q++) { const y = j * CELL, a = q * (DEEP / 5), b = (q + 1) * (DEEP / 5); s.push([[X1, y, a], [X1, y, b]]); if (j < ny) s.push([[X1, y, b], [X1, y + CELL, b]]); }
    lace(net, s.slice(0, 4200), 0.022);
  }, [lt, net]); // eslint-disable-line
  const post = useMemo(() => ({g: new THREE.CylinderGeometry(0.27, 0.27, 1, 48), m: phys({color: "#F7F8FA", roughness: 0.22, clearcoat: 1})}), []);
  const turf = useMemo(() => { const N = 1024, {c, g} = canvas(N, N), im = g.createImageData(N, N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const st = Math.floor(y / 128) % 2 ? 1 : 0.76, n = noise3(x / 1.6, y / 3.2, 3) * 0.5 + fbm(x / 40, y / 40, 6, 4) * 0.6, o = (y * N + x) * 4; im.data[o] = 38 * st * (0.6 + n); im.data[o + 1] = 92 * st * (0.6 + n); im.data[o + 2] = 28 * st * (0.6 + n); im.data[o + 3] = 255; } g.putImageData(im, 0, 0); return phys({map: canvasMap(c), roughness: 0.9}); }, []);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(lt < GOAL_HIT ? lt * 16 : GOAL_HIT * 16 + (1 - Math.exp(-d * 2)) * 4, 0.6 + lt, 0.3)), [sx, sy] = shake(lt, GOAL_HIT, 0.12);
  useStudio([{at: [-9, 9, 12], size: [9, 5], power: 30, color: "#E4ECFF"}, {at: [10, 9, 10], size: [9, 5], power: 28, color: "#EEF3FF"}, {at: [0, 8, -10], size: [9, 5], power: 7, color: "#F7F2EA"}], "#0A1020", 0.8);
  useCam([lerp(1.8, -0.9, k) + sx, lerp(4.4, 4.9, k) + sy, lerp(-11.4, -10.2, k)], [lerp(-0.1, 0.1, k) + sx, 5.0, 0], 46);
  return (<>
    <color attach="background" args={["#070D1C"]} /><fog attach="fog" args={["#0C1730", 18, 52]} />
    <Haze at={[0, 13, 40]} size={[90, 34]} color="#6E93D8" a={0.5} />
    <Bokeh n={260} z={40} w={58} y={[3.2, 13]} size={0.75} colors={["#FFD9A0", "#9DC4FF", "#FFF3D8", "#FF9A6B"]} a={0.34} /><Bokeh n={16} z={41} w={40} y={[16, 19]} size={3.6} colors={["#EAF2FF"]} a={0.95} seed={31} />
    <Sun at={[-6, 14, 12]} power={3.6} color="#E6EEFF" soft={1.2} box={12} far={50} /><directionalLight position={[6, 10, -8]} intensity={1.5} color="#FFF4E6" />
    <primitive object={net} />
    <mesh geometry={post.g} material={post.m} position={[X1, TOP / 2, DEEP]} scale={[1, TOP, 1]} castShadow receiveShadow /><mesh geometry={post.g} material={post.m} position={[(X0 + X1) / 2, TOP, DEEP]} rotation={[0, 0, Math.PI / 2]} scale={[1, X1 - X0 + 0.5, 1]} castShadow receiveShadow />
    <group position={[bx, by, bz]} quaternion={q}><mesh castShadow receiveShadow><sphereGeometry args={[0.49, 192, 96]} /><meshPhysicalMaterial map={maps.map} normalMap={maps.nor} roughnessMap={maps.ro} roughness={1} clearcoat={0.35} clearcoatRoughness={0.32} /></mesh></group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 18]} receiveShadow material={turf}><planeGeometry args={[70, 70]} /></mesh>
    <Cine samples={samples} focus={at(0.3, 5, lt < GOAL_HIT ? 0 : -push * 0.5)} aperture={0.09} exposure={1.0} bloom={0.55} threshold={1.6} frame={frame} />
  </>);
};

// ---------- 농구 골대 (림 반지름 R, 백보드) ----------
export const useHoop = (R: number) => {
  const rim = useMemo(() => ({g: new THREE.TorusGeometry(R, 0.055, 24, 128), m: phys({color: "#E2491C", roughness: 0.32, clearcoat: 0.7, metalness: 0.2}), hook: new THREE.TorusGeometry(0.05, 0.014, 10, 24), bracket: new RoundedBoxGeometry(0.62, 0.16, 0.7, 4, 0.03)}), [R]);
  const board = useMemo(() => { const W = 1536, H = 900, {c, g} = canvas(W, H); g.clearRect(0, 0, W, H); g.strokeStyle = "#fff"; g.lineWidth = 34; g.strokeRect(20, 20, W - 40, H - 40); g.lineWidth = 26; g.strokeRect(W / 2 - 250, H - 480, 500, 380); return {lines: phys({map: canvasMap(c), transparent: true, roughness: 0.4, side: THREE.DoubleSide, depthWrite: false}), glass: phys({color: "#BFD3EC", transparent: true, opacity: 0.13, roughness: 0.03, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false}), pad: phys({color: "#1B2030", roughness: 0.6})}; }, []);
  return {rim, board};
};
// ---------- 농구공이 림을 통과하고 그물이 출렁 ----------
const SWISH_HIT = 0.62;
export const Swish: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), t = lt - SWISH_HIT, tex = useBasketball(), d = Math.max(0, t), G = 12, R = 0.96, ROW = 7, DY = 0.285;
  const u = clamp(-t / SWISH_HIT), by = t < 0 ? 0.1 + 0.75 * u + 0.62 * Math.sin(u * Math.PI * 0.8) : 0.1 - 3.1 * t - 3.4 * t * t, bx = t < 0 ? -0.95 * u : 0.02, bz = t < 0 ? 1.5 * u : 0;
  const net = useNet(12 * ROW * 2 + 20), {rim, board} = useHoop(R);
  useMemo(() => {
    const P = (j: number, i: number): V3 => {
      const a = ((i + (j % 2) * 0.5) / G) * Math.PI * 2, y0 = -0.06 - j * DY; let r = lerp(R - 0.03, 0.56, (j / ROW) ** 0.75);
      const near = y0 - by; if (t > -0.12 && Math.abs(near) < 0.62) r = Math.max(r, Math.sqrt(Math.max(0, 0.27 - near * near)) + 0.05);
      const lag = clamp((-by - 0.06) / (ROW * DY)), after = Math.max(0, t - 0.42), w = (j / ROW) ** 1.5; // 공이 빠져나가면 그물 끝이 튀어 올랐다가 출렁인다
      const flip = after > 0 ? Math.exp(-after * 2.1) * Math.sin(after * 11) : 0, y = y0 + w * (0.95 * Math.max(0, flip) + 0.25 * Math.min(0, flip)) - (t > 0 && after === 0 ? w * 0.16 * lag : 0);
      r *= 1 + w * 0.55 * Math.max(0, flip); const sw = after > 0 ? 0.12 * w * Math.sin(after * 6.2) * Math.exp(-after * 0.9) : 0;
      return [Math.cos(a) * r + sw, y, Math.sin(a) * r + sw * 0.4];
    };
    const s: [V3, V3][] = []; for (let j = 0; j < ROW; j++) for (let i = 0; i < G; i++) { const o = j % 2; s.push([P(j, i), P(j + 1, i - 1 + o)], [P(j, i), P(j + 1, i + o)]); }
    lace(net, s, 0.021);
  }, [lt, net]); // eslint-disable-line
  useStudio([{at: [-6, 8, 4], size: [6, 3], power: 18, color: "#FFF4E2"}, {at: [6, 7, 5], size: [6, 3], power: 16}, {at: [0, 9, -6], size: [8, 3], power: 9, color: "#CFE0FF"}], "#0E0B0D", 0.85);
  useCam([lerp(1.9, -1.0, k), lerp(-1.5, -0.9, k), lerp(5.6, 5.0, k)], [0, lerp(0.1, -0.35, k), -0.2], 44);
  return (<>
    <color attach="background" args={["#0B0A12"]} /><fog attach="fog" args={["#120E16", 8, 26]} />
    <Haze at={[0, 3, -15]} size={[34, 18]} color="#C9762E" a={0.34} />
    <Bokeh n={220} z={-15} w={26} y={[-6, 6]} size={0.46} colors={["#FFC98A", "#FFF0D8", "#FF8A5A", "#8FB6FF"]} a={0.38} /><Bokeh n={14} z={-14} w={18} y={[7, 9.4]} size={1.7} colors={["#FFF6E6"]} a={0.9} seed={55} />
    <Sun at={[-3.4, 7, 4]} power={3.6} color="#FFF4E4" soft={0.7} box={5} /><directionalLight position={[3, -3, 5]} intensity={0.9} color="#FFE2C2" />
    <group position={[0, 1.35, -1.62]}><mesh material={board.glass}><planeGeometry args={[7.5, 4.4]} /></mesh><mesh material={board.lines} position={[0, 0, 0.01]}><planeGeometry args={[7.5, 4.4]} /></mesh><mesh material={board.pad} position={[0, -2.26, 0]}><boxGeometry args={[7.6, 0.18, 0.2]} /></mesh></group>
    <mesh geometry={rim.bracket} material={rim.m} position={[0, -0.05, -1.28]} castShadow />
    <mesh geometry={rim.g} material={rim.m} rotation={[Math.PI / 2, 0, 0]} position={[0, t > 0 ? -0.02 * Math.exp(-d * 5) * Math.sin(d * 40) : 0, 0]} castShadow receiveShadow />
    {Array.from({length: G}, (_, i) => { const a = (i / G) * Math.PI * 2; return <mesh key={i} geometry={rim.hook} material={rim.m} position={[Math.cos(a) * R, -0.07, Math.sin(a) * R]} rotation={[0, -a, 0]} />; })}
    <primitive object={net} />
    {by > -9 && <group position={[bx, by, bz]} rotation={[-lt * 5, 0.4, 0.2]}><group scale={0.98}><Ball t={tex} coat={0.12} /></group></group>}
    <Cine samples={samples} focus={at(0, -0.2, 0.8)} aperture={0.04} exposure={1.0} bloom={0.5} threshold={1.8} frame={frame} />
  </>);
};

// ---------- 배트에 공이 맞는 순간 (아주 느린 화면) ----------
const BAT_HIT = 0.45;
export const BatHit: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), d = Math.max(0, lt - BAT_HIT), slow = 0.16 * (1 - Math.exp(-d * 9)) + d * 0.034; // 맞은 뒤에는 시간이 거의 멈춘다
  const bat = useMemo(() => { const N = 1024, {c, g} = canvas(N, 256), im = g.createImageData(N, 256), r = new Float32Array(N * 256); for (let y = 0; y < 256; y++) for (let x = 0; x < N; x++) { const n = 0.5 + 0.5 * Math.sin(y / 6 + fbm(x / 240, y / 26, 4, 4) * 18), f = fbm(x / 160, y / 4, 9, 3), o = (y * N + x) * 4, e = 0.74 + n * 0.16 + f * 0.22; im.data[o] = 214 * e; im.data[o + 1] = 158 * e; im.data[o + 2] = 96 * e; im.data[o + 3] = 255; r[(255 - y) * N + x] = 0.24 + f * 0.2; } g.putImageData(im, 0, 0); const t = canvasMap(c); t.rotation = Math.PI / 2; t.center.set(0.5, 0.5); return {m: phys({map: t, roughnessMap: grayMap(r, N, 256), roughness: 1, clearcoat: 0.8, clearcoatRoughness: 0.12}), g: lathe([[0, -7.4], [0.36, -7.4], [0.38, -7.3], [0.36, -7.18], [0.2, -7.05], [0.19, -5.8], [0.21, -4.4], [0.29, -2.8], [0.4, -1.2], [0.455, 0], [0.465, 1.4], [0.455, 2.1], [0.4, 2.3], [0.2, 2.38], [0, 2.4]], 96)}; }, []);
  const p = prog(lt, 0, BAT_HIT), swing = lt < BAT_HIT ? lerp(-0.62, 0, p ** 1.3) : 0.35 * slow * 2.1, squash = lt < BAT_HIT ? 0 : 0.3 * Math.exp(-d * 1.6);
  const ball: V3 = lt < BAT_HIT ? [lerp(-0.95, 0, p), lerp(0.55, 0.2, p), lerp(1.9, 0.86, p)] : [-0.75 * slow, 0.2 + 1.35 * slow, 0.86 + 2.0 * slow];
  const dust = useMemo(() => ({g: new THREE.IcosahedronGeometry(1, 1), m: phys({color: "#A9835A", roughness: 1}), a: Array.from({length: 900}, (_, i) => ({a: rand(i) * Math.PI * 2, v: 0.3 + rand(i + 5) ** 2 * 2.6, z: rand(i + 9), s: 0.003 + rand(i + 13) ** 7 * 0.028}))}), []);
  const puff = lt < BAT_HIT ? [] : dust.a.map((q, i) => place(Math.cos(q.a) * (0.4 + q.v * slow * 1.6) + ball[0] * 0.5, 0.2 + Math.sin(q.a) * (0.4 + q.v * slow * 1.6), 0.5 + (q.z - 0.2) * slow * 2.4, i, q.s * Math.min(1, d * 12)));
  const flash = lt < BAT_HIT ? 0 : Math.exp(-d * 6), [sx, sy] = shake(lt, BAT_HIT, 0.09);
  useStudio([{at: [-9, 8, 4], size: [9, 5], power: 18, color: "#E4ECFF"}, {at: [9, 9, -2], size: [9, 5], power: 24, color: "#EEF2FF"}, {at: [0, 7, 9], size: [8, 4], power: 7, color: "#FFF1DE"}], "#0A1020", 0.85);
  useCam([lerp(2.6, 3.5, k) + sx, lerp(0.2, 0.9, k) + sy, lerp(4.7, 3.7, k)], [lerp(-0.12, -0.22, k) + sx, lerp(0.02, 0.16, k), lerp(0.55, 0.85, k)], 42);
  return (<>
    <color attach="background" args={["#081024"]} /><fog attach="fog" args={["#0C1732", 9, 26]} />
    <Haze at={[-10, 3, -12]} size={[36, 16]} color="#5B82D0" a={0.45} /><Haze at={[0, 0.2, 0.6]} size={[5, 5]} color="#FFE2B0" a={0.85 * flash} />
    <group rotation={[0, 0.62, 0]}><Bokeh n={200} z={-15} w={28} y={[-4.5, 5]} size={0.5} colors={["#FFD9A0", "#9DC4FF", "#FFF3D8", "#FF9A6B"]} a={0.4} /><Bokeh n={12} z={-14} w={18} y={[6, 8.4]} size={1.8} colors={["#EAF2FF"]} a={0.95} seed={77} /></group>
    <Sun at={[-3, 6, 5]} power={3.6} color="#FFF3E2" soft={0.6} box={5} /><directionalLight position={[5, 4, -3]} intensity={2.6} color="#DCE8FF" />
    {/* 배트: 손잡이 쪽을 축으로 휘둘러 온다 */}
    <group position={[-0.1, -7, -0.05]} rotation={[-swing * 0.9, 0, 0.06]}><mesh geometry={bat.g} material={bat.m} position={[0, 7.2, 0]} castShadow receiveShadow /></group>
    <group position={ball} rotation={[0, 0, 0]} scale={[1 + squash * 0.42, 1 + squash * 0.42, 1 - squash]}><group rotation={[lt < BAT_HIT ? lt * 9 : BAT_HIT * 9 - slow * 5, 0.5, 0.4]}><BaseballBall /></group></group>
    {puff.length > 0 && <Inst geo={dust.g} mat={dust.m} at={puff} />}
    <Cine samples={samples} focus={at(ball[0], ball[1], ball[2] + 0.2)} aperture={0.045} exposure={1.0} bloom={0.55} threshold={1.7} frame={frame} />
  </>);
};
