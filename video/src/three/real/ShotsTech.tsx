// 테크·스포츠 창고: 휴대폰, 배터리 속, 서버실, 로봇 팔, 지구, 백신, 야구공, 농구공, 우승컵. 실제 제품·상표를 따라 하지 않는다.
import React, {useMemo} from "react";
import * as THREE from "three";
import {RoundedBoxGeometry} from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {clamp, easeInOut, easeOut, lerp, prog, rand} from "../../anim";
import mapdata from "../mapdata.json";
import {Cine, useStudio} from "./cine";
import {Bokeh, Floor, glide, Haze, Inst, Mirror, phys, place, ShotProps, Sun, useCam, V3, v2} from "./kit";
import {canvas, canvasMap, colorMap, fbm, grayMap, noise3, normalMap, smooth} from "./maps";

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lathe = (p: [number, number][], n = 96) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), n);

const WAVE = `varying vec2 vUv; uniform float t; void main(){ vec2 p = vUv * vec2(1.0, 2.1); float a = 0.0; vec3 c = vec3(0.01, 0.015, 0.05);
 for (int i = 0; i < 5; i++) { float f = float(i); float y = 1.05 + 0.30 * sin(p.x * (2.2 + f * 0.5) + t * (0.5 + f * 0.13) + f * 1.3) + (f - 2.0) * 0.16; float d = p.y - y; c += (0.55 + 0.45 * cos(vec3(0.0, 2.1, 4.2) + f * 0.75 + p.x * 2.0)) * (exp(-abs(d) * 9.0) * 0.55 + step(0.0, -d) * exp(d * 2.4) * 0.16); }
 gl_FragColor = vec4(c * 1.5, 1.0); }`;
// 상표 없는 휴대폰의 모양과 재질 (다른 장면에서도 쓴다)
export function usePhone() {
  const g = useMemo(() => { const W = 0.76, H = 1.6, R = 0.13; const s = (w: number, h: number, r: number) => { const q = new THREE.Shape(); q.moveTo(-w / 2 + r, -h / 2); q.lineTo(w / 2 - r, -h / 2); q.absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0, false); q.lineTo(w / 2, h / 2 - r); q.absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2, false); q.lineTo(-w / 2 + r, h / 2); q.absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI, false); q.lineTo(-w / 2, -h / 2 + r); q.absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5, false); return q; };
    const body = new THREE.ExtrudeGeometry(s(W, H, R), {depth: 0.06, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 6, curveSegments: 32}); body.translate(0, 0, -0.03);
    const scr = new THREE.ShapeGeometry(s(W - 0.035, H - 0.035, R - 0.012), 32), p = scr.attributes.position, u = scr.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / W + 0.5, p.getY(i) / H + 0.5);
    return {body, scr, glass: new THREE.ShapeGeometry(s(W, H, R), 32), cam: new RoundedBoxGeometry(0.34, 0.34, 0.03, 6, 0.014), lens: lathe([[0, 0.02], [0.05, 0.02], [0.052, 0.036], [0.066, 0.036], [0.07, 0.03], [0.07, 0]], 64)}; }, []);
  const m = useMemo(() => ({ti: phys({color: "#8D8F96", metalness: 1, roughness: 0.3}), back: phys({color: "#24304A", roughness: 0.42, metalness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.35, sheen: 0.4}), glass: phys({color: "#000000", roughness: 0.04, transparent: true, opacity: 0.16, envMapIntensity: 1.5}), lens: phys({color: "#07090F", roughness: 0.03, clearcoat: 1, metalness: 0.5}), scr: new THREE.ShaderMaterial({uniforms: {t: {value: 0}}, vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: WAVE})}), []);
  return {g, m};
}
export const Phone: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len);
  const {g, m} = usePhone();
  m.scr.uniforms.t.value = lt * 1.6;
  const yaw = lerp(-Math.PI * 1.12, 0.32, easeInOut(prog(lt, 0, len * 0.72))) + Math.sin(lt * 0.8) * 0.05;
  useStudio([{at: [-6, 4, 2], size: [1.6, 10], power: 18}, {at: [6, 4, 1], size: [1.2, 10], power: 16, color: "#CBDcFF"}, {at: [0, 9, -2], size: [8, 2], power: 9}, {at: [0, 2, -8], size: [8, 2], power: 6, color: "#7FA6FF"}], "#080A11", 0.95);
  useCam([lerp(-0.5, 0.35, k), lerp(0.75, 1.1, k), lerp(3.5, 2.9, k)], [0, 0.92, 0], 38);
  return (<>
    <color attach="background" args={["#070912"]} /><fog attach="fog" args={["#070912", 5, 12]} />
    <Haze at={[0, 1.4, -5]} size={[9, 7]} color="#3E62D8" a={0.4} />
    <Sun at={[-3, 5, 3]} power={2} soft={0.8} />
    <Mirror><group position={[0, 0.98 + Math.sin(lt * 1.3) * 0.02, 0]} rotation={[0.04, yaw, 0.1]}>
      <mesh geometry={g.body} material={m.ti} castShadow receiveShadow /><mesh geometry={g.scr} material={m.scr} position={[0, 0, 0.0432]} /><mesh geometry={g.glass} material={m.glass} position={[0, 0, 0.0438]} />
      <mesh geometry={g.glass} material={m.back} position={[0, 0, -0.0432]} rotation={[0, Math.PI, 0]} /><mesh geometry={g.cam} material={m.back} position={[0.17, 0.57, -0.055]} castShadow />
      {[[0.1, 0.64], [0.24, 0.5]].map(([x, y]) => <group key={x} position={[x, y, -0.066]} rotation={[-Math.PI / 2, 0, 0]}><mesh geometry={g.lens} material={m.ti} /><mesh material={m.lens} position={[0, 0.021, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.05, 48]} /></mesh></group>)}
      {[0.3, 0.12].map((y) => <mesh key={y} material={m.ti} position={[0.394, y, 0]}><boxGeometry args={[0.012, 0.13, 0.03]} /></mesh>)}
    </group></Mirror>
    <Floor kind="stone" size={14} repeat={1.5} mirror={0.28} bump={0.2} />
    <pointLight position={[0.4, 1, 1.2]} intensity={1.2} color="#6F8CFF" />
    <Cine samples={samples} focus={at(0, 1, 0.1)} aperture={0.03} exposure={1.05} bloom={0.55} threshold={1.7} frame={frame} />
  </>);
};

// 원통형 전지를 갈라 속의 층을 보여 주고, 층 사이로 이온이 오간다
export const Battery: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), open = easeInOut(prog(lt, 0.7, 1.5));
  const cut = lerp(0.001, Math.PI * 0.62, open), H = 1.9;
  const layers = useMemo(() => { const o: {r: number; c: string; m: number; ro: number}[] = []; const kinds = [["#C97B47", 1, 0.3], ["#23252B", 0, 0.75], ["#E9ECEF", 0, 0.6], ["#3C4048", 0, 0.7], ["#C3C8CF", 1, 0.3], ["#E9ECEF", 0, 0.6]] as const; for (let i = 0; i < 24; i++) { const q = kinds[i % 6]; o.push({r: 0.5 - i * 0.0172, c: q[0], m: q[1], ro: q[2]}); } return o; }, []);
  const mats = useMemo(() => layers.map((l) => phys({color: l.c, metalness: l.m, roughness: l.ro, side: THREE.DoubleSide})), [layers]);
  const steel = useMemo(() => phys({color: "#CDD2DA", metalness: 1, roughness: 0.2}), []), wrap = useMemo(() => phys({color: "#1FA774", roughness: 0.32, clearcoat: 0.8, side: THREE.DoubleSide}), []), black = useMemo(() => phys({color: "#17191E", roughness: 0.5}), []);
  const start = Math.PI / 2 - cut / 2 - Math.PI * 0.12; // 잘린 쪽이 카메라를 본다
  const arc = (r: number, h: number, extra = 0) => <cylinderGeometry args={[r, r, h, 90, 1, true, start + cut - Math.PI / 2 - extra, Math.PI * 2 - cut + extra * 2]} />;
  const ions = useMemo(() => Array.from({length: 90}, (_, i) => ({a: rand(i), y: (rand(i + 100) - 0.5) * H * 0.86, s: 0.5 + rand(i + 200) * 0.8, o: rand(i + 300), side: i % 2})), []);
  useStudio([{at: [-6, 4, 3], size: [2, 9], power: 15}, {at: [6, 4, 0], size: [1.4, 9], power: 14, color: "#CFE2FF"}, {at: [0, 9, 0], size: [7, 2], power: 8}], "#0A0D14", 0.95);
  useCam([lerp(1.1, -0.5, k), lerp(1.4, 1.9, k), lerp(4.6, 3.5, k)], [0, lerp(1.0, 1.1, k), 0], 38);
  const face = start - Math.PI / 2; // 잘린 면 두 곳
  return (<>
    <color attach="background" args={["#080B12"]} /><fog attach="fog" args={["#080B12", 5, 12]} /><Haze at={[0, 1.6, -5]} size={[9, 7]} color="#1FA774" a={0.3} />
    <Sun at={[-2.6, 5, 3.4]} power={2.4} soft={0.7} />
    <Mirror><group position={[0, 1.08, 0]} rotation={[0, 0.12 * Math.sin(lt * 0.6), 0]}>
      <mesh material={wrap} castShadow receiveShadow>{arc(0.56, H + 0.12)}</mesh><mesh material={steel}>{arc(0.535, H + 0.14)}</mesh>
      {layers.map((l, i) => <mesh key={i} material={mats[i]} receiveShadow castShadow={i % 6 === 0}>{arc(l.r, H - 0.02 * (i % 3), 0.05 + i * 0.012 * open)}</mesh>)}
      <mesh material={steel}><cylinderGeometry args={[0.07, 0.07, H, 32]} /></mesh>
      <mesh material={steel} position={[0, H / 2 + 0.08, 0]} castShadow><cylinderGeometry args={[0.5, 0.55, 0.05, 72]} /></mesh><mesh material={steel} position={[0, H / 2 + 0.15, 0]} castShadow><cylinderGeometry args={[0.2, 0.22, 0.1, 48]} /></mesh><mesh material={black} position={[0, H / 2 + 0.108, 0]}><cylinderGeometry args={[0.42, 0.42, 0.012, 60]} /></mesh>
      <mesh material={steel} position={[0, -H / 2 - 0.08, 0]} castShadow><cylinderGeometry args={[0.55, 0.53, 0.05, 72]} /></mesh>
      {open > 0.6 && ions.map((q, i) => { const u = (q.o + lt * 0.42 * q.s) % 1, r = lerp(0.12, 0.49, u), x = 0.07 + ((0.5 - r) / 0.0172) * 0.012 * open, a = q.side ? face + cut - x : face + x, e = Math.sin(u * Math.PI) * (open - 0.6) * 2.5; return <mesh key={i} position={[Math.sin(a) * r, q.y, Math.cos(a) * r]}><sphereGeometry args={[0.011, 10, 10]} /><meshBasicMaterial color={new THREE.Color("#5CFFC0").multiplyScalar(4.5 * e)} toneMapped={false} transparent opacity={clamp(e)} /></mesh>; })}
    </group></Mirror>
    <Floor kind="stone" size={14} repeat={1.5} mirror={0.2} bump={0.25} />
    <Cine samples={samples} focus={at(0, 1.2, 0.35)} aperture={0.03} exposure={1.08} bloom={0.6} threshold={1.7} frame={frame} />
  </>);
};

// off: 안쪽부터 차례로 불이 꺼지고 빨간 비상등만 남는다 (정전·중단·장애)
export const OFF_AT = 0.55, OFF_STEP = 0.13;
export const ServerRoom: React.FC<ShotProps & {off?: boolean}> = ({lt, frame, samples, len, off}) => {
  const k = glide(lt, len), z0 = off ? lerp(3.6, 2.2, k) : lerp(4.6, 0.2, k);
  // 켜져 있으면 1, 꺼지기 직전에 두 번 깜빡이고 0
  const lit = (z: number) => { if (!off) return 1; const t0 = OFF_AT + ((z + 10) / 1.3) * OFF_STEP, d = lt - t0; return d < 0 ? 1 : d < 0.05 ? 0.25 : d < 0.09 ? 0.9 : 0; };
  const all = off ? 1 - prog(lt, OFF_AT, 11 * OFF_STEP) : 1, red = off ? prog(lt, OFF_AT + 12 * OFF_STEP, 0.15) * (0.35 + 0.65 * Math.max(0, Math.sin((lt - 2.1) * 4.2)) ** 0.6) : 0;
  const g = useMemo(() => ({rack: new THREE.BoxGeometry(1, 3.4, 1.16), unit: new RoundedBoxGeometry(0.06, 0.125, 1.04, 2, 0.012), led: new THREE.BoxGeometry(0.012, 0.022, 0.022), strip: new THREE.BoxGeometry(0.5, 0.03, 1.1), handle: new RoundedBoxGeometry(0.05, 0.1, 0.03, 2, 0.01)}), []);
  const m = useMemo(() => { const W = 512, H = 64, h = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) h[y * W + x] = Math.hypot((x % 10) - 5, (y % 10) - 5) < 3.2 && x > 60 && x < 430 ? 0 : 1; const n = normalMap(h, W, H, 3); return {rack: phys({color: "#0F1116", metalness: 0.7, roughness: 0.4}), unit: phys({color: "#262A33", metalness: 0.8, roughness: 0.35, normalMap: n}), steel: phys({color: "#9AA1AD", metalness: 1, roughness: 0.3})}; }, []);
  const o = useMemo(() => { const rack: THREE.Matrix4[] = [], unit: THREE.Matrix4[] = [], hd: THREE.Matrix4[] = [], led: V3[] = []; for (let i = 0; i < 12; i++) for (const s of [-1, 1]) { const z = 3.4 - i * 1.2; rack.push(place(s * 1.55, 1.7, z)); for (let u = 0; u < 21; u++) { const y = 0.22 + u * 0.148; unit.push(place(s * 1.04, y, z)); for (const d of [-1, 1]) hd.push(place(s * 1.0, y, z + d * 0.49)); const n = 2 + Math.floor(rand(i * 50 + u * 3 + (s > 0 ? 900 : 0)) * 5); for (let q = 0; q < n; q++) led.push([s * 1.005, y + 0.02 - 0.035 * (q % 2), z + 0.42 - Math.floor(q / 2) * 0.04]); } } return {rack, unit, hd, led}; }, []);
  const leds = useMemo(() => { const im = new THREE.InstancedMesh(g.led, new THREE.MeshBasicMaterial({toneMapped: false}), o.led.length); o.led.forEach((p, i) => { im.setMatrixAt(i, place(...p)); im.setColorAt(i, new THREE.Color()); }); im.frustumCulled = false; return im; }, [g, o]);
  const pal = ["#2BE3A0", "#35B7FF", "#35B7FF", "#FFB23E"].map((c) => new THREE.Color(c)), tmp = new THREE.Color();
  o.led.forEach((_, i) => { const sp = 2 + rand(i) * 7, on = rand(Math.floor(lt * sp) * 13 + i * 7) > 0.35 ? 1 : 0.08; const w = lit(o.led[i][2]); if (w > 0) leds.setColorAt(i, tmp.copy(pal[Math.floor(rand(i + 40) * 4)]).multiplyScalar(6 * on * w)); else leds.setColorAt(i, tmp.set("#FF2A1E").multiplyScalar(rand(i + 71) > 0.93 && Math.sin(lt * 5 + rand(i) * 6) > 0 ? 5 : 0.02)); }); leds.instanceColor!.needsUpdate = true;
  useStudio([{at: [0, 8, 0], size: [2, 14], power: 8, color: "#D6E6FF"}, {at: [0, 2, 9], size: [5, 3], power: 1.5, color: "#7FB0FF"}, {at: [0, 2, -9], size: [4, 4], power: 5, color: "#5FA0FF"}], "#0A1122", 0.8 * (0.1 + 0.9 * all));
  useCam([0.28 * Math.sin(lt * 0.5), lerp(1.0, 1.45, k), z0 + 1.2], [0, 1.45, z0 - 6], 58);
  return (<>
    <color attach="background" args={[off && all < 1 ? "#" + new THREE.Color("#04060B").lerp(new THREE.Color("#0B1A38"), all).getHexString() : "#0B1A38"]} /><fog attach="fog" args={[off && all < 1 ? "#" + new THREE.Color("#060509").lerp(new THREE.Color("#0F2348"), all).getHexString() : "#0F2348", 2.5, 13]} />
    <Haze at={[0, 1.6, -11.5]} size={[8, 7]} color="#6FA8FF" a={0.9 * lit(-10)} />
    {[2, -1, -4, -7].map((z) => <pointLight key={z} position={[0, 3.2, z]} intensity={5 * lit(z)} distance={6} color="#BFD6FF" />)}
    {off && [2.4, -1.6, -5.6].map((z) => <pointLight key={"r" + z} position={[0, 3.1, z]} intensity={16 * red} distance={7} color="#FF1E14" />)}
    {off && [2.4, -1.6, -5.6].map((z) => <mesh key={"b" + z} position={[0, 3.36, z]}><sphereGeometry args={[0.07, 24, 16]} /><meshBasicMaterial color={new THREE.Color("#FF2A1E").multiplyScalar(0.05 + 14 * red)} toneMapped={false} /></mesh>)}
    <Mirror><Inst geo={g.rack} mat={m.rack} at={o.rack} shadow={false} /><Inst geo={g.unit} mat={m.unit} at={o.unit} shadow={false} /><Inst geo={g.handle} mat={m.steel} at={o.hd} shadow={false} />
      {Array.from({length: 11}, (_, i) => <mesh key={i} geometry={g.strip} position={[0, 3.5, 3.2 - i * 1.3]}><meshBasicMaterial color={new THREE.Color("#DCE9FF").multiplyScalar(3.2 * lit(3.2 - i * 1.3) + 0.01)} toneMapped={false} /></mesh>)}</Mirror>
    <primitive object={leds} />
    <Floor kind="stone" size={30} repeat={6} mirror={0.3} bump={0.08} tint="#8FA0C0" />
    <Cine samples={samples} focus={at(0, 1.4, z0 - 1.7)} aperture={0.03} exposure={1.0} bloom={0.7} threshold={1.3} frame={frame} />
  </>);
};

export const RobotArm: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len);
  const m = useMemo(() => ({paint: phys({color: "#E9782B", roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.15}), dark: phys({color: "#20232A", roughness: 0.5, metalness: 0.3}), steel: phys({color: "#CBD0D8", metalness: 1, roughness: 0.22}), cable: phys({color: "#111216", roughness: 0.7})}), []);
  const g = useMemo(() => ({base: lathe([[0, 0], [0.62, 0], [0.64, 0.05], [0.6, 0.12], [0.46, 0.16], [0.42, 0.42], [0.46, 0.46], [0.46, 0.55], [0, 0.56]]), a1: new RoundedBoxGeometry(0.34, 1.5, 0.42, 8, 0.13), a2: new RoundedBoxGeometry(0.28, 1.25, 0.32, 8, 0.11), j: lathe([[0, -0.3], [0.24, -0.3], [0.27, -0.27], [0.27, 0.27], [0.24, 0.3], [0, 0.3]], 64), cap: lathe([[0, -0.335], [0.15, -0.335], [0.17, -0.31], [0.17, 0.31], [0.15, 0.335], [0, 0.335]], 48), wrist: lathe([[0, -0.2], [0.13, -0.2], [0.14, 0.12], [0.1, 0.2], [0, 0.2]], 48), finger: new RoundedBoxGeometry(0.06, 0.32, 0.12, 4, 0.02), part: new RoundedBoxGeometry(0.34, 0.24, 0.34, 5, 0.03)}), []);
  // 집어서 옮겨 놓기
  const T = len * 0.8, q = prog(lt, 0.2, T), s = (a: number, b: number) => easeInOut(clamp((q - a) / (b - a)));
  const yaw = lerp(-0.62, 0.62, s(0.36, 0.74)), dip = s(0, 0.22) * (1 - s(0.26, 0.42)) + s(0.68, 0.86) * (1 - s(0.9, 1)), grip = s(0.2, 0.26) * (1 - s(0.86, 0.91));
  const r = 1.55, y = lerp(1.35, 0.62, dip), L1 = 1.3, L2 = 1.1, ox = 0.0, oy = 0.78, dx = r - ox, dy = y + 0.45 - oy, d = Math.min(L1 + L2 - 0.01, Math.hypot(dx, dy)), A = Math.atan2(dy, dx) + Math.acos((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)), B = Math.acos((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2)) - Math.PI;
  const held = q > 0.23 && q < 0.88, px = held ? yaw : q >= 0.88 ? 0.62 : -0.62, py = held ? y - 0.31 : 0.31;
  const sparks = q > 0.86 ? Array.from({length: 26}, (_, i) => { const t = (lt - 0.2 - T * 0.87) * (0.7 + rand(i)); const a = rand(i + 9) * 6.28; return {x: Math.cos(a) * t * 1.1, y: t * (1.4 + rand(i + 3)) - 3.2 * t * t, z: Math.sin(a) * t * 1.1, a: clamp(1 - t * 1.8)}; }) : [];
  useStudio([{at: [-6, 5, 2], size: [2.6, 9], power: 13}, {at: [6, 4, -3], size: [2, 9], power: 13, color: "#BBD2FF"}, {at: [0, 9, 0], size: [8, 2.4], power: 9}], "#0D1118", 0.95);
  useCam([lerp(-1.4, 2.7, k), lerp(1.5, 2.2, k), lerp(6.2, 5.8, k)], [0.72, 1.12, 0], 42);
  const J: React.FC<{p?: V3}> = ({p}) => <group position={p} rotation={[Math.PI / 2, 0, 0]}><mesh geometry={g.j} material={m.paint} castShadow receiveShadow /><mesh geometry={g.cap} material={m.dark} /></group>;
  return (<>
    <color attach="background" args={["#0B0F17"]} /><fog attach="fog" args={["#0E1420", 6, 16]} /><Bokeh n={26} z={-7} w={15} y={[0.4, 5]} size={0.7} colors={["#FFB066", "#9CC4FF", "#FFE2B8"]} a={0.18} />
    <Sun at={[-3.5, 6, 4]} power={2.9} color="#FFF2E2" soft={0.7} box={4.5} />
    <Mirror><mesh geometry={g.base} material={m.dark} castShadow receiveShadow />
      <group rotation={[0, -yaw, 0]}><group><group>
        <J p={[ox, oy, 0]} /><group position={[ox, oy, 0]} rotation={[0, 0, A - Math.PI / 2]}><mesh geometry={g.a1} material={m.paint} position={[0, L1 / 2, 0]} castShadow receiveShadow /><mesh material={m.dark} position={[0, L1 / 2, 0.215]}><boxGeometry args={[0.16, 0.7, 0.02]} /></mesh><J p={[0, L1, 0]} />
          <group position={[0, L1, 0]} rotation={[0, 0, B]}><mesh geometry={g.a2} material={m.paint} position={[0, L2 / 2, 0]} castShadow receiveShadow /><group position={[0, L2, 0]} rotation={[0, 0, Math.PI / 2 - A - B + Math.PI]}><group rotation={[Math.PI / 2, 0, 0]} scale={0.62}><mesh geometry={g.j} material={m.dark} castShadow /></group><mesh geometry={g.wrist} material={m.steel} position={[0, 0.24, 0]} castShadow /><mesh material={m.dark} position={[0, 0.46, 0]} castShadow><boxGeometry args={[0.46, 0.08, 0.16]} /></mesh>{[-1, 1].map((f) => <mesh key={f} geometry={g.finger} material={m.steel} position={[f * lerp(0.23, 0.2, grip), 0.63, 0]} castShadow />)}</group></group></group>
      </group></group></group>
      <group position={[Math.sin(Math.PI / 2 + px) * 0 + Math.cos(px + 0) * 0, 0, 0]} rotation={[0, -px, 0]}><group position={[r, py, 0]}><mesh geometry={g.part} material={m.steel} castShadow receiveShadow />{sparks.map((p, i) => <mesh key={i} position={[p.x, p.y + 0.1, p.z]}><sphereGeometry args={[0.012, 6, 6]} /><meshBasicMaterial color={new THREE.Color("#FFC465").multiplyScalar(7 * p.a)} toneMapped={false} transparent opacity={p.a} /></mesh>)}</group></group>
      {[-0.62, 0.62].map((a) => <group key={a} rotation={[0, -a, 0]}><mesh position={[r, 0.095, 0]} material={m.dark} castShadow receiveShadow><cylinderGeometry args={[0.36, 0.4, 0.19, 48]} /></mesh></group>)}</Mirror>
    <Floor kind="concrete" size={26} repeat={4} mirror={0.16} bump={0.3} tint="#8C94A3" />
    <Cine samples={samples} focus={at(0.8, 1, 0.3)} aperture={0.035} exposure={1.05} bloom={0.5} threshold={2} frame={frame} />
  </>);
};

type Ring = number[][];
export const Earth: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len);
  const t = useMemo(() => {
    const W = 2048, H = 1024, a = canvas(W, H), rows = (mapdata as unknown as {countries: {rings?: Ring[]; polys?: Ring[]; geo?: unknown}[]}).countries;
    a.g.fillStyle = "#000"; a.g.fillRect(0, 0, W, H); a.g.fillStyle = "#fff"; a.g.strokeStyle = "#fff"; a.g.lineWidth = 1.2;
    const draw = (r: Ring) => { a.g.beginPath(); r.forEach(([x, y], i) => { const X = ((x + 180) / 360) * W, Y = ((90 - y) / 180) * H; if (i) a.g.lineTo(X, Y); else a.g.moveTo(X, Y); }); a.g.closePath(); a.g.fill(); a.g.stroke(); };
    const walk = (v: unknown): void => { if (!Array.isArray(v)) { if (v && typeof v === "object") Object.values(v).forEach(walk); return; } if (v.length > 2 && Array.isArray(v[0]) && typeof (v[0] as number[])[0] === "number") draw(v as Ring); else if (v.length > 5 && typeof v[0] === "number") { const r: Ring = []; for (let i = 0; i + 1 < v.length; i += 2) r.push([v[i] as number, v[i + 1] as number]); draw(r); } else v.forEach(walk); };
    walk(rows ?? mapdata);
    const land = a.g.getImageData(0, 0, W, H).data, rgb = new Uint8Array(W * H * 4), ro = new Float32Array(W * H), hh = new Float32Array(W * H), cl = new Uint8Array(W * H * 4), nt = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) { const la = (y + 0.5) / H * Math.PI - Math.PI / 2, cy = Math.cos(la), sy = Math.sin(la), al = Math.abs(la) / (Math.PI / 2); for (let x = 0; x < W; x++) {
      const lo = (x + 0.5) / W * Math.PI * 2, px = Math.cos(lo) * cy, pz = Math.sin(lo) * cy, i = y * W + x, L = land[((H - 1 - y) * W + x) * 4] > 110, n = fbm(px * 3 + 5, sy * 3 + 5, pz * 3 + 5, 6), n2 = fbm(px * 9 + 1, sy * 9 + 2, pz * 9 + 3, 4);
      const dry = smooth(0.44, 0.6, n + (1 - Math.abs(al - 0.27) * 4.2) * 0.12), ice = smooth(0.74, 0.86, al + (n2 - 0.5) * 0.14);
      let c: V3 = L ? [lerp(34, 172, dry) + n2 * 26, lerp(66, 134, dry) + n2 * 22, lerp(28, 84, dry) + n2 * 14] : [6 + n * 8, 26 + n * 20, 66 + n * 34]; c = [lerp(c[0], 238, ice * (L ? 1 : 0.8)), lerp(c[1], 243, ice * (L ? 1 : 0.8)), lerp(c[2], 250, ice * (L ? 1 : 0.8))];
      rgb.set([c[0], c[1], c[2], 255], i * 4); ro[i] = L ? 0.95 : lerp(0.32, 0.8, ice); hh[i] = L ? 0.3 + n2 * 0.7 : 0;
      const w = fbm(px * 2.4 + 11 + n * 1.4, sy * 4.4 + 3, pz * 2.4 + 7 + n * 1.4, 6), v = smooth(0.55, 0.78, w + (n2 - 0.5) * 0.2); cl.set([255, 255, 255, v * 205], i * 4);
      const city = L && al < 0.68 ? smooth(0.6, 0.78, noise3(px * 70, sy * 70, pz * 70) * 0.55 + n2 * 0.62) * (1 - dry * 0.6) : 0; nt.set([255 * city, 186 * city, 96 * city, 255], i * 4);
    } }
    return {map: colorMap(rgb, W, H), ro: grayMap(ro, W, H), nor: normalMap(hh, W, H, 2.2), cl: colorMap(cl, W, H), nt: colorMap(nt, W, H)};
  }, []);
  const S = useMemo(() => at(-5.2, 1.7, 3.2).normalize(), []);
  const air = useMemo(() => ({
    night: new THREE.ShaderMaterial({uniforms: {n: {value: t.nt}, s: {value: S}}, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: "varying vec2 vUv; varying vec3 w; void main(){ vUv = uv; w = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: "uniform sampler2D n; uniform vec3 s; varying vec2 vUv; varying vec3 w; void main(){ gl_FragColor = vec4(texture2D(n, vUv).rgb * 3.2 * smoothstep(0.1, -0.2, dot(w, s)), 1.0); }"}),
    rim: new THREE.ShaderMaterial({uniforms: {s: {value: S}}, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, vertexShader: "varying vec3 w; varying vec3 v; void main(){ w = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position, 1.0); v = normalize(cameraPosition - p.xyz); gl_Position = projectionMatrix * viewMatrix * p; }", fragmentShader: "uniform vec3 s; varying vec3 w; varying vec3 v; void main(){ float f = pow(clamp(-dot(w, v) * 2.3, 0.0, 1.0), 2.6); float d = smoothstep(-0.35, 0.5, dot(w, s)); gl_FragColor = vec4(vec3(0.24, 0.52, 1.0) * f * d * 2.6, 1.0); }"}),
    skin: new THREE.ShaderMaterial({uniforms: {s: {value: S}}, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: "varying vec3 w; varying vec3 v; void main(){ w = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position, 1.0); v = normalize(cameraPosition - p.xyz); gl_Position = projectionMatrix * viewMatrix * p; }", fragmentShader: "uniform vec3 s; varying vec3 w; varying vec3 v; void main(){ float f = pow(1.0 - clamp(dot(w, v), 0.0, 1.0), 3.0); gl_FragColor = vec4(vec3(0.22, 0.48, 1.0) * f * smoothstep(-0.2, 0.5, dot(w, s)) * 1.3, 1.0); }"}),
  }), [t, S]);
  const stars = useMemo(() => { const g = new THREE.BufferGeometry(), p: number[] = [], c: number[] = []; for (let i = 0; i < 1600; i++) { const v = at(rand(i) - 0.5, rand(i + 3000) - 0.5, -0.25 - rand(i + 6000) * 0.4).normalize().multiplyScalar(40), b = 0.3 + rand(i + 9000) ** 6 * 5; p.push(v.x, v.y, v.z); c.push(b, b, b * 1.08); } g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3)); return g; }, []);
  useStudio([], "#020305", 0.15);
  const spin = -Math.PI / 2 - (127 * Math.PI) / 180 + 0.25 - lerp(0.5, 0, k); // 한국 쪽이 앞으로 온다
  useCam([0, lerp(0.35, 0.1, k), lerp(5.4, 4.0, k)], [0, lerp(0.15, 0.05, k), 0], 36);
  return (<>
    <color attach="background" args={["#010205"]} />
    <points geometry={stars}><pointsMaterial size={1.6} sizeAttenuation={false} vertexColors transparent depthWrite={false} toneMapped={false} /></points>
    <directionalLight position={[S.x * 9, S.y * 9, S.z * 9]} intensity={4.6} color="#FFF6EA" />
    <group rotation={[0.42, 0, 0]}><group rotation={[0, spin, 0]}><mesh><sphereGeometry args={[1, 192, 96]} /><meshPhysicalMaterial map={t.map} roughnessMap={t.ro} roughness={1} normalMap={t.nor} normalScale={v2(0.8)} /></mesh><mesh material={air.night} scale={1.001}><sphereGeometry args={[1, 128, 64]} /></mesh></group>
      <mesh scale={1.012} rotation={[0, spin + lt * 0.02, 0]}><sphereGeometry args={[1, 192, 96]} /><meshStandardMaterial map={t.cl} transparent depthWrite={false} roughness={1} /></mesh></group>
    <mesh material={air.skin} scale={1.014}><sphereGeometry args={[1, 128, 64]} /></mesh><mesh material={air.rim} scale={1.09}><sphereGeometry args={[1, 128, 64]} /></mesh>
    <Cine samples={Math.min(samples, 16)} focus={at(0, 0, 1)} aperture={0.004} exposure={1.0} bloom={0.55} threshold={1.3} frame={frame} vignette={0.2} />
  </>);
};

export const Vaccine: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len);
  const g = useMemo(() => ({glass: lathe([[0, 0], [0.3, 0], [0.33, 0.03], [0.33, 0.78], [0.29, 0.88], [0.17, 0.96], [0.16, 1.04], [0.2, 1.06], [0.2, 1.12]]), liq: lathe([[0, 0.03], [0.29, 0.03], [0.305, 0.05], [0.305, 0.52], [0, 0.52]]), cap: lathe([[0, 0.02], [0.2, 0.02], [0.215, 0.03], [0.215, 0.14], [0.2, 0.16], [0, 0.16]]), top: lathe([[0, 0], [0.19, 0], [0.2, 0.015], [0.2, 0.05], [0.185, 0.065], [0, 0.065]])}), []);
  const m = useMemo(() => { const W = 1024, H = 256, {c, g: q} = canvas(W, H); q.fillStyle = "#F5F7FA"; q.fillRect(0, 0, W, H); q.fillStyle = "#1D6FD1"; q.fillRect(0, 0, W, 40); q.fillStyle = "#1B2A40"; q.font = "900 64px Pretendard"; for (const x of [60, 572]) { q.fillText("VACCINE", x, 128); q.font = "600 32px Pretendard"; q.fillText("설명용 모형 · 5 mL", x, 184); q.fillStyle = "#8FA0B5"; q.fillRect(x, 208, 250, 8); q.fillStyle = "#1B2A40"; q.font = "900 64px Pretendard"; }
    return {glass: phys({color: "#E8F4FF", roughness: 0.03, transparent: true, opacity: 0.2, side: THREE.DoubleSide, envMapIntensity: 2.4, depthWrite: false}), liq: phys({color: "#CFE6F7", roughness: 0.06, transparent: true, opacity: 0.55, envMapIntensity: 1.4}), alu: phys({color: "#D5DAE1", metalness: 1, roughness: 0.26}), blue: phys({color: "#1D6FD1", roughness: 0.35, clearcoat: 0.6}), label: phys({map: canvasMap(c), roughness: 0.5}), steel: phys({color: "#E3E7EC", metalness: 1, roughness: 0.12}), rub: phys({color: "#17181C", roughness: 0.8}), clear: phys({color: "#EAF4FF", roughness: 0.05, transparent: true, opacity: 0.24, side: THREE.DoubleSide, envMapIntensity: 2.2, depthWrite: false})}; }, []);
  const V: React.FC<{p: V3; r: number}> = ({p, r}) => (<group position={p} rotation={[0, r, 0]}><mesh geometry={g.liq} material={m.liq} /><mesh material={m.label} position={[0, 0.44, 0]} castShadow><cylinderGeometry args={[0.333, 0.333, 0.4, 72, 1, true]} /></mesh><mesh geometry={g.glass} material={m.glass} castShadow renderOrder={3} /><mesh geometry={g.cap} material={m.alu} position={[0, 1.03, 0]} castShadow /><mesh geometry={g.top} material={m.blue} position={[0, 1.19, 0]} castShadow /></group>);
  const push = easeOut(prog(lt, 1.2, 2.2)), dr = (lt * 0.9) % 1;
  useStudio([{at: [-6, 4, 2], size: [2.4, 9], power: 12}, {at: [6, 4, 0], size: [1.6, 9], power: 12, color: "#CFE4FF"}, {at: [0, 9, 0], size: [8, 3], power: 9}, {at: [0, 2, -8], size: [10, 5], power: 2.2, color: "#8FC0FF"}], "#0E1B2E", 1);
  useCam([lerp(-1.4, 0.8, k), lerp(0.95, 1.25, k), lerp(3.8, 3.3, k)], [0.1, 0.72, 0], 38);
  return (<>
    <color attach="background" args={["#0D2038"]} /><fog attach="fog" args={["#0D2038", 5, 13]} /><Haze at={[0, 1.6, -6]} size={[13, 8]} color="#4E9BEF" a={0.5} /><Bokeh n={18} z={-5.5} w={11} y={[0.2, 3.6]} size={0.6} colors={["#9CD0FF", "#FFFFFF"]} a={0.14} />
    <Sun at={[-3, 5, 3]} power={2.4} soft={0.8} />
    <Mirror>{([[-0.55, 0, 0.1, 1.85], [0.32, 0, -0.35, 1.2], [-1.35, 0, -0.75, 2.4], [1.2, 0, -0.95, 0.4], [-0.35, 0, -1.4, 2]] as number[][]).map(([x, y, z, r], i) => <V key={i} p={[x, y, z]} r={r} />)}
      <group position={[0.98, 0.95, 0.5]} rotation={[0, -0.35, 0.72]}><mesh material={m.clear} renderOrder={4} castShadow><cylinderGeometry args={[0.13, 0.13, 1.0, 48, 1, true]} /></mesh><mesh material={m.liq} position={[0, -0.5 + (0.78 - push * 0.3) / 2, 0]}><cylinderGeometry args={[0.115, 0.115, 0.78 - push * 0.3, 40]} /></mesh><mesh material={m.rub} position={[0, 0.31 - push * 0.3, 0]}><cylinderGeometry args={[0.12, 0.12, 0.07, 40]} /></mesh><mesh material={m.clear} position={[0, 0.78 - push * 0.3, 0]}><cylinderGeometry args={[0.045, 0.045, 0.9, 24]} /></mesh><mesh material={m.alu} position={[0, 1.23 - push * 0.3, 0]}><cylinderGeometry args={[0.13, 0.13, 0.03, 40]} /></mesh><mesh material={m.alu} position={[0, -0.55, 0]}><cylinderGeometry args={[0.06, 0.045, 0.1, 32]} /></mesh><mesh material={m.steel} position={[0, -0.92, 0]}><cylinderGeometry args={[0.009, 0.009, 0.66, 12]} /></mesh>
        <mesh material={m.liq} position={[0, -1.27, 0]} scale={push > 0.05 ? 0.4 + dr * 0.6 : 0.001}><sphereGeometry args={[0.024, 20, 20]} /></mesh></group></Mirror>
    <Floor kind="stone" size={14} repeat={1.5} mirror={0.3} bump={0.15} tint="#B9D2F0" />
    <Cine samples={samples} focus={at(-0.3, 0.7, 0.4)} aperture={0.035} exposure={1.05} bloom={0.45} threshold={2} frame={frame} />
  </>);
};

export const sphereMaps = (fn: (x: number, y: number, z: number) => {c: V3; h: number; r: number}, k: number, W = 2048) => { const H = W / 2, h = new Float32Array(W * H), r = new Float32Array(W * H), rgb = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) { const th = (1 - (y + 0.5) / H) * Math.PI, st = Math.sin(th), dy = Math.cos(th); for (let x = 0; x < W; x++) { const ph = ((x + 0.5) / W) * Math.PI * 2, q = fn(-Math.cos(ph) * st, dy, Math.sin(ph) * st), i = y * W + x; h[i] = q.h; r[i] = q.r; rgb.set([q.c[0], q.c[1], q.c[2], 255], i * 4); } } return {map: colorMap(rgb, W, H), nor: normalMap(h, W, H, k), ro: grayMap(r, W, H)}; };
export const Ball: React.FC<{t: {map: THREE.Texture; nor: THREE.Texture; ro: THREE.Texture}; coat?: number}> = ({t, coat = 0.2}) => <mesh castShadow receiveShadow><sphereGeometry args={[0.5, 192, 96]} /><meshPhysicalMaterial map={t.map} normalMap={t.nor} roughnessMap={t.ro} roughness={1} clearcoat={coat} clearcoatRoughness={0.4} /></mesh>;
// 실밥까지 박은 야구공 (반지름 0.5)
export const BaseballBall: React.FC = () => {
  const seam = useMemo(() => Array.from({length: 900}, (_, i) => { const t = (i / 900) * Math.PI * 4, a = Math.PI / 2 - (Math.PI / 2 - 0.42) * Math.cos(t), b = t / 2 + 0.42 * Math.sin(2 * t); return at(Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)); }), []);
  const tex = useMemo(() => sphereMaps((x, y, z) => { let d = 9; for (let i = 0; i < 900; i += 6) { const s = seam[i], q = (s.x - x) ** 2 + (s.y - y) ** 2 + (s.z - z) ** 2; if (q < d) d = q; } d = Math.sqrt(d); const n = fbm(x * 4 + 3, y * 4, z * 4, 5), g = noise3(x * 120, y * 120, z * 120), dirt = smooth(0.52, 0.72, n) * 0.5 + (1 - smooth(0, 0.03, d)) * 0.35; return {c: [lerp(236, 150, dirt), lerp(231, 112, dirt), lerp(219, 74, dirt)], h: smooth(0.004, 0.035, d) * 0.6 + smooth(0.05, 0.13, d) * -0.12 + g * 0.05, r: 0.42 + dirt * 0.35 + g * 0.06}; }, 3.2, 1024), [seam]);
  const st = useMemo(() => { const o: THREE.Matrix4[] = []; const N = 216; for (let i = 0; i < N; i++) { const j = Math.floor((i / N) * 900), p = seam[j], f = seam[(j + 2) % 900].clone().sub(p).normalize(), s = f.clone().cross(p).normalize(); for (const q of [-1, 1]) { const dir = s.clone().multiplyScalar(q).addScaledVector(f, 0.62).normalize(), c = p.clone().multiplyScalar(0.5035).addScaledVector(s, q * 0.021).addScaledVector(f, 0.012); o.push(new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromUnitVectors(at(0, 1, 0), dir), new THREE.Vector3(1, 1, 1))); } } return o; }, [seam]);
  const sg = useMemo(() => new THREE.CapsuleGeometry(0.0062, 0.036, 6, 10), []), red = useMemo(() => phys({color: "#C0161C", roughness: 0.55}), []);
  return <><Ball t={tex} /><Inst geo={sg} mat={red} at={st} /></>;
};
export const Baseball: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len);
  const peb = useMemo(() => ({g: new THREE.IcosahedronGeometry(1, 1), m: phys({color: "#8A5636", roughness: 1}), a: Array.from({length: 5200}, (_, i) => place((rand(i) - 0.5) * 7, 0, 2.6 - rand(i + 9000) * 7, rand(i + 3) * 6, 0.004 + rand(i + 5) ** 4 * 0.026)), l: Array.from({length: 5200}, (_, i) => place(-0.95 + (rand(i + 40) - 0.5) * 0.34, 0.004, 2.6 - rand(i + 700) * 8, 0, 0.005 + rand(i + 8) * 0.012))}), []), chalk = useMemo(() => phys({color: "#EDEBE4", roughness: 1}), []);
  const p = easeOut(prog(lt, 0, len * 0.7)), z = lerp(-3.4, 0, p), roll = z / 0.5;
  useStudio([{at: [-9, 9, -11], size: [9, 5], power: 30, color: "#E4ECFF"}, {at: [10, 9, -9], size: [9, 5], power: 26, color: "#EEF2FF"}, {at: [4, 8, 9], size: [8, 5], power: 6}], "#0A1020", 0.75);
  useCam([lerp(1.1, -0.55, k), lerp(0.4, 0.62, k), lerp(2.7, 2.15, k)], [0, lerp(0.7, 0.55, k), 0], 40);
  return (<>
    <color attach="background" args={["#081024"]} /><fog attach="fog" args={["#0C1732", 5, 16]} /><Haze at={[0, 4, -13]} size={[30, 12]} color="#5B82D0" a={0.42} />
    <Bokeh n={80} z={-12} w={20} y={[0.9, 4]} size={0.34} colors={["#FFD9A0", "#9DC4FF", "#FFF3D8", "#FF9A6B"]} a={0.42} /><Bokeh n={10} z={-12} w={11} y={[5.4, 6.4]} size={1.1} colors={["#EAF2FF"]} a={0.95} seed={77} />
    <Sun at={[-3, 4.4, -3.6]} power={4.6} color="#E6EEFF" soft={0.5} /><directionalLight position={[4, 4, -3]} intensity={2.6} color="#EEF2FF" /><directionalLight position={[2, 3, 6]} intensity={1.0} color="#FFF3E6" />
    <group position={[0.02, 0.485, z]}><group rotation={[roll, 0, 0]}><group rotation={[0.5, 0.6, 0.35]}><BaseballBall /></group></group></group>
    <Inst geo={peb.g} mat={peb.m} at={peb.a} /><Inst geo={peb.g} mat={chalk} at={peb.l} />
    <Floor kind="dirt" size={26} repeat={8} bump={0.9} env={0.2} />
    <Cine samples={samples} focus={at(0, 0.5, z + 0.4)} aperture={0.03} exposure={0.98} bloom={0.5} threshold={1.7} frame={frame} />
  </>);
};

export const useBasketball = () => useMemo(() => sphereMaps((x, y, z) => { const c = Math.abs(Math.hypot(x * 1.0, (Math.abs(z) - 1.02) * 1.0) - 0.74 + y * y * 0.08), d = Math.min(Math.abs(y), Math.abs(x), c), u = noise3(x * 62, y * 62, z * 62), peb = smooth(0.42, 0.7, u), groove = smooth(0.012, 0.024, d), n = fbm(x * 3, y * 3 + 4, z * 3, 5), w = 0.82 + n * 0.3 + peb * 0.05; return {c: groove < 0.5 ? [20, 16, 14] : [205 * w, 96 * w, 36 * w], h: groove * 0.8 + peb * 0.16 * groove, r: groove < 0.5 ? 0.6 : 0.5 - peb * 0.1 + smooth(0.5, 0.7, n) * 0.15}; }, 3.4), []);
export const Basketball: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len);
  const tex = useBasketball();
  const q = lt * 1.05, b = Math.abs(Math.sin(q * 2.6)) * 1.25 * Math.max(0, 1 - lt / (len * 0.72)) ** 1.3;
  useStudio([{at: [-6, 7, -4], size: [6, 3], power: 20, color: "#FFF4E2"}, {at: [6, 7, -5], size: [6, 3], power: 18}, {at: [0, 8, 6], size: [8, 3], power: 5, color: "#FFE1BA"}], "#0D0B0C", 0.85);
  useCam([lerp(-1.3, 0.8, k), lerp(0.5, 0.95, k), lerp(3.3, 2.9, k)], [0, lerp(0.95, 0.62, k), 0], 40);
  const B = <group position={[0, 0.5 + b, 0]} rotation={[lt * 1.4 * Math.max(0.15, 1 - lt / len), 0.5 + lt * 0.35, 0.3]}><Ball t={tex} coat={0.12} /></group>;
  return (<>
    <color attach="background" args={["#0B0A10"]} /><fog attach="fog" args={["#120E14", 5, 15]} /><Haze at={[0, 3.6, -11]} size={[24, 11]} color="#C9762E" a={0.32} />
    <Bokeh n={90} z={-10} w={18} y={[0.7, 3.8]} size={0.32} colors={["#FFC98A", "#FFF0D8", "#FF8A5A", "#8FB6FF"]} a={0.4} /><Bokeh n={12} z={-10} w={12} y={[4.6, 5.6]} size={0.9} colors={["#FFF6E6"]} a={0.9} seed={55} />
    <Sun at={[-2.4, 5.5, -1.6]} power={4} color="#FFF4E4" soft={0.6} /><directionalLight position={[2, 3, 6]} intensity={1.1} color="#FFEBD2" />
    <Mirror>{B}</Mirror>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.003, -0.4]} receiveShadow renderOrder={2}><ringGeometry args={[1.7, 1.78, 96]} /><meshPhysicalMaterial color="#F4EFE6" roughness={0.2} /></mesh>
    <Floor kind="parquet" size={18} repeat={3} mirror={0.16} bump={0.35} />
    <Cine samples={samples} focus={at(0, 0.5 + b, 0.4)} aperture={0.03} exposure={1.0} bloom={0.5} threshold={1.8} frame={frame} />
  </>);
};

export const Trophy: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len);
  const g = useMemo(() => { const p: [number, number][] = []; const C: [number, number][] = [[0.0, 0.36], [0.3, 0.36], [0.31, 0.4], [0.16, 0.47], [0.075, 0.58], [0.07, 0.72], [0.12, 0.76], [0.12, 0.8], [0.07, 0.85], [0.1, 0.95], [0.3, 1.08], [0.46, 1.3], [0.52, 1.6], [0.53, 1.86], [0.57, 1.9], [0.55, 1.92], [0.5, 1.9], [0.47, 1.6], [0.4, 1.34], [0.2, 1.15], [0, 1.1]]; const cv = new THREE.CatmullRomCurve3(C.map(([x, y]) => at(x, y, 0)), false, "catmullrom", 0.2); for (const q of cv.getPoints(160)) p.push([Math.max(0, q.x), q.y]); const cup = lathe(p, 160);
    const hd = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0.5, 1.72, 0), at(0.72, 1.82, 0), at(0.86, 1.62, 0), at(0.76, 1.34, 0), at(0.52, 1.18, 0), at(0.32, 1.12, 0)]), 80, 0.036, 20); return {cup, hd, b1: new RoundedBoxGeometry(0.86, 0.22, 0.86, 5, 0.02), b2: new RoundedBoxGeometry(0.7, 0.14, 0.7, 5, 0.02), plate: new RoundedBoxGeometry(0.44, 0.12, 0.02, 3, 0.008), conf: new THREE.PlaneGeometry(0.05, 0.028)}; }, []);
  const m = useMemo(() => { const N = 512, r = new Float32Array(N * N), h = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = y / N, band = smooth(0.42, 0.43, v) * (1 - smooth(0.52, 0.53, v)); r[y * N + x] = 0.1 + fbm(x / 60, y / 60, 3, 4) * 0.12 + band * 0.12; h[y * N + x] = band * (0.5 + 0.5 * Math.sin(x / N * Math.PI * 2 * 28)) * 0.7; } return {gold: phys({color: "#F3BC4F", metalness: 1, roughness: 1, roughnessMap: grayMap(r, N, N), normalMap: normalMap(h, N, N, 2.4), side: THREE.DoubleSide}), g2: phys({color: "#F3BC4F", metalness: 1, roughness: 0.16}), base: phys({color: "#101116", roughness: 0.14, clearcoat: 1}), conf: ["#FFD24A", "#FF5B4A", "#4AA3FF", "#F4F4F4"].map((c) => phys({color: c, metalness: 0.4, roughness: 0.3, side: THREE.DoubleSide}))}; }, []);
  const conf = Array.from({length: 150}, (_, i) => { const sp = 0.35 + rand(i) * 0.4, y = 3.6 - ((rand(i + 200) * 3.8 + lt * sp) % 3.8); return {p: [(rand(i + 40) - 0.5) * 4.6 + Math.sin(lt * 1.5 + i) * 0.12, y, (rand(i + 90) - 0.6) * 3.4] as V3, r: [lt * (2 + rand(i) * 4) + i, lt * 3 * rand(i + 6) + i, i] as V3, c: i % 4}; });
  useStudio([{at: [-6, 4, 2], size: [2.2, 9], power: 16, color: "#FFF1DC"}, {at: [6, 4, 0], size: [1.8, 9], power: 15, color: "#CFE0FF"}, {at: [0, 9, 0], size: [8, 2.4], power: 11}, {at: [0, 1, 9], size: [5, 1], power: 4, color: "#FFD9A6"}], "#0B0C12", 0.95, lt * 0.1);
  useCam([lerp(-1.3, 0.9, k), lerp(0.75, 1.35, k), lerp(4.3, 3.8, k)], [0, lerp(1.15, 1.1, k), 0], 38);
  return (<>
    <color attach="background" args={["#0A0C14"]} /><fog attach="fog" args={["#0A0C14", 6, 14]} /><Haze at={[0, 3, -8]} size={[15, 11]} color="#E0A03C" a={0.34} /><Bokeh n={60} z={-8} w={14} y={[0.4, 4.6]} size={0.4} colors={["#FFD9A0", "#FFF3D8", "#9DC4FF"]} a={0.26} />
    <Sun at={[-2.6, 6, 3]} power={2.8} color="#FFF1DC" soft={0.7} />
    <Mirror><mesh geometry={g.b1} material={m.base} position={[0, 0.11, 0]} castShadow receiveShadow /><mesh geometry={g.b2} material={m.base} position={[0, 0.29, 0]} castShadow receiveShadow /><mesh geometry={g.plate} material={m.g2} position={[0, 0.11, 0.436]} /><mesh geometry={g.cup} material={m.gold} castShadow receiveShadow />{[0, Math.PI].map((r) => <mesh key={r} geometry={g.hd} material={m.g2} rotation={[0, r, 0]} castShadow />)}</Mirror>
    {conf.map((c, i) => <mesh key={i} geometry={g.conf} material={m.conf[c.c]} position={c.p} rotation={c.r} castShadow />)}
    <Floor kind="stone" size={14} repeat={1.5} mirror={0.26} bump={0.2} />
    <Cine samples={samples} focus={at(0, 1.4, 0.45)} aperture={0.04} exposure={1.05} bloom={0.6} threshold={2.3} frame={frame} />
  </>);
};
