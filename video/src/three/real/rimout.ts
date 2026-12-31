// 농구공이 림을 맞고 튕겨 나오는 움직임. 손으로 그린 길이 아니라 공·림·백보드의 실제 크기 비율로 부딪힘을 계산한다 (림 반지름 0.96 = 22.9cm, 느린 화면).
export type P3 = [number, number, number];
export const RIM = {R: 0.96, tube: 0.055, ball: 0.49, board: -1.62, g: 8.6};
export type Hit = {t: number; on: "rim" | "board"; p: P3; v: number};
export type Path = {dt: number; pos: P3[]; rot: [number, number, number, number][]; hits: Hit[]};
export type Shot = {p: P3; v: P3; w: P3};

const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (a: P3): P3 => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };

export function fly({p, v, w}: Shot, secs: number, dt = 1 / 1200, bounce = 0.62, grip = 0.35): Path {
  const {R, tube, ball: r, board, g} = RIM, I = 2 / 3; // 속이 빈 공의 회전 관성
  const out: Path = {dt, pos: [], rot: [], hits: []};
  let q: [number, number, number, number] = [0, 0, 0, 1];
  let quiet = -1;
  for (let i = 0; i * dt <= secs; i++) {
    out.pos.push([...p]); out.rot.push([...q]);
    v = add(v, [0, -g, 0], dt); p = add(p, v, dt);
    const h = Math.hypot(...w) * dt; // 회전 쌓기
    if (h > 1e-9) { const a = unit(w), s = Math.sin(h / 2), c = Math.cos(h / 2), [x, y, z] = [a[0] * s, a[1] * s, a[2] * s], [qx, qy, qz, qw] = q; q = [c * qx + x * qw + y * qz - z * qy, c * qy - x * qz + y * qw + z * qx, c * qz + x * qy - y * qx + z * qw, c * qw - x * qx - y * qy - z * qz]; }
    const rho = Math.hypot(p[0], p[2]) || 1e-6, near: P3 = [(p[0] / rho) * R, 0, (p[2] / rho) * R]; // 림에서 공에 가장 가까운 자리
    const walls: {n: P3; d: number; on: Hit["on"]; at: P3}[] = [{n: unit(add(p, near, -1)), d: Math.hypot(...add(p, near, -1)) - r - tube, on: "rim", at: near}];
    if (Math.abs(p[0]) < 3.75 && p[1] > -0.85 && p[1] < 3.55) walls.push({n: [0, 0, 1], d: p[2] - board - r, on: "board", at: [p[0], p[1], board]});
    for (const {n, d, on, at} of walls) {
      if (d >= 0) continue;
      p = add(p, n, -d);
      const vn = dot(v, n);
      if (vn >= 0) continue;
      const slip = add(add(v, n, -vn), cross(w, n), -r), sp = Math.hypot(...slip); // 닿은 자리의 미끄러짐 → 회전이 바뀐다
      const j = sp < 1e-6 ? 0 : Math.min(grip * (1 + bounce) * -vn, sp / (1 + 1 / I)), f = unit(slip);
      v = add(add(v, n, -(1 + bounce) * vn), f, -j);
      w = add(w, cross(n, f), j / (I * r));
      if (-vn > 0.25 && i * dt - quiet > 0.05) { out.hits.push({t: i * dt, on, p: at, v: -vn}); quiet = i * dt; }
    }
  }
  return out;
}

// 고른 슛: 뒤쪽 림을 맞고 떠올랐다가(0.58초) 앞쪽 림을 치고(1.22초) 그물 바깥으로 떨어진다
export const MISS: Shot = {p: [0.05, 0.2 - (-4.5 + RIM.g * 0.62) * 0.62 + 0.5 * RIM.g * 0.62 ** 2, -0.7 + 4.5 * 0.62], v: [0, -4.5 + RIM.g * 0.62, -4.5], w: [-5, 0, 0]};
export const at = (f: Path, t: number) => { const i = Math.max(0, Math.min(f.pos.length - 1, Math.round(t / f.dt))); return {p: f.pos[i], q: f.rot[i]}; };

// 부딪힐 때마다 림이 아래로 살짝 눌렸다 떨린다 (백보드 쪽을 축으로 기운 각도, 초당 240번)
const STEP = 1 / 240;
export function flex(f: Path, secs: number) {
  const out: number[] = []; let a = 0, s = 0, k = 0;
  for (let i = 0; i * STEP <= secs; i++) {
    while (k < f.hits.length && f.hits[k].t <= i * STEP) { s += f.hits[k].v * (0.05 + 0.16 * (f.hits[k].p[2] + RIM.R)); k++; }
    s += (-620 * a - 5.5 * s) * STEP; a += s * STEP; out.push(a);
  }
  return out;
}

// 그물: 림이 떨리면 따라 흔들리고, 공이 스치면 밀린다. 마디마다 제자리로 돌아가려는 힘 + 이웃 마디와 잡아당기는 힘
export function shakeNet(f: Path, tilt: number[], rest: P3[], ties: [number, number][], pinned: number, fps: number, secs: number) {
  const u = rest.map(() => [0, 0, 0] as P3), v = rest.map(() => [0, 0, 0] as P3), frames: P3[][] = [], every = Math.round(1 / fps / STEP);
  for (let i = 0; i * STEP <= secs; i++) {
    const a = tilt[Math.min(i, tilt.length - 1)], ball = at(f, i * STEP).p;
    for (let n = 0; n < pinned; n++) u[n] = [0, -(rest[n][2] + 1.28) * a, 0];
    if (i % every === 0) frames.push(rest.map((r, n) => add(r, u[n])));
    const F = u.map((q) => [-46 * q[0], -90 * q[1], -46 * q[2]] as P3);
    for (const [m, n] of ties) for (let c = 0; c < 3; c++) { const d = 900 * (u[m][c] - u[n][c]); F[m][c] -= d; F[n][c] += d; }
    for (let n = pinned; n < u.length; n++) {
      for (let c = 0; c < 3; c++) { v[n][c] = (v[n][c] + F[n][c] * STEP) * (1 - 1.5 * STEP); u[n][c] += v[n][c] * STEP; }
      const w = add(add(rest[n], u[n]), ball, -1), d = Math.hypot(...w), need = RIM.ball + 0.03;
      if (d < need) { const push = unit(w); u[n] = add(u[n], push, need - d); const vn = dot(v[n], push); if (vn < 0) v[n] = add(v[n], push, -vn); }
    }
  }
  return frames;
}
