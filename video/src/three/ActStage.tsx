// 재연 장면(act): 블록 캐릭터 1~2명이 단상·책상 앞에서 실제 있었던 행동을 따라 하거나, 소품을 가리키며 설명한다
import React, {useMemo} from "react";
import * as THREE from "three";
import {prog} from "../anim";
import {Theme} from "../theme";
import type {Scene} from "../types";
import {Blocky} from "./Blocky";
import {act, Actor, ballOf, BALL_R, defaultHold, holdSideOf, lookOf, SHOOT_AT, SHOOT_FLIGHT, THROW_AT} from "./acting";
import {Baseball, Basketball, courtTexture, Hoop, Prop, SoccerBall} from "./props";
import {FIRST_HIT, isRacket, kitOf, racketLay, sportOf} from "./racket";
import {RacketSet} from "./RacketStage";
import {glowTexture} from "./textures";

export type Slot = {actor: Actor; x: number; toward: 1 | -1; yaw: number};

// 재연 장면 무대 위치·크기: 코트는 골대까지 보이게 멀리서 본다 (Overlay 이름표도 같은 값으로 맞춘다)
export function actFrame(v: Scene["visual"]) {
  if (isRacket(v)) return {y: racketLay(v).y, s: racketLay(v).s};
  return v.set === "court" ? {y: -1.78, s: 0.57} : {y: -1.92, s: 0.72}; // 머리가 맨 위 제목 띠(404px)에 닿지 않는 크기
}

// 농구 코트: 선수는 왼쪽, 림은 오른쪽
export const COURT_X = -1.15;
export const RIM_X = 1.2;
export const RIM_Y = 3.25;

// 캐릭터 자리: 혼자면 가운데(소품이 있으면 왼쪽), 둘이면 양쪽에서 서로를 향한다
export function actSlots(v: Scene["visual"]): Slot[] {
  const main: Actor = {who: v.who, name: v.name, do: v.do, mood: v.mood, hold: v.hold, colors: v.colors, number: v.number, look: v.look, height: v.height};
  if (isRacket(v)) {
    // 라켓 경기: 상대가 하는 일을 안 적었으면 같이 주고받고, 스매시를 받는 쪽은 놓친다
    const lay = racketLay(v), other: Actor | undefined = v.with && {...v.with, do: v.with.do ?? (v.do === "smash" ? "miss" : "rally")};
    return [{actor: main, x: lay.x, toward: 1 as const, yaw: 0}, ...(other ? [{actor: other, x: lay.x2, toward: -1 as const, yaw: 0}] : [])];
  }
  if (v.with) {
    const close = v.do === "handshake" || v.with.do === "handshake";
    const x = close ? 0.78 : 1.0;
    return [
      {actor: main, x: -x, toward: 1, yaw: close ? 0.62 : 0.3},
      {actor: v.with, x, toward: -1, yaw: close ? -0.62 : -0.3},
    ];
  }
  if (v.set === "court") return [{actor: main, x: COURT_X, toward: 1, yaw: 0}];
  return [{actor: main, x: v.prop ? -0.7 : 0, toward: 1, yaw: v.prop ? 0.16 : 0}];
}

// 단상 장면에서 카메라 플래시가 터지는 때 (장면 안 시간, 효과음도 같은 때)
export function flashTimes(scene: Scene): number[] {
  if (scene.visual.set !== "podium") return [];
  const span = scene.speech_end - scene.start;
  return [0.25, 0.42, 1.0, 1.6, 1.78, 2.6, 3.4, 3.55].filter((x) => x < span);
}

function panelTexture(accent: string) {
  const c = document.createElement("canvas");
  c.width = 600;
  c.height = 480;
  const g = c.getContext("2d")!;
  g.fillStyle = "#F4F1EA";
  g.fillRect(0, 0, 600, 480);
  g.fillStyle = accent;
  g.beginPath();
  g.roundRect(40, 40, 520, 400, 24);
  g.fill();
  g.strokeStyle = "#ffffff";
  g.lineWidth = 14;
  g.beginPath();
  g.arc(300, 240, 100, 0, Math.PI * 2);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const WOOD = "#8A5A36";
const WOOD_TOP = "#6E4528";
const MIC_COLORS = ["#E23B3B", "#2F6DF6", "#19A36B", "#F2A516"];

const Podium: React.FC<{accent: string}> = ({accent}) => {
  const panel = useMemo(() => panelTexture(accent), [accent]);
  return (
    <group position={[0, 0, 0.78]}>
      <mesh position={[0, 0.62, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.6, 1.24, 0.72]} />
        <meshStandardMaterial color={WOOD} roughness={0.45} />
      </mesh>
      <mesh position={[0, 1.27, 0.02]} castShadow>
        <boxGeometry args={[1.8, 0.07, 0.86]} />
        <meshStandardMaterial color={WOOD_TOP} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.66, 0.362]}>
        <planeGeometry args={[1.25, 1.0]} />
        <meshStandardMaterial map={panel} roughness={0.5} />
      </mesh>
      {[-0.32, -0.1, 0.12, 0.33].map((x, i) => (
        <group key={i} position={[x, 1.3, 0.22]} rotation={[-0.55 - i * 0.04, x * -0.6, 0]}>
          <mesh position={[0, 0.25, 0]}>
            <cylinderGeometry args={[0.018, 0.018, 0.5, 8]} />
            <meshStandardMaterial color="#2A2A2E" roughness={0.4} metalness={0.6} />
          </mesh>
          <mesh position={[0, 0.52, 0]}>
            <sphereGeometry args={[0.065, 16, 16]} />
            <meshStandardMaterial color="#1E1E22" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.38, 0]}>
            <boxGeometry args={[0.1, 0.09, 0.1]} />
            <meshStandardMaterial color={MIC_COLORS[i]} roughness={0.5} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

const Court: React.FC<{accent: string}> = ({accent}) => {
  const map = useMemo(() => courtTexture(accent), [accent]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.3, 0.004, 0.9]} receiveShadow>
      <planeGeometry args={[9, 5.4]} />
      <meshStandardMaterial map={map} roughness={0.35} metalness={0.05} transparent depthWrite={false} />
    </mesh>
  );
};

const Desk: React.FC<{w: number; x?: number}> = ({w, x = 0}) => (
  <group position={[x, 0, 0.78]}>
    <mesh position={[0, 1.16, 0]} castShadow receiveShadow>
      <boxGeometry args={[w, 0.08, 0.9]} />
      <meshStandardMaterial color={WOOD_TOP} roughness={0.4} />
    </mesh>
    <mesh position={[0, 0.58, 0.4]} castShadow>
      <boxGeometry args={[w - 0.1, 1.12, 0.06]} />
      <meshStandardMaterial color={WOOD} roughness={0.5} />
    </mesh>
  </group>
);

// 책상 위 소품: 타자 칠 때 노트북, 서명할 때 서류, 의사봉 칠 때 둥근 받침
const DeskThing: React.FC<{what: string; toward: 1 | -1}> = ({what, toward}) => {
  if (what === "gavel") {
    return (
      <mesh position={[0.41 * toward, 1.215, 0.99]} castShadow>
        <cylinderGeometry args={[0.17, 0.19, 0.04, 32]} />
        <meshStandardMaterial color="#6E4528" roughness={0.35} />
      </mesh>
    );
  }
  if (what === "type") {
    return (
      <group position={[0, 1.2, 0.62]}>
        <mesh position={[0, 0.015, 0]}>
          <boxGeometry args={[0.72, 0.03, 0.46]} />
          <meshStandardMaterial color="#C9CDD6" roughness={0.35} metalness={0.6} />
        </mesh>
        <mesh position={[0, 0.24, 0.2]} rotation={[0.25, 0, 0]}>
          <boxGeometry args={[0.72, 0.46, 0.025]} />
          <meshStandardMaterial color="#C9CDD6" roughness={0.35} metalness={0.6} />
        </mesh>
      </group>
    );
  }
  if (what === "sign") {
    return (
      <group position={[0.08, 1.205, 0.55]} rotation={[-Math.PI / 2, 0, 0.12]}>
        <mesh>
          <planeGeometry args={[0.52, 0.7]} />
          <meshStandardMaterial color="#FAFAF7" roughness={0.8} />
        </mesh>
      </group>
    );
  }
  return null;
};

export const ActStage: React.FC<{scene: Scene; theme: Theme; lt: number; t: number}> = ({scene, theme, lt, t}) => {
  const v = scene.visual;
  const slots = actSlots(v);
  const span = scene.speech_end - scene.start;
  const shadow = useMemo(() => glowTexture("#000000"), []);
  const glow = useMemo(() => glowTexture("#ffffff"), []);
  const flashes = flashTimes(scene);
  const fl = flashes.map((f) => (lt >= f ? Math.exp(-(lt - f) * 22) : 0));
  const flash = Math.max(0, ...fl);
  const racket = isRacket(v) ? sportOf(v) : undefined;
  const tall = (s: Slot) => Math.min(1.2, Math.max(0.8, s.actor.height ?? 1));
  return (
    <group rotation={[0, racket ? racketLay(v).turn : 0, 0]}>
      {racket && <RacketSet v={v} theme={theme} lt={lt} a={{x: slots[0].x, hs: tall(slots[0])}} b={slots[1] && {x: slots[1].x, hs: tall(slots[1])}} shadow={shadow} />}
      {slots.map((s, i) => {
        const a = act(s.actor, {lt, span, toward: s.toward, seed: i * 1.7, sport: racket, mine: racket ? FIRST_HIT + i * kitOf(racket).leg : undefined}, t);
        const thrown = s.actor.do === "throw" && lt >= THROW_AT;
        const hold = thrown && !s.actor.hold ? undefined : defaultHold(s.actor, racket);
        const hs = tall(s);
        const ball = ballOf(s.actor, lt, s.toward, RIM_X - s.x, RIM_Y, hs);
        return (
          <group key={i} position={[s.x, 0, 0]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[a.x, 0.01, 0.05]}>
              <planeGeometry args={[1.9, 1.3]} />
              <meshBasicMaterial map={shadow} transparent opacity={theme.dark ? 0.55 : 0.32} depthWrite={false} />
            </mesh>
            <group position={[a.x, a.y, 0]} rotation={[0, a.yaw + s.yaw * a.settle, 0]}>
              <group scale={hs}>
                <Blocky look={lookOf(s.actor, theme.accent)} pose={a.pose} hold={hold} holdSide={holdSideOf(s.actor, s.toward)} />
              </group>
            </group>
            {ball && (
              <group position={[a.x + ball.pos[0], ball.pos[1], ball.pos[2]]} rotation={[ball.spin, ball.spin * 0.6, 0]}>
                {ball.kind === "soccer" ? <SoccerBall r={0.28} /> : ball.kind === "basketball" ? <Basketball r={BALL_R} /> : <Baseball r={0.14} />}
              </group>
            )}
            {v.set === "podium" && (
              <group rotation={[0, s.yaw * 0.5, 0]}>
                <Podium accent={theme.accent} />
              </group>
            )}
            {v.set === "desk" && slots.length === 1 && <Desk w={2.0} />}
            {v.set === "desk" && <DeskThing what={s.actor.do ?? ""} toward={s.toward} />}
          </group>
        );
      })}
      {v.set === "desk" && slots.length === 2 && <Desk w={4.1} />}
      {v.set === "court" && (
        <>
          <Court accent={theme.accent} />
          <group position={[RIM_X, RIM_Y, 0]}>
            <Hoop swish={v.do === "shoot" ? lt - SHOOT_AT - SHOOT_FLIGHT : -1} accent={theme.accent} />
          </group>
        </>
      )}
      {v.prop && !racket && slots.length === 1 && (
        <group position={[1.32, 2.3 + Math.sin(lt * 1.6) * 0.06, 0.1]} scale={0.5 * Math.min(1, prog(lt, 0.2, 0.5) * 1.15)}>
          <Prop name={v.prop} theme={theme} t={lt} trend={v.trend} />
        </group>
      )}
      {flashes.length > 0 && (
        <>
          <pointLight position={[-1.0, 1.6, 4.5]} intensity={flash * 60} distance={12} color="#ffffff" />
          {flashes.map((f, i) => (
            <sprite key={i} position={[i % 2 ? 1.6 : -1.6, 0.6 + (i % 3) * 0.2, 3.2]} scale={[1.3, 1.3, 1]}>
              <spriteMaterial map={glow} transparent opacity={fl[i] * 0.9} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
            </sprite>
          ))}
        </>
      )}
    </group>
  );
};
