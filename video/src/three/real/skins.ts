// 실사풍 재질: 조각마다 무늬 이미지를 펴 붙이지 않고, 물체 좌표에서 무늬·거칠기·울퉁불퉁함을 바로 계산한다 (어떤 모양에도 이음매 없이 붙음)
import * as THREE from "three";
import type {Part} from "../../types";

type Skin = {metal: number; rough: number; coat?: number; coatRough?: number; kind: number; bump: number; scale: number; vary: number; tone?: number; sheen?: number; color?: string};
// kind: 0 매끈(오렌지 껍질처럼 아주 약한 굴곡) 1 쓴 자국 있는 금속 2 결 있는 금속 3 나무 4 콘크리트 5 짠 천·탄소섬유 6 가죽·고무
const SKINS: Record<string, Skin> = {
  gloss: {metal: 0.12, rough: 0.34, coat: 1, coatRough: 0.04, kind: 0, bump: 0.006, scale: 26, vary: 0.08},
  plastic: {metal: 0, rough: 0.42, coat: 0.15, coatRough: 0.3, kind: 0, bump: 0.012, scale: 60, vary: 0.12},
  matte: {metal: 0, rough: 0.72, kind: 0, bump: 0.02, scale: 70, vary: 0.12},
  metal: {metal: 1, rough: 0.28, kind: 1, bump: 0.05, scale: 5, vary: 0.22},
  steel: {metal: 1, rough: 0.3, kind: 1, bump: 0.05, scale: 5, vary: 0.26, color: "#C9CED6"},
  chrome: {metal: 1, rough: 0.05, kind: 1, bump: 0, scale: 4, vary: 0.05, color: "#E4E8EE"},
  brushed: {metal: 1, rough: 0.34, kind: 2, bump: 0.18, scale: 3, vary: 0.2, color: "#BFC5CE"},
  gold: {metal: 1, rough: 0.2, kind: 1, bump: 0.08, scale: 5, vary: 0.18, color: "#E8B04A"},
  copper: {metal: 1, rough: 0.26, kind: 1, bump: 0.1, scale: 5, vary: 0.22, color: "#C87B4E"},
  rubber: {metal: 0, rough: 0.86, kind: 6, bump: 0.12, scale: 46, vary: 0.1, color: "#1A1B1F"},
  leather: {metal: 0, rough: 0.52, kind: 6, bump: 0.4, scale: 30, vary: 0.2, sheen: 0.3},
  wood: {metal: 0, rough: 0.5, coat: 0.35, coatRough: 0.25, kind: 3, bump: 0.25, scale: 2.4, vary: 0.15, tone: 0.5, color: "#A8713F"},
  concrete: {metal: 0, rough: 0.9, kind: 4, bump: 0.7, scale: 5, vary: 0.1, tone: 0.26, color: "#A3A39E"},
  fabric: {metal: 0, rough: 0.95, kind: 5, bump: 0.7, scale: 34, vary: 0.05, tone: 0.25, sheen: 1},
  carbon: {metal: 0.3, rough: 0.4, coat: 1, coatRough: 0.06, kind: 5, bump: 0.15, scale: 16, vary: 0.05, tone: 0.6, color: "#1D2026"},
};
const NOISE = `varying vec3 vP; varying vec3 vO; uniform float uK, uB, uS, uV, uT; uniform vec4 uCut; uniform vec3 uEdge; varying vec3 vW;
float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fb(vec3 p){ return vn(p) * 0.5 + vn(p * 2.03 + 7.1) * 0.27 + vn(p * 4.1 + 3.7) * 0.15 + vn(p * 8.3 + 1.9) * 0.08; }
vec2 face2(){ vec3 a = abs(normalize(vO)); return a.z > a.x && a.z > a.y ? vP.xy : a.x > a.y ? vP.zy : vP.xz; }
vec2 skin(){ // x 높이, y 무늬(0~1)
  if (uK < 0.5) return vec2(vn(vP * uS), 0.5);
  if (uK < 1.5) return vec2(fb(vP * uS * 6.0) * 0.4, fb(vP * uS));
  if (uK < 2.5) { float g = vn(vec3(vP.x * uS, vP.y * uS * 70.0, vP.z * uS * 70.0)) * 0.6 + vn(vec3(vP.x * uS * 3.0, vP.y * uS * 160.0, vP.z * uS * 160.0)) * 0.4; return vec2(g * 0.5, g); }
  if (uK < 3.5) { vec3 q = vec3(vP.x * 0.35, vP.y * 1.6, vP.z * 1.6) * uS; float r = fract(length(q.yz + fb(q * 1.3) * 1.1) * 3.2); float g = smoothstep(0.0, 0.75, r) * (1.0 - smoothstep(0.86, 1.0, r)); float fi = vn(vec3(vP.x * uS * 3.0, vP.y * uS * 60.0, vP.z * uS * 60.0)); return vec2(g * 0.3 + fi * 0.4, g * 0.65 + fi * 0.35); }
  if (uK < 4.5) { float n = fb(vP * uS); float pit = smoothstep(0.72, 0.8, vn(vP * uS * 9.0)); return vec2(n * 0.6 + vn(vP * uS * 22.0) * 0.25 - pit * 0.7, n); }
  if (uK < 5.5) { vec2 q = face2() * uS; vec2 c = floor(q); float odd = mod(c.x + c.y, 2.0); vec2 f = fract(q); float g = odd > 0.5 ? sin(f.x * 3.14159) : sin(f.y * 3.14159); return vec2(g, odd * 0.55 + g * 0.45); }
  float n = vn(vP * uS) , m = vn(vP * uS * 2.1 + 4.0); return vec2(1.0 - abs(n - 0.5) * 2.0 * 0.7 - abs(m - 0.5) * 0.6, fb(vP * uS * 0.15)); }
`;
export type SkinUniforms = {uCut: {value: THREE.Vector4}; uEdge: {value: THREE.Color}};
export const noCut = () => new THREE.Vector4(0, 0, 0, 1e6);

// scale: 모형이 화면에서 몇 배로 커졌는지 (무늬 크기를 물건 크기와 상관없이 맞춘다)
export function skinOf(p: Part, scale: number, cut: SkinUniforms | null): THREE.Material {
  const f = p.finish ?? "gloss", col = p.color;
  if (f === "glow") return new THREE.MeshBasicMaterial({color: new THREE.Color(col ?? "#FFFFFF").multiplyScalar(3.2), toneMapped: false});
  if (f === "glass") return new THREE.MeshPhysicalMaterial({color: col ?? "#BFD8E8", metalness: 0, roughness: 0.03, transparent: true, opacity: 0.26, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.8, side: THREE.DoubleSide, depthWrite: false, specularIntensity: 1});
  const s = SKINS[f] ?? SKINS.gloss;
  const m = new THREE.MeshPhysicalMaterial({color: col ?? s.color ?? "#FFFFFF", metalness: s.metal, roughness: s.rough, clearcoat: s.coat ?? 0, clearcoatRoughness: s.coatRough ?? 0.1, sheen: s.sheen ?? 0, sheenRoughness: 0.6, side: cut ? THREE.DoubleSide : THREE.FrontSide});
  const u = {uK: {value: s.kind}, uB: {value: s.bump}, uS: {value: s.scale}, uV: {value: s.vary}, uT: {value: s.tone ?? 0}, uZ: {value: scale}, uCut: cut?.uCut ?? {value: noCut()}, uEdge: cut?.uEdge ?? {value: new THREE.Color("#000")}};
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = "varying vec3 vP; varying vec3 vO; varying vec3 vW; uniform float uZ;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n vP = position * uZ; vO = normal; vW = (modelMatrix * vec4(position, 1.0)).xyz;");
    sh.fragmentShader = NOISE + sh.fragmentShader
      .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n vec2 sk = skin(); float cutD = dot(vW, uCut.xyz) + uCut.w; if (cutD < 0.0) discard;")
      .replace("#include <color_fragment>", "#include <color_fragment>\n diffuseColor.rgb *= 1.0 + (sk.y - 0.5) * uT * 1.6; if (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.33, 0.36), 0.65);")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor + (fb(vP * 3.1 + 2.0) - 0.45) * uV * 1.5, 0.03, 1.0);")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); float hx = dFdx(sk.x), hy = dFdy(sk.x); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float dt = dot(sx, r1); float amp = uB * 0.02; vec3 gd = sign(dt) * (hx * r1 + hy * r2) * amp; normal = normalize(abs(dt) * normal - gd); }`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += uEdge * (1.0 - smoothstep(0.004, 0.016, cutD)) * step(-0.5, -step(1e5, uCut.w));");
  };
  m.customProgramCacheKey = () => "skin";
  return m;
}
// 잘린 부분은 그림자에서도 빠지게
export function cutDepth(cut: SkinUniforms) {
  const m = new THREE.MeshDepthMaterial({depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide});
  m.onBeforeCompile = (sh) => { sh.uniforms.uCut = cut.uCut; sh.vertexShader = "varying vec3 vW;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n vW = (modelMatrix * vec4(position, 1.0)).xyz;"); sh.fragmentShader = "varying vec3 vW; uniform vec4 uCut;\n" + sh.fragmentShader.replace("void main() {", "void main() { if (dot(vW, uCut.xyz) + uCut.w < 0.0) discard;"); };
  m.customProgramCacheKey = () => "cutdepth";
  return m;
}
