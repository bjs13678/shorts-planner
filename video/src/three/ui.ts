// 휴대폰 화면과 종이(용지·영수증·통지서)에 그릴 내용. 실제 앱이나 서식을 흉내 내지 않은 일반 모양이고, 글과 숫자는 기획안 값만 쓴다.
// 기본 모형(ObjectStage)과 실사풍 모형(real/RealObject)이 같은 그림을 쓴다.
import * as THREE from "three";
import {FONT} from "../fonts";
import type {Part, ScreenUi} from "../types";

type G = CanvasRenderingContext2D;
const GOOD = /^(완료|가능|확인|승인|통과|입금|정상|OK)/, BAD = /^(불가|실패|거절|차단|오류|정지|중단)/;

// max 너비에 들어갈 때까지 글자를 줄인다
function fit(g: G, t: string, weight: number, size: number, max: number) {
  let z = size;
  for (; z > 12; z -= 2) { g.font = `${weight} ${z}px ${FONT}`; if (g.measureText(t).width <= max) break; }
  return z;
}
const pill = (g: G, x: number, y: number, w: number, h: number, r: number, c: string | CanvasGradient) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
// 두 줄까지: \n이 있으면 거기서, 없으면 넘칠 때 띄어쓰기에서 나눈다
function lines(g: G, t: string, weight: number, size: number, max: number) {
  if (t.includes("\n")) return t.split("\n").slice(0, 3);
  g.font = `${weight} ${size}px ${FONT}`;
  const w = t.split(" ");
  if (g.measureText(t).width <= max || w.length < 2) return [t];
  let best = 1, gap = 1e9;
  for (let i = 1; i < w.length; i++) { const d = Math.abs(g.measureText(w.slice(0, i).join(" ")).width - g.measureText(w.slice(i).join(" ")).width); if (d < gap) { gap = d; best = i; } }
  return [w.slice(0, best).join(" "), w.slice(best).join(" ")];
}
const pairs = (ui: ScreenUi) => (ui.rows ?? []).slice(0, 6).map((r) => (Array.isArray(r) ? [String(r[0] ?? ""), String(r[1] ?? "")] : [String(r), ""]));
const dim = (c: string, k: number) => `#${new THREE.Color(c).multiplyScalar(k).getHexString()}`;

function phone(g: G, W: number, H: number, ui: ScreenUi) {
  const u = W / 100, dark = !!ui.dark, main = ui.color ?? "#2F6BFF", ink = dark ? "#F4F6FB" : "#14161F", sub = dark ? "#98A1B8" : "#6D7488", card = dark ? "#1A2136" : "#FFFFFF";
  const rows = pairs(ui), title = ui.title ?? "", bare = !rows.length && !ui.button;
  g.fillStyle = dark ? "#0B1020" : "#EEF1F7"; g.fillRect(0, 0, W, H);
  if (bare) { const k = g.createLinearGradient(0, 0, W * 0.4, H); k.addColorStop(0, main); k.addColorStop(1, dim(main, 0.42)); g.fillStyle = k; g.fillRect(0, 0, W, H); }
  // 맨 위: 시각, 카메라 구멍, 배터리
  const top = bare ? "#FFFFFF" : ink;
  g.textBaseline = "middle"; g.textAlign = "left"; g.fillStyle = top; g.font = `700 ${5.4 * u}px ${FONT}`; g.fillText(ui.time ?? "6:00", 11 * u, 7.4 * u);
  pill(g, 45.6 * u, 4.6 * u, 8.8 * u * 0.62, 8.8 * u * 0.62, 4 * u, "#05060A");
  g.globalAlpha = 0.9; pill(g, 78.5 * u, 5.4 * u, 9.6 * u, 4.6 * u, 1.3 * u, top); g.globalAlpha = 1;
  let y = 17 * u;
  if (ui.app) {
    pill(g, 7 * u, y, 10.5 * u, 10.5 * u, 3 * u, bare ? "rgba(255,255,255,.22)" : main);
    g.fillStyle = "#FFFFFF"; g.textAlign = "center"; g.font = `900 ${6 * u}px ${FONT}`; g.fillText([...ui.app][0] ?? "", 12.25 * u, y + 5.5 * u);
    g.fillStyle = top; g.textAlign = "left"; fit(g, ui.app, 800, 7 * u, 70 * u); g.fillText(ui.app, 21 * u, y + 5.5 * u);
    y += 15.5 * u;
  }
  const tall = rows.length <= 3, rh = (tall ? 23 : 15.5) * u, end = ui.button ? H - 27 * u : H - 9 * u, list = rows.length * rh + (rows.length ? 5 * u : 0);   // 세 줄까지는 이름 밑에 값을 크게
  // 큰 글자 칸: 남는 자리를 채운다. 두 줄로 나누면 훨씬 커지는 말은 두 줄로
  const hw = 88 * u, room = end - y - list - 4 * u, hh = bare ? end - y : Math.max(34 * u, Math.min(88 * u, room)), small = ui.sub ? 11 * u : 0;
  if (title) {
    if (!bare) { const k = g.createLinearGradient(6 * u, y, 94 * u, y + hh); k.addColorStop(0, main); k.addColorStop(1, dim(main, 0.5)); pill(g, 6 * u, y, hw, hh, 6 * u, k); }
    const one = [title.replace(/\n/g, " ")], two = lines(g, title, 900, 40 * u, hw * 0.5), size = (ls: string[], top: number) => Math.min((hh - small - 6 * u) / ls.length / 1.16, ...ls.map((l) => fit(g, l, 900, top * u, hw - 11 * u)));
    const z1 = size(one, 22), z2 = size(two, bare ? 34 : 28), ls = two.length > 1 && z2 > z1 * 1.2 ? two : one, z = ls === two ? z2 : z1;
    let ty = y + (hh - ls.length * z * 1.16 - small) / 2 + z * 0.58;
    g.fillStyle = "#FFFFFF"; g.textAlign = "center"; g.font = `900 ${z}px ${FONT}`;
    for (const l of ls) { g.fillText(l, 50 * u, ty); ty += z * 1.16; }
    if (ui.sub) { g.globalAlpha = 0.9; fit(g, ui.sub, 700, 8 * u, hw - 10 * u); g.fillText(ui.sub, 50 * u, ty - z * 0.58 + 6 * u); g.globalAlpha = 1; }
    y += hh + 4 * u;
  }
  if (rows.length) {
    pill(g, 6 * u, y, hw, rows.length * rh + 1 * u, 5 * u, card);
    rows.forEach(([a, b], i) => {
      const cy = y + rh * (i + 0.5) + 0.5 * u, tone = GOOD.test(b) ? "#12A150" : BAD.test(b) ? "#E5383B" : ink;
      if (i) { g.fillStyle = dark ? "rgba(255,255,255,.09)" : "#E7EAF1"; g.fillRect(11 * u, y + rh * i + 0.5 * u, 78 * u, 0.4 * u); }
      g.textAlign = "left";
      if (tall && b) {
        g.fillStyle = sub; fit(g, a, 700, 6.6 * u, 78 * u); g.fillText(a, 11 * u, cy - 5.4 * u);
        g.fillStyle = tone; fit(g, b, 900, 11 * u, 78 * u); g.fillText(b, 11 * u, cy + 4.4 * u);
        return;
      }
      if (b) { g.textAlign = "right"; fit(g, b, 800, 7.4 * u, 46 * u); g.fillStyle = tone; g.fillText(b, 89 * u, cy); }
      const bw = b ? g.measureText(b).width : 0; g.textAlign = "left"; g.fillStyle = b ? sub : ink; fit(g, a, b ? 700 : 800, (b ? 6.4 : 8.6) * u, 76 * u - bw); g.fillText(a, 11 * u, cy);
    });
  }
  if (ui.button) { pill(g, 6 * u, H - 24.5 * u, hw, 15.5 * u, 5 * u, main); g.fillStyle = "#FFFFFF"; g.textAlign = "center"; fit(g, ui.button, 800, 8.4 * u, hw - 10 * u); g.fillText(ui.button, 50 * u, H - 16.6 * u); }
  g.globalAlpha = 0.55; pill(g, 34 * u, H - 4.4 * u, 32 * u, 1.3 * u, 1 * u, bare ? "#FFFFFF" : ink); g.globalAlpha = 1;
}

function paper(g: G, W: number, H: number, ui: ScreenUi, bg: string) {
  const u = W / 100, main = ui.color ?? "#C62F35", ink = "#1D2026", rows = pairs(ui);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(90,80,60,${0.03 + rnd() * 0.05})`; g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 5, 1); }   // 종이 결
  // 접었던 자국: 가운데에 옅은 음영
  const f = g.createLinearGradient(0, H * 0.47, 0, H * 0.53); f.addColorStop(0, "rgba(0,0,0,0)"); f.addColorStop(0.48, "rgba(0,0,0,.07)"); f.addColorStop(0.52, "rgba(255,255,255,.35)"); f.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = f; g.fillRect(0, H * 0.47, W, H * 0.06);
  pill(g, 0, 0, W, 3.4 * u, 0, main);
  g.textBaseline = "middle"; g.textAlign = "center";
  let y = 14.5 * u;
  if (ui.title) { g.fillStyle = main; fit(g, ui.title, 900, 13 * u, 86 * u); g.fillText(ui.title, 50 * u, y); y += 9.5 * u; }
  if (ui.sub) { g.fillStyle = "#565B66"; fit(g, ui.sub, 700, 5.6 * u, 86 * u); g.fillText(ui.sub, 50 * u, y); y += 6 * u; }
  g.strokeStyle = "rgba(40,44,54,.55)"; g.lineWidth = 0.5 * u; g.setLineDash([1.8 * u, 1.4 * u]); g.beginPath(); g.moveTo(7 * u, y); g.lineTo(93 * u, y); g.stroke(); g.setLineDash([]); y += 3 * u;
  const foot = ui.code ? H - 25 * u : H - 8 * u;
  if (rows.length) {
    const rh = Math.min(17 * u, (foot - y) / rows.length);
    rows.forEach(([a, b], i) => {
      const cy = y + rh * (i + 0.5);
      if (b) { g.textAlign = "right"; g.fillStyle = ink; fit(g, b, 800, 8.4 * u, 62 * u); g.fillText(b, 92 * u, cy); }
      const bw = b ? g.measureText(b).width : 0; g.textAlign = "left"; g.fillStyle = b ? "#565B66" : ink; fit(g, a, 700, 6.6 * u, 82 * u - bw); g.fillText(a, 8 * u, cy);
      if (i) { g.fillStyle = "rgba(40,44,54,.13)"; g.fillRect(8 * u, y + rh * i, 84 * u, 0.35 * u); }
    });
  } else for (let k = 0; y + 3 * u < foot; k++, y += 6.4 * u) pill(g, 8 * u, y, (k % 4 === 3 ? 46 : 78 + 6 * rnd()) * u, 1.9 * u, 0.9 * u, "rgba(60,66,80,.26)");   // 글 대신 회색 줄
  if (ui.code) { let x = 12 * u; g.fillStyle = ink; while (x < 88 * u) { const w = (0.5 + Math.floor(rnd() * 3) * 0.5) * u; g.fillRect(x, H - 20 * u, w, 12 * u); x += w + (0.5 + rnd() * 1.1) * u; } }
  if (ui.stamp) {
    g.save(); g.translate(70 * u, foot - 15 * u); g.rotate(-0.24); g.globalAlpha = 0.86; g.strokeStyle = "#D3262C"; g.fillStyle = "#D3262C"; g.lineWidth = 1.5 * u;
    g.beginPath(); g.arc(0, 0, 14.5 * u, 0, 7); g.stroke(); g.lineWidth = 0.5 * u; g.beginPath(); g.arc(0, 0, 12.4 * u, 0, 7); g.stroke();
    g.textAlign = "center"; fit(g, ui.stamp, 900, 9 * u, 22 * u); g.fillText(ui.stamp, 0, 0.4 * u); g.restore();
  }
}

// 화면 조각 하나의 그림 (한 번 그려 두고 쓴다)
export function uiCanvas(p: Part): HTMLCanvasElement {
  const w = p.size[0] ?? 1, h = p.size[1] ?? 0.6, c = document.createElement("canvas"), ui = p.ui ?? {};
  c.width = 1024; c.height = Math.max(64, Math.round((1024 * h) / w));
  const g = c.getContext("2d", {willReadFrequently: true})!;
  if (ui.paper) paper(g, c.width, c.height, ui, p.color ?? "#F7F4EC"); else phone(g, c.width, c.height, ui);
  return c;
}

// 화면 판: round가 있으면 모서리를 둥글린다
export function plate(w: number, h: number, r = 0): THREE.BufferGeometry {
  if (!(r > 0)) return new THREE.PlaneGeometry(w, h);
  const q = Math.min(r, w / 2, h / 2), s = new THREE.Shape(), x = w / 2 - q, y = h / 2 - q;
  s.absarc(x, y, q, 0, Math.PI / 2, false); s.absarc(-x, y, q, Math.PI / 2, Math.PI, false); s.absarc(-x, -y, q, Math.PI, Math.PI * 1.5, false); s.absarc(x, -y, q, Math.PI * 1.5, Math.PI * 2, false);
  const g = new THREE.ShapeGeometry(s, 16), a = g.attributes.position, uv = new Float32Array(a.count * 2);
  for (let i = 0; i < a.count; i++) { uv[i * 2] = a.getX(i) / w + 0.5; uv[i * 2 + 1] = a.getY(i) / h + 0.5; }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}
