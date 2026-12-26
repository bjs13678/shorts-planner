// object 장면의 조각을 다루는 공통 계산: 모양 만들기, 여러 개로 늘리기, 묶음 움직임, 크기 재기
import * as THREE from "three";
import {RoundedBoxGeometry} from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {clamp, easeInOut, prog} from "../anim";
import type {Joint, Part} from "../types";

const DEG = Math.PI / 180;
export type P3 = [number, number, number];
const AX: Record<string, THREE.Vector3> = {x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1)};

// repeat를 풀어 낱개로 (전체 400개까지)
export function expandParts(parts: Part[]): Part[] {
  const out: Part[] = [];
  for (const p of parts) {
    const n = clamp(Math.round(p.repeat?.n ?? 1), 1, 200), r = p.repeat;
    for (let i = 0; i < n && out.length < 400; i++) {
      if (!r || n === 1) { out.push({...p, repeat: undefined}); continue; }
      const c = p.pos ?? [0, 0, 0];
      if (r.ring) { // 축 둘레에 고르게 (바퀴살·볼트·기둥)
        const ax = r.axis ?? "y", a = (i / n) * Math.PI * 2, q = new THREE.Quaternion().setFromAxisAngle(AX[ax], a);
        const o = (ax === "x" ? new THREE.Vector3(0, r.ring, 0) : new THREE.Vector3(r.ring, 0, 0)).applyQuaternion(q);
        const e = new THREE.Euler().setFromQuaternion(q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...((p.rot ?? [0, 0, 0]).map((x) => x * DEG) as P3)))));
        out.push({...p, repeat: undefined, pos: [c[0] + o.x, c[1] + o.y, c[2] + o.z], rot: [e.x / DEG, e.y / DEG, e.z / DEG]});
      } else { const s = r.step ?? [1, 0, 0]; out.push({...p, repeat: undefined, pos: [c[0] + s[0] * i, c[1] + s[1] * i, c[2] + s[2] * i]}); }
    }
  }
  return out;
}

// 조각 모양 (바퀴·화면 제외). fine이면 모서리를 살짝 깎아 빛이 맺히게 한다.
// span(모형 전체 크기)을 주면 화면에서 작게 보이는 조각은 면 수를 줄인다: 모형을 1300픽셀로 보고 테두리가 0.3픽셀 안에서만 어긋나게 (그래픽 장치 없는 서버의 굽는 시간)
export function partGeometry(p: Part, fine = false, span = 0): THREE.BufferGeometry {
  const s = p.size ?? [1, 1, 1], px = (r: number) => (span > 0 ? (r / span) * 1300 : 1e6);
  const wide = p.shape === "lathe" ? Math.max(0.01, ...(p.points ?? [[0.5, 0]]).map((q) => q[0])) : p.shape === "torus" ? s[0] + (s[1] ?? 0.1) : s[0];
  const n = fine ? Math.round(Math.min(96, Math.max(20, 5 * Math.sqrt(px(wide))))) : 48;
  const lathe = (pts: Array<[number, number]>) => { const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(Math.max(0, x), y)), n); return g; };
  switch (p.shape) {
    case "sphere": return new THREE.SphereGeometry(s[0], n, n * 0.6);
    case "capsule": return new THREE.CapsuleGeometry(s[0], s[1] ?? 1, fine ? Math.max(8, n >> 2) : 12, n);
    case "cone": return new THREE.ConeGeometry(s[0], s[1] ?? 1, n);
    case "torus": return new THREE.TorusGeometry(s[0], s[1] ?? 0.1, fine ? Math.round(Math.min(32, Math.max(10, 5 * Math.sqrt(px(s[1] ?? 0.1))))) : 20, Math.round(n * 1.4));
    case "cylinder": {
      if (!fine) return new THREE.CylinderGeometry(s[0], s[0], s[1] ?? 1, n);
      const r = s[0], h = (s[1] ?? 1) / 2, b = Math.min(r, h) * 0.08;
      return creased(lathe([[0, -h], [r - b, -h], [r - b * 0.3, -h + b * 0.3], [r, -h + b], [r, h - b], [r - b * 0.3, h - b * 0.3], [r - b, h], [0, h]]));
    }
    case "lathe": {
      const pts = [...(p.points ?? [[0, 0], [0.5, 0], [0.5, 1], [0, 1]])] as Array<[number, number]>;
      if (pts[0][1] > pts[pts.length - 1][1]) pts.reverse(); // 아래에서 위로
      return creased(lathe(pts));
    }
    case "extrude": {
      const pts = p.points ?? [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]], sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
      const d = s[0] ?? 0.3, b = Math.min(d * 0.16, fine ? 0.05 : 0.04);
      const g = new THREE.ExtrudeGeometry(sh, {depth: Math.max(0.001, d - b * 2), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: fine ? 5 : 2, curveSegments: 24});
      g.translate(0, 0, -d / 2 + b); return creased(g);
    }
    case "loft": return creased(loft(p, fine));
    case "tube": {
      const pts = (p.path ?? [[0, 0, 0], [0, 1, 0]]).map((q) => new THREE.Vector3(...q));
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "centripetal"), Math.max(24, pts.length * (px(s[0] ?? 0.05) < 10 ? 8 : 16)), s[0] ?? 0.05, fine ? Math.round(Math.min(20, Math.max(8, 5 * Math.sqrt(px(s[0] ?? 0.05))))) : 12);
    }
    default: {
      const [w, h, d] = [s[0] ?? 1, s[1] ?? 1, s[2] ?? 1], m = Math.min(w, h, d);
      const r = p.shape === "round" ? m * 0.28 : m * (fine ? 0.06 : 0);
      return r > 0 ? new RoundedBoxGeometry(w, h, d, fine ? (px(r) < 6 ? 3 : 6) : 4, r) : new THREE.BoxGeometry(w, h, d);
    }
  }
}
// 단면을 앞뒤로 이어 만든 모양 (자동차 차체·유리칸). 단면마다 아래는 평평하고, 옆은 살짝 배부르고, 위는 둥글게 넘어간다
function loft(p: Part, fine: boolean) {
  const S = p.sections ?? [], [rt0 = 0.05, rb0 = 0.02, crown0 = 0, belly = 0] = p.size ?? [], nb = 3, ns = fine ? 10 : 6, nt = fine ? 8 : 5, nc = fine ? 8 : 5;
  const ring = ([, y0, y1, w0, w1]: number[]) => {
    const h = Math.max(1e-4, y1 - y0), rt = Math.min(rt0, h * 0.6, w1 * 0.9), rb = Math.min(rb0, h * 0.3, w0 * 0.9), up = Math.min(crown0, rt * 0.9), half: Array<[number, number]> = [[0, y0]];
    for (let k = 0; k <= nb; k++) { const a = (k / nb) * (Math.PI / 2); half.push([w0 - rb + rb * Math.sin(a), y0 + rb - rb * Math.cos(a)]); }
    for (let k = 1; k < ns; k++) { const t = k / ns; half.push([w0 + (w1 - w0) * t + belly * Math.sin(Math.PI * t), y0 + rb + (h - rt - rb) * t]); }
    for (let k = 0; k <= nt; k++) { const a = (k / nt) * (Math.PI / 2); half.push([w1 - rt + rt * Math.cos(a), y1 - rt + (rt - up) * Math.sin(a)]); }
    for (let k = nc - 1; k >= 0; k--) { const t = k / nc; half.push([(w1 - rt) * t, y1 - up * t * t]); }
    return [...half, ...half.slice(1, -1).reverse().map(([z, y]) => [-z, y] as [number, number])];
  };
  const rs = S.map(ring), M = rs[0]?.length ?? 0, v: number[] = [], put = (i: number, j: number) => v.push(S[i][0], rs[i][j % M][1], rs[i][j % M][0]);
  for (let i = 0; i + 1 < S.length; i++) for (let j = 0; j < M; j++) { put(i, j); put(i + 1, j); put(i + 1, j + 1); put(i, j); put(i + 1, j + 1); put(i, j + 1); }
  for (const [i, turn] of [[0, 0], [S.length - 1, 1]]) for (let j = 0; j < M; j++) { v.push(S[i][0], (S[i][1] + S[i][2]) / 2, 0); put(i, j + turn); put(i, j + 1 - turn); }
  return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
}
// 완만한 곳은 매끈하게, 꺾인 곳은 또렷하게 (꺾임 35도 기준)
function creased(g: THREE.BufferGeometry) {
  const q = g.index ? g.toNonIndexed() : g, pos = q.attributes.position, N = pos.count, key = (i: number) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  const face: THREE.Vector3[] = [], at = new Map<string, number[]>(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < N; i += 3) { a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2); face.push(b.sub(a).cross(c.sub(a)).clone()); }
  for (let i = 0; i < N; i++) { const k = key(i), l = at.get(k); if (l) l.push(i); else at.set(k, [i]); }
  const unit = face.map((f) => f.clone().normalize()), out = new Float32Array(N * 3), v = new THREE.Vector3(), lim = Math.cos(35 * DEG);
  for (let i = 0; i < N; i++) { const f = Math.floor(i / 3); v.set(0, 0, 0); for (const j of at.get(key(i))!) { const h = Math.floor(j / 3); if (unit[h].dot(unit[f]) > lim) v.add(face[h]); } if (v.lengthSq() < 1e-16) v.copy(unit[f]); v.normalize(); out.set([v.x, v.y, v.z], i * 3); }
  q.setAttribute("normal", new THREE.BufferAttribute(out, 3)); return q;
}

export const partMatrix = (p: Part) => new THREE.Matrix4().compose(new THREE.Vector3(...(p.pos ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...((p.rot ?? [0, 0, 0]).map((r) => r * DEG) as P3))), new THREE.Vector3(1, 1, 1));

// 조각의 실제 범위
export function partBox(p: Part): THREE.Box3 {
  const s = p.size ?? [1, 1, 1], box = new THREE.Box3();
  if (p.shape === "wheel") box.set(new THREE.Vector3(-s[0], -s[0], -(s[1] ?? 0.3) / 2), new THREE.Vector3(s[0], s[0], (s[1] ?? 0.3) / 2));
  else if (p.shape === "screen") box.set(new THREE.Vector3(-(s[0] ?? 1) / 2, -(s[1] ?? 1) / 2, -0.01), new THREE.Vector3((s[0] ?? 1) / 2, (s[1] ?? 1) / 2, 0.01));
  else { const g = partGeometry(p); g.computeBoundingBox(); box.copy(g.boundingBox!); g.dispose(); }
  return box.applyMatrix4(partMatrix(p));
}
export function boxOf(parts: Part[]) { const b = new THREE.Box3(); parts.forEach((p) => b.union(partBox(p))); if (b.isEmpty()) b.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5)); return b; }

// 묶음(group)이 장면 시각 lt에 얼마나 움직였는지 (모형 좌표의 행렬)
export function jointMatrix(group: string | undefined, joints: Joint[] | undefined, center: THREE.Vector3, lt: number): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  if (!group) return m;
  for (const j of joints ?? []) {
    if (j.group !== group) continue;
    const k = easeInOut(prog(lt, j.at ?? 1, Math.max(0.1, j.secs ?? 1.2))), pv = j.pivot ? new THREE.Vector3(...j.pivot) : center;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...((j.turn ?? [0, 0, 0]).map((r) => r * DEG * k) as P3)));
    if (j.spin) q.premultiply(new THREE.Quaternion().setFromAxisAngle(AX[j.axis ?? "y"], (j.spin / 60) * Math.PI * 2 * Math.max(0, lt - (j.at ?? 0))));
    const s = j.shift ?? [0, 0, 0];
    m.premultiply(new THREE.Matrix4().makeTranslation(-pv.x, -pv.y, -pv.z)).premultiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).premultiply(new THREE.Matrix4().makeTranslation(pv.x + s[0] * k, pv.y + s[1] * k, pv.z + s[2] * k));
  }
  return m;
}
export const groupCenters = (parts: Part[]) => { const by = new Map<string, THREE.Box3>(); for (const p of parts) if (p.group) by.set(p.group, (by.get(p.group) ?? new THREE.Box3()).union(partBox(p))); return new Map([...by].map(([k, b]) => [k, b.getCenter(new THREE.Vector3())])); };
