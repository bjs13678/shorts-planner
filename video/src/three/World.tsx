// 3D 무대: 조명·바닥·입자·카메라와 장면별 3D 연출
import {useThree} from "@react-three/fiber";
import React, {useLayoutEffect, useMemo} from "react";
import * as THREE from "three";
import {RoomEnvironment} from "three/examples/jsm/environments/RoomEnvironment.js";
import {back, clamp, easeIn, easeOut, leadOf, leaving, lerp, prog, rand, sceneAt, sceneRange, spring} from "../anim";
import {hasMedia} from "../Real";
import {Theme, trendColor3 as trendColor} from "../theme";
import type {Scene, ShortProps} from "../types";
import {ActSet, actPlace} from "./ActSet";
import {ActStage, actFrame} from "./ActStage";
import {FlowStage} from "./FlowStage";
import {HeadlineStage} from "./HeadlineStage";
import {MapStage} from "./MapStage";
import {PlaceStage} from "./PlaceStage";
import {SwarmStage} from "./SwarmStage";
import {TacticStage} from "./TacticStage";
import {ScaleStage} from "./ScaleStage";
import {ObjectStage} from "./ObjectStage";
import {Bar, Coin, defaultProp, Glow, Phone, Prop, resolveProps, useRoundedBox} from "./props";
import {cardTexture, drawChat, glowTexture, textTexture} from "./textures";

export const STAGE_Y = 1.25; // 화면 위쪽 무대 중심 (월드 좌표, 화면 y≈680px)
const LOOK_Y = 0.3; // 카메라가 보는 높이 = 화면 한가운데

// 유형별 무대 위치·크기 (글자 자리와 겹치지 않게)
const LAYOUT: Record<string, {y: number; s: number}> = {
  hook: {y: 0, s: 0.9},
  stat: {y: 0.3, s: 0.8},
  compare: {y: -0.3, s: 0.8},
  points: {y: -0.45, s: 0.9},
  chat: {y: -0.56, s: 1.07},
  message: {y: 0.16, s: 0.72},
  act: {y: -1.9, s: 0.8}, // 캐릭터 발이 원점: 발이 자막 바로 위(화면 1250px 근처)에 오게
  object: {y: -0.35, s: 0.85},
  headline: {y: -0.1, s: 1},
  flow: {y: -0.55, s: 0.85},
  swarm: {y: -0.5, s: 0.85},
};

// 카드가 번호를 붙이므로 글자 앞의 번호(①, 1.)는 뺀다
const unnumber = (t: string) => t.replace(/^\s*(?:[①-⑳]|\d{1,2}[.)](?=\s))\s*/, "");

const Env: React.FC<{theme: Theme}> = ({theme}) => {
  const {gl, scene} = useThree();
  useMemo(() => {
    const pm = new THREE.PMREMGenerator(gl);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = theme.dark ? 0.8 : 1.0;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = theme.dark ? 1.05 : 1.15;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
  }, [gl, scene, theme.dark]);
  return null;
};

// soft: 인물이 장소에 서 있는 장면. 뒤가 비어 있을 때보다 빛을 낮춰야 살색과 옷 색이 하얗게 날아가지 않는다
const Lights: React.FC<{theme: Theme; soft?: boolean}> = ({theme, soft}) => (
  <>
    <ambientLight intensity={soft ? 0.2 : theme.dark ? 0.25 : 0.55} />
    <hemisphereLight args={["#ffffff", theme.accent, soft ? 0.25 : theme.dark ? 0.35 : 0.5]} />
    <directionalLight
      position={[3, 7, 6]}
      intensity={soft ? (theme.dark ? 1.7 : 1.9) : theme.dark ? 2.0 : 2.4}
      castShadow
      shadow-mapSize-width={1024}
      shadow-mapSize-height={1024}
      shadow-camera-left={-5}
      shadow-camera-right={5}
      shadow-camera-top={5}
      shadow-camera-bottom={-5}
      shadow-bias={-0.0005}
    />
    <directionalLight position={[-5, 2, -4]} intensity={theme.dark ? 3.0 : 1.2} color={theme.accent} />
    {theme.dark && !soft && <pointLight position={[0, STAGE_Y + 0.5, 2.5]} intensity={6} distance={8} color={theme.accent} />}
  </>
);

const Floor: React.FC<{theme: Theme}> = ({theme}) => {
  const y = STAGE_Y - 2.0;
  const grid = useMemo(() => {
    const g = new THREE.GridHelper(40, 60, theme.accent, theme.accent);
    const m = g.material as THREE.Material;
    m.transparent = true;
    m.opacity = theme.floor === "grid" ? 0.28 : 0.12;
    return g;
  }, [theme]);
  if (theme.floor === "grid") return null; // 격자무늬 바닥은 발표 자료처럼 보여 뺐다
  if (theme.floor === "shadow") {
    return (
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]} receiveShadow>
        <planeGeometry args={[30, 30]} />
        <shadowMaterial opacity={0.12} />
      </mesh>
    );
  }
  return (
    <group position={[0, y, 0]}>
      <primitive object={grid} />
    </group>
  );
};

// 떠다니는 입자 (어두운 테마: 빛 알갱이, 밝은 테마: 파스텔 도형)
const Particles: React.FC<{theme: Theme; t: number; burst: number}> = ({theme, t, burst}) => {
  const spark = useMemo(() => glowTexture("#ffffff"), []);
  if (theme.particles === "shapes") {
    const shapes = [];
    for (let i = 0; i < 9; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (1.6 + rand(i) * 0.9);
      const y = -2.2 + rand(i + 20) * 5.2 + Math.sin(t * 0.8 + i) * 0.15;
      const z = -1.5 - rand(i + 40) * 2.5;
      const col = theme.pastel[i % theme.pastel.length];
      const rot: [number, number, number] = [t * 0.4 + i, t * 0.3 + i * 2, 0];
      const s = 0.18 + rand(i + 60) * 0.16;
      shapes.push(
        <mesh key={i} position={[x, y, z]} rotation={rot} scale={s}>
          {i % 4 === 0 ? <torusGeometry args={[1, 0.42, 16, 40]} /> : i % 4 === 1 ? <sphereGeometry args={[1, 32, 32]} /> : i % 4 === 2 ? <boxGeometry args={[1.5, 1.5, 1.5]} /> : <coneGeometry args={[1, 1.8, 32]} />}
          <meshPhysicalMaterial color={col} roughness={0.5} clearcoat={0.4} />
        </mesh>,
      );
    }
    return <group>{shapes}</group>;
  }
  const pts = [];
  for (let i = 0; i < 46; i++) {
    const x = (rand(i) - 0.5) * 7;
    const span = 8;
    const y = ((rand(i + 7) * span + t * (0.12 + rand(i + 3) * 0.2)) % span) - span / 2 + STAGE_Y;
    const z = -1 - rand(i + 11) * 5;
    const s = (0.05 + rand(i + 5) * 0.1) * (1 + burst * 1.5);
    pts.push(
      <sprite key={i} position={[x, y, z]} scale={[s, s, s]}>
        <spriteMaterial map={spark} color={i % 3 === 0 ? "#ffffff" : theme.accent} transparent opacity={0.55 + 0.45 * Math.sin(t * 2 + i) ** 2} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>,
    );
  }
  return <group>{pts}</group>;
};

// pan: 인물 뒤에 장소가 있을 때 옆으로 천천히 돌며 다가간다 (1 오른쪽으로, -1 왼쪽으로, 0 제자리). 배경이 인물과 다르게 움직여 깊이가 산다
const CameraRig: React.FC<{t: number; lt: number; punch: number; pan?: number}> = ({t, lt, punch, pan = 0}) => {
  const {camera} = useThree();
  useLayoutEffect(() => {
    if (pan) {
      const k = Math.min(lt, 7);
      camera.position.set(pan * (-0.75 + 0.36 * k), 1.6, 10.55 - 0.55 * easeOut(prog(lt, 0, 0.7)) - k * 0.07);
    } else {
      const dolly = Math.min(lt, 6) * 0.07;
      camera.position.set(Math.sin(t * 0.31) * 0.28, 1.6 + Math.sin(t * 0.23) * 0.12, 10 - dolly - punch * 0.6);
    }
    camera.lookAt(0, LOOK_Y, 0);
  }, [camera, t, lt, punch, pan]);
  return null;
};

// ---------- 장면별 3D ----------
type SP = {scene: Scene; theme: Theme; niche: string; lt: number; dur: number; t: number};

const HookStage: React.FC<SP> = ({scene, theme, niche, lt}) => {
  const name = scene.visual.prop ?? defaultProp(niche, "hook");
  return (
    <group>
      <Prop name={name} theme={theme} t={lt} trend={scene.visual.trend ?? "up"} grow={easeOut(prog(lt, 0.15, 1.2))} />
    </group>
  );
};

const StatStage: React.FC<SP> = ({scene, theme, niche, lt}) => {
  const v = scene.visual;
  const trend = v.trend;
  if (v.prop || !(trend === "up" || trend === "down")) {
    return <Prop name={v.prop ?? defaultProp(niche, "stat", trend)} theme={theme} t={lt} trend={trend} />;
  }
  const col = trendColor(trend, theme);
  const g = easeOut(prog(lt, 0.2, 0.9));
  const pedestal = (
    <mesh position={[0, -1.05, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[1.05, 1.15, 0.3, 64]} />
      <meshPhysicalMaterial color={theme.base} metalness={theme.metal} roughness={theme.rough} clearcoat={0.8} />
    </mesh>
  );
  const ring = (
    <mesh position={[0, -0.88, 0]} rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[1.0, 0.03, 8, 80]} />
      <meshBasicMaterial color={col} toneMapped={false} />
    </mesh>
  );
  const coins = niche === "market"
    ? [0, 1, 2].map((i) => {
        const p = easeOut(prog(lt, 0.45 + i * 0.15, 0.7));
        const a = (i - 1) * 0.9;
        return (
          <group key={i} position={[Math.sin(a) * 1.25 * p, -0.85 + p * (0.5 + i * 0.25) + Math.sin(lt * 2 + i) * 0.05, Math.cos(a) * 0.6]} rotation={[0.2, lt * 2 + i, 0]} scale={0.45 * p}>
            <Coin />
          </group>
        );
      })
    : null;
  return (
    <group rotation={[0, Math.sin(lt * 0.8) * 0.35, 0]}>
      <Glow color={col} size={4.2} opacity={0.35 * g} />
      {pedestal}
      {ring}
      <group position={[0, -0.9, 0]} scale={[1, Math.max(0.001, g), 1]}>
        <group position={[0, trend === "down" ? 1.0 : 1.0, 0]}>
          <Prop name={trend === "down" ? "arrow_down" : "arrow_up"} theme={theme} t={0} />
        </group>
      </group>
      {coins}
    </group>
  );
};

const Sprite: React.FC<{lines: string[]; w: number; h: number; size: number; color: string; position: [number, number, number]; scale: number; opacity?: number; weight?: number}> = ({lines, w, h, size, color, position, scale, opacity = 1, weight = 900}) => {
  const map = useMemo(() => textTexture(lines, {w, h, size, weight, color}), [lines.join("|"), w, h, size, color, weight]);
  return (
    <sprite position={position} scale={[scale, (scale * h) / w, 1]}>
      <spriteMaterial map={map} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
    </sprite>
  );
};

const CompareStage: React.FC<SP> = ({scene, theme, lt}) => {
  const v = scene.visual;
  const items = (v.items ?? []).filter((x): x is {label: string; value: number; text?: string} => typeof x === "object" && typeof x.value === "number");
  const n = Math.max(1, items.length);
  const max = Math.max(...items.map((x) => Math.abs(x.value)), 1e-6);
  const gap = n <= 2 ? 1.25 : n === 3 ? 1.0 : 0.82;
  const w = n <= 2 ? 0.8 : n === 3 ? 0.64 : 0.52;
  const plate = useRoundedBox(gap * n + 0.4, 0.16, 1.3, 0.06);
  const base = -1.05;
  return (
    <group rotation={[0.12, -0.38 + lt * 0.035, 0]}>
      <mesh geometry={plate} position={[0, base - 0.08, 0]} receiveShadow castShadow>
        <meshPhysicalMaterial color={theme.base} metalness={theme.metal} roughness={theme.rough} clearcoat={0.6} />
      </mesh>
      {items.map((it, i) => {
        const x = (i - (n - 1) / 2) * gap;
        const start = 0.25 + i * 0.35;
        const p = back(prog(lt, start, 0.9), 1.2);
        const h = (0.3 + (1.45 * Math.abs(it.value)) / max) * p;
        const col = i === n - 1 ? trendColor(v.trend, theme) : theme.muted;
        const vis = clamp((lt - start - 0.4) / 0.3);
        return (
          <group key={i} position={[x, base, 0]}>
            <Bar h={h} color={col} w={w} theme={theme} />
            <Sprite lines={[it.text ?? String(it.value)]} w={512} h={160} size={110} color={theme.dark ? "#ffffff" : "#1F1A2E"} position={[0, h + 0.32, 0]} scale={n >= 3 ? 0.88 : 1.15} opacity={vis} />
            <Sprite lines={[it.label]} w={512} h={140} size={84} weight={800} color={theme.dark ? "#C9D2E8" : "#4A4560"} position={[0, -0.42, 0.75]} scale={1.05} opacity={clamp((lt - 0.1 - i * 0.2) / 0.3)} />
          </group>
        );
      })}
    </group>
  );
};

const Card: React.FC<{i: number; text: string; theme: Theme; w: number; h: number}> = ({i, text, theme, w, h}) => {
  const body = useRoundedBox(w, h, 0.16, 0.12);
  const face = useMemo(
    () =>
      cardTexture(i + 1, text, {
        w: 1024,
        h: Math.round((1024 * h) / w),
        accent: theme.accent,
        bg: theme.id === "clay" ? "#FFFFFF" : theme.id === "news" ? "#0F2A55" : "#1A1F35",
        color: theme.dark ? "#FFFFFF" : "#1F1A2E",
        badgeText: theme.dark ? "#0B0D18" : "#FFFFFF",
      }),
    [i, text, theme, w, h],
  );
  return (
    <group>
      <mesh geometry={body} castShadow>
        <meshPhysicalMaterial color={theme.id === "clay" ? "#FFFFFF" : theme.id === "news" ? "#0F2A55" : "#1A1F35"} metalness={theme.dark ? 0.4 : 0} roughness={0.4} clearcoat={0.8} />
      </mesh>
      <mesh position={[0, 0, 0.082]}>
        <planeGeometry args={[w * 0.985, h * 0.97]} />
        <meshBasicMaterial map={face} transparent toneMapped={false} />
      </mesh>
    </group>
  );
};

export function pointsReveal(scene: Scene, n: number) {
  const span = scene.speech_end - scene.start;
  return Array.from({length: n}, (_, i) => 0.2 + (i * span * 0.78) / n);
}

const PointsStage: React.FC<SP> = ({scene, theme, lt}) => {
  const items = (scene.visual.items ?? []).map((x) => unnumber(typeof x === "string" ? x : x.label));
  const n = items.length;
  const step = n >= 4 ? 0.74 : 0.86;
  const h = n >= 4 ? 0.6 : 0.68;
  const reveal = pointsReveal(scene, n);
  return (
    <group rotation={[-0.06, -0.16, 0]}>
      {items.map((txt, i) => {
        const p = prog(lt, reveal[i], 0.6);
        const e = back(p, 1.3);
        const y = ((n - 1) / 2 - i) * step;
        const active = lt >= reveal[i] && (i === n - 1 || lt < reveal[i + 1]);
        return (
          <group key={i} position={[lerp(4.5, 0, e), y + Math.sin(lt * 1.5 + i) * 0.03, active ? 0.25 : 0]} rotation={[0, lerp(-1.3, 0, e), 0]} scale={(p > 0 ? 1 : 0.0001) * (active ? 1.04 : 0.97)}>
            <Card i={i} text={txt} theme={theme} w={2.85} h={h} />
          </group>
        );
      })}
    </group>
  );
};

const ChatStage: React.FC<SP> = ({scene, theme, lt}) => {
  const msgs = scene.visual.messages ?? [];
  const canvas = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 600;
    c.height = 1250;
    return c;
  }, []);
  const tex = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [canvas]);
  const span = scene.speech_end - scene.start;
  const shown: number[] = [];
  const typed: number[] = [];
  msgs.forEach((m, i) => {
    const at = 0.3 + (i * span * 0.8) / Math.max(1, msgs.length);
    shown.push(easeOut(prog(lt, at, 0.3)));
    typed.push(m.from === "ai" ? prog(lt, at + 0.2, Math.min(2.2, (span * 0.8) / Math.max(1, msgs.length))) : 1);
  });
  drawChat(canvas.getContext("2d")!, canvas.width, canvas.height, scene.visual.app ?? "AI 채팅", msgs, shown, typed, theme.accent);
  tex.needsUpdate = true;
  return (
    <group rotation={[-0.05, -0.16 + Math.sin(lt * 0.7) * 0.06, 0.02]} scale={0.86}>
      <Glow color={theme.accent} size={5} opacity={0.3} z={-0.8} />
      <Phone theme={theme} t={lt} screen={tex} />
    </group>
  );
};

const MessageStage: React.FC<SP> = ({scene, theme, niche, lt}) => (
  <group>
    <Prop name={scene.visual.prop ?? defaultProp(niche, "message")} theme={theme} t={lt} />
  </group>
);

// 실제 자료 장면: 사진·영상이 화면을 덮거나 2D 카드가 앞에 오므로 3D는 뒤에서 은은한 빛만
const RealStage: React.FC<SP> = ({theme, lt}) => <Glow color={theme.accent} size={6 + Math.sin(lt * 0.8) * 0.4} opacity={0.22} z={-1.5} />;

const STAGES: Record<string, React.FC<SP>> = {
  hook: HookStage,
  stat: StatStage,
  compare: CompareStage,
  points: PointsStage,
  chat: ChatStage,
  message: MessageStage,
  act: ({scene, theme, lt, t}) => <ActStage scene={scene} theme={theme} lt={lt} t={t} />,
  object: ({scene, theme, lt}) => <ObjectStage scene={scene} theme={theme} lt={lt} />,
  headline: ({theme, lt}) => <HeadlineStage theme={theme} lt={lt} />,
  flow: ({scene, theme, lt}) => <FlowStage scene={scene} theme={theme} lt={lt} />,
  photo: RealStage,
  clip: RealStage,
  source: RealStage,
  quote: RealStage,
  chart: RealStage,
  screen: RealStage,
  swarm: ({scene, theme, lt}) => <SwarmStage scene={scene} theme={theme} lt={lt} />,
};

// 카메라를 스스로 움직이는 장면 (지도·장소·크기 비교): 무대 틀 대신 자기 공간을 쓴다
const IMMERSIVE: Record<string, React.FC<SP>> = {
  map: ({scene, theme, lt, t}) => <MapStage scene={scene} theme={theme} lt={lt} t={t} />,
  place: ({scene, theme, lt}) => <PlaceStage scene={scene} theme={theme} lt={lt} />,
  scale: ({scene, theme, lt}) => <ScaleStage scene={scene} theme={theme} lt={lt} />,
  tactic: ({scene, theme, lt}) => <TacticStage scene={scene} theme={theme} lt={lt} />,
};

export const World: React.FC<{p: ShortProps; theme: Theme; t: number}> = ({p, theme, t}) => {
  const i = sceneAt(p.scenes, t, p.duration);
  const {start, end} = sceneRange(p.scenes, i, p.duration);
  const props = useMemo(() => resolveProps(p.scenes, p.niche), [p.scenes, p.niche]);
  const scene = props[i] ? {...p.scenes[i], visual: {...p.scenes[i].visual, prop: props[i]}} : p.scenes[i];
  const lt = t - start + leadOf(scene);
  const dur = end - start;
  const out = leaving(p, i, t, end);
  const inn = i === 0 ? 1 : prog(lt, -0.1, 0.34); // 첫 프레임부터 85% 크기로 보인다 (빈 무대가 스치지 않게)
  const s = back(inn, 1.4) * (1 - out);
  const Immersive = IMMERSIVE[scene.visual.type];
  if (Immersive) {
    return (
      <>
        <Env theme={theme} />
        <Lights theme={theme} />
        {theme.dark && scene.visual.type === "map" && <Particles theme={theme} t={t} burst={0} />}
        <group key={i}>
          <Immersive scene={scene} theme={theme} niche={p.niche} lt={lt} dur={dur} t={t} />
        </group>
      </>
    );
  }
  // 실제 사진이 화면을 덮는 장면은 뒤의 3D를 그리지 않는다
  if (hasMedia(scene.visual)) return null;
  const Stage = STAGES[scene.visual.type] ?? HookStage;
  const lay = scene.visual.type === "act" ? actFrame(scene.visual) : LAYOUT[scene.visual.type] ?? LAYOUT.hook;
  // 큰 제목 띠에 머리가 잘리지 않게 조금 내리고 줄인다. 아래에 큰 글자가 오는 장면은 더 작게
  const low = scene.visual.type === "act" ? 0 : ["hook", "stat", "message"].includes(scene.visual.type) ? 0.3 : 0.17;
  const spin = ["act", "object", "headline"].includes(scene.visual.type) ? 0 : 1; // 캐릭터·모형은 돌면서 나오지 않게 (모형은 스스로 돈다)
  const punch = scene.visual.type === "hook" ? spring(lt - (i === 0 ? -0.05 : 0.6), 1.6, 4) * 0.4 * (1 - out) : 0;
  const place = scene.visual.type === "act" ? actPlace(scene.visual) : null;
  if (place) {
    // 인물은 장소의 바닥을 딛고 서 있다: 떠오르거나 가라앉지 않고 발을 중심으로 살짝 커지며 나온다
    const y = STAGE_Y + lay.y;
    return (
      <>
        <Env theme={theme} />
        <Lights theme={theme} soft />
        <CameraRig t={t} lt={lt} punch={0} pan={i % 2 ? -1 : 1} />
        <ActSet key={`set${i}`} kind={place} v={scene.visual} theme={theme} lt={lt} floorY={y} />
        <group key={i} position={[0, y, 0]} scale={lay.s * lerp(0.9, 1, back(inn, 1.8))}>
          <ActStage scene={scene} theme={theme} lt={lt} t={t} />
        </group>
      </>
    );
  }
  return (
    <>
      <Env theme={theme} />
      <Lights theme={theme} />
      <Floor theme={theme} />
      <Particles theme={theme} t={t} burst={clamp(1 - lt / 0.8)} />
      <CameraRig t={t} lt={lt} punch={punch} />
      <group
        key={i}
        position={[0, STAGE_Y + lay.y - low + (1 - easeOut(inn)) * -0.6 + out * 0.6, (1 - easeOut(inn)) * -1.5]}
        rotation={[0, ((1 - easeOut(inn)) * -1.1 + out * 1.2) * spin, 0]}
        scale={Math.max(0.0001, s * lay.s * (low === 0 ? 1 : low > 0.2 ? 0.8 : 0.9))}
      >
        <Stage scene={scene} theme={theme} niche={p.niche} lt={i === 0 && ["hook", "stat", "message", "headline"].includes(scene.visual.type) ? lt + 1.4 : lt} dur={dur} t={t} />
      </group>
    </>
  );
};
