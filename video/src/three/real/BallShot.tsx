// 축구공: 잘린 정이십면체 조각을 계산해 이음매·가죽 결·흙 얼룩까지 만든 공이 밤 경기장 잔디 위를 굴러온다.
import {useThree} from "@react-three/fiber";
import React, {useLayoutEffect, useMemo} from "react";
import * as THREE from "three";
import {easeInOut, lerp, prog, rand} from "../../anim";
import {glowTexture} from "../textures";
import {Cine, useStudio} from "./cine";
import {colorMap, fbm, grayMap, noise3, normalMap, smooth} from "./maps";

export function ballMaps() {
  const W = 2048, H = 1024;
  const g = (1 + Math.sqrt(5)) / 2;
  const ico: THREE.Vector3[] = [];
  for (const a of [-1, 1]) for (const b of [-g, g]) ico.push(new THREE.Vector3(0, a, b), new THREE.Vector3(a, b, 0), new THREE.Vector3(b, 0, a));
  ico.forEach((v) => v.normalize());
  const hex: THREE.Vector3[] = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++)
    if (ico[i].dot(ico[j]) > 0.4 && ico[j].dot(ico[k]) > 0.4 && ico[i].dot(ico[k]) > 0.4) hex.push(ico[i].clone().add(ico[j]).add(ico[k]).normalize());
  const F = [...ico.map((v) => v.clone().divideScalar(2.32744)), ...hex.map((v) => v.clone().divideScalar(2.26728))];
  const n = F.length;
  const height = new Float32Array(W * H), rough = new Float32Array(W * H), rgb = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const th = (1 - (y + 0.5) / H) * Math.PI, st = Math.sin(th), dy = Math.cos(th);
    for (let x = 0; x < W; x++) {
      const ph = ((x + 0.5) / W) * Math.PI * 2, dx = -Math.cos(ph) * st, dz = Math.sin(ph) * st;
      let a = -9, b = -9, ia = 0, ib = 0;
      for (let k = 0; k < n; k++) { const v = F[k].x * dx + F[k].y * dy + F[k].z * dz; if (v > a) { b = a; ib = ia; a = v; ia = k; } else if (v > b) { b = v; ib = k; } }
      const A = F[ia], B = F[ib];
      const edge = (a - b) / Math.hypot(A.x - B.x, A.y - B.y, A.z - B.z); // 이음매까지 거리
      const i = y * W + x;
      const grain = noise3(dx * 95, dy * 95, dz * 95) * 0.6 + noise3(dx * 190, dy * 190, dz * 190) * 0.4;
      const puff = smooth(0, 0.024, edge) * 0.7 + smooth(0, 0.16, edge) * 0.3;
      const scuff = smooth(0.56, 0.72, fbm(dx * 3 + 5, dy * 3, dz * 3, 5));
      height[i] = puff + grain * 0.03 * smooth(0.02, 0.05, edge);
      const dark = ia < 12;
      const mud = Math.max(smooth(0.57, 0.75, fbm(dx * 2.2 + 9, dy * 2.2 + 3, dz * 2.2, 6)) * 0.55, (1 - smooth(0.002, 0.014, edge)) * 0.7);
      const base = dark ? [17, 18, 22] : [232, 231, 226];
      const dirt = [92, 78, 52];
      for (let c = 0; c < 3; c++) rgb[i * 4 + c] = base[c] * (1 - mud * (dark ? 0.35 : 0.8)) * (0.95 + grain * 0.07) + dirt[c] * mud * (dark ? 0.35 : 0.8);
      rgb[i * 4 + 3] = 255;
      rough[i] = Math.min(1, (dark ? 0.3 : 0.36) + scuff * 0.22 + mud * 0.4 + grain * 0.06);
    }
  }
  const disp = grayMap(height, W, H, false);
  const nor = normalMap(height, W, H, 3.6, false);
  const map = colorMap(rgb, W, H, false);
  const ro = grayMap(rough, W, H, false);
  [disp, nor, map, ro].forEach((t) => (t.wrapS = THREE.RepeatWrapping));
  return {disp, nor, map, ro};
}

const BLADES = 150000;
function grassGeometry() {
  // 풀잎 한 장: 위로 갈수록 좁아지고 휘는 얇은 띠
  const seg = 4, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) { const v = i / seg, w = 0.5 * (1 - v ** 1.7); pos.push(-w, v, 0, w, v, 0); uv.push(0, v, 1, v); if (i < seg) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setIndex(idx);
  const root = new Float32Array(BLADES * 4), look = new Float32Array(BLADES * 4);
  for (let i = 0; i < BLADES; i++) {
    const near = rand(i * 3 + 1) ** 1.6; // 카메라 가까운 곳일수록 촘촘하게
    const z = 3.3 - near * 12.5;
    const spread = 0.9 + (3.6 - z) * 0.5;
    root.set([(rand(i * 3 + 2) - 0.5) * 2 * spread, z, rand(i * 3 + 3) * Math.PI * 2, 0.13 + rand(i + 77) * 0.13], i * 4);
    look.set([0.0055 + rand(i + 5) * 0.006, (rand(i + 9) - 0.35) * 0.9, rand(i + 13), rand(i + 21)], i * 4);
  }
  g.setAttribute("root", new THREE.InstancedBufferAttribute(root, 4));
  g.setAttribute("look", new THREE.InstancedBufferAttribute(look, 4));
  g.instanceCount = BLADES;
  return g;
}

const GLSL = `
attribute vec4 root; attribute vec4 look; uniform vec3 ball; uniform float time; varying float vTip; varying vec4 vLook;
vec3 blade(vec3 p, out vec3 nn){
  float h = root.w; float v = p.y; float a = root.z;
  vec2 side = vec2(cos(a), sin(a)); vec2 face = vec2(-side.y, side.x);
  float bend = look.y + 0.10 * sin(time * 1.7 + root.x * 1.3 + root.y * 0.9) + 0.05 * sin(time * 4.1 + look.z * 6.28);
  vec2 off = face * bend * h * v * v * 0.8;
  vec2 d = root.xy - ball.xz; float dist = length(d);
  float press = smoothstep(0.62, 0.12, dist);                 // 공에 눌린 풀
  vec2 away = d / max(dist, 0.001);
  off += away * press * h * v * 0.9; float hh = h * (1.0 - 0.72 * press);
  nn = normalize(vec3(face.x, 0.55 + bend * v, face.y));
  return vec3(root.x + side.x * p.x * look.x * 2.0 + off.x, v * hh, root.y + side.y * p.x * look.x * 2.0 + off.y);
}`;

function grassMaterials(u: Record<string, THREE.IUniform>) {
  const mat = new THREE.MeshPhysicalMaterial({color: "#ffffff", roughness: 0.42, side: THREE.DoubleSide, sheen: 0.2});
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\n" + GLSL).replace("#include <beginnormal_vertex>", "vec3 nn; vec3 bp = blade(position, nn); vec3 objectNormal = nn;").replace("#include <begin_vertex>", "vec3 transformed = bp; vTip = uv.y; vLook = look;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vTip; varying vec4 vLook;")
      .replace("#include <color_fragment>", `vec3 lo = vec3(0.010, 0.030, 0.006); vec3 hi = mix(vec3(0.10, 0.24, 0.035), vec3(0.20, 0.33, 0.06), vLook.z); if (vLook.w > 0.965) hi = vec3(0.34, 0.29, 0.12);
        diffuseColor.rgb = mix(lo, hi, smoothstep(0.0, 1.0, vTip)) * (0.75 + 0.5 * vLook.z);`)
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += diffuseColor.rgb * vTip * 0.10;"); // 뒤에서 비치는 빛
  };
  const depth = new THREE.MeshDepthMaterial({depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide});
  depth.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\n" + GLSL).replace("#include <begin_vertex>", "vec3 nn; vec3 transformed = blade(position, nn); vTip = uv.y; vLook = look;");
  };
  return {mat, depth};
}

function bokehTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 126);
  r.addColorStop(0, "rgba(255,255,255,0.55)"); r.addColorStop(0.82, "rgba(255,255,255,0.72)"); r.addColorStop(0.93, "rgba(255,255,255,1)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

export const BallShot: React.FC<{lt: number; frame: number; samples: number}> = ({lt, frame, samples}) => {
  const {camera} = useThree();
  const maps = useMemo(ballMaps, []);
  const geo = useMemo(grassGeometry, []);
  const u = useMemo(() => ({ball: {value: new THREE.Vector3()}, time: {value: 0}}), []);
  const {mat, depth} = useMemo(() => grassMaterials(u), [u]);
  const disc = useMemo(bokehTexture, []);
  const haze = useMemo(() => glowTexture("#ffffff"), []);
  useStudio(
    [
      {at: [-9, 9, -12], size: [9, 5], power: 34, color: "#DDE9FF"}, {at: [10, 10, -10], size: [9, 5], power: 30, color: "#E6EEFF"},
      {at: [4, 9, 10], size: [8, 5], power: 8, color: "#F4F3F5"}, {at: [0, -8, 0], size: [40, 40], power: 0.05, color: "#4E8B3A"},
    ], "#070B16", 0.75,
  );
  // 굴러와서 멈춘다: 굴러간 거리만큼 정확히 회전
  const R = 0.5;
  const p = 1 - (1 - prog(lt, 0, 4.0)) ** 2.4;
  const x = lerp(-1.9, 0, p), z = lerp(-4.6, 0, p);
  const go = Math.hypot(x + 1.9, z + 4.6);
  const dir = new THREE.Vector3(1.9, 0, 4.6).normalize();
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(dir.z, 0, -dir.x), (go - 4.98) / R).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, 0.75, 0.2)));
  const y = R + 0.03 + Math.abs(Math.sin(go * 3.1)) * 0.05 * (1 - p);
  u.ball.value.set(x, y, z);
  u.time.value = lt;
  const k = easeInOut(prog(lt, 0, 5));
  useLayoutEffect(() => {
    camera.position.set(lerp(1.0, -0.7, k), lerp(0.42, 0.66, k), lerp(4.1, 3.35, k));
    camera.lookAt(lerp(-0.25, 0, k), lerp(0.78, 0.66, k), 0);
    (camera as THREE.PerspectiveCamera).fov = 38;
    camera.updateProjectionMatrix();
  }, [camera, k]);
  const lamps = useMemo(() => Array.from({length: 120}, (_, i) => {
    const bank = i < 32 ? Math.floor(i / 8) : -1;
    if (bank >= 0) { const bx = [-7.6, -3.4, 3.2, 7.4][bank]; const j = i % 8; return {x: bx + ((j % 4) - 1.5) * 0.52, y: 6.1 + Math.floor(j / 4) * 0.52, s: 0.62, c: "#EAF2FF", o: 1.5}; }
    return {x: (rand(i) - 0.5) * 20, y: 1.0 + rand(i + 50) * 3.4, s: 0.22 + rand(i + 9) * 0.34, c: ["#FFD9A0", "#FF9A6B", "#9DC4FF", "#FFF3D8"][i % 4], o: 0.05 + rand(i + 30) ** 2 * 0.26};
  }), []);
  return (
    <>
      <fog attach="fog" args={["#0B1526", 5, 17]} />
      <color attach="background" args={["#060B16"]} />
      <directionalLight position={[-3.4, 5.2, -4.6]} intensity={5.2} color="#DCE8FF" castShadow userData={{soft: 0.55}} shadow-mapSize-width={2048} shadow-mapSize-height={2048} shadow-camera-left={-3} shadow-camera-right={3} shadow-camera-top={3} shadow-camera-bottom={-3} shadow-camera-near={0.5} shadow-camera-far={16} shadow-bias={-0.0008} shadow-normalBias={0.01} />
      <directionalLight position={[4.5, 5, -3.5]} intensity={3.4} color="#E9F0FF" />
      <directionalLight position={[2, 3, 6]} intensity={0.8} color="#FFF3E6" />
      {/* 관중석과 조명탑의 빛망울 */}
      {lamps.map((l, i) => (
        <sprite key={i} position={[l.x, l.y, -13]} scale={[l.s, l.s, 1]}>
          <spriteMaterial map={disc} color={new THREE.Color(l.c).multiplyScalar(l.o * 2.2)} transparent opacity={0.85} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} fog={false} />
        </sprite>
      ))}
      <sprite position={[0, 4.6, -14]} scale={[30, 13, 1]}>
        <spriteMaterial map={haze} color="#6E93D8" transparent opacity={0.42} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} fog={false} />
      </sprite>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0, -4]} receiveShadow>
        <planeGeometry args={[40, 30]} />
        <meshStandardMaterial color="#0A1A08" roughness={1} envMapIntensity={0.15} />
      </mesh>
      <mesh geometry={geo} material={mat} customDepthMaterial={depth} frustumCulled={false} castShadow receiveShadow />
      <mesh position={[x, y, z]} quaternion={q} castShadow receiveShadow>
        <sphereGeometry args={[R * 0.985, 320, 160]} />
        <meshPhysicalMaterial map={maps.map} normalMap={maps.nor} normalScale={new THREE.Vector2(0.9, 0.9)} displacementMap={maps.disp} displacementScale={0.011} roughnessMap={maps.ro} roughness={1} clearcoat={0.35} clearcoatRoughness={0.32} />
      </mesh>
      <Cine samples={samples} focus={new THREE.Vector3(x, y, z + 0.4)} aperture={0.028} exposure={0.95} bloom={0.55} threshold={1.6} frame={frame} />
    </>
  );
};
