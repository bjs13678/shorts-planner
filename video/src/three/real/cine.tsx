// 실사풍 장면용 카메라: 한 화면을 여러 번 나눠 찍어 더한다 (부드러운 그림자·초점 흐림·매끈한 가장자리), 그다음 빛 번짐·필름 색감.
import {useFrame, useThree} from "@react-three/fiber";
import {useMemo} from "react";
import * as THREE from "three";
import {FullScreenQuad} from "three/examples/jsm/postprocessing/Pass.js";

const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const quad = (frag: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new FullScreenQuad(new THREE.ShaderMaterial({vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, ...extra}));

// 원판 위에 고르게 퍼진 점 (i번째, 전체 n개)
const disc = (i: number, n: number, turn = 0): [number, number] => {
  const r = Math.sqrt((i + 0.5) / n);
  const a = i * 2.399963 + turn;
  return [r * Math.cos(a), r * Math.sin(a)];
};

type Props = {samples: number; focus: THREE.Vector3; aperture: number; exposure: number; bloom?: number; threshold?: number; frame: number; vignette?: number};

export const Cine: React.FC<Props> = ({samples, focus, aperture, exposure, bloom = 0.5, threshold = 1.2, frame, vignette = 0.35}) => {
  const {gl} = useThree();
  const kit = useMemo(() => {
    const size = gl.getDrawingBufferSize(new THREE.Vector2());
    const hdr = {type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter};
    const one = new THREE.WebGLRenderTarget(size.x, size.y, {...hdr, samples: 4});
    const sum = new THREE.WebGLRenderTarget(size.x, size.y, {...hdr, type: THREE.FloatType, depthBuffer: false});
    const levels = [4, 8, 16, 32].map((k) => [0, 1].map(() => new THREE.WebGLRenderTarget(Math.ceil(size.x / k), Math.ceil(size.y / k), {...hdr, depthBuffer: false})));
    const add = quad("uniform sampler2D t; uniform float w; varying vec2 vUv; void main(){ gl_FragColor = vec4(min(texture2D(t, vUv).rgb, vec3(60.0)) * w, 1.0); }", {t: {value: one.texture}, w: {value: 1}}, {blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true});
    const bright = quad("uniform sampler2D t; uniform float th; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(th, th * 2.2, l), 1.0); }", {t: {value: sum.texture}, th: {value: 1}});
    const blur = quad(
      "uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ vec3 c = vec3(0.0); float s = 0.0; for (int i = -6; i <= 6; i++) { float x = float(i); float w = exp(-x * x / 14.0); c += texture2D(t, vUv + d * x).rgb * w; s += w; } gl_FragColor = vec4(c / s, 1.0); }",
      {t: {value: null}, d: {value: new THREE.Vector2()}},
    );
    const final = quad(
      `uniform sampler2D t, b0, b1, b2, b3; uniform float bloom, vig, seed; varying vec2 vUv;
       float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
       void main(){
         vec2 q = vUv - 0.5; float r2 = dot(q, q);
         vec2 ca = q * r2 * 0.0045;                       // 렌즈 가장자리의 아주 약한 색 번짐
         vec3 c = vec3(texture2D(t, vUv + ca).r, texture2D(t, vUv).g, texture2D(t, vUv - ca).b);
         c += bloom * (texture2D(b0, vUv).rgb * 0.35 + texture2D(b1, vUv).rgb * 0.3 + texture2D(b2, vUv).rgb * 0.22 + texture2D(b3, vUv).rgb * 0.18);
         c *= 1.0 - vig * smoothstep(0.08, 0.62, r2 * 1.7);
         gl_FragColor = vec4(c, 1.0);
         #include <tonemapping_fragment>
         #include <colorspace_fragment>
         gl_FragColor.rgb += (h(gl_FragCoord.xy) - 0.5) * 0.014;  // 필름 입자 (띠 현상도 막음)
       }`,
      {t: {value: sum.texture}, b0: {value: levels[0][0].texture}, b1: {value: levels[1][0].texture}, b2: {value: levels[2][0].texture}, b3: {value: levels[3][0].texture}, bloom: {value: 0.5}, vig: {value: 0.35}, seed: {value: 0}},
    );
    (final.material as THREE.ShaderMaterial).toneMapped = true;
    return {size, one, sum, levels, add, bright, blur, final};
  }, [gl]);

  useFrame(({scene, camera: cam0}) => {
    const cam = cam0 as THREE.PerspectiveCamera;
    const {size, one, sum, levels, add, bright, blur, final} = kit;
    const u = (q: FullScreenQuad) => (q.material as THREE.ShaderMaterial).uniforms;
    cam.updateMatrixWorld();
    const pos = cam.position.clone();
    const proj = cam.projectionMatrix.clone();
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    const fwd = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2).negate();
    const dist = Math.max(0.05, focus.clone().sub(pos).dot(fwd));
    const soft: Array<{l: THREE.Object3D; p: THREE.Vector3; r: number}> = [];
    const shutter: Array<(s: number) => void> = []; // 셔터가 열려 있는 동안의 움직임 (달리는 바퀴·도로가 자연스럽게 번진다)
    scene.traverse((o) => {
      if (o.userData.shutter) shutter.push(o.userData.shutter);
      if (o.userData.soft) soft.push({l: o, p: o.position.clone(), r: o.userData.soft});
    });
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = exposure;
    gl.shadowMap.type = THREE.PCFShadowMap;
    const auto = gl.autoClear;
    gl.setRenderTarget(sum);
    gl.setClearColor(0x000000, 0);
    gl.clear();
    for (let i = 0; i < samples; i++) {
      const [lx, ly] = disc(i, samples);
      const dx = lx * aperture;
      const dy = ly * aperture;
      cam.position.copy(pos).addScaledVector(right, dx).addScaledVector(up, dy);
      cam.updateMatrixWorld();
      cam.projectionMatrix.copy(proj);
      const e = cam.projectionMatrix.elements;
      const jx = ((i * 0.754877 + 0.5) % 1) - 0.5;
      const jy = ((i * 0.569840 + 0.5) % 1) - 0.5;
      e[8] -= (e[0] * dx) / dist + (2 * jx) / size.x;
      e[9] -= (e[5] * dy) / dist + (2 * jy) / size.y;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      shutter.forEach((f) => f(((((i * 0.618034) % 1) - 0.5) * 0.5) / 30));
      soft.forEach(({l, p, r}, k) => {
        const [a, b] = disc((i * 7 + k * 3) % samples, samples, 1.3 + k);
        l.position.set(p.x + a * r, p.y + b * r * 0.6, p.z + b * r * 0.8);
        l.updateMatrixWorld();
      });
      gl.autoClear = true;
      gl.setRenderTarget(one);
      gl.render(scene, cam);
      gl.autoClear = false;
      u(add).w.value = 1 / samples;
      gl.setRenderTarget(sum);
      add.render(gl);
    }
    soft.forEach(({l, p}) => l.position.copy(p));
    cam.position.copy(pos);
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(proj);
    cam.projectionMatrixInverse.copy(proj).invert();
    u(bright).th.value = threshold;
    levels.forEach(([a, b], k) => {
      if (k === 0) {
        gl.setRenderTarget(b);
        bright.render(gl);
      } else {
        u(blur).t.value = levels[k - 1][0].texture;
        u(blur).d.value.set(0.7 / a.width, 0);
        gl.setRenderTarget(b);
        blur.render(gl);
      }
      for (let n = 0; n < 2; n++) {
        u(blur).t.value = b.texture;
        u(blur).d.value.set(1.1 / a.width, 0);
        gl.setRenderTarget(a);
        blur.render(gl);
        u(blur).t.value = a.texture;
        u(blur).d.value.set(0, 1.1 / a.height);
        gl.setRenderTarget(n === 0 ? b : b);
        blur.render(gl);
      }
      u(blur).t.value = b.texture;
      u(blur).d.value.set(0, 0);
      gl.setRenderTarget(a);
      blur.render(gl);
    });
    gl.setRenderTarget(null);
    u(final).bloom.value = bloom;
    u(final).vig.value = vignette;
    u(final).seed.value = frame % 97;
    final.render(gl);
    gl.autoClear = auto;
  }, 1);
  return null;
};

// 스튜디오 조명판: 어두운 방에 네모난 조명 몇 개를 세워 두고 그 반사를 쓴다 (금속·유리가 진짜처럼 보이는 핵심)
export type Panel = {at: [number, number, number]; size: [number, number]; power: number; color?: string};
export function useStudio(panels: Panel[], ambient: string, intensity: number, turn = 0) {
  const {gl, scene} = useThree();
  const tex = useMemo(() => {
    const s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({color: ambient, side: THREE.BackSide})));
    for (const p of panels) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(...p.size), new THREE.MeshBasicMaterial({color: new THREE.Color(p.color ?? "#ffffff").multiplyScalar(p.power), side: THREE.DoubleSide}));
      m.position.set(...p.at);
      m.lookAt(0, 0, 0);
      s.add(m);
    }
    const pm = new THREE.PMREMGenerator(gl);
    return pm.fromScene(s, 0, 0.1, 100, {size: 512}).texture;
  }, [gl]); // eslint-disable-line
  scene.environment = tex;
  scene.environmentIntensity = intensity;
  scene.environmentRotation.set(0, turn, 0);
}
