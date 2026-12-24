// 실사풍 재질의 무늬를 코드로 만든다: 가죽 결, 금속 잔흠집, 대리석, 회로 등. 사진이나 외부 자료를 쓰지 않는다.
import * as THREE from "three";

const hash = (x: number, y: number, z: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 ^ 0x5bd1e995)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
export function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let u = x - xi, v = y - yi, w = z - zi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), l(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v),
    l(l(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), l(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v),
    w,
  );
}
export const fbm = (x: number, y: number, z: number, oct = 5) => {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) { s += a * noise3(x, y, z); x = x * 2.03 + 17; y = y * 2.03 + 31; z = z * 2.03 + 7; a *= 0.5; }
  return s;
};
export const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const half = THREE.DataUtils.toHalfFloat;
function finish(t: THREE.DataTexture, repeat: boolean) {
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
// 높낮이 → 빛을 휘게 하는 무늬(노멀맵). 0번 줄이 아래쪽(v=0)
export function normalMap(h: Float32Array, w: number, hh: number, k: number, wrap = false) {
  const d = new Uint16Array(w * hh * 4);
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const xl = wrap ? (x + w - 1) % w : Math.max(0, x - 1), xr = wrap ? (x + 1) % w : Math.min(w - 1, x + 1);
    const yd = wrap ? (y + hh - 1) % hh : Math.max(0, y - 1), yu = wrap ? (y + 1) % hh : Math.min(hh - 1, y + 1);
    const dx = (h[y * w + xl] - h[y * w + xr]) * k, dy = (h[yd * w + x] - h[yu * w + x]) * k;
    const l = 1 / Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    d[i] = half(dx * l * 0.5 + 0.5); d[i + 1] = half(dy * l * 0.5 + 0.5); d[i + 2] = half(l * 0.5 + 0.5); d[i + 3] = half(1);
  }
  return finish(new THREE.DataTexture(d, w, hh, THREE.RGBAFormat, THREE.HalfFloatType), wrap);
}
// 채널 하나짜리 값(거칠기·높이)을 모든 칸에 넣은 무늬
export function grayMap(f: Float32Array, w: number, h: number, wrap = false) {
  const d = new Uint16Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { const v = half(f[i]); d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = half(1); }
  return finish(new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.HalfFloatType), wrap);
}
export function colorMap(rgb: Uint8ClampedArray | Uint8Array, w: number, h: number, wrap = false) {
  const t = new THREE.DataTexture(rgb as Uint8Array, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace;
  return finish(t, wrap);
}
// 캔버스 그림의 밝기 → 0~1 값 (아래 줄이 0번)
export function heightOf(c: HTMLCanvasElement) {
  const {width: w, height: h} = c;
  const p = c.getContext("2d")!.getImageData(0, 0, w, h).data;
  const o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[(h - 1 - y) * w + x] = p[(y * w + x) * 4] / 255;
  return o;
}
export function blurField(f: Float32Array, w: number, h: number, r: number, times = 2) {
  let a = f, b = new Float32Array(f.length);
  for (let n = 0; n < times; n++) {
    for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += a[y * w + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { b[y * w + x] = s / (2 * r + 1); s += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)]; } }
    const c = new Float32Array(f.length);
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += b[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { c[y * w + x] = s / (2 * r + 1); s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]; } }
    a = c;
  }
  return a;
}
export function canvas(w: number, h: number) { const c = document.createElement("canvas"); c.width = w; c.height = h; return {c, g: c.getContext("2d", {willReadFrequently: true})!}; }
export function canvasMap(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
