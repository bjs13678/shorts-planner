// 반도체: 구리 배선이 깔린 초록 기판, 레이저로 새긴 글자가 있는 칩, 금속 단자와 작은 부품들. 배선으로 빛이 흘러 들어간다. (특정 회사 제품이 아닌 가상의 칩)
import {useThree} from "@react-three/fiber";
import React, {useLayoutEffect, useMemo} from "react";
import * as THREE from "three";
import {RoundedBoxGeometry} from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {easeInOut, lerp, prog, rand} from "../../anim";
import {Cine, useStudio} from "./cine";
import {blurField, canvas, canvasMap, fbm, grayMap, heightOf, noise3, normalMap, smooth} from "./maps";

const BOARD = 6; // 기판 한 변
type Pt = [number, number];
// 칩에서 바깥으로 뻗는 배선 길 (45도로 꺾임)
function routes(): Pt[][] {
  const out: Pt[][] = [];
  for (let s = 0; s < 4; s++) for (let i = 0; i < 26; i++) {
    const u = (i - 12.5) * 0.058;
    const a = 0.98 + rand(i + s * 50) * 0.12, spread = u * 1.7, b = a + Math.abs(spread - u), end = 2.0 + rand(i * 3 + s * 17) * 1.1;
    const line: Pt[] = [[u, 0.86], [u, a], [spread, b], [spread, Math.max(b + 0.1, end)]];
    const j = rand(i + s * 31) > 0.5 ? 1 : -1;
    line.push([spread + j * 0.16, Math.max(b + 0.1, end) + 0.16]);
    out.push(line.map(([x, y]) => (s === 0 ? [x, y] : s === 1 ? [y, -x] : s === 2 ? [-x, -y] : [-y, x]) as Pt));
  }
  return out;
}

function boardMaps(lines: Pt[][]) {
  const N = 2048, k = N / BOARD;
  const X = (v: number) => N / 2 + v * k;
  const cu = canvas(N, N), pad = canvas(N, N);
  for (const c of [cu, pad]) { c.g.fillStyle = "#000"; c.g.fillRect(0, 0, N, N); c.g.strokeStyle = c.g.fillStyle = "#fff"; c.g.lineJoin = c.g.lineCap = "round"; }
  cu.g.lineWidth = 0.022 * k;
  for (const l of lines) { cu.g.beginPath(); l.forEach(([x, y], i) => (i ? cu.g.lineTo(X(x), X(y)) : cu.g.moveTo(X(x), X(y)))); cu.g.stroke(); const e = l[l.length - 1]; for (const c of [cu, pad]) { c.g.beginPath(); c.g.arc(X(e[0]), X(e[1]), 0.036 * k, 0, 7); c.g.fill(); } }
  for (let i = 0; i < 260; i++) { const a = rand(i) * BOARD - 3, b = rand(i + 500) * BOARD - 3; if (Math.max(Math.abs(a), Math.abs(b)) < 1.7) continue; for (const c of [cu, pad]) { c.g.beginPath(); c.g.arc(X(a), X(b), 0.03 * k, 0, 7); c.g.fill(); } }
  pad.g.fillStyle = "#000"; pad.g.globalCompositeOperation = "source-over";
  for (const l of lines) { const e = l[l.length - 1]; pad.g.beginPath(); pad.g.arc(X(e[0]), X(e[1]), 0.015 * k, 0, 7); pad.g.fill(); }
  const h = blurField(heightOf(cu.c), N, N, 2, 2), p = heightOf(pad.c);
  const col = canvas(N, N); const im = col.g.createImageData(N, N);
  const hh = new Float32Array(N * N), ro = new Float32Array(N * N), me = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, weave = (Math.sin(x * 0.42) * Math.sin(y * 0.42)) * 0.5 + 0.5, n = fbm(x / 120, y / 120, 5, 4);
    const t = h[i], q = p[i];
    hh[i] = t * 0.8 + q * 0.2 + weave * 0.03;
    ro[i] = lerp(0.34 + n * 0.12 + weave * 0.04, 0.24, q); me[i] = q;
    const o = ((N - 1 - y) * N + x) * 4; // 그림은 위아래가 반대
    const g0 = [6, 30, 22], g1 = [16, 74, 50], au = [233, 178, 82];
    for (let c = 0; c < 3; c++) im.data[o + c] = lerp(lerp(g0[c], g1[c], t) * (0.86 + n * 0.3), au[c], q);
    im.data[o + 3] = 255;
  }
  col.g.putImageData(im, 0, 0);
  return {map: canvasMap(col.c), nor: normalMap(hh, N, N, 3.2), ro: grayMap(ro, N, N), me: grayMap(me, N, N)};
}

function lidMaps() {
  const N = 1024; const {c, g} = canvas(N, N);
  g.fillStyle = "#000"; g.fillRect(0, 0, N, N); g.fillStyle = "#fff"; g.textAlign = "left"; g.textBaseline = "alphabetic";
  g.font = "900 250px Pretendard, sans-serif"; g.fillText("AI", 120, 380);
  g.font = "700 62px Pretendard, sans-serif"; g.fillText("NEURAL PROCESSOR", 122, 490);
  g.font = "500 46px Pretendard, sans-serif"; g.fillText("SP-2026  ·  LOT 1224", 122, 570); g.fillText("가상의 칩 (설명용)", 122, 640);
  for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) if (rand(x * 31 + y * 7) > 0.48 || x === 0 || y === 13) g.fillRect(740 + x * 12, 740 + y * 12, 12, 12);
  g.beginPath(); g.arc(150, 880, 24, 0, 7); g.fill();
  const t = heightOf(c), h = new Float32Array(N * N), r = new Float32Array(N * N), col = canvas(N, N), im = col.g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, brush = noise3(x / 260, y / 1.6, 2) * 0.6 + noise3(x / 90, y / 0.9, 7) * 0.4, n = fbm(x / 200, y / 200, 3, 4);
    h[i] = brush * 0.12 - t[i] * 0.25;
    r[i] = 0.3 + brush * 0.16 + smooth(0.45, 0.7, n) * 0.1 + t[i] * 0.3;
    const o = ((N - 1 - y) * N + x) * 4, v = lerp(196 + brush * 22, 62, t[i]);
    im.data[o] = v; im.data[o + 1] = v * 1.005; im.data[o + 2] = v * 1.02; im.data[o + 3] = 255;
  }
  col.g.putImageData(im, 0, 0);
  return {map: canvasMap(col.c), nor: normalMap(h, N, N, 2.4), ro: grayMap(r, N, N)};
}

const Inst: React.FC<{geo: THREE.BufferGeometry; mat: THREE.Material; at: THREE.Matrix4[]}> = ({geo, mat, at}) => {
  const mesh = useMemo(() => { const m = new THREE.InstancedMesh(geo, mat, at.length); at.forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m; }, [geo, mat, at]);
  return <primitive object={mesh} />;
};
const place = (x: number, y: number, z: number, r = 0) => new THREE.Matrix4().makeRotationY(r).setPosition(x, y, z);

export const ChipShot: React.FC<{lt: number; frame: number; samples: number}> = ({lt, frame, samples}) => {
  const {camera} = useThree();
  const lines = useMemo(routes, []);
  const b = useMemo(() => boardMaps(lines), [lines]);
  const lid = useMemo(lidMaps, []);
  const parts = useMemo(() => {
    const caps: THREE.Matrix4[] = [], ends: THREE.Matrix4[] = [], ics: THREE.Matrix4[] = [], pins: THREE.Matrix4[] = [], cans: THREE.Matrix4[] = [];
    const ring = (d: number, n: number, gap: number) => { for (let s = 0; s < 4; s++) for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * gap; const [x, z] = s === 0 ? [u, d] : s === 1 ? [d, -u] : s === 2 ? [-u, -d] : [-d, u]; const r = s % 2 ? 0 : Math.PI / 2; caps.push(place(x, 0.045, z, r)); for (const e of [-1, 1]) ends.push(place(x + (s % 2 ? e * 0.062 : 0), 0.045, z + (s % 2 ? 0 : e * 0.062), r)); } };
    ring(1.32, 9, 0.2);
    for (const [x, z, r] of [[2.05, 0.7, 0], [2.1, -1.0, 0], [-2.1, 0.2, 0], [-1.2, -2.2, Math.PI / 2], [0.9, -2.25, Math.PI / 2], [-0.9, 2.2, Math.PI / 2]] as const) {
      ics.push(place(x, 0.09, z, r));
      for (let i = 0; i < 8; i++) for (const e of [-1, 1]) { const v = new THREE.Vector3(e * 0.3, 0.035, (i - 3.5) * 0.085).applyAxisAngle(new THREE.Vector3(0, 1, 0), r); pins.push(place(x + v.x, 0.035, z + v.z, r)); }
    }
    for (const [x, z] of [[1.75, 1.9], [2.2, 1.85], [-1.95, 1.75], [-2.2, -1.55], [2.1, -2.1]]) cans.push(place(x, 0.22, z));
    return {caps, ends, ics, pins, cans};
  }, []);
  const g = useMemo(() => ({
    lid: new RoundedBoxGeometry(1.42, 0.16, 1.42, 5, 0.045), sub: new RoundedBoxGeometry(1.74, 0.07, 1.74, 2, 0.02), cap: new RoundedBoxGeometry(0.1, 0.07, 0.075, 3, 0.012), end: new RoundedBoxGeometry(0.034, 0.075, 0.08, 3, 0.012),
    ic: new RoundedBoxGeometry(0.5, 0.13, 0.74, 3, 0.02), pin: new RoundedBoxGeometry(0.13, 0.03, 0.036, 2, 0.01), can: new THREE.LatheGeometry([[0, 0.22], [0.15, 0.22], [0.165, 0.205], [0.165, -0.13], [0.15, -0.15], [0.165, -0.17], [0.165, -0.22]].map(([x, y]) => new THREE.Vector2(x, y)), 48),
  }), []);
  const mat = useMemo(() => ({
    cap: new THREE.MeshPhysicalMaterial({color: "#8A6A4A", roughness: 0.42}), tin: new THREE.MeshPhysicalMaterial({color: "#D9DCE0", metalness: 1, roughness: 0.24}),
    ic: new THREE.MeshPhysicalMaterial({color: "#15161A", roughness: 0.5, clearcoat: 0.12, clearcoatRoughness: 0.5}), can: new THREE.MeshPhysicalMaterial({color: "#C9CDD4", metalness: 1, roughness: 0.3}),
    sub: new THREE.MeshPhysicalMaterial({color: "#0E3B2C", roughness: 0.42, clearcoat: 0.2, envMapIntensity: 0.6}),
  }), []);
  // 배선으로 흐르는 빛: 바깥에서 칩으로
  const glow = useMemo(() => lines.map((l) => {
    const pts = [...l].reverse().map(([x, y]) => new THREE.Vector3(x, 0.012, -y));
    const path = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 1; i < pts.length; i++) path.add(new THREE.LineCurve3(pts[i - 1], pts[i]));
    return {geo: new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, 60, 0.0085, 6), len: path.getLength()};
  }), [lines]);
  const pulse = useMemo(() => glow.map((_, i) => new THREE.ShaderMaterial({
    uniforms: {h: {value: -1}, c: {value: new THREE.Color(i % 5 === 0 ? "#FFB45A" : "#39D9FF")}}, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "varying float u; void main(){ u = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform float h; uniform vec3 c; varying float u; void main(){ float d = h - u; float a = d < 0.0 ? smoothstep(-0.02, 0.0, d) : exp(-d * 7.0); gl_FragColor = vec4(c * a * 9.0, a); }",
  })), [glow]);
  pulse.forEach((m, i) => { const sp = 0.55 + rand(i) * 0.5; m.uniforms.h.value = ((lt * sp + rand(i + 60) * 1.9) % 1.9) - 0.1; });
  useStudio(
    [
      {at: [-6, 5, -3], size: [7, 2.2], power: 5.5, color: "#E9F1FF"}, {at: [6, 4, 1], size: [2, 8], power: 7, color: "#FFE3C4"},
      {at: [0, 8, -5], size: [8, 1.6], power: 7, color: "#FFFFFF"}, {at: [0, 3, 8], size: [6, 1], power: 2, color: "#9CC8FF"},
    ], "#090C14", 0.9, -0.35 + lt * 0.16,
  );
  const k = easeInOut(prog(lt, 0, 5));
  useLayoutEffect(() => {
    const a = lerp(0.95, 0.35, k), d = lerp(3.0, 3.6, k);
    camera.position.set(Math.sin(a) * d, lerp(1.25, 2.4, k), Math.cos(a) * d);
    camera.lookAt(0, 0.05, lerp(0.15, 0, k));
    (camera as THREE.PerspectiveCamera).fov = 40;
    camera.updateProjectionMatrix();
  }, [camera, k]);
  return (
    <>
      <color attach="background" args={["#05070C"]} />
      <fog attach="fog" args={["#05070C", 3.6, 8]} />
      <directionalLight position={[-3, 4.5, -2.2]} intensity={1.7} color="#EAF1FF" castShadow userData={{soft: 0.7}} shadow-mapSize-width={2048} shadow-mapSize-height={2048} shadow-camera-left={-3.4} shadow-camera-right={3.4} shadow-camera-top={3.4} shadow-camera-bottom={-3.4} shadow-camera-near={0.5} shadow-camera-far={14} shadow-bias={-0.0004} shadow-normalBias={0.006} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[BOARD, BOARD]} />
        <meshPhysicalMaterial map={b.map} normalMap={b.nor} roughnessMap={b.ro} metalnessMap={b.me} metalness={1} roughness={1} clearcoat={0.12} clearcoatRoughness={0.4} envMapIntensity={0.42} />
      </mesh>
      {glow.map((x, i) => <mesh key={i} geometry={x.geo} material={pulse[i]} />)}
      <mesh geometry={g.sub} material={mat.sub} position={[0, 0.035, 0]} castShadow receiveShadow />
      <mesh geometry={g.lid} position={[0, 0.15, 0]} castShadow receiveShadow>
        <meshPhysicalMaterial color="#B9BDC4" metalness={1} roughness={0.32} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.2305, 0]} receiveShadow>
        <planeGeometry args={[1.33, 1.33]} />
        <meshPhysicalMaterial map={lid.map} normalMap={lid.nor} roughnessMap={lid.ro} metalness={1} roughness={1} />
      </mesh>
      <Inst geo={g.cap} mat={mat.cap} at={parts.caps} /><Inst geo={g.end} mat={mat.tin} at={parts.ends} />
      <Inst geo={g.ic} mat={mat.ic} at={parts.ics} /><Inst geo={g.pin} mat={mat.tin} at={parts.pins} /><Inst geo={g.can} mat={mat.can} at={parts.cans} />
      <Cine samples={samples} focus={new THREE.Vector3(0, 0.23, lerp(0.45, 0.2, k))} aperture={0.03} exposure={1.05} bloom={0.7} threshold={1.8} frame={frame} vignette={0.4} />
    </>
  );
};
