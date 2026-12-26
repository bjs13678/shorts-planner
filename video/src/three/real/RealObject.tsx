// 실사풍 물건 장면: 기획 비서가 조각으로 조립한 모형(object, look: "real")을 진짜 같은 재질·조명·배경으로 찍는다.
// 깃허브 맥 서버에서 장면마다 따로 구워(scripts/video/real_objects.py) 영상으로 끼운다. 좌표는 보통 object와 같다: 앞 +x, 위 +y, 카메라 +z.
import {ThreeCanvas} from "@remotion/three";
import React, {useMemo} from "react";
import * as THREE from "three";
import {clamp, easeInOut, easeOut, lerp, prog, rand} from "../../anim";
import {FONT} from "../../fonts";
import type {Part, Visual} from "../../types";
import {boxOf, expandParts, groupCenters, jointMatrix, partBox, partGeometry, partMatrix} from "../parts";
import {Cine, Panel, useStudio} from "./cine";
import {Bokeh, Floor, glide, Haze, Sun, useCam, V3, v2} from "./kit";
import {canvas, canvasMap, fbm, grayMap, noise3, normalMap, smooth} from "./maps";
import {cutDepth, noCut, skinOf, SkinUniforms} from "./skins";
import {plate, uiCanvas} from "../ui";

export type RealProps = {visual: Visual; lt: number; frame: number; len: number; samples: number; dark: boolean; accent: string; width: number; height: number};
type Stage = NonNullable<Visual["stage"]>;
const FOV = 30;
const SPEED = 5.2; // 달리는 장면의 속도 (초당, 무대 길이)

const stageOf = (v: Visual, dark: boolean): Stage => v.stage ?? (v.motion === "drive" ? "road" : v.motion === "fly" ? "sky" : dark ? "dark" : "light");

// 움직이는 부품이 다 움직인 뒤까지 화면에 들어오게, 처음과 끝을 합친 범위 (바닥 높이는 처음 것)
function reach(parts: Part[], v: Visual) {
  const box = boxOf(parts), floor = box.min.y;
  if (!v.joints?.length) return box;
  const cs = groupCenters(parts), still = v.joints.map((j) => ({...j, spin: 0}));
  for (const p of parts) if (p.group) box.union(partBox(p).applyMatrix4(jointMatrix(p.group, still, cs.get(p.group) ?? new THREE.Vector3(), 1e3)));
  box.min.y = floor;
  return box;
}

// 이 각도에서 화면에 보이는 너비 (가운데에서 가장 먼 조각까지의 두 배)
function widthAt(parts: Part[], box: THREE.Box3, mid: THREE.Vector3, yaw: number, moves: boolean) {
  const c = Math.cos(yaw), n = Math.sin(yaw); let far = 0;
  for (const b of moves ? [box] : parts.map((p) => partBox(p))) for (const x of [b.min.x, b.max.x]) for (const z of [b.min.z, b.max.z]) far = Math.max(far, Math.abs((x - mid.x) * c + (z - mid.z) * n));
  return far * 2;
}

// 장면 전체 계산: 크기 맞추기, 자세, 카메라 (3D와 글자 층이 같이 쓴다)
function plan(v: Visual, lt: number, len: number, dark: boolean, aspect: number) {
  const parts = expandParts(v.parts ?? []), stage = stageOf(v, dark), box = reach(parts, v), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const s = 2.4 / Math.max(size.x, size.y * 0.8, size.z, 1e-3), k = glide(lt, len);
  const open = v.reveal ? easeInOut(prog(lt, Math.min(1.1, len * 0.2), 1.5)) : 0;
  const float = v.motion === "fly" || v.motion === "float" || stage === "sky" || stage === "space";
  const long = clamp((Math.max(size.x, 1e-3) / Math.max(size.y, 1e-3) - 1.6) / 1.6); // 긴 물건은 더 비스듬히 봐야 크게 잡힌다
  const sheet = v.view === "top" && size.y < Math.max(size.x, size.z) * 0.12;   // 누워 있는 종이: 글이 읽히게 조금만 돌린다
  const base = sheet ? -0.4 : v.motion === "drive" ? lerp(-0.62, -0.92, long) : v.reveal === "cut" ? lerp(-0.42, -0.62, long) : lerp(-0.78, -1.02, long);
  const yaw = lerp(base, base + (sheet || v.motion === "drive" ? 0.34 : v.reveal === "cut" ? 0.3 : lerp(0.72, 0.5, long)), k);
  const sunk = stage === "sea" ? ((v.waterline ?? box.min.y + size.y * 0.16) - box.min.y) * s : 0;
  const bob = float ? 0.05 * Math.sin(lt * 1.5) : stage === "sea" ? 0.02 * Math.sin(lt * 1.3) : 0;
  const bank = v.motion === "fly" ? 0.05 + 0.04 * Math.sin(lt * 1.1) : stage === "sea" ? 0.014 * Math.sin(lt * 1.1 + 1) : 0;
  const lift = float ? 0.9 : -sunk;
  const model = new THREE.Matrix4().makeTranslation(0, lift + bob, 0).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, yaw, bank))).multiply(new THREE.Matrix4().makeScale(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -box.min.y, -mid.z));
  // 카메라: 어느 쪽으로 돌아도 화면 가운데 칸(제목과 자막 사이)에 들어오게 거리를 잡는다
  const spread = 1 + (v.reveal === "explode" ? 0.5 * open : 0), W = widthAt(parts, box, mid, yaw, !!v.joints?.length) * s * spread, H = size.y * s * spread, D = (size.x * Math.abs(Math.sin(yaw)) + size.z * Math.abs(Math.cos(yaw))) * s;
  const top = v.view === "top";   // 위에서 보면 앞뒤 길이가 거리를 덜 먹는다: 더 다가간다
  const t = Math.tan((FOV * Math.PI) / 360), need = Math.max((W * (top ? 1.05 : 1.16)) / (2 * t * aspect), (H * 1.04) / (2 * t * (v.title ? 0.47 : lerp(0.47, 0.56, clamp(H / Math.max(W, 1e-3) - 1))))) + (top ? D * 0.24 + H * 0.35 : D * 0.42);
  const view = v.view ?? "orbit", push = view === "push" ? lerp(1.28, 0.9, k) : lerp(1.08, 1.0, k), dist = need * push;
  const flat = view === "orbit" && (stage === "road" || stage === "sea" || stage === "dirt");
  const up = flat ? lerp(0.07, 0.13, k) : view === "low" ? lerp(0.02, 0.07, k) : view === "top" ? lerp(1.05, 0.85, k) : lerp(0.2, 0.32, k), side = view === "orbit" || view === "low" ? lerp(-0.1, 0.1, k) : 0;
  const cy = lift + sunk + ((size.y * s) - sunk) / 2, tall = 2 * t * dist, ty = cy - tall * (v.title ? lerp(0.05, 0.015, clamp((H / tall - 0.33) / 0.1)) : 0.05);   // 키 큰 물건은 제목 밑으로 조금 내린다
  const pos: V3 = [Math.sin(side) * Math.cos(up) * dist, Math.max(0.14, ty + Math.sin(up) * dist), Math.cos(side) * Math.cos(up) * dist], look: V3 = [0, ty, 0];
  return {parts, stage, box, size, mid, s, open, yaw, model, pos, look, dist, float, sunk, lift, cy};
}
type Plan = ReturnType<typeof plan>;

// 부품 펼치기: 가운데에서 바깥으로 (세로 화면이라 위아래로 더 많이)
function apart(c: THREE.Vector3, pl: Plan) { const d = c.clone().sub(new THREE.Vector3(pl.mid.x, pl.mid.y, pl.mid.z)); return new THREE.Vector3(d.x * 0.4, d.y * 0.62, d.z * 0.6).multiplyScalar(pl.open); }

const Wheel: React.FC<{p: Part; scale: number; roll: number; cut: SkinUniforms | null}> = ({p, scale, roll, cut}) => {
  const r = p.size[0] ?? 0.3, w = p.size[1] ?? r * 0.6;
  const g = useMemo(() => {
    const o: Array<[number, number]> = [[r * 0.64, -w / 2], [r * 0.9, -w / 2], [r * 0.985, -w * 0.4], [r, -w * 0.28], [r, w * 0.28], [r * 0.985, w * 0.4], [r * 0.9, w / 2], [r * 0.64, w / 2], [r * 0.64, -w / 2]];
    const tire = new THREE.LatheGeometry(o.map(([a, b]) => new THREE.Vector2(a, b)), 96);
    const rim = new THREE.LatheGeometry([[r * 0.66, -w / 2 * 1.01], [r * 0.6, -w / 2 * 0.96], [r * 0.58, -w * 0.2], [r * 0.58, w * 0.2], [r * 0.6, w / 2 * 0.96], [r * 0.66, w / 2 * 1.01]].map(([a, b]) => new THREE.Vector2(a, b)), 96);
    const lug = new THREE.BoxGeometry(r * 0.05, w * 0.42, r * 0.03), sp = partGeometry({shape: "extrude", size: [w * 0.16], points: [[-r * 0.1, r * 0.08], [r * 0.1, r * 0.08], [r * 0.055, r * 0.62], [-r * 0.055, r * 0.62]]}, true);
    return {tire, rim, lug, sp, hub: partGeometry({shape: "cylinder", size: [r * 0.15, w * 0.62]}, true), disc: new THREE.CylinderGeometry(r * 0.46, r * 0.46, w * 0.08, 64), bolt: new THREE.CylinderGeometry(r * 0.02, r * 0.02, w * 0.68, 12)};
  }, [r, w]);
  const m = useMemo(() => ({rubber: skinOf({shape: "wheel", size: [r], finish: "rubber"}, scale, cut), rim: skinOf({shape: "wheel", size: [r], color: p.color ?? "#C3C8D0", finish: "steel"}, scale, cut), dark: skinOf({shape: "wheel", size: [r], color: "#4A4D54", finish: "steel"}, scale, cut)}), [r, scale, p.color, cut]);
  (m.rim as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;
  return (
    <group ref={(q) => { if (q) q.userData.shutter = (s: number) => { q.rotation.z = -(roll + (roll > 0 ? (s * SPEED) / scale : 0)) / Math.max(r, 0.02); }; }} rotation={[0, 0, -roll / Math.max(r, 0.02)]}>
      <group rotation={[Math.PI / 2, 0, 0]}><mesh geometry={g.tire} material={m.rubber} castShadow receiveShadow /><mesh geometry={g.rim} material={m.rim} castShadow /><mesh geometry={g.disc} material={m.dark} /><mesh geometry={g.hub} material={m.rim} castShadow />
        {Array.from({length: 5}, (_, i) => <mesh key={i} geometry={g.bolt} material={m.dark} position={[Math.cos(i * 1.2566) * r * 0.095, 0, Math.sin(i * 1.2566) * r * 0.095]} />)}
        {!p.slick && Array.from({length: 36}, (_, i) => <mesh key={i} geometry={g.lug} material={m.rubber} position={[Math.cos((i * Math.PI) / 18) * r, (i % 2 ? 1 : -1) * w * 0.2, Math.sin((i * Math.PI) / 18) * r]} rotation={[0, (-i * Math.PI) / 18, 0]} />)}</group>
      {Array.from({length: 5}, (_, i) => <mesh key={i} geometry={g.sp} material={m.rim} rotation={[0, 0, i * 1.2566]} position={[0, 0, w * 0.2]} castShadow />)}
      {Array.from({length: 5}, (_, i) => <mesh key={`b${i}`} geometry={g.sp} material={m.rim} rotation={[0, 0, i * 1.2566]} position={[0, 0, -w * 0.2]} castShadow />)}
    </group>
  );
};

const Glass2: React.FC<{p: Part}> = ({p}) => { // 화면 조각: 유리판 아래 글자가 빛난다
  const [w, h] = [p.size[0] ?? 1, p.size[1] ?? 0.6];
  const tex = useMemo(() => {
    const W = 1024, H = Math.max(64, Math.round((W * h) / w)), {c, g} = canvas(W, H), t = p.text ?? ""; g.fillStyle = p.color ?? "#0A1020"; g.fillRect(0, 0, W, H);
    const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, "rgba(90,160,255,.28)"); gr.addColorStop(1, "rgba(90,160,255,0)"); if (!p.ink) { g.fillStyle = gr; g.fillRect(0, 0, W, H); } g.fillStyle = p.ink ?? "#BFEFFF"; g.strokeStyle = g.fillStyle;
    if (t === "face") { for (const x of [0.33, 0.67]) { g.beginPath(); g.ellipse(W * x, H * 0.42, W * 0.06, H * 0.15, 0, 0, 7); g.fill(); } g.lineWidth = W * 0.035; g.lineCap = "round"; g.beginPath(); g.arc(W / 2, H * 0.52, W * 0.15, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke(); }
    else if (t) { let z = H * 0.5; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `900 ${z}px ${FONT}`; while (z > 12 && g.measureText(t).width > W * 0.84) { z -= 6; g.font = `900 ${z}px ${FONT}`; } g.fillText(t, W / 2, H / 2); }
    return canvasMap(c);
  }, [w, h, p.text, p.color, p.ink]);
  return (<group><mesh position={[0, 0, -0.012 * w]} castShadow><boxGeometry args={[w * 1.05, h * 1.07, 0.02 * w]} /><meshPhysicalMaterial color="#0E1014" roughness={0.35} metalness={0.5} /></mesh>
    <mesh><planeGeometry args={[w, h]} /><meshPhysicalMaterial color="#000" roughness={0.08} clearcoat={1} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={1.5} /></mesh></group>);
};

// 휴대폰 화면(유리 밑에서 빛남)과 종이(빛을 받고 그림자가 짐)
const Sheet: React.FC<{p: Part; dim?: boolean}> = ({p, dim}) => {
  const id = JSON.stringify(p), geo = useMemo(() => plate(p.size[0] ?? 1, p.size[1] ?? 0.6, p.round), [id]), tex = useMemo(() => canvasMap(uiCanvas(p)), [id]); // eslint-disable-line
  return <mesh geometry={geo} receiveShadow>{p.ui?.paper ? <meshPhysicalMaterial map={tex} color={dim ? "#3A3A3A" : "#FFFFFF"} roughness={0.86} side={THREE.DoubleSide} /> : <meshPhysicalMaterial color="#000" roughness={0.06} clearcoat={1} clearcoatRoughness={0.03} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={dim ? 0.12 : 1.12} />}</mesh>;
};

const Model: React.FC<{v: Visual; pl: Plan; lt: number; accent: string; dim?: boolean}> = ({v, pl, lt, accent, dim}) => {
  const id = JSON.stringify(v.parts), cut = useMemo<SkinUniforms>(() => ({uCut: {value: noCut()}, uEdge: {value: new THREE.Color(accent).multiplyScalar(1.6)}}), [accent]);
  const depth = useMemo(() => cutDepth(cut), [cut]);
  const list = useMemo(() => {
    const boxes = pl.parts.map(partBox), vol = boxes.map((b) => { const z = b.getSize(new THREE.Vector3()); return z.x * z.y * z.z; }), top = Math.max(...vol, 0);
    const shells = v.reveal === "cut" ? (pl.parts.some((p) => p.shell) ? pl.parts.map((p) => !!p.shell) : vol.map((x) => x > top * 0.6)) : pl.parts.map(() => false); // 껍데기 표시가 없으면 가장 큰 조각을 자른다
    const cache = new Map<string, THREE.Material>();
    return pl.parts.map((p, i) => { const special = p.shape === "wheel" || p.shape === "screen", key = `${p.finish}|${p.color}|${shells[i]}`; if (!special && !cache.has(key)) cache.set(key, skinOf(p, pl.s, shells[i] ? cut : null)); return {p, shell: shells[i], center: boxes[i].getCenter(new THREE.Vector3()), geo: special ? null : partGeometry(p, true, Math.max(pl.size.x, pl.size.y, pl.size.z)), mat: special ? null : cache.get(key)!, m: partMatrix(p)}; });
  }, [id, v.reveal, pl.s, cut]); // eslint-disable-line
  const centers = useMemo(() => groupCenters(pl.parts), [id]); // eslint-disable-line
  if (v.reveal === "cut") { // 카메라 쪽 절반을 앞에서부터 깎아 낸다 (모형과 같이 도는 평면)
    const z = lerp(pl.box.max.z + pl.size.z * 0.02, pl.mid.z + pl.size.z * 0.02, pl.open), n = new THREE.Vector3(0, 0, -1).transformDirection(pl.model), q = new THREE.Vector3(pl.mid.x, pl.mid.y, z).applyMatrix4(pl.model);
    if (pl.open > 0.001) cut.uCut.value.set(n.x, n.y, n.z, -n.dot(q)); else cut.uCut.value.copy(noCut());
  }
  const roll = v.motion === "drive" ? (lt * SPEED) / pl.s : 0;
  return (
    <group matrixAutoUpdate={false} matrix={pl.model} ref={(g) => { if (g) { g.matrix.copy(pl.model); g.matrixWorldNeedsUpdate = true; } }}>
      {list.map(({p, geo, mat, m, center, shell}, i) => {
        const c = (p.group && centers.get(p.group)) || center, full = jointMatrix(p.group, v.joints, c, lt); if (v.reveal === "explode") { const o = apart(c, pl); full.premultiply(new THREE.Matrix4().makeTranslation(o.x, o.y, o.z)); } full.multiply(m);
        const glassy = p.finish === "glass" || p.finish === "glow";
        return <group key={i} matrixAutoUpdate={false} ref={(g) => { if (g) { g.matrix.copy(full); g.matrixWorldNeedsUpdate = true; } }}>
          {p.shape === "wheel" ? <Wheel p={p} scale={pl.s} roll={roll} cut={null} /> : p.shape === "screen" ? (p.ui ? <Sheet p={p} dim={dim} /> : <Glass2 p={p} />) : <mesh geometry={geo!} material={mat!} castShadow={!glassy} receiveShadow={!glassy} customDepthMaterial={shell ? depth : undefined} renderOrder={p.finish === "glass" ? 3 : 0} />}
        </group>;
      })}
    </group>
  );
};

const Road: React.FC<{yaw: number; lt: number}> = ({yaw, lt}) => {
  const t = useMemo(() => {
    const N = 1024, h = new Float32Array(N * N), r = new Float32Array(N * N), {c, g} = canvas(N, N), im = g.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, o = ((N - 1 - y) * N + x) * 4, n = noise3(x / 2.2, y / 2.2, 1), f = fbm(x / 120, y / 60, 4, 4), wheel = Math.exp(-(((y - 360) / 50) ** 2)) + Math.exp(-(((y - 660) / 50) ** 2)); h[i] = n; r[i] = 0.82 - wheel * 0.22 - f * 0.1; let b = 40 + n * 22 + f * 18 - wheel * 8; const line = (y > 118 && y < 138) || (y > 886 && y < 906 && x < 520); if (line && noise3(x / 7, y / 7, 9) > 0.2) b = 205; im.data[o] = b; im.data[o + 1] = b; im.data[o + 2] = b * 1.02; im.data[o + 3] = 255; }
    g.putImageData(im, 0, 0); const o = {map: canvasMap(c), nor: normalMap(h, N, N, 3, true), ro: grayMap(r, N, N, true)}; o.map.wrapS = o.map.wrapT = THREE.RepeatWrapping; Object.values(o).forEach((q) => q.repeat.set(12, 1)); return o;
  }, []);
  const go = (s: number) => Object.values(t).forEach((q) => { q.offset.x = (((lt + s) * SPEED) / 5) % 1; });
  go(0);
  return (<group rotation={[0, yaw, 0]}><mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow userData={{shutter: go}}><planeGeometry args={[60, 5]} /><meshPhysicalMaterial map={t.map} normalMap={t.nor} normalScale={v2(0.7)} roughnessMap={t.ro} roughness={1} /></mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow><planeGeometry args={[120, 120]} /><meshStandardMaterial color="#2A2A26" roughness={1} /></mesh></group>);
};

const Sea: React.FC<{lt: number}> = ({lt}) => {
  const u = useMemo(() => ({t: {value: 0}}), []); u.t.value = lt;
  const m = useMemo(() => { const q = new THREE.MeshPhysicalMaterial({color: "#0B2C3D", roughness: 0.1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.94}); q.onBeforeCompile = (sh) => { sh.uniforms.uTime = u.t; sh.vertexShader = "varying vec3 vWp;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n vWp = (modelMatrix * vec4(position, 1.0)).xyz;"); sh.fragmentShader = `varying vec3 vWp; uniform float uTime;
      float hs(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1,0)), f.x), mix(hs(i + vec2(0,1)), hs(i + vec2(1,1)), f.x), f.y); }
      float wv(vec2 p){ float a = 0.5, s = 0.0; mat2 r = mat2(0.8, 0.6, -0.6, 0.8); for (int i = 0; i < 6; i++) { float n = n2(p + uTime * vec2(0.28, 0.18) * (1.0 + float(i) * 0.35)); s += a * (1.0 - abs(n * 2.0 - 1.0)); p = r * p * 1.95 + 3.1; a *= 0.52; } return s; }\n` + sh.fragmentShader.replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      { vec2 p = vWp.xz * 1.5; float e = 0.02, h0 = wv(p); vec3 nw = normalize(vec3(-(wv(p + vec2(e, 0.0)) - h0) / e, 6.0 + length(vWp.xz) * 0.35, -(wv(p + vec2(0.0, e)) - h0) / e)); normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz); }`).replace("#include <clearcoat_normal_fragment_begin>", "vec3 clearcoatNormal = normal;"); }; q.customProgramCacheKey = () => "sea"; return q; }, [u]);
  return <mesh rotation={[-Math.PI / 2, 0, 0]} material={m} receiveShadow renderOrder={1}><planeGeometry args={[140, 140]} /></mesh>;
};

const SkyDome: React.FC<{lt: number; top: string; low: string; cloud: number; glow: string; move?: number; lift?: number}> = ({lt, top, low, cloud, glow, move = 0.02, lift = 0}) => {
  const m = useMemo(() => new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false, fog: false, uniforms: {t: {value: 0}, a: {value: new THREE.Color(top)}, b: {value: new THREE.Color(low)}, g: {value: new THREE.Color(glow)}, c: {value: cloud}, h0: {value: lift}}, vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec3 d; uniform float t, c, h0; uniform vec3 a, b, g; float h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); } float n(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(mix(mix(h(i), h(i+vec3(1,0,0)), f.x), mix(h(i+vec3(0,1,0)), h(i+vec3(1,1,0)), f.x), f.y), mix(mix(h(i+vec3(0,0,1)), h(i+vec3(1,0,1)), f.x), mix(h(i+vec3(0,1,1)), h(i+vec3(1,1,1)), f.x), f.y), f.z); }
      float fb(vec3 p){ float s = 0.0, w = 0.5; for (int i = 0; i < 6; i++) { s += w * n(p); p = p * 2.03 + 5.1; w *= 0.5; } return s; }
      void main(){ vec3 v = normalize(d); float y = clamp((v.y + h0) * 1.5 + 0.12, 0.0, 1.0); vec3 k = mix(b, a, pow(y, 0.6)); k += g * exp(-max(0.0, v.y + h0 + 0.02) * 9.0) * (0.4 + 0.6 * smoothstep(-0.6, 0.8, -v.x)); vec3 q = v * vec3(2.6, 5.0, 2.6) + vec3(t, 0.0, t * 0.3); float f = fb(q + fb(q * 1.7) * 0.6); float m = smoothstep(0.5, 0.74, f) * c; float lit = clamp(0.62 + (f - fb(q + vec3(0.12, -0.2, 0.0))) * 3.2, 0.25, 1.25); k = mix(k, vec3(1.0, 0.98, 0.95) * lit, m); gl_FragColor = vec4(k, 1.0); }`}), []); // eslint-disable-line
  m.uniforms.t.value = lt * move;
  return <mesh material={m} renderOrder={-5}><sphereGeometry args={[55, 48, 32]} /></mesh>;
};
const Stars: React.FC = () => { const g = useMemo(() => { const q = new THREE.BufferGeometry(), p: number[] = [], c: number[] = []; for (let i = 0; i < 1800; i++) { const v = new THREE.Vector3(rand(i) - 0.5, rand(i + 3000) - 0.5, -0.2 - rand(i + 6000) * 0.5).normalize().multiplyScalar(48), b = 0.25 + rand(i + 9000) ** 6 * 5; p.push(v.x, v.y, v.z); c.push(b, b, b * 1.1); } q.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); q.setAttribute("color", new THREE.Float32BufferAttribute(c, 3)); return q; }, []); return <points geometry={g}><pointsMaterial size={1.7} sizeAttenuation={false} vertexColors transparent depthWrite={false} toneMapped={false} fog={false} /></points>; };

// 우주 장면 아래쪽에 걸친 푸른 행성
const Planet: React.FC<{lt: number}> = ({lt}) => {
  const m = useMemo(() => new THREE.ShaderMaterial({uniforms: {t: {value: 0}}, vertexShader: "varying vec3 n; varying vec3 v; varying vec3 q; void main(){ q = normalize(position); n = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position, 1.0); v = normalize(cameraPosition - p.xyz); gl_Position = projectionMatrix * viewMatrix * p; }", fragmentShader: `varying vec3 n, v, q; uniform float t; float h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); } float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(mix(mix(h(i), h(i+vec3(1,0,0)), f.x), mix(h(i+vec3(0,1,0)), h(i+vec3(1,1,0)), f.x), f.y), mix(mix(h(i+vec3(0,0,1)), h(i+vec3(1,0,1)), f.x), mix(h(i+vec3(0,1,1)), h(i+vec3(1,1,1)), f.x), f.y), f.z); } float fb(vec3 p){ float s = 0.0, w = 0.5; for (int i = 0; i < 7; i++) { s += w * vn(p); p = p * 2.05 + 3.7; w *= 0.52; } return s; }
    void main(){ vec3 p = q * 9.0; float land = smoothstep(0.52, 0.56, fb(p + 4.0)); float c = smoothstep(0.46, 0.72, fb(p * 1.7 + fb(p * 2.0) + t)); vec3 k = mix(vec3(0.012, 0.05, 0.14), vec3(0.10, 0.12, 0.06), land); k = mix(k, vec3(0.82, 0.86, 0.92), c * 0.85); float sun = max(0.0, dot(n, normalize(vec3(-0.75, 0.42, 0.42)))); float r = 1.0 - max(0.0, dot(n, v)); gl_FragColor = vec4(k * (0.02 + sun * 1.25) + vec3(0.2, 0.5, 1.0) * pow(r, 5.0) * (0.15 + sun) * 3.0, 1.0); }`}), []);
  m.uniforms.t.value = lt * 0.01;
  return <mesh material={m} position={[3, -29.5, -16]} rotation={[0.3, lt * 0.004, 0.2]}><sphereGeometry args={[26, 256, 128]} /></mesh>;
};

// 무대 뒤 벽에 번지는 빛 (바닥과 만나는 선에서는 사라진다)
const Backdrop: React.FC<{y: number; color: string}> = ({y, color}) => {
  const t = useMemo(() => {
    const {c, g} = canvas(256, 256), im = g.createImageData(256, 256);
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
      const up = 1 - j / 255, x = (i / 255 - 0.5) * 2, k = smooth(0, 0.34, up) * Math.pow(Math.max(0, 1 - Math.hypot(x, (up - 0.26) * 1.35)), 1.7), o = (j * 256 + i) * 4;
      im.data[o] = im.data[o + 1] = im.data[o + 2] = 255; im.data[o + 3] = Math.round(k * 255);
    }
    g.putImageData(im, 0, 0); return new THREE.CanvasTexture(c);
  }, []);
  return <sprite position={[0, y + 3.5, -6]} scale={[13, 7, 1]}><spriteMaterial map={t} color={color} transparent opacity={0.34} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} fog={false} /></sprite>;
};

const SETS: Record<Stage, {panels: Panel[]; ambient: string; env: number; sun: V3; power: number; color: string; exposure: number; bg: string; bloom: number}> = {
  dark: {panels: [{at: [-6, 5, 3], size: [3, 9], power: 13}, {at: [6, 4, -2], size: [2, 9], power: 14, color: "#C6D8FF"}, {at: [0, 9, 1], size: [8, 3], power: 9}, {at: [1, 2, 9], size: [5, 3], power: 1.6}], ambient: "#10141E", env: 1, sun: [-3.6, 6, 4.4], power: 2.8, color: "#FFF6EA", exposure: 1.1, bg: "#0A0D14", bloom: 0.5},
  light: {panels: [{at: [-6, 5, 3], size: [4, 9], power: 5}, {at: [6, 4, -1], size: [3, 9], power: 4}, {at: [0, 9, 1], size: [9, 6], power: 5}, {at: [2, 1, 6], size: [1.6, 6], power: 0.05}], ambient: "#A9B0BA", env: 0.62, sun: [-3.4, 7, 4.6], power: 3.3, color: "#FFF8EE", exposure: 0.95, bg: "#E6E3DD", bloom: 0.15},
  wood: {panels: [{at: [-6, 5, 2], size: [3, 7], power: 12, color: "#FFE7C8"}, {at: [6, 4, -2], size: [2, 8], power: 7, color: "#BFD2FF"}, {at: [0, 9, 0], size: [6, 3], power: 7}], ambient: "#1A1512", env: 0.95, sun: [-4, 5.4, 3.4], power: 3.2, color: "#FFE3BE", exposure: 1.05, bg: "#120E0B", bloom: 0.45},
  concrete: {panels: [{at: [-6, 6, 2], size: [5, 7], power: 8, color: "#F2F6FF"}, {at: [6, 4, -3], size: [2, 9], power: 9, color: "#FFD9A8"}, {at: [0, 10, 0], size: [9, 5], power: 6}], ambient: "#1D222B", env: 0.95, sun: [-3.6, 6.4, 3.6], power: 3, color: "#FFF4E6", exposure: 1.05, bg: "#151920", bloom: 0.4},
  dirt: {panels: [{at: [-9, 3, -6], size: [16, 5], power: 5, color: "#FFC68A"}, {at: [0, 12, 2], size: [16, 14], power: 1.6, color: "#9FC0F0"}], ambient: "#4A5468", env: 0.9, sun: [-5, 4.6, 3], power: 4.6, color: "#FFDCAE", exposure: 0.95, bg: "#C2AC92", bloom: 0.3},
  road: {panels: [{at: [-10, 2.6, -8], size: [22, 3.4], power: 7, color: "#FFB070"}, {at: [0, 12, 2], size: [18, 16], power: 1.5, color: "#8FB0EA"}, {at: [7, 3, 6], size: [2, 5], power: 3}], ambient: "#39425C", env: 0.95, sun: [-6, 3.8, 2.6], power: 4.2, color: "#FFC892", exposure: 0.95, bg: "#C08E6E", bloom: 0.4},
  sea: {panels: [{at: [-10, 2.6, -8], size: [24, 4], power: 6, color: "#FFC590"}, {at: [0, 12, 2], size: [20, 18], power: 1.6, color: "#9FC2F2"}], ambient: "#56688A", env: 0.95, sun: [-6, 4.4, 3], power: 4.4, color: "#FFD6A8", exposure: 0.92, bg: "#8FA4BE", bloom: 0.35},
  sky: {panels: [{at: [-8, 5, 2], size: [8, 8], power: 4, color: "#FFF1DC"}, {at: [0, 12, 0], size: [22, 18], power: 1.6, color: "#8FBBFF"}, {at: [0, -10, 0], size: [22, 18], power: 1.1, color: "#DDE8F6"}], ambient: "#6F93C8", env: 0.95, sun: [-5, 6, 4], power: 4.2, color: "#FFF3E0", exposure: 0.9, bg: "#7FA8DC", bloom: 0.3},
  space: {panels: [{at: [-7, 3, 2], size: [2.4, 5], power: 16}, {at: [6, -3, -3], size: [6, 4], power: 1.6, color: "#5C9BFF"}], ambient: "#020306", env: 0.9, sun: [-6, 3, 3.4], power: 3.4, color: "#FFFAF0", exposure: 1.05, bg: "#010205", bloom: 0.6},
};

const Inside: React.FC<RealProps & {pl: Plan}> = ({visual: v, lt, frame, samples, accent, pl}) => {
  const st = pl.stage, S = SETS[st];
  useStudio(S.panels, S.ambient, S.env, st === "road" || st === "sea" ? 0 : lt * 0.05);
  useCam(pl.pos, pl.look, FOV);
  const floor = !(st === "sky" || st === "space" || st === "road" || st === "sea"), kind = st === "wood" ? "wood" : st === "concrete" ? "concrete" : st === "dirt" ? "dirt" : "stone", R = Math.max(2.8, Math.hypot(pl.size.x, pl.size.y, pl.size.z) * pl.s * 0.8);
  const model = <Model v={v} pl={pl} lt={lt} accent={accent} />;
  return (<>
    <color attach="background" args={[S.bg]} />
    {st !== "space" && st !== "sky" && <fog attach="fog" args={[S.bg, pl.dist * (st === "light" ? 1.02 : 1.15), pl.dist * (st === "light" ? 1.9 : st === "sea" || st === "road" || st === "dirt" ? 5 : 1.75)]} />}
    {(st === "dark" || st === "concrete" || st === "wood") && <><Backdrop y={pl.pos[1]} color={st === "wood" ? "#C98A4A" : accent} /><Bokeh n={14} z={-6} w={11} y={[0.4, 4.4]} size={0.55} colors={[accent, "#FFFFFF", "#FFD9A0"]} a={0.1} /></>}
    {st === "road" && <SkyDome lt={lt} top="#3D5C94" low="#E0A27A" cloud={0.55} glow="#FF9A55" />}
    {st === "dirt" && <SkyDome lt={lt} top="#4C78B8" low="#D9C2A6" cloud={0.6} glow="#FFC58A" />}
    {st === "sea" && <SkyDome lt={lt} top="#4F7FBE" low="#D8C4B0" cloud={0.75} glow="#FFC08A" />}
    {st === "sky" && <SkyDome lt={lt} top="#1F5DB8" low="#8FBCEB" cloud={0.85} glow="#FFF2DC" lift={0.3} move={v.motion === "fly" ? 0.34 : 0.06} />}
    {st === "space" && <><Stars /><Planet lt={lt} /></>}
    <Sun at={S.sun} power={S.power} color={S.color} soft={st === "space" ? 0.15 : st === "light" ? 1.3 : 0.75} box={R} />
    {st === "light" && <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[60, 60]} /><meshStandardMaterial color="#E9E5DE" roughness={0.85} /></mesh>}
    {(floor && st !== "light" && st !== "dirt") || st === "sea" ? <group scale={[1, -1, 1]}><Model v={v} pl={pl} lt={lt} accent={accent} dim /></group> : null}
    {model}
    {floor && st !== "light" && <Floor kind={kind} size={40} repeat={st === "wood" ? 3 : st === "dirt" ? 8 : 3} mirror={st === "dirt" ? 0 : 0.18} bump={0.35} />}
    {st === "road" && <Road yaw={pl.yaw} lt={lt} />}
    {st === "sea" && <Sea lt={lt} />}
    <Cine samples={samples} focus={new THREE.Vector3(0, pl.cy, D3(pl))} aperture={pl.dist * (st === "space" ? 0.0008 : 0.0055)} exposure={S.exposure} bloom={S.bloom} threshold={st === "light" ? 2.6 : 1.7} frame={frame} vignette={st === "light" ? 0.12 : 0.32} />
  </>);
};
const D3 = (pl: Plan) => Math.min(0.6, pl.size.z * pl.s * 0.3); // 초점은 앞쪽 면에

// 설명 꼬리표: 3D 위에 글자로 얹는다
const Labels: React.FC<RealProps & {pl: Plan}> = ({visual: v, lt, len, dark, accent, width: W, height: H, pl}) => {
  const list = (v.callouts ?? []).slice(0, 3); if (!list.length) return null;
  const project = (p: Plan, t: number, at: V3, group?: string) => {
    const cam = new THREE.PerspectiveCamera(FOV, W / H, 0.05, 60); cam.position.set(...p.pos); cam.lookAt(...p.look); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    const cs = groupCenters(p.parts), c = (group && cs.get(group)) || new THREE.Vector3(...at), m = jointMatrix(group, v.joints, c, t); if (v.reveal === "explode") { const o = apart(c, p); m.premultiply(new THREE.Matrix4().makeTranslation(o.x, o.y, o.z)); }
    const q = new THREE.Vector3(...at).applyMatrix4(m).applyMatrix4(p.model).project(cam); return {x: (q.x * 0.5 + 0.5) * W, y: (0.5 - q.y * 0.5) * H};
  };
  const from = v.reveal ? 2.4 : 1.0, gap = Math.max(0.5, (len - from - 1.2) / list.length), end = plan(v, len * 0.8, len, dark, W / H), used: Record<string, Array<[number, number]>> = {L: [], R: []};
  return (<svg width={W} height={H} style={{position: "absolute", inset: 0}}>
    {list.map((c, i) => {
      const rest = project(end, len * 0.8, c.at, c.group), now = project(pl, lt, c.at, c.group), side = rest.x >= W / 2 ? "R" : "L", tw = [...c.text].reduce((a, ch) => a + (/[\x20-\x7e]/.test(ch) ? 0.58 : 0.94), 0) * 42 + 56;
      // 가리키는 곳 위에 두고, 자리가 겹치면 아래쪽에 (선이 다른 꼬리표 뒤로 지나가지 않게)
      const hit = (q: number, from: number, to: number) => q > Math.min(from, to) - 40 && q < Math.max(from, to) + 40;
      const free = (q: number) => used[side].every(([u, to]) => Math.abs(u - q) >= 96 && !hit(q, u, to) && !hit(u, q, rest.y));
      const spots = [rest.y - 190, rest.y + 190, rest.y - 290, rest.y + 290, 520, 640, 760, 880].map((q) => clamp(q, 510, 1210)), y = spots.find(free) ?? spots.find((q) => used[side].every(([u]) => Math.abs(u - q) >= 96)) ?? spots[0]; used[side].push([y, rest.y]);
      const a = easeOut(prog(lt, from + i * gap, 0.45)); if (a <= 0) return null;
      const x = side === "R" ? W - 48 - tw : 48, ex = clamp(now.x, x + 30, x + tw - 30), ey = now.y > y ? y + 36 : y - 36, px = lerp(now.x, ex, a), py = lerp(now.y, ey, a);
      return (<g key={i} opacity={a}><line x1={now.x} y1={now.y} x2={px} y2={py} stroke={accent} strokeWidth={5} strokeLinecap="round" /><circle cx={now.x} cy={now.y} r={11 + 2 * Math.sin(lt * 6)} fill={accent} stroke="#fff" strokeWidth={4} />
        <g transform={`translate(${x},${y - 36})`}><rect width={tw} height={72} rx={36} fill={dark ? "rgba(8,11,22,0.9)" : "rgba(255,255,255,0.96)"} stroke={accent} strokeWidth={3} /><text x={tw / 2} y={51} textAnchor="middle" fontFamily={FONT} fontWeight={800} fontSize={42} letterSpacing="-0.02em" fill={dark ? "#fff" : "#1F1A2E"}>{c.text}</text></g></g>);
    })}
  </svg>);
};

export const RealObject: React.FC<RealProps> = (p) => {
  const pl = plan(p.visual, p.lt, p.len, p.dark, p.width / p.height);
  return (<>
    <ThreeCanvas width={p.width} height={p.height} shadows camera={{fov: FOV, position: [0, 1, 6], near: 0.05, far: 90}} gl={{antialias: false, preserveDrawingBuffer: true}}><Inside {...p} pl={pl} /></ThreeCanvas>
    <Labels {...p} pl={pl} />
  </>);
};
