// 경제·시사 창고: 금괴, 컨테이너, 기름통, 송전탑, 아파트, 증시 전광판, 의사당, 의사봉, 기자회견 마이크. 실제 상표·숫자는 넣지 않는다.
import React, {useMemo} from "react";
import * as THREE from "three";
import {RoundedBoxGeometry} from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {easeInOut, easeOut, lerp, prog, rand} from "../../anim";
import {Cine, useStudio} from "./cine";
import {bar, Bokeh, Floor, glide, Haze, Inst, Mirror, mix3, phys, place, ShotProps, Sun, useCam, V3, v2} from "./kit";
import {canvas, canvasMap, fbm, grayMap, heightOf, noise3, normalMap, smooth} from "./maps";

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const GoldBars: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len);
  const geo = useMemo(() => { // 위가 좁은 금괴
    const g = new RoundedBoxGeometry(1, 0.3, 0.46, 6, 0.035), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = 1 - 0.14 * ((p.getY(i) + 0.15) / 0.3); p.setX(i, p.getX(i) * (1 - (1 - t) * 0.55)); p.setZ(i, p.getZ(i) * t); }
    g.computeVertexNormals(); return g;
  }, []);
  const top = useMemo(() => {
    const W = 1024, H = 448, {c, g} = canvas(W, H); g.fillStyle = "#888"; g.fillRect(0, 0, W, H);
    g.strokeStyle = "#444"; g.lineWidth = 6; g.strokeRect(60, 60, W - 120, H - 120); g.fillStyle = "#1a1a1a"; g.textAlign = "center";
    g.font = "900 92px Pretendard"; g.fillText("FINE GOLD", W / 2, 190); g.font = "900 120px Pretendard"; g.fillText("999.9", W / 2, 320); g.font = "800 40px Pretendard"; g.fillText("1 kg", W / 2, 370);
    const h = heightOf(c), r = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; h[i] += fbm(x / 70, y / 70, 3, 4) * 0.35 + noise3(x / 4, y / 4, 2) * 0.03; r[i] = 0.17 + fbm(x / 120, y / 120, 8, 4) * 0.2 + noise3(x / 200, y / 2, 5) * 0.06; }
    return {n: normalMap(h, W, H, 4), r: grayMap(r, W, H)};
  }, []);
  const m = useMemo(() => ({body: phys({color: "#F0B441", metalness: 1, roughness: 0.24}), top: phys({color: "#F0B441", metalness: 1, roughness: 1, roughnessMap: top.r, normalMap: top.n, normalScale: v2(0.9)})}), [top]);
  const bars = useMemo(() => { const o: [number, number, number, number][] = []; [5, 4, 3, 2].forEach((n, r) => { for (let i = 0; i < n; i++) for (let d = 0; d < 2; d++) o.push([(i - (n - 1) / 2) * 0.53 + (rand(r * 9 + i + d * 40) - 0.5) * 0.02, 0.15 + r * 0.302, (d - 0.5) * 1.04, Math.PI / 2 + (rand(r * 7 + i * 3 + d) - 0.5) * 0.03]); }); o.push([1.75, 0.15, 0.85, 0.35], [-1.7, 0.15, 0.9, -0.5]); return o; }, []);
  useStudio([{at: [-6, 5, 3], size: [2.4, 9], power: 15, color: "#FFEFD6"}, {at: [6, 3, -3], size: [2, 9], power: 13, color: "#CFE0FF"}, {at: [0, 9, 0], size: [8, 2.4], power: 10}, {at: [1, 1.2, 9], size: [6, 1.4], power: 4, color: "#FFD9A6"}], "#0B0B0F", 0.9, -0.5 + lt * 0.17);
  useCam([lerp(2.4, -1.5, k), lerp(0.75, 1.75, k), lerp(4.1, 4.5, k)], [0, lerp(0.55, 0.6, k), 0], 38);
  return (<>
    <color attach="background" args={["#08080B"]} /><fog attach="fog" args={["#08080B", 5, 13]} />
    <Sun at={[-3, 6, 3]} power={2.4} color="#FFF0DA" soft={0.9} />
    <Mirror>{bars.map(([x, y, z, r], i) => <group key={i} position={[x, y, z]} rotation={[0, r, 0]}><mesh geometry={geo} material={m.body} castShadow receiveShadow /><mesh material={m.top} position={[0, 0.1512, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.84, 0.32]} /></mesh></group>)}</Mirror>
    <Floor kind="stone" mirror={0.16} repeat={2} />
    <Cine samples={samples} focus={at(0, 0.7, 1.1)} aperture={0.035} exposure={1.05} bloom={0.6} threshold={2.4} frame={frame} vignette={0.45} />
  </>);
};

export const Containers: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len);
  const L = 2.4, H = 1.02, D = 0.96;
  const mat = useMemo(() => {
    const W = 1024, HH = 256, h = new Float32Array(W * HH), r = new Float32Array(W * HH), {c, g} = canvas(W, HH), im = g.createImageData(W, HH);
    for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, edge = Math.min(x, W - 1 - x) < 26 || Math.min(y, HH - 1 - y) < 16, s = (x % 42) / 42, rib = edge ? 1 : smooth(0.08, 0.24, s) * (1 - smooth(0.58, 0.74, s));
      const n = fbm(x / 40, y / 40, 3, 5), rust = smooth(0.66, 0.8, n * 0.55 + fbm(x / 9, y / 13, 21, 4) * 0.45 + (edge ? 0.07 : 0)) * 0.8, drip = smooth(0.55, 0.8, fbm(x / 7, y / 160, 8, 3)) * 0.25;
      h[i] = rib; r[i] = 0.42 + n * 0.25 + rust * 0.3;
      const o = ((HH - 1 - y) * W + x) * 4, b = 235 * (0.86 + n * 0.2 - drip); im.data[o] = lerp(b, 120, rust); im.data[o + 1] = lerp(b, 62, rust); im.data[o + 2] = lerp(b, 34, rust); im.data[o + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return phys({map: canvasMap(c), normalMap: normalMap(h, W, HH, 5), normalScale: v2(1), roughnessMap: grayMap(r, W, HH), roughness: 1, metalness: 0.15, clearcoat: 0.15});
  }, []);
  const geo = useMemo(() => new THREE.BoxGeometry(L, H, D), []);
  const cols = ["#B5402E", "#23577E", "#D98B2B", "#2F7A5B", "#7C8791", "#8E2F3A", "#1F3A5F", "#C9C2B2"];
  const list = useMemo(() => { const a: THREE.Matrix4[] = [], c: string[] = []; for (let z = 0; z < 6; z++) for (let x = -3; x <= 3; x++) { const n = 1 + Math.floor(rand(z * 9 + x + 30) * 4) + (z > 2 ? 2 : 0); if (z === 0 && Math.abs(x) < 2) continue; for (let y = 0; y < n; y++) { a.push(place(x * (L + 0.1), H / 2 + y * (H + 0.012), -z * (D + 0.34) - 0.6)); c.push(cols[Math.floor(rand(z * 77 + x * 13 + y * 5 + 200) * cols.length)]); } } return {a, c}; }, []);
  const drop = easeInOut(prog(lt, 0.2, len * 0.62)), y = lerp(4.6, H / 2 + 0.02, drop), sw = Math.sin(lt * 2.1) * 0.05 * (1 - drop);
  const steel = useMemo(() => phys({color: "#E8B21C", metalness: 0.3, roughness: 0.45}), []), rope = useMemo(() => phys({color: "#20242B", metalness: 0.6, roughness: 0.5}), []);
  useStudio([{at: [-9, 3, -9], size: [18, 5], power: 6, color: "#FFB26B"}, {at: [0, 10, 0], size: [16, 16], power: 0.9, color: "#7FA3D8"}, {at: [8, 4, 6], size: [6, 6], power: 1.5, color: "#A9C4F2"}], "#2A3A5C", 0.9);
  useCam([lerp(-3.4, 2.2, k), lerp(0.6, 1.5, k), lerp(6.4, 6.0, k)], [0, lerp(2.0, 1.5, k), -0.8], 42);
  return (<>
    <color attach="background" args={["#5B5F7E"]} /><fog attach="fog" args={["#7A6A78", 8, 30]} />
    <Haze at={[-7, 3, -22]} size={[34, 18]} color="#FF9A4F" a={0.75} />
    <Sun at={[-7, 5.5, 3]} power={3.6} color="#FFC78F" soft={0.5} box={8} />
    <Mirror><Inst geo={geo} mat={mat} at={list.a} colors={list.c} />
      <group position={[sw, y, 0.35]} rotation={[0, 0.02, sw * 0.6]}>
        <mesh geometry={geo} material={mat} castShadow receiveShadow />
        <mesh material={steel} position={[0, H / 2 + 0.1, 0]} castShadow><boxGeometry args={[L * 0.98, 0.12, 0.3]} /></mesh>
        {[-1, 1].map((s) => <mesh key={s} material={steel} position={[s * L * 0.47, H / 2 + 0.08, 0]} castShadow><boxGeometry args={[0.12, 0.16, D]} /></mesh>)}
        {[-1, 1].flatMap((s) => [-1, 1].map((d) => <mesh key={`${s}${d}`} material={rope} position={[s * 0.5, H / 2 + 4.1, d * 0.1]}><cylinderGeometry args={[0.018, 0.018, 8, 8]} /></mesh>))}
      </group></Mirror>
    <Floor kind="concrete" size={60} repeat={9} mirror={0.12} bump={0.5} />
    <Cine samples={samples} focus={at(0, 1.2, 0.4)} aperture={0.05} exposure={0.9} bloom={0.5} threshold={1.5} frame={frame} />
  </>);
};

export const Barrels: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len);
  const geo = useMemo(() => {
    const p: [number, number][] = [[0, 0.96], [0.5, 0.96], [0.52, 1.0], [0.56, 1.0], [0.57, 0.97], [0.55, 0.94]];
    for (const c of [0.62, 0.36]) p.push([0.55, c + 0.05], [0.58, c + 0.02], [0.58, c - 0.02], [0.55, c - 0.05]);
    p.push([0.55, 0.05], [0.57, 0.02], [0.56, 0], [0, 0]);
    return new THREE.LatheGeometry(p.reverse().map(([x, y]) => new THREE.Vector2(x, y * 1.55)), 96);
  }, []);
  const mat = useMemo(() => { const N = 512, r = new Float32Array(N * N), h = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const n = fbm(x / 50, y / 50, 4, 5); r[y * N + x] = 0.2 + smooth(0.45, 0.7, n) * 0.4; h[y * N + x] = n * 0.5; } return ["#2B3038", "#1F4F8C", "#B23A26"].map((c) => phys({color: c, metalness: 0.55, roughness: 1, roughnessMap: grayMap(r, N, N), normalMap: normalMap(h, N, N, 1.2), clearcoat: 0.6, clearcoatRoughness: 0.2})); }, []);
  const drums = useMemo(() => [[0, 0, 0], [-1.2, -0.75, 1], [1.2, -0.7, 0], [-0.6, -1.75, 0], [0.62, -1.75, 2], [-1.85, -1.8, 0], [1.9, -1.8, 1], [0, -2.8, 1], [-1.3, -2.85, 0], [1.3, -2.85, 0]], []);
  const cap = useMemo(() => phys({color: "#B9BDC6", metalness: 1, roughness: 0.3}), []);
  useStudio([{at: [-6, 4, -4], size: [3.4, 10], power: 24, color: "#FFD3A0"}, {at: [6, 4, -2], size: [2.6, 10], power: 20, color: "#8FB6FF"}, {at: [0, 9, 1], size: [7, 2], power: 7}], "#0B0E15", 0.95, lt * 0.08);
  useCam([lerp(-1.9, 1.3, k), lerp(1.2, 2.5, k), lerp(4.4, 4.1, k)], [0, lerp(0.95, 0.85, k), -0.3], 40);
  return (<>
    <color attach="background" args={["#090B11"]} /><fog attach="fog" args={["#0C1018", 5, 13]} />
    <Haze at={[0, 2.6, -8]} size={[16, 9]} color="#E08A3C" a={0.28} />
    <Sun at={[-3.4, 6, 3]} power={5} color="#FFE2BD" soft={0.8} box={4.5} />
    <Mirror>{drums.map(([x, z, c], i) => <group key={i} position={[x, 0, z]} rotation={[0, rand(i) * 6, 0]}><mesh geometry={geo} material={mat[c]} castShadow receiveShadow /><mesh material={cap} position={[0.3, 1.5, 0.12]} castShadow><cylinderGeometry args={[0.07, 0.07, 0.05, 24]} /></mesh></group>)}</Mirror>
    <Floor kind="concrete" size={24} repeat={3} mirror={0.2} bump={0.35} tint="#9AA0AC" />
    <Cine samples={samples} focus={at(0, 0.9, 0.5)} aperture={0.045} exposure={1.3} bloom={0.55} threshold={1.9} frame={frame} vignette={0.45} />
  </>);
};

const TOWER = (() => { // 송전탑 한 기의 뼈대
  const o: [V3, V3, number][] = [], w = (y: number) => (y < 5 ? lerp(1.0, 0.3, y / 5) : 0.3 - (y - 5) * 0.03), ys = [0, 1.3, 2.4, 3.3, 4.1, 5, 5.7, 6.4, 7.1, 7.8];
  const c = (y: number, i: number): V3 => [w(y) * (i & 1 ? 1 : -1), y, w(y) * (i & 2 ? 1 : -1)];
  const side = [[0, 1], [1, 3], [3, 2], [2, 0]];
  for (let j = 0; j < ys.length - 1; j++) { for (let i = 0; i < 4; i++) o.push([c(ys[j], i), c(ys[j + 1], i), 0.05]); for (const [a, b] of side) { o.push([c(ys[j], a), c(ys[j + 1], b), 0.024], [c(ys[j], b), c(ys[j + 1], a), 0.024], [c(ys[j + 1], a), c(ys[j + 1], b), 0.026]); } }
  for (const [y, l] of [[5.0, 2.0], [6.1, 2.4], [7.1, 1.8]]) for (const s of [-1, 1]) { const tip: V3 = [s * l, y + 0.15, 0]; for (const z of [-1, 1]) { o.push([[s * 0.28, y + 0.42, z * 0.25], tip, 0.03], [[s * 0.28, y, z * 0.25], tip, 0.036]); for (let q = 1; q < 4; q++) { const t = q / 4; o.push([[s * lerp(0.28, l, t), lerp(y, tip[1], t), z * 0.25 * (1 - t)], [s * lerp(0.28, l, t), lerp(y + 0.42, tip[1], t), z * 0.25 * (1 - t)], 0.02]); } } o.push([tip, [tip[0], tip[1] - 0.42, 0], 0.05]); }
  return o;
})();
export const PowerLines: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), GAP = 15;
  const cyl = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 6), []);
  const steel = useMemo(() => phys({color: "#77808E", metalness: 0.7, roughness: 0.42}), []);
  const all = useMemo(() => { const a: THREE.Matrix4[] = []; for (let t = 0; t < 5; t++) { const m = new THREE.Matrix4().makeTranslation(0, 0, -t * GAP); for (const [p, q, w] of TOWER) a.push(m.clone().multiply(bar(p, q, w * 0.55))); } return a; }, []);
  const wires = useMemo(() => [[5.0, 2.0], [6.1, 2.4], [7.1, 1.8]].flatMap(([y, l]) => [-1, 1].map((s) => { const pts: THREE.Vector3[] = []; for (let t = -1; t < 4; t++) for (let i = 0; i <= 20; i++) { const u = i / 20; pts.push(at(s * l, y - 0.27 - 4 * 0.55 * u * (1 - u), -(t + u) * GAP)); } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 400, 0.014, 5); })), []);
  const pulse = useMemo(() => wires.map((_, i) => new THREE.ShaderMaterial({uniforms: {h: {value: 0}}, vertexShader: "varying float u; void main(){ u = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * 0.012, 1.0); }", fragmentShader: `uniform float h; varying float u; void main(){ float d = fract(h - u * 3.0 + ${(i * 0.17).toFixed(2)}); float a = exp(-d * 9.0) ; gl_FragColor = vec4(vec3(1.0, 0.72, 0.28) * a * 10.0, a); }`, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending})), [wires]);
  pulse.forEach((m) => (m.uniforms.h.value = lt * 0.42));
  const wire = useMemo(() => phys({color: "#15181E", metalness: 0.6, roughness: 0.5}), []);
  const land = useMemo(() => { const g = new THREE.PlaneGeometry(160, 120, 160, 120).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, (fbm(x / 14 + 40, z / 14 + 40, 2, 4) - 0.5) * 2.2 * smooth(4, 24, Math.abs(x)) * 2.4 - 0.05); } g.computeVertexNormals(); return g; }, []);
  useStudio([{at: [0, 3, -12], size: [24, 5], power: 7, color: "#FF8A3D"}, {at: [0, 12, 4], size: [18, 18], power: 0.6, color: "#6C86D8"}], "#1C2446", 0.9);
  useCam([lerp(-3.6, -1.6, k), lerp(0.9, 2.3, k), lerp(9.5, 7.2, k)], [lerp(0.3, 0, k), lerp(5.6, 5.2, k), -5], 50);
  return (<>
    <color attach="background" args={["#232A4E"]} /><fog attach="fog" args={["#5A4258", 12, 78]} />
    <Haze at={[3, 3, -46]} size={[84, 34]} color="#FF7A35" a={0.95} /><Haze at={[3, 1, -45]} size={[30, 13]} color="#FFD08A" a={0.8} />
    <Sun at={[5, 5, -12]} power={3.2} color="#FFB37A" soft={0.4} box={9} /><directionalLight position={[-4, 6, 8]} intensity={1.5} color="#A9BCFF" />
    <mesh geometry={land} receiveShadow position={[0, 0, -30]}><meshStandardMaterial color="#1B1E1C" roughness={1} /></mesh>
    <Inst geo={cyl} mat={steel} at={all} />
    {wires.map((g, i) => <group key={i}><mesh geometry={g} material={wire} /><mesh geometry={g} material={pulse[i]} /></group>)}
    <Cine samples={samples} focus={at(0, 5, 0)} aperture={0.03} exposure={0.95} bloom={0.7} threshold={1.3} frame={frame} />
  </>);
};

export const Apartments: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len);
  const tex = useMemo(() => [0, 1, 2].map((s) => { // 창문마다 불이 켜지고 꺼진 아파트 벽
    const cols = 12, rows = 25, U = 64, V = 48, W = cols * U, H = rows * V, a = canvas(W, H), e = canvas(W, H), hh = canvas(W, H), rr = canvas(W, H);
    a.g.fillStyle = ["#C9C3BA", "#B9BEC6", "#D3CCBF"][s]; a.g.fillRect(0, 0, W, H); e.g.fillStyle = "#000"; e.g.fillRect(0, 0, W, H); hh.g.fillStyle = "#ddd"; hh.g.fillRect(0, 0, W, H); rr.g.fillStyle = "#e0e0e0"; rr.g.fillRect(0, 0, W, H);
    for (let y = 0; y < rows; y++) { a.g.fillStyle = "rgba(60,64,74,.35)"; a.g.fillRect(0, y * V + V - 5, W, 5); for (let x = 0; x < cols; x++) { const core = x % 4 === 3, i = x + y * cols + s * 999, w = core ? 14 : 50, px = x * U + (U - w) / 2, py = y * V + 8, on = rand(i * 1.7 + 3) > 0.56;
      a.g.fillStyle = "#1B2230"; a.g.fillRect(px, py, w, 30); hh.g.fillStyle = "#333"; hh.g.fillRect(px, py, w, 30); rr.g.fillStyle = "#181818"; rr.g.fillRect(px, py, w, 30); a.g.fillStyle = "#8E9299"; a.g.fillRect(px + w / 2 - 1, py, 2, 30);
      if (on) { const c = ["#FFD08A", "#FFE3B5", "#FFC06A", "#DDE9FF"][Math.floor(rand(i + 5) * 4)], b = 0.35 + rand(i + 9) * 0.65; e.g.globalAlpha = b; const gr = e.g.createLinearGradient(0, py, 0, py + 30); gr.addColorStop(0, c); gr.addColorStop(1, "#6b4a22"); e.g.fillStyle = gr; e.g.fillRect(px + 1, py + 1, w / 2 - 2, 28); if (rand(i + 21) > 0.4) e.g.fillRect(px + w / 2 + 1, py + 1, w / 2 - 2, 28); e.g.globalAlpha = 1; } } }
    return phys({map: canvasMap(a.c), emissiveMap: canvasMap(e.c), emissive: new THREE.Color("#ffffff"), emissiveIntensity: 2.6, normalMap: normalMap(heightOf(hh.c), W, H, 3), roughnessMap: canvasMap(rr.c, false), roughness: 1});
  }), []);
  const roof = useMemo(() => phys({color: "#5B616B", roughness: 0.9}), []);
  const box = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const bl = useMemo(() => { const o: {p: V3; h: number; r: number; m: number; w: number}[] = []; for (let z = 0; z < 7; z++) for (let x = -4; x <= 4; x++) { if (Math.abs(x) < 1 && z < 2) continue; o.push({p: [x * 3.1 + (z % 2) * 1.2, 0, -z * 3.4 + rand(z * 9 + x + 40)], h: 5.2 + rand(z * 5 + x * 3 + 70) * 3.4, r: (rand(z + x * 11 + 90) > 0.5 ? 0.3 : -0.25), m: Math.floor(rand(z * 3 + x + 60) * 3), w: 2.1}); } return o; }, []);
  const trees = useMemo(() => Array.from({length: 420}, (_, i) => place((rand(i) - 0.5) * 30, 0.16 + rand(i + 3) * 0.1, 3 - rand(i + 700) * 26, rand(i + 9) * 6, 0.16 + rand(i + 5) * 0.2)), []);
  const leaf = useMemo(() => ({g: new THREE.IcosahedronGeometry(1, 2), m: phys({color: "#22301F", roughness: 1})}), []);
  const cars = Array.from({length: 26}, (_, i) => { const s = i % 2 ? 1 : -1; return {x: s * 0.24, z: (((rand(i) * 24 + lt * 2.1 * s) % 24) + 24) % 24 - 19, c: s > 0 ? "#FFF1D0" : "#FF3B2E"}; });
  useStudio([{at: [-8, 2.5, -12], size: [26, 4], power: 6, color: "#FF9A5A"}, {at: [0, 12, 4], size: [18, 18], power: 0.8, color: "#6E8FE0"}], "#28345E", 0.9);
  useCam([lerp(-1.6, 1.2, k), lerp(2.2, 7.4, k), lerp(8.6, 9.4, k)], [0, lerp(3.4, 2.6, k), -5], 46);
  return (<>
    <color attach="background" args={["#2A335F"]} /><fog attach="fog" args={["#5C4A6A", 10, 44]} />
    <Haze at={[-6, 5, -42]} size={[80, 34]} color="#FF8646" a={0.95} />
    <Sun at={[-9, 6, -4]} power={2.2} color="#FFB98A" soft={0.5} box={14} /><directionalLight position={[4, 8, 9]} intensity={0.8} color="#8FA6F0" />
    {bl.map((b, i) => <group key={i} position={b.p} rotation={[0, b.r, 0]}><mesh geometry={box} material={[tex[b.m], tex[b.m], roof, roof, tex[b.m], tex[b.m]]} scale={[b.w, b.h, 0.8]} position={[0, b.h / 2, 0]} castShadow receiveShadow /><mesh geometry={box} material={roof} scale={[0.7, 0.35, 0.5]} position={[0, b.h + 0.17, 0]} castShadow /></group>)}
    <Inst geo={leaf.g} mat={leaf.m} at={trees} />
    {cars.map((c, i) => <mesh key={i} position={[c.x, 0.05, c.z]}><sphereGeometry args={[0.035, 8, 8]} /><meshBasicMaterial color={new THREE.Color(c.c).multiplyScalar(5)} toneMapped={false} /></mesh>)}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, -8]} receiveShadow><planeGeometry args={[1.1, 40]} /><meshStandardMaterial color="#23262E" roughness={0.6} /></mesh>
    <Floor kind="concrete" size={70} repeat={12} tint="#59606A" env={0.4} />
    <Cine samples={samples} focus={at(0, 3, -1.5)} aperture={0.05} exposure={0.95} bloom={0.6} threshold={1.3} frame={frame} />
  </>);
};

export const LedBoard: React.FC<ShotProps & {down?: boolean}> = ({lt, frame, samples, len, down}) => {
  const k = glide(lt, len);
  const W = 160, H = 248; // 세로 화면에 맞춘 전광판
  const {c, g} = useMemo(() => canvas(W, H), []);
  const tex = useMemo(() => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; }, [c]);
  g.fillStyle = "#04060A"; g.fillRect(0, 0, W, H); // 숫자 없이 봉과 선만 (지어낸 시세로 보이지 않게)
  g.fillStyle = "#16222F"; for (let y = 24; y < H; y += 32) g.fillRect(0, y, W, 1);
  const N = 19, p = lerp(3, N + 1, prog(lt, 0.1, len * 0.72)); let v = down ? 186 : 62; const ma: [number, number][] = [];
  for (let i = 0; i < N; i++) {
    const d = (rand(i * 3.3 + 2) - 0.3) * 24 * (down ? -1 : 1), o = v; v = Math.min(212, Math.max(46, v + d));
    const x = 5 + i * 8, a = Math.min(1, Math.max(0, p - i)); ma.push([x + 3, H - (o + v) / 2 + (down ? -9 : 9)]); if (a <= 0) continue;
    const hi = Math.max(o, v), lo = Math.min(o, v); g.fillStyle = v >= o ? "#FF3B3B" : "#2F7BFF";
    g.fillRect(x + 2, H - hi - 6 * a, 1, (hi - lo + 12) * a); g.fillRect(x, H - hi, 5, Math.max(2, (hi - lo) * a)); g.fillRect(x, H - 4 - (6 + rand(i + 60) * 20) * a, 5, (6 + rand(i + 60) * 20) * a);
  }
  g.strokeStyle = "#FFC23C"; g.lineWidth = 1.5; g.beginPath(); ma.slice(0, Math.max(1, Math.floor(p))).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
  tex.needsUpdate = true;
  const mat = useMemo(() => new THREE.ShaderMaterial({uniforms: {t: {value: tex}}, vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: "uniform sampler2D t; varying vec2 vUv; void main(){ vec2 n = vec2(160.0, 248.0); vec2 q = vUv * n; vec3 c = texture2D(t, (floor(q) + 0.5) / n).rgb; float d = length(fract(q) - 0.5); float w = fwidth(q.x); float a = mix(1.0 - smoothstep(0.30, 0.44, d), 0.42, smoothstep(0.35, 0.9, w)); vec2 s = fract(vUv * vec2(5.0, 8.0)); float seam = step(0.006, s.x) * step(0.006, s.y); gl_FragColor = vec4((c * c * 5.5 * a + vec3(0.008, 0.010, 0.014)) * seam, 1.0); }"}), [tex]);
  const frameM = useMemo(() => phys({color: "#1A1D24", metalness: 0.7, roughness: 0.35}), []);
  useStudio([{at: [0, 3, 8], size: [8, 3], power: 1.6, color: "#9CC0FF"}, {at: [-7, 4, 2], size: [2, 6], power: 4}], "#0A0D16", 0.7);
  useCam([lerp(-1.7, 0.9, k), lerp(1.1, 1.9, k), lerp(5.0, 8.7, k)], [lerp(-0.5, 0, k), lerp(1.75, 2.35, k), 0], 40);
  return (<>
    <color attach="background" args={["#070A12"]} /><fog attach="fog" args={["#070A12", 9, 20]} /><Haze at={[0, 3, -4]} size={[14, 12]} color={down ? "#2F5BFF" : "#FF4A3A"} a={0.22} />
    <Mirror><mesh material={mat} position={[0, 2.72, 0]}><planeGeometry args={[3.2, 4.96]} /></mesh>
      {[5.28, 0.16].map((y) => <mesh key={y} material={frameM} position={[0, y, 0.02]}><boxGeometry args={[3.5, 0.16, 0.24]} /></mesh>)}
      {[-1.68, 1.68].map((x) => <mesh key={x} material={frameM} position={[x, 2.72, 0.02]}><boxGeometry args={[0.16, 5.2, 0.24]} /></mesh>)}</Mirror>
    <Floor kind="stone" size={24} repeat={2} mirror={0.3} />
    <pointLight position={[0, 2, 1.6]} intensity={7} color={down ? "#4C86FF" : "#FF5B4A"} />
    <Cine samples={samples} focus={at(0, 2.2, 0)} aperture={0.05} exposure={1.0} bloom={0.6} threshold={1.0} frame={frame} />
  </>);
};

export const Assembly: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len);
  const g = useMemo(() => ({box: new THREE.BoxGeometry(1, 1, 1), col: new THREE.CylinderGeometry(0.105, 0.125, 2.5, 8), dome: new THREE.SphereGeometry(1.75, 96, 32, 0, Math.PI * 2, 0, Math.PI / 2), ring: new THREE.CylinderGeometry(1.86, 1.92, 0.3, 96)}), []);
  const m = useMemo(() => {
    const N = 512, h = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = fbm(x / 40, y / 40, 3, 4) * 0.5 - (x % 128 < 2 || y % 64 < 2 ? 0.5 : 0);
    const n = normalMap(h, N, N, 2, true); n.repeat.set(6, 3);
    const W = 1024, H = 256, a = canvas(W, H); a.g.fillStyle = "#000"; a.g.fillRect(0, 0, W, H); for (let y = 0; y < 5; y++) for (let x = 0; x < 48; x++) { const on = rand(x * 3.7 + y * 51) > 0.45; a.g.fillStyle = `rgba(255,${200 + rand(x) * 30},140,${on ? 0.4 + rand(x * 3 + y) * 0.45 : 0.1})`; a.g.fillRect(x * 21 + 2, y * 50 + 6, 17, 38); a.g.fillStyle = "#000"; a.g.fillRect(x * 21 + 10, y * 50 + 6, 1, 38); a.g.fillRect(x * 21 + 2, y * 50 + 22, 17, 1); }
    return {stone: phys({color: "#D8D2C4", roughness: 0.75, normalMap: n, normalScale: v2(0.4)}), dome: phys({color: "#5E8E88", metalness: 0.45, roughness: 0.42}), glass: phys({color: "#11151D", metalness: 0.4, roughness: 0.12, emissive: new THREE.Color("#fff"), emissiveMap: canvasMap(a.c), emissiveIntensity: 1.7})};
  }, []);
  const cols = useMemo(() => { const o: THREE.Matrix4[] = []; for (let i = 0; i < 8; i++) for (const z of [-2.35, 2.35]) o.push(place((i - 3.5) * 0.98, 1.75, z)); for (let i = 1; i < 5; i++) for (const x of [-3.43, 3.43]) o.push(place(x, 1.75, -2.35 + i * 0.94)); return o; }, []);
  const ups = useMemo(() => cols.map((c) => { const p = new THREE.Vector3().setFromMatrixPosition(c); return p; }).filter((p) => p.z > 2), [cols]);
  useStudio([{at: [-8, 3, -10], size: [24, 4], power: 3.5, color: "#FF9F68"}, {at: [0, 12, 4], size: [18, 18], power: 0.7, color: "#5F83E0"}], "#1B2650", 0.9);
  useCam([lerp(-4.4, 2.4, k), lerp(0.55, 1.2, k), lerp(9.6, 10.2, k)], [0, lerp(2.5, 2.3, k), 0], 44);
  const B: React.FC<{p: V3; s: V3; mat: THREE.Material}> = ({p, s, mat}) => <mesh geometry={g.box} material={mat} position={p} scale={s} castShadow receiveShadow />;
  return (<>
    <color attach="background" args={["#1A2350"]} /><fog attach="fog" args={["#33365F", 14, 50]} />
    <Haze at={[-3, 2.5, -34]} size={[70, 24]} color="#FF8F5C" a={0.75} />
    <Sun at={[-7, 7, 8]} power={0.9} color="#AFC2FF" soft={0.6} box={8} />
    {[-2.6, 0, 2.6].map((x) => <spotLight key={x} position={[x, 0.3, 5.4]} target-position={[x * 0.8, 3, 0]} intensity={8} angle={0.8} penumbra={0.9} distance={14} color="#FFDDA6" />)}
    {ups.map((p, i) => <pointLight key={i} position={[p.x, 0.62, p.z + 0.28]} intensity={0.3} distance={2.6} color="#FFC987" />)}
    <Mirror><B p={[0, 0.25, 0]} s={[8.2, 0.5, 6]} mat={m.stone} />{[0, 1, 2, 3].map((i) => <B key={i} p={[0, 0.06 + i * 0.11, 3.7 - i * 0.2]} s={[4.4, 0.12, 0.8]} mat={m.stone} />)}
      <B p={[0, 1.75, 0]} s={[5.8, 2.5, 3.7]} mat={m.glass} /><Inst geo={g.col} mat={m.stone} at={cols} /><B p={[0, 3.18, 0]} s={[7.7, 0.4, 5.6]} mat={m.stone} /><B p={[0, 3.5, 0]} s={[5.2, 0.3, 4]} mat={m.stone} />
      <mesh geometry={g.ring} material={m.stone} position={[0, 3.75, 0]} castShadow /><mesh geometry={g.dome} material={m.dome} position={[0, 3.88, 0]} scale={[1, 0.62, 1]} castShadow receiveShadow /></Mirror>
    <Floor kind="concrete" size={60} repeat={8} mirror={0.34} bump={0.25} tint="#6D7488" />
    <Cine samples={samples} focus={at(0, 2, 2.6)} aperture={0.04} exposure={1.1} bloom={0.55} threshold={1.6} frame={frame} />
  </>);
};

export const Gavel: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len);
  const wood = useMemo(() => { const N = 512, {c, g} = canvas(N, N), im = g.createImageData(N, N), r = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const n = 0.5 + 0.5 * Math.sin(x / 7 + fbm(x / 60, y / 220, 4, 4) * 22), f = fbm(x / 5, y / 120, 9, 3), o = (y * N + x) * 4, d = 0.6 + n * 0.3 + f * 0.3; im.data[o] = 112 * d; im.data[o + 1] = 52 * d; im.data[o + 2] = 26 * d; im.data[o + 3] = 255; r[y * N + x] = 0.2 + f * 0.18; } g.putImageData(im, 0, 0); return phys({map: canvasMap(c), roughnessMap: grayMap(r, N, N), roughness: 1, clearcoat: 0.9, clearcoatRoughness: 0.12}); }, []);
  const brass = useMemo(() => phys({color: "#E2B04A", metalness: 1, roughness: 0.2}), []);
  const lathe = (p: [number, number][]) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 72);
  const g = useMemo(() => ({head: lathe([[0, -0.52], [0.24, -0.52], [0.28, -0.49], [0.28, -0.4], [0.25, -0.37], [0.25, -0.33], [0.29, -0.3], [0.3, -0.12], [0.27, -0.09], [0.27, 0.09], [0.3, 0.12], [0.29, 0.3], [0.25, 0.33], [0.25, 0.37], [0.28, 0.4], [0.28, 0.49], [0.24, 0.52], [0, 0.52]]), stick: lathe([[0, 0], [0.05, 0], [0.055, 0.5], [0.045, 0.9], [0.06, 1.25], [0.075, 1.6], [0.06, 1.78], [0, 1.82]]), base: lathe([[0, 0], [0.62, 0], [0.64, 0.03], [0.64, 0.1], [0.58, 0.14], [0.55, 0.2], [0, 0.21]]), ring: new THREE.CylinderGeometry(0.275, 0.275, 0.17, 72)}), []);
  const T = [1.0, 1.7, 2.4], up = T.reduce((a, t) => { const d = lt - t; return d < -0.36 || d > 0.34 ? a : d < 0 ? Math.max(a, d < -0.1 ? 1 : (-d / 0.1) ** 0.6) : Math.max(a, 0.12 * Math.sin((d / 0.34) * Math.PI)); }, lt < T[0] - 0.3 ? easeOut(prog(lt, 0, 0.4)) : 0);
  useStudio([{at: [-6, 5, 1], size: [3, 8], power: 11, color: "#FFE6C4"}, {at: [6, 4, -4], size: [2, 8], power: 9, color: "#BFD3FF"}, {at: [0, 8, 2], size: [7, 2], power: 6}], "#120E0C", 0.85);
  useCam([lerp(-1.7, 0.5, k), lerp(0.95, 1.4, k), lerp(3.2, 3.5, k)], [0.1, 0.42, 0], 38);
  const ang = up * 0.6;
  return (<>
    <color attach="background" args={["#0D0A09"]} /><fog attach="fog" args={["#0D0A09", 5, 12]} />
    <Bokeh n={16} z={-6} w={12} y={[0.8, 4]} size={0.7} colors={["#FFC27A", "#FFDFB0", "#C98A4A"]} a={0.18} />
    <Sun at={[-3, 5, 3]} power={3} color="#FFE9CC" soft={0.7} />
    <Mirror><mesh geometry={g.base} material={wood} castShadow receiveShadow />
      <group position={[1.75, 0.5, 0]} rotation={[0, 0, -ang]}><group position={[-1.75, 0, 0]}><mesh geometry={g.head} material={wood} castShadow receiveShadow /><mesh geometry={g.ring} material={brass} castShadow /><mesh geometry={g.stick} material={wood} position={[0.24, 0, 0]} rotation={[0, 0, -Math.PI / 2]} castShadow /></group></group></Mirror>
    <Floor kind="wood" size={12} repeat={1.6} mirror={0.12} bump={0.3} turn={Math.PI / 2} />
    <Cine samples={samples} focus={at(0, 0.45, 0.25)} aperture={0.04} exposure={1.1} bloom={0.45} threshold={2} frame={frame} vignette={0.45} />
  </>);
};

export const Mics: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len);
  const m = useMemo(() => {
    const N = 512, h = new Float32Array(N * N), f = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = Math.sin((x + y) / 3.2), b = Math.sin((x - y) / 3.2); h[y * N + x] = Math.max(a, b); f[y * N + x] = noise3(x / 5, y / 5, 1) * 0.7 + noise3(x / 11, y / 11, 3) * 0.6; }
    const mesh = normalMap(h, N, N, 3, true); mesh.repeat.set(2, 1); const foam = normalMap(f, N, N, 5, true); foam.repeat.set(3, 2);
    return {grill: phys({color: "#A9AFB8", metalness: 1, roughness: 0.32, normalMap: mesh}), foams: ["#1A1B1F", "#7E2020", "#1F3D6B", "#2B2C31"].map((c) => phys({color: c, roughness: 1, normalMap: foam, normalScale: v2(1.3)})), black: phys({color: "#17181C", roughness: 0.4, clearcoat: 0.3}), steel: phys({color: "#C6CBD3", metalness: 1, roughness: 0.22})};
  }, []);
  const mics = useMemo(() => [[-0.02, 1.22, 0.2, 0, 0, 1.15], [-0.62, 1.05, 0.05, 0.42, 1, 1], [0.6, 1.08, 0.02, -0.4, 2, 1], [-1.2, 0.86, -0.12, 0.7, 0, 1], [1.18, 0.84, -0.16, -0.72, 3, 1], [-0.33, 0.86, 0.5, 0.2, 3, 0.9], [0.36, 0.84, 0.5, -0.24, 0, 0.9]] as number[][], []);
  useStudio([{at: [-6, 5, 2], size: [2.5, 8], power: 12, color: "#FFEBD2"}, {at: [6, 4, -4], size: [2, 9], power: 14, color: "#A9C6FF"}, {at: [0, 9, 1], size: [6, 2], power: 7}], "#0B0D14", 0.95);
  useCam([lerp(-1.5, 1.2, k), lerp(1.0, 1.35, k), lerp(4.2, 3.5, k)], [0, lerp(0.98, 1.0, k), 0], 38);
  return (<>
    <color attach="background" args={["#0A0D16"]} />
    <Haze at={[0, 2, -9]} size={[18, 10]} color="#3F62B8" a={0.4} /><Bokeh n={26} z={-7} w={13} y={[0, 4.4]} size={0.6} colors={["#9CC0FF", "#FFE0B0", "#FFFFFF"]} a={0.16} />
    <Bokeh n={9} z={-6} w={9} y={[0.4, 3]} size={1.5} colors={["#FFFFFF"]} a={0.55} seed={300} blink={lt} />
    <Sun at={[-2.5, 5, 4]} power={2.6} color="#FFF2E0" soft={0.7} />
    {mics.map(([x, y, z, lean, c, s], i) => { const mesh = c === 0; return (
      <group key={i} position={[x, y, z]} rotation={[0.5, 0, lean * 0.55]} scale={s}>
        <mesh material={mesh ? m.grill : m.foams[c]} castShadow receiveShadow><sphereGeometry args={[mesh ? 0.17 : 0.215, 64, 48]} /></mesh>
        {mesh && <mesh material={m.steel} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.172, 0.012, 12, 64]} /></mesh>}
        <mesh material={m.black} position={[0, -0.42, 0]} castShadow><cylinderGeometry args={[mesh ? 0.12 : 0.1, 0.07, 0.6, 40]} /></mesh><mesh material={m.steel} position={[0, -0.74, 0]}><cylinderGeometry args={[0.072, 0.072, 0.06, 32]} /></mesh>
        <mesh material={m.black} position={[0, -1.6, 0]}><cylinderGeometry args={[0.03, 0.03, 1.8, 16]} /></mesh>
      </group>); })}
    <mesh position={[0, -0.16, 0]} receiveShadow castShadow><boxGeometry args={[4.6, 0.12, 1.8]} /><meshPhysicalMaterial color="#3A2013" roughness={0.3} clearcoat={0.6} /></mesh>
    <mesh position={[0, -1.2, 0.8]}><boxGeometry args={[4.4, 2, 0.1]} /><meshPhysicalMaterial color="#2A170E" roughness={0.35} clearcoat={0.5} /></mesh>
    <Cine samples={samples} focus={at(0, 1.1, 0.4)} aperture={0.05} exposure={1.05} bloom={0.6} threshold={1.6} frame={frame} />
  </>);
};
void mix3;
