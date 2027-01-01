// act 장면의 배경 장소: 인물을 빈 바탕에 세우지 않고, 하는 일에 맞는 곳(야구장·회견장·사무실…)에 세운다.
// 장소는 반 크기의 따로 된 화면에 그려 사진처럼 흐리게 한 다음 인물 뒤에 깐다.
// → 인물이 또렷하게 떠 보이고, 화면을 가득 채워도 그리는 시간이 거의 늘지 않는다.
// 실제 구단·회사 로고나 글자는 넣지 않는다 (색과 무늬만).
import {createPortal, useFrame, useThree} from "@react-three/fiber";
import React, {useEffect, useLayoutEffect, useMemo} from "react";
import * as THREE from "three";
import {FullScreenQuad} from "three/examples/jsm/postprocessing/Pass.js";
import {clamp, rand} from "../anim";
import {Theme} from "../theme";
import type {Scene} from "../types";
import {canvasTex, chartScreen, Factory, M, Many} from "./PlaceStage";
import {isRacket} from "./racket";
import {glowTexture} from "./textures";

type V3 = [number, number, number];
type Visual = Scene["visual"];

export const ACT_PLACES = ["ballpark", "pitch", "arena", "press", "bench", "assembly", "exchange", "office", "room", "street", "factory"] as const;
export type ActPlace = (typeof ACT_PLACES)[number];

const BY_WHO: Record<string, ActPlace> = {
  politician: "assembly", politician_f: "assembly", official: "press", elder: "office",
  ceo: "office", worker: "office", tech_ceo: "room", engineer: "room", host: "room", student: "room",
  investor: "exchange", reporter: "street", traveler: "street",
  athlete_cap: "ballpark", soccer: "pitch", basketball: "arena", athlete: "arena", coach: "arena", racket: "arena",
};
const BY_BALL: Record<string, ActPlace> = {baseball: "ballpark", soccer: "pitch", basketball: "arena", tabletennis: "arena", tennis: "arena", badminton: "arena"};

// 어디에 세울까: 기획안의 place가 먼저, 없으면 하는 동작·소품·직업으로 고른다. place:"none"이면 예전처럼 빈 바탕
export function actPlace(v: Visual): ActPlace | null {
  const asked = v.place as string | undefined;
  if (asked === "none") return null;
  if (asked === "stadium") return BY_BALL[v.sport ?? ""] ?? BY_WHO[v.who ?? ""] ?? "arena";
  if (asked && (ACT_PLACES as readonly string[]).includes(asked)) return asked as ActPlace;
  if (v.do === "gavel") return "bench";
  if (v.set === "court" || v.do === "shoot" || v.do === "dribble" || isRacket(v)) return "arena";
  if (v.set === "podium") return "press";
  if (v.do === "kick") return "pitch";
  if (v.do === "swing" || v.do === "throw" || v.hold === "bat") return "ballpark";
  const ball = BY_BALL[v.sport ?? ""] ?? BY_BALL[v.prop ?? ""];
  if (ball && ["athlete", "athlete_cap", "coach", "soccer", "basketball", "racket"].includes(v.who ?? "")) return ball;
  if (v.set === "desk" && !(v.who ?? "").startsWith("politician")) return "office";
  return BY_WHO[v.who ?? "host"] ?? "room";
}

// ---------- 그리기 도우미 ----------
const hdr = (c: string, k = 1) => new THREE.Color(c).multiplyScalar(k);

const B: React.FC<{p: V3; s: V3; c: string; r?: V3; glow?: number; rough?: number; map?: THREE.Texture}> = ({p, s, c, r, glow, rough = 0.8, map}) => (
  <mesh position={p} scale={s} rotation={r}>
    <boxGeometry args={[1, 1, 1]} />
    {glow ? <meshBasicMaterial color={hdr(c, glow)} map={map ?? null} /> : <meshStandardMaterial color={c} roughness={rough} map={map ?? null} />}
  </mesh>
);

const Ground: React.FC<{map?: THREE.Texture; c?: string; w: number; z0: number; z1: number; y?: number; rough?: number; metal?: number}> = ({map, c = "#FFFFFF", w, z0, z1, y = 0, rough = 0.9, metal = 0}) => (
  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y, (z0 + z1) / 2]}>
    <planeGeometry args={[w, Math.abs(z1 - z0)]} />
    <meshStandardMaterial map={map ?? null} color={c} roughness={rough} metalness={metal} />
  </mesh>
);

const Disc: React.FC<{r: number; p: V3; c: string; s?: V3}> = ({r, p, c, s}) => (
  <mesh rotation={[-Math.PI / 2, 0, 0]} position={p} scale={s}>
    <circleGeometry args={[r, 48]} />
    <meshStandardMaterial color={c} roughness={0.95} />
  </mesh>
);

const Halo: React.FC<{p: V3; size: number; c: string; o?: number}> = ({p, size, c, o = 0.6}) => {
  const map = useMemo(() => glowTexture("#ffffff"), []);
  return (
    <sprite position={p} scale={[size, size, 1]}>
      <spriteMaterial map={map} color={c} transparent opacity={o} depthWrite={false} blending={THREE.AdditiveBlending} />
    </sprite>
  );
};

function stripes(a: string, b: string, repeat: [number, number], along: "x" | "z" = "z") {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = a;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = b;
    if (along === "z") g.fillRect(0, 0, 256, 128);
    else g.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${rand(i) < 0.5 ? "0,0,0" : "255,255,255"},0.05)`;
      g.fillRect(rand(i + 1) * 256, rand(i + 2) * 256, 3, 3);
    }
  }, repeat);
}

function planks(base: string, line: string, repeat: [number, number]) {
  return canvasTex(512, 512, (g) => {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = base;
      g.fillRect(i * 64, 0, 64, 512);
      g.fillStyle = `rgba(${rand(i * 3) < 0.5 ? "0,0,0" : "255,255,255"},${0.03 + rand(i * 7) * 0.07})`;
      g.fillRect(i * 64, 0, 64, 512);
      g.fillStyle = line;
      g.fillRect(i * 64, 0, 2, 512);
      g.fillRect(i * 64, Math.floor(rand(i * 11) * 500), 64, 2);
    }
  }, repeat);
}

// 도시 전경: 먼 건물·가까운 건물 두 겹과 창문
function skyline(dark: boolean) {
  return canvasTex(1600, 800, (g) => {
    const sky = g.createLinearGradient(0, 0, 0, 800);
    if (dark) [[0, "#0B1430"], [0.6, "#25346B"], [1, "#6A4C7F"]].forEach(([k, c]) => sky.addColorStop(k as number, c as string));
    else [[0, "#7FC4FF"], [0.6, "#CBE8FF"], [1, "#FFF1DC"]].forEach(([k, c]) => sky.addColorStop(k as number, c as string));
    g.fillStyle = sky;
    g.fillRect(0, 0, 1600, 800);
    for (const [layer, col, lo, hi] of [[0, dark ? "#1B2850" : "#A9C6E6", 200, 430], [1, dark ? "#0C132B" : "#7D9CC4", 110, 330]] as [number, string, number, number][]) {
      let x = -20;
      let k = layer * 100;
      while (x < 1600) {
        const w = 60 + rand(k + 1) * 90;
        const h = lo + rand(k + 2) * (hi - lo);
        g.fillStyle = col;
        g.fillRect(x, 800 - h, w - 6, h);
        for (let yy = 800 - h + 14; yy < 790; yy += 22)
          for (let xx = x + 9; xx < x + w - 20; xx += 18)
            if (rand(xx * 1.7 + yy * 3.1) < (dark ? 0.42 : 0.55)) {
              g.fillStyle = dark ? (rand(xx + yy) < 0.75 ? "#FFD98A" : "#9FD0FF") : "rgba(255,255,255,0.55)";
              g.fillRect(xx, yy, 9, 12);
            }
        x += w;
        k++;
      }
    }
  });
}

function facade(seed: number, dark: boolean) {
  const wall = dark ? ["#232B47", "#2D2742", "#1F3148"][seed % 3] : ["#E9C9B0", "#C9D8EA", "#E7DAC3"][seed % 3];
  return canvasTex(256, 512, (g) => {
    g.fillStyle = wall;
    g.fillRect(0, 0, 256, 512);
    for (let y = 20; y < 400; y += 52)
      for (let x = 18; x < 240; x += 58) {
        const lit = rand(seed * 91 + x + y * 7) < (dark ? 0.5 : 0.2);
        g.fillStyle = dark ? (lit ? "#FFD58A" : "#10172B") : lit ? "#FFFFFF" : "#8FB2D6";
        g.fillRect(x, y, 38, 34);
      }
    g.fillStyle = dark ? "#FFC978" : "#FFE9C4"; // 1층 가게 불빛
    g.fillRect(14, 432, 228, 66);
  });
}

function folds(c: string, dark: boolean) {
  return canvasTex(512, 64, (g) => {
    g.fillStyle = c;
    g.fillRect(0, 0, 512, 64);
    for (let i = 0; i < 16; i++) {
      const l = g.createLinearGradient(i * 32, 0, i * 32 + 32, 0);
      l.addColorStop(0, `rgba(0,0,0,${dark ? 0.55 : 0.22})`);
      l.addColorStop(0.5, "rgba(255,255,255,0.14)");
      l.addColorStop(1, `rgba(0,0,0,${dark ? 0.55 : 0.22})`);
      g.fillStyle = l;
      g.fillRect(i * 32, 0, 32, 64);
    }
  });
}

// ---------- 사람들: 주인공과 같은 블록 모양 ----------
const SKINS = ["#EDBE95", "#DDA97D", "#F3CDA8", "#C08C64"];
const Crowd: React.FC<{lt: number; rows: number; n: number; w: number; y: number; z: number; dy: number; dz: number; size?: number; colors: string[]; cheer?: number; step?: string; fan?: number; desk?: string; fill?: number}> = ({lt, rows, n, w, y, z, dy, dz, size = 1, colors, cheer = 0, step, fan = 0, desk, fill = 0.93}) => {
  const {at, bodyCol, headCol, desks} = useMemo(() => {
    const at: {x: number; y: number; z: number; a: number; k: number}[] = [];
    const bodyCol: THREE.Color[] = [];
    const headCol: THREE.Color[] = [];
    const desks: THREE.Matrix4[] = [];
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < n; i++) {
        const k = r * 211 + i;
        const x = (i - (n - 1) / 2) * (w / n) + (r % 2 ? 0.5 : 0) * (w / n) + (desk ? 0 : (rand(k) - 0.5) * 0.25 * (w / n));
        const zz = z - r * dz + fan * x * x; // 부채꼴: 가장자리 자리가 앞으로 휜다
        const a = -Math.atan(2 * fan * x);
        if (desk) desks.push(M(x, y + r * dy + 0.6 * size, zz + 0.42 * size, a, [(w / n) * 1.06, 0.2 * size, 0.42]));
        if (rand(k + 0.5) > fill) continue;
        at.push({x, y: y + r * dy, z: zz, a, k});
        bodyCol.push(new THREE.Color(colors[Math.floor(rand(k * 3.3 + 1) * colors.length)]));
        headCol.push(new THREE.Color(SKINS[Math.floor(rand(k * 1.9 + 2) * 4)]).multiplyScalar(0.78));
      }
    return {at, bodyCol, headCol, desks};
  }, [rows, n, w, y, z, dy, dz, size, fan, desk, fill, colors.join()]);
  const up = (k: number) => (cheer ? cheer * Math.max(0, Math.sin(lt * 7.5 + rand(k) * 40)) * (rand(k + 5) < 0.55 ? 0.34 : 0.08) : 0.015 * Math.sin(lt * 1.6 + k)) * size;
  const body = useMemo(() => new THREE.BoxGeometry(0.6, 0.72, 0.36), []);
  const head = useMemo(() => new THREE.BoxGeometry(0.4, 0.4, 0.4), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({roughness: 0.75}), []);
  const box = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const deskMat = useMemo(() => new THREE.MeshStandardMaterial({color: desk ?? "#8A5A36", roughness: 0.5}), [desk]);
  return (
    <>
      <Many geo={body} mat={mat} mats={at.map((q) => M(q.x, q.y + 0.62 * size + up(q.k), q.z, q.a, [size, size, size]))} colors={bodyCol} />
      <Many geo={head} mat={mat} mats={at.map((q) => M(q.x, q.y + 1.2 * size + up(q.k), q.z, q.a, [size, size, size]))} colors={headCol} />
      {desk && <Many geo={box} mat={deskMat} mats={desks} />}
      {step && Array.from({length: rows}, (_, r) => <B key={r} p={[0, (y + r * dy) / 2, z - r * dz]} s={[w * 1.25, Math.max(0.05, y + r * dy), dz]} c={step} />)}
    </>
  );
};

// 관중석에서 반짝이는 휴대폰 불빛
const Twinkle: React.FC<{lt: number; n: number; w: number; y0: number; y1: number; z0: number; z1: number}> = ({lt, n, w, y0, y1, z0, z1}) => {
  const geo = useMemo(() => new THREE.SphereGeometry(0.17, 10, 8), []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({color: hdr("#FFFFFF", 3)}), []);
  const mats = Array.from({length: n}, (_, i) => {
    const k = rand(i + 3);
    const on = Math.max(0, Math.sin(lt * (2.4 + rand(i) * 3) + i * 9)) ** 3;
    return M((rand(i + 60) - 0.5) * w, y0 + (y1 - y0) * k + 1.2, z0 + (z1 - z0) * k + 0.3, 0, [on + 0.001, on + 0.001, on + 0.001]);
  });
  return <Many geo={geo} mat={mat} mats={mats} />;
};

const Plant: React.FC<{p: V3; s?: number; dark: boolean}> = ({p, s = 1, dark}) => (
  <group position={p} scale={s}>
    <mesh position={[0, 0.22, 0]}>
      <cylinderGeometry args={[0.24, 0.17, 0.44, 20]} />
      <meshStandardMaterial color={dark ? "#3C4260" : "#FFFFFF"} roughness={0.6} />
    </mesh>
    {[0, 1, 2, 3, 4, 5, 6].map((i) => (
      <mesh key={i} position={[Math.sin(i * 2.4) * 0.2, 0.72 + (i % 3) * 0.2, Math.cos(i * 2.4) * 0.16]} rotation={[Math.cos(i * 2.4) * 0.6, 0, -Math.sin(i * 2.4) * 0.6]} scale={[0.13, 0.42, 0.05]}>
        <sphereGeometry args={[1, 14, 10]} />
        <meshStandardMaterial color={i % 2 ? "#3FA35B" : "#2F8649"} roughness={0.7} />
      </mesh>
    ))}
  </group>
);

type SP = {v: Visual; theme: Theme; lt: number};

// ---------- 장소들 (바닥 y=0, 인물은 원점, 카메라는 앞쪽 10만큼) ----------
const Ballpark: React.FC<SP> = ({v, theme, lt}) => {
  const dark = theme.dark;
  const grass = useMemo(() => stripes(dark ? "#23803A" : "#4FB35F", dark ? "#1C6B30" : "#43A254", [1, 9]), [dark]);
  const dirt = dark ? "#A9683F" : "#D79A6B";
  const bat = v.do === "swing" || v.hold === "bat";
  const cheer = v.do === "cheer" || v.hold === "trophy" ? 1.3 : ["throw", "swing"].includes(v.do ?? "") ? 0.7 : 0.3;
  return (
    <>
      <Ground map={grass} w={90} z0={-28} z1={12} />
      {/* 내야 흙과 베이스, 인물 발밑의 마운드(타자면 타석) */}
      <Disc r={9.5} p={[0, 0.005, -11]} s={[1.5, 0.42, 1]} c={dirt} />
      <Disc r={2.5} p={[0, 0.012, 0.1]} s={[1.15, 0.8, 1]} c={dirt} />
      {[-7.2, 7.2].map((x) => <B key={x} p={[x, 0.05, -10.6]} s={[0.7, 0.1, 0.7]} c="#FFFFFF" />)}
      {bat ? (
        [-1.35, 1.35].map((x) => <B key={x} p={[x, 0.02, 0.1]} s={[0.07, 0.012, 2.4]} c="#FFFFFF" />)
      ) : (
        <B p={[0, 0.03, 0.42]} s={[0.9, 0.05, 0.16]} c="#FFFFFF" />
      )}
      {/* 외야 담장과 관중석 */}
      <B p={[0, 0.75, -27.6]} s={[90, 1.5, 0.4]} c={dark ? "#0F3D6E" : "#3E7FB8"} />
      <B p={[0, 1.55, -27.5]} s={[90, 0.14, 0.45]} c="#FFD23F" glow={dark ? 1.4 : 1} />
      <Crowd lt={lt} rows={11} n={46} w={46} y={1.1} z={-29} dy={0.72} dz={1.2} size={1.15} step={dark ? "#1A2238" : "#C9D0DE"} cheer={cheer} colors={[theme.accent, "#FFFFFF", "#E9EDF5", "#E8433B", "#F4C542", "#3D7BE8", dark ? "#39415C" : "#8E9AB8"]} />
      {dark && <Twinkle lt={lt} n={46} w={42} y0={1.1} y1={8.6} z0={-28.6} z1={-41} />}
      {/* 조명탑 불빛 */}
      {[-9.5, 9.5].map((x) => <Halo key={x} p={[x, 7.2, -30]} size={dark ? 17 : 9} c={dark ? "#DDE8FF" : "#FFF6DA"} o={dark ? 0.9 : 0.5} />)}
    </>
  );
};

const Pitch: React.FC<SP> = ({v, theme, lt}) => {
  const dark = theme.dark;
  const grass = useMemo(() => stripes(dark ? "#23803A" : "#4FB35F", dark ? "#1B6A2F" : "#41A052", [1, 6]), [dark]);
  const net = useMemo(() => canvasTex(512, 256, (g) => {
    g.strokeStyle = "rgba(255,255,255,0.8)";
    g.lineWidth = 2;
    for (let x = 0; x <= 512; x += 18) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
    for (let y = 0; y <= 256; y += 18) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
  }), []);
  const led = useMemo(() => canvasTex(1024, 64, (g) => {
    for (let i = 0; i < 16; i++) { g.fillStyle = [theme.accent, "#FFFFFF", "#1B2A55", theme.accent][i % 4]; g.fillRect(i * 64, 0, 64, 64); }
  }, [3, 1]), [theme.accent]);
  led.offset.x = lt * 0.03;
  const cheer = v.do === "cheer" || v.hold === "trophy" ? 1.3 : v.do === "kick" ? 0.8 : 0.35;
  const gz = -22;
  return (
    <>
      <Ground map={grass} w={90} z0={-30} z1={12} />
      {/* 골문과 벌칙 구역 */}
      <B p={[0, 0.02, gz + 7]} s={[17, 0.01, 0.16]} c="#FFFFFF" />
      {[-8.5, 8.5].map((x) => <B key={x} p={[x, 0.02, gz + 3.5]} s={[0.14, 0.01, 7]} c="#FFFFFF" />)}
      <B p={[0, 0.02, gz]} s={[60, 0.01, 0.16]} c="#FFFFFF" />
      {[-4.8, 4.8].map((x) => <B key={x} p={[x, 1.65, gz]} s={[0.16, 3.3, 0.16]} c="#FFFFFF" glow={1.1} />)}
      <B p={[0, 3.3, gz]} s={[9.76, 0.16, 0.16]} c="#FFFFFF" glow={1.1} />
      <mesh position={[0, 1.62, gz - 1.6]}>
        <planeGeometry args={[9.6, 3.2]} />
        <meshBasicMaterial map={net} transparent opacity={0.5} depthWrite={false} />
      </mesh>
      <B p={[0, 0.6, -27.5]} s={[70, 1.2, 0.3]} c="#FFFFFF" map={led} glow={dark ? 1.3 : 1} />
      <Crowd lt={lt} rows={11} n={44} w={46} y={1.1} z={-29.4} dy={0.72} dz={1.2} size={1.15} step={dark ? "#1A2238" : "#C9D0DE"} cheer={cheer} colors={[theme.accent, theme.accent, "#FFFFFF", "#E9EDF5", "#3D7BE8", "#F4C542", dark ? "#39415C" : "#8E9AB8"]} />
      {dark && <Twinkle lt={lt} n={40} w={42} y0={1.1} y1={8.6} z0={-29} z1={-41} />}
      {[-9.5, 9.5].map((x) => <Halo key={x} p={[x, 7.2, -30]} size={dark ? 17 : 9} c={dark ? "#DDE8FF" : "#FFF6DA"} o={dark ? 0.9 : 0.5} />)}
    </>
  );
};

const Arena: React.FC<SP> = ({v, theme, lt}) => {
  const dark = theme.dark;
  const floor = useMemo(() => planks(dark ? "#9C6334" : "#D9A469", dark ? "#7A4A24" : "#BC8950", [15, 3]), [dark]);
  const cheer = v.do === "cheer" || v.hold === "trophy" ? 1.3 : ["shoot", "dribble", "swing", "smash"].includes(v.do ?? "") ? 0.8 : 0.3;
  return (
    <>
      <Ground map={floor} w={44} z0={-12} z1={12} rough={0.35} metal={0.05} />
      <B p={[0, 0.012, -5.4]} s={[44, 0.01, 0.12]} c="#FFFFFF" />
      <B p={[0, 0.42, -12]} s={[44, 0.84, 0.25]} c={theme.accent} glow={dark ? 1.5 : 0.8} />
      <Crowd lt={lt} rows={10} n={38} w={30} y={0.8} z={-13} dy={0.58} dz={0.95} size={0.86} step={dark ? "#141A2B" : "#D8D3E4"} cheer={cheer} colors={[theme.accent, "#FFFFFF", "#D9DFEC", "#E8433B", "#3D7BE8", "#F4C542", dark ? "#333B55" : "#9AA3BC"]} />
      {dark && <Twinkle lt={lt} n={34} w={24} y0={0.8} y1={6} z0={-12.8} z1={-21} />}
      {[-4.2, 4.2].map((x) => <Halo key={x} p={[x, 4.6, -9]} size={8} c={dark ? "#E3EBFF" : "#FFF6DA"} o={dark ? 0.75 : 0.4} />)}
    </>
  );
};

const Press: React.FC<SP> = ({v, theme}) => {
  const dark = theme.dark;
  const sport = ["athlete", "athlete_cap", "basketball", "soccer", "coach", "racket"].includes(v.who ?? "");
  const wall = useMemo(() => canvasTex(1400, 900, (g) => {
    const base = sport ? (dark ? "#16203E" : "#F4F6FB") : dark ? "#123062" : "#3F72BD";
    const l = g.createLinearGradient(0, 0, 0, 900);
    l.addColorStop(0, base);
    l.addColorStop(1, dark ? "#0A1530" : sport ? "#DDE4F2" : "#2F5C9F");
    g.fillStyle = l;
    g.fillRect(0, 0, 1400, 900);
    // 인터뷰 벽: 빈 도형 무늬 (실제 후원사·구단 표시는 쓰지 않는다)
    const cell = sport ? 140 : 175;
    for (let r = 0; r < 7; r++)
      for (let c = 0; c < 11; c++) {
        const x = c * cell + (r % 2 ? cell / 2 : 0), y = r * cell * 0.86 + 60;
        g.globalAlpha = sport ? 0.95 : 0.2;
        g.fillStyle = sport ? ((r + c) % 2 ? theme.accent : dark ? "#E9EEFA" : "#24407A") : "#FFFFFF";
        const k = (r * 3 + c) % 3;
        g.beginPath();
        if (k === 0) g.arc(x, y, 25, 0, Math.PI * 2);
        else if (k === 1) g.roundRect(x - 42, y - 17, 84, 34, 17);
        else { g.moveTo(x, y - 27); g.lineTo(x + 30, y + 24); g.lineTo(x - 30, y + 24); g.closePath(); }
        g.fill();
      }
    g.globalAlpha = 1;
  }), [dark, sport, theme.accent]);
  const cloth = useMemo(() => [folds("#F2F4F8", dark), folds(theme.accent, dark)], [dark, theme.accent]);
  return (
    <>
      <Ground c={dark ? "#1A2747" : "#8FA9D0"} w={20} z0={-2.7} z1={12} />
      <mesh position={[0, 2.6, -2.7]}>
        <planeGeometry args={[8.2, 5.4]} />
        <meshStandardMaterial map={wall} roughness={0.8} />
      </mesh>
      {!sport && [-1.72, 1.72].map((x, i) => (
        <group key={x} position={[x, 0, -2.1]}>
          <B p={[0, 1.6, 0]} s={[0.05, 3.2, 0.05]} c="#D9B65A" rough={0.3} />
          <mesh position={[(i ? -1 : 1) * 0.17, 1.95, 0.04]} rotation={[0, 0, (i ? -1 : 1) * 0.05]}>
            <boxGeometry args={[0.34, 1.7, 0.12]} />
            <meshStandardMaterial map={cloth[i]} roughness={0.7} />
          </mesh>
        </group>
      ))}
      {[-1.5, 1.5].map((x) => <Halo key={x} p={[x, 2.9, -2.3]} size={4.2} c="#CFE0FF" o={dark ? 0.4 : 0.25} />)}
    </>
  );
};

// 나무 벽 방: 의사봉을 치는 위원장석·재판정
const Bench: React.FC<SP> = ({theme}) => {
  const dark = theme.dark;
  const wood = dark ? "#5A3A24" : "#C08A5C";
  const cloth = useMemo(() => [folds("#F2F4F8", dark), folds(theme.accent, dark)], [dark, theme.accent]);
  return (
    <>
      <Ground c={dark ? "#2A1D2E" : "#B98C8C"} w={20} z0={-3.4} z1={12} />
      <B p={[0, 2.7, -3.5]} s={[12, 5.4, 0.2]} c={wood} rough={0.55} />
      {Array.from({length: 13}, (_, i) => <B key={i} p={[(i - 6) * 0.62, 2.7, -3.36]} s={[0.1, 5.4, 0.1]} c={dark ? "#7A5236" : "#DDAE82"} rough={0.45} />)}
      <B p={[0, 0.5, -3.3]} s={[12, 1.0, 0.16]} c={dark ? "#442A19" : "#A8744A"} rough={0.5} />
      {/* 등받이 높은 의자 */}
      <B p={[0, 1.55, -1.1]} s={[1.75, 2.5, 0.22]} c={dark ? "#4C1D26" : "#A2434F"} rough={0.45} />
      <B p={[0, 2.84, -1.1]} s={[1.85, 0.12, 0.26]} c="#C9A04E" rough={0.35} />
      {[-2.05, 2.05].map((x, i) => (
        <group key={x} position={[x, 0, -2.7]}>
          <B p={[0, 1.7, 0]} s={[0.05, 3.4, 0.05]} c="#D9B65A" rough={0.3} />
          <mesh position={[(i ? -1 : 1) * 0.17, 2.05, 0.04]} rotation={[0, 0, (i ? -1 : 1) * 0.05]}>
            <boxGeometry args={[0.36, 1.8, 0.12]} />
            <meshStandardMaterial map={cloth[i]} roughness={0.7} />
          </mesh>
        </group>
      ))}
      {[-1.6, 1.6].map((x) => <Halo key={x} p={[x, 2.7, -3]} size={3.4} c="#FFD9A0" o={dark ? 0.5 : 0.25} />)}
    </>
  );
};

// 의석이 부채꼴로 놓인 회의장 (의장석 쪽에서 본 모습)
const Hall: React.FC<SP> = ({theme, lt}) => {
  const dark = theme.dark;
  const wood = dark ? "#8A5F3E" : "#CB9A6C";
  return (
    <>
      <Ground c={dark ? "#1C3358" : "#9DB9E2"} w={40} z0={-20} z1={12} />
      <Crowd lt={lt} rows={8} n={13} w={17} y={0} z={-5} dy={0.5} dz={1.5} fan={0.03} desk={wood} step={dark ? "#132444" : "#7F9CCB"} fill={0.9} colors={["#1F2433", "#2A3148", "#3A3F4F", "#1B2B45", "#4A4F5E", "#59382F"]} />
      <B p={[0, 4, -18]} s={[40, 9, 0.3]} c={dark ? "#4B3322" : "#E4CBB0"} />
      {Array.from({length: 15}, (_, i) => <B key={i} p={[(i - 7) * 1.5, 5.2, -17.7]} s={[0.5, 4.2, 0.1]} c={dark ? "#FFDCA6" : "#FFFFFF"} glow={dark ? 0.8 : 1} />)}
    </>
  );
};

const Trading: React.FC<SP> = ({theme, lt}) => {
  const dark = theme.dark;
  const screens = useMemo(() => [3, 7, 12, 19, 24, 31].map(chartScreen), []);
  return (
    <>
      <Ground c={dark ? "#14204A" : "#C9D0E6"} w={30} z0={-7} z1={12} rough={0.55} />
      <B p={[0, 2.8, -7.2]} s={[24, 6, 0.2]} c={dark ? "#0E1530" : "#E8E4F2"} />
      {screens.map((map, i) => {
        const c = i % 3, r = Math.floor(i / 3);
        return (
          <group key={i} position={[(c - 1) * 2.95, 1.35 + r * 1.75, -7]} rotation={[0, (1 - c) * 0.14, 0]}>
            <B p={[0, 0, -0.05]} s={[2.85, 1.66, 0.08]} c="#10141F" />
            <mesh>
              <planeGeometry args={[2.7, 1.52]} />
              <meshBasicMaterial map={map} color={hdr("#FFFFFF", (dark ? 1.35 : 1.15) + 0.15 * Math.sin(lt * 3 + i * 2))} />
            </mesh>
          </group>
        );
      })}
      <B p={[0, 0.3, -6.9]} s={[24, 0.09, 0.05]} c={theme.accent} glow={2} />
      {/* 화면 앞에 앉은 사람들과 모니터 */}
      <Crowd lt={lt} rows={2} n={9} w={11.5} y={0} z={-5} dy={0} dz={-1.5} desk={dark ? "#2B3558" : "#C6CCE2"} fill={0.8} colors={["#E9EDF5", "#2A3557", "#5E6B8F", "#BFD2F2"]} />
      {[-3.3, -2.05, 2.05, 3.3].map((x, i) => (
        <group key={x} position={[x, 1.15, -3.0]}>
          <B p={[0, 0, -0.02]} s={[0.98, 0.6, 0.05]} c="#10141F" />
          <mesh position={[0, 0, 0.02]}>
            <planeGeometry args={[0.92, 0.54]} />
            <meshBasicMaterial map={screens[i]} />
          </mesh>
        </group>
      ))}
      <Halo p={[0, 2.4, -6.4]} size={9} c={dark ? "#4E7BFF" : "#FFFFFF"} o={0.22} />
    </>
  );
};

const Office: React.FC<SP> = ({theme, lt}) => {
  const dark = theme.dark;
  const city = useMemo(() => skyline(dark), [dark]);
  const floor = useMemo(() => planks(dark ? "#4A3A33" : "#D9B78F", dark ? "#2C211D" : "#B58F66", [4, 3]), [dark]);
  const screen = useMemo(() => chartScreen(5), []);
  const frame = dark ? "#2A3148" : "#FFFFFF";
  return (
    <>
      <Ground map={floor} w={20} z0={-5} z1={12} rough={0.5} />
      <mesh position={[0, 4.2, -15]}>
        <planeGeometry args={[25, 12.5]} />
        <meshBasicMaterial map={city} color={hdr("#FFFFFF", dark ? 1.25 : 1)} />
      </mesh>
      <B p={[0, 0.28, -5]} s={[20, 0.56, 0.2]} c={dark ? "#20273C" : "#F1ECE6"} />
      {[-4.8, -3.2, -1.6, 0, 1.6, 3.2, 4.8].map((x) => <B key={x} p={[x, 2.6, -5]} s={[0.09, 5.2, 0.14]} c={frame} />)}
      {[0.6, 3.25].map((y) => <B key={y} p={[0, y, -5]} s={[20, 0.1, 0.16]} c={frame} />)}
      {/* 책상과 모니터 */}
      <B p={[1.95, 0.88, -2.7]} s={[1.9, 0.08, 0.85]} c={dark ? "#8A6244" : "#FFFFFF"} rough={0.4} />
      {[1.15, 2.75].map((x) => <B key={x} p={[x, 0.43, -2.7]} s={[0.07, 0.86, 0.7]} c={dark ? "#30384F" : "#D5D9E4"} />)}
      <B p={[1.9, 1.42, -2.85]} s={[1.02, 0.64, 0.05]} c="#1A1E2A" />
      <mesh position={[1.9, 1.42, -2.81]}>
        <planeGeometry args={[0.95, 0.57]} />
        <meshBasicMaterial map={screen} color={hdr("#FFFFFF", 1.2)} />
      </mesh>
      <B p={[1.9, 1.02, -2.85]} s={[0.09, 0.22, 0.07]} c="#8C94A6" />
      <Plant p={[-1.95, 0, -2.6]} s={1.45} dark={dark} />
      {dark && [-2.6, 2.6].map((x) => <Halo key={x} p={[x, 3.2, -4.4]} size={3.2} c="#FFD9A0" o={0.35 + 0.02 * Math.sin(lt)} />)}
    </>
  );
};

const SHELF = ["#FF8FA8", "#8E7BFF", "#54C7A8", "#FFC957", "#5CA8FF", "#FF9F5A", "#FFFFFF"];
const Room: React.FC<SP> = ({v, theme, lt}) => {
  const dark = theme.dark;
  const lab = v.who === "engineer" || v.who === "tech_ceo"; // 개발자: 창문·책장 대신 화면과 서버
  const city = useMemo(() => skyline(dark), [dark]);
  const floor = useMemo(() => planks(dark ? "#3A3040" : "#E3BE92", dark ? "#231C2A" : "#C0966A", [4, 3]), [dark]);
  const code = useMemo(() => canvasTex(512, 384, (g) => {
    g.fillStyle = "#0B1230";
    g.fillRect(0, 0, 512, 384);
    for (let i = 0; i < 13; i++) {
      let x = 22 + Math.floor(rand(i * 5) * 4) * 26;
      for (let k = 0; k < 4 && x < 440; k++) {
        const w = 26 + rand(i * 13 + k) * 90;
        g.fillStyle = ["#7DD3FC", "#C4B5FD", "#86EFAC", "#FDE68A", "#F9A8D4"][Math.floor(rand(i * 7 + k * 3) * 5)];
        g.fillRect(x, 20 + i * 27, w, 12);
        x += w + 12;
      }
    }
  }), []);
  const wall = dark ? "#1E2340" : "#F3E4F0";
  const wood = dark ? "#6B4C38" : "#FFFFFF";
  return (
    <>
      <Ground map={floor} w={16} z0={-4.2} z1={12} rough={0.5} />
      <Disc r={1.95} p={[0, 0.012, 0.15]} s={[1.05, 0.72, 1]} c={dark ? "#39407A" : "#CFC2FF"} />
      <B p={[0, 2.6, -4.3]} s={[16, 5.4, 0.2]} c={wall} />
      <B p={[0, 0.12, -4.16]} s={[16, 0.24, 0.08]} c={dark ? "#2B3156" : "#FFFFFF"} />
      {/* 머리 뒤의 둥근 조명 */}
      <mesh position={[0, 1.9, -4.05]}>
        <torusGeometry args={[1.02, 0.055, 12, 72]} />
        <meshBasicMaterial color={hdr(theme.accent, dark ? 3.2 : 1.25)} />
      </mesh>
      <Halo p={[0, 1.9, -3.95]} size={4.4} c={theme.accent} o={dark ? 0.4 : 0.14} />
      {lab ? (
        <group position={[-1.95, 1.85, -4.05]}>
          <B p={[0, 0, -0.04]} s={[1.75, 1.36, 0.08]} c="#171C2E" />
          <mesh position={[0, 0, 0.02]}>
            <planeGeometry args={[1.64, 1.24]} />
            <meshBasicMaterial map={code} color={hdr("#FFFFFF", dark ? 1.5 : 1.15)} />
          </mesh>
        </group>
      ) : (
        <group position={[-1.95, 1.95, -4.1]}>
          <mesh>
            <planeGeometry args={[1.6, 1.75]} />
            <meshBasicMaterial map={city} color={hdr("#FFFFFF", dark ? 1.2 : 1.05)} />
          </mesh>
          {[-0.8, 0, 0.8].map((x) => <B key={x} p={[x, 0, 0.04]} s={[0.07, 1.85, 0.08]} c={dark ? "#3A4164" : "#FFFFFF"} />)}
          {[-0.9, 0.9].map((y) => <B key={y} p={[0, y, 0.04]} s={[1.72, 0.08, 0.1]} c={dark ? "#3A4164" : "#FFFFFF"} />)}
        </group>
      )}
      {/* 낮은 장과 화분 */}
      <B p={[-2.0, 0.42, -3.75]} s={[1.9, 0.84, 0.6]} c={dark ? "#4B3A55" : "#FFD9C2"} rough={0.5} />
      <Plant p={[-2.35, 0.84, -3.7]} s={0.72} dark={dark} />
      <B p={[-1.55, 0.98, -3.7]} s={[0.5, 0.28, 0.32]} c={theme.accent} />
      {lab ? (
        <group position={[2.0, 0, -3.8]}>
          <B p={[0, 1.45, 0]} s={[1.35, 2.9, 0.6]} c={dark ? "#20263C" : "#59607A"} rough={0.4} />
          {Array.from({length: 9}, (_, r) => (
            <group key={r} position={[0, 0.3 + r * 0.3, 0.31]}>
              <B p={[0, 0, 0]} s={[1.2, 0.22, 0.03]} c={dark ? "#2F3757" : "#7A829E"} />
              {[0, 1, 2, 3, 4].map((k) => <B key={k} p={[-0.45 + k * 0.13, 0, 0.03]} s={[0.05, 0.05, 0.02]} c={k % 2 ? "#5CFFB0" : theme.accent} glow={Math.sin(lt * (5 + k) + r * 3 + k) > 0 ? 4 : 0.5} />)}
            </group>
          ))}
        </group>
      ) : (
        <group position={[1.98, 0, -3.95]}>
          {[-0.85, 0.85].map((x) => <B key={x} p={[x, 1.5, 0]} s={[0.07, 3.0, 0.42]} c={wood} />)}
          {[0.3, 0.98, 1.66, 2.34, 2.98].map((y, r) => (
            <group key={y}>
              <B p={[0, y, 0]} s={[1.76, 0.06, 0.42]} c={wood} />
              {r < 4 && Array.from({length: 7}, (_, k) => {
                const h = 0.26 + rand(r * 17 + k) * 0.24;
                if (rand(r * 31 + k * 3) < 0.2) return null;
                const c = SHELF[Math.floor(rand(r * 13 + k * 5) * SHELF.length)];
                return rand(r * 7 + k * 11) < 0.25 ? (
                  <mesh key={k} position={[-0.66 + k * 0.22, y + 0.17, 0.05]}>
                    <sphereGeometry args={[0.13, 16, 12]} />
                    <meshStandardMaterial color={c} roughness={0.5} />
                  </mesh>
                ) : (
                  <B key={k} p={[-0.66 + k * 0.22, y + 0.03 + h / 2, 0.02]} s={[0.15, h, 0.26]} c={c} />
                );
              })}
            </group>
          ))}
        </group>
      )}
    </>
  );
};

const Street: React.FC<SP> = ({theme, lt}) => {
  const dark = theme.dark;
  const walls = useMemo(() => [0, 1, 2, 3, 4, 5].map((k) => facade(k, dark)), [dark]);
  const sky = useMemo(() => skyline(dark), [dark]);
  return (
    <>
      <Ground c={dark ? "#1D2233" : "#8D94A6"} w={40} z0={-46} z1={12} rough={0.7} />
      {[-1, 1].map((sd) => <B key={sd} p={[sd * 4.1, 0.06, -20]} s={[2.6, 0.12, 52]} c={dark ? "#3A4058" : "#D9D5CC"} />)}
      {/* 횡단보도 */}
      {Array.from({length: 9}, (_, k) => <B key={k} p={[(k - 4) * 0.72, 0.012, 0.1]} s={[0.4, 0.012, 2.6]} c="#FFFFFF" />)}
      {Array.from({length: 8}, (_, k) => <B key={k} p={[0, 0.012, -5 - k * 4]} s={[0.14, 0.012, 1.8]} c="#FFE9A8" />)}
      <mesh position={[0, 7, -48]}>
        <planeGeometry args={[60, 24]} />
        <meshBasicMaterial map={sky} />
      </mesh>
      {[-1, 1].map((sd) => Array.from({length: 7}, (_, k) => {
        const h = 6 + rand(k * 5 + sd) * 7;
        const c = ["#FF6B6B", "#FFC94D", "#4DB8FF", "#6EE7A8", theme.accent][Math.floor(rand(k * 9 + sd * 2 + 3) * 5)];
        return (
          <group key={`${sd}${k}`} position={[sd * 5.6, 0, -5 - k * 6]}>
            <B p={[0, h / 2, 0]} s={[3.4, h, 5.6]} c="#FFFFFF" map={walls[(k * 2 + (sd > 0 ? 1 : 0)) % 6]} glow={dark ? 0.9 : 0.95} />
            <B p={[-sd * 2.0, 1.9, 0]} s={[0.9, 0.12, 4.6]} c={c} r={[0, 0, sd * 0.25]} glow={dark ? 0.9 : 1} />
            <B p={[-sd * 2.05, 2.75, 1.6]} s={[0.5, 0.95, 0.12]} c={c} glow={dark ? 2.6 : 1.05} />
          </group>
        );
      }))}
      {/* 가로등과 지나가는 사람들 */}
      {[-1, 1].map((sd) => [0, 1, 2].map((k) => (
        <group key={`l${sd}${k}`} position={[sd * 2.95, 0, -4 - k * 8]}>
          <B p={[0, 1.9, 0]} s={[0.07, 3.8, 0.07]} c="#3A4158" />
          {dark && <Halo p={[0, 3.7, 0]} size={2.8} c="#FFD9A0" o={0.8} />}
        </group>
      )))}
      {[0, 1, 2, 3, 4].map((k) => {
        const sd = k % 2 ? 1 : -1;
        const z = -6 - ((k * 4.7 + lt * 0.9) % 20);
        const swing = Math.sin(lt * 7 + k * 2) * 0.16;
        return (
          <group key={k} position={[sd * (3.5 + 0.4 * rand(k)), 0.1, z]}>
            <B p={[0, 1.35, 0]} s={[0.62, 0.8, 0.36]} c={SHELF[k]} />
            <B p={[0, 1.98, 0]} s={[0.42, 0.42, 0.42]} c="#3A2A20" />
            {[-0.15, 0.15].map((x, i) => <B key={x} p={[x, 0.48, i ? swing : -swing]} s={[0.24, 0.96, 0.26]} c="#2B3450" />)}
          </group>
        );
      })}
    </>
  );
};

const Fab: React.FC<SP> = ({v, theme, lt}) => (
  <group position={[0, 0, -2.4]}>
    <Factory v={{...v, board: []}} theme={theme} lt={lt} />
  </group>
);

// base: 배경이 바닥과 만나는 높이(화면 px, 여기부터 다 흐리다), blur: 흐린 정도, sky: 빈 곳의 색
type Cfg = {C: React.FC<SP>; base: number; blur: number; sky: [string, string]; fog: [number, number]; sun: [number, number]};
const SETS: Record<ActPlace, Cfg> = {
  ballpark: {C: Ballpark, base: 830, blur: 6.5, sky: ["#0A1430", "#8CC9FF"], fog: [26, 95], sun: [2.0, 1.55]},
  pitch: {C: Pitch, base: 830, blur: 6.5, sky: ["#0A1430", "#8CC9FF"], fog: [26, 95], sun: [2.0, 1.55]},
  arena: {C: Arena, base: 890, blur: 6, sky: ["#0B0F1E", "#EDE8F6"], fog: [20, 60], sun: [1.6, 1.3]},
  press: {C: Press, base: 1110, blur: 4, sky: ["#0A1530", "#C7D7F0"], fog: [30, 60], sun: [1.6, 1.3]},
  bench: {C: Bench, base: 1090, blur: 4, sky: ["#1C120C", "#E9D2BC"], fog: [30, 60], sun: [1.5, 1.2]},
  assembly: {C: Hall, base: 1010, blur: 5.5, sky: ["#141B2E", "#EFE4D6"], fog: [18, 60], sun: [1.5, 1.25]},
  exchange: {C: Trading, base: 1040, blur: 5, sky: ["#070B18", "#E8E4F2"], fog: [24, 60], sun: [1.2, 1.15]},
  office: {C: Office, base: 1040, blur: 5, sky: ["#0B1430", "#CBE8FF"], fog: [30, 80], sun: [1.3, 1.3]},
  room: {C: Room, base: 1060, blur: 4.5, sky: ["#12162A", "#F6E9F4"], fog: [30, 60], sun: [1.3, 1.25]},
  street: {C: Street, base: 1010, blur: 6, sky: ["#0B1430", "#A9D8FF"], fog: [20, 80], sun: [1.2, 1.4]},
  factory: {C: Fab, base: 1010, blur: 5, sky: ["#1A1E28", "#F1F2F7"], fog: [16, 46], sun: [0.8, 1.2]},
};

const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
// 사진기처럼 흐리게: 발밑은 또렷하고 멀수록 흐리다. 밝은 점은 동그란 빛망울로 번진다
const BLUR = `
uniform sampler2D map; uniform vec2 px; uniform float r; uniform float y0; uniform float y1; varying vec2 vUv;
void main(){
  float k = r * (0.12 + 0.88 * smoothstep(y0, y1, vUv.y));
  vec3 sum = vec3(0.0); float w = 0.0;
  for (int i = 0; i < 30; i++){
    float f = float(i) + 0.5;
    float a = f * 2.399963;
    vec3 c = min(texture2D(map, vUv + vec2(cos(a), sin(a)) * sqrt(f / 30.0) * k * px).rgb, vec3(12.0));
    float q = 1.0 + 1.5 * max(0.0, max(c.r, max(c.g, c.b)) - 0.9);
    sum += c * q; w += q;
  }
  gl_FragColor = vec4(sum / w, 1.0);
}`;
const SHOW = `
uniform sampler2D map; uniform float dim; uniform float sat; uniform float vig; varying vec2 vUv;
void main(){
  vec3 c = texture2D(map, vUv).rgb;
  c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, sat);
  float d = length((vUv - vec2(0.5, 0.47)) * vec2(1.0, 0.9));
  gl_FragColor = vec4(c * dim * (1.0 - vig * smoothstep(0.28, 0.78, d)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const W = 540, H = 960;

export const ActSet: React.FC<{kind: ActPlace; v: Visual; theme: Theme; lt: number; floorY: number}> = ({kind, v, theme, lt, floorY}) => {
  const {scene: root, camera} = useThree();
  const cfg = SETS[kind];
  const sky = cfg.sky[theme.dark ? 0 : 1];
  const o = useMemo(() => {
    const far = new THREE.Scene();
    const a = new THREE.WebGLRenderTarget(W, H, {type: THREE.HalfFloatType, samples: 4});
    const b = new THREE.WebGLRenderTarget(W, H, {type: THREE.HalfFloatType, depthBuffer: false});
    const blur = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: BLUR, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: {map: {value: a.texture}, px: {value: new THREE.Vector2(1 / W, 1 / H)}, r: {value: 5}, y0: {value: 0.33}, y1: {value: 0.45}},
    });
    const show = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: SHOW, depthTest: false, depthWrite: false,
      uniforms: {map: {value: b.texture}, dim: {value: 1}, sat: {value: 1}, vig: {value: 0.4}},
    });
    return {far, a, b, blur, show, quad: new FullScreenQuad(blur)};
  }, []);
  useEffect(() => () => {
    o.a.dispose();
    o.b.dispose();
    o.blur.dispose();
    o.show.dispose();
    o.quad.dispose();
  }, [o]);
  o.far.background = new THREE.Color(sky);
  o.far.fog = new THREE.Fog(sky, cfg.fog[0], cfg.fog[1]);
  o.far.environment = root.environment;
  o.far.environmentIntensity = theme.dark ? 0.32 : 0.3;
  useLayoutEffect(() => {   // 인물에 비치는 주변 빛도 낮춰 살색과 옷 색이 하얗게 날아가지 않게 (장면이 끝나면 되돌린다)
    const was = root.environmentIntensity;
    root.environmentIntensity = theme.dark ? 0.42 : 0.45;
    return () => {
      root.environmentIntensity = was;
    };
  }, [root, theme.dark]);
  // 걱정·부인·분노 장면은 배경이 가라앉고, 환호 장면은 밝아진다
  const low = ["worry", "facepalm", "shake_head", "angry"].includes(v.do ?? "") || ["worried", "angry"].includes(v.mood ?? "");
  const high = v.do === "cheer" || v.hold === "trophy";
  o.blur.uniforms.r.value = cfg.blur;
  o.blur.uniforms.y0.value = 1 - 1300 / 1920;
  o.blur.uniforms.y1.value = 1 - cfg.base / 1920;
  o.show.uniforms.dim.value = (theme.dark ? 0.82 : 0.9) * (low ? 0.62 : high ? 1.12 : 1);
  o.show.uniforms.sat.value = low ? 0.55 : 1;
  o.show.uniforms.vig.value = theme.dark ? 0.5 : 0.16;
  useFrame(({gl}) => {
    const was = gl.getRenderTarget();
    const auto = gl.shadowMap.autoUpdate;
    gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(o.a);
    gl.clear();
    gl.render(o.far, camera);
    gl.setRenderTarget(o.b);
    o.quad.render(gl);
    gl.setRenderTarget(was);
    gl.shadowMap.autoUpdate = auto;
  });
  const {C} = cfg;
  return (
    <>
      {createPortal(
        <group position={[0, floorY, 0]}>
          <ambientLight intensity={theme.dark ? 0.3 : 0.32} />
          <hemisphereLight args={["#FFFFFF", theme.dark ? "#33406B" : "#FFE9D2", theme.dark ? 0.45 : 0.42]} />
          <directionalLight position={[4, 9, 7]} intensity={cfg.sun[theme.dark ? 0 : 1]} />
          <C v={v} theme={theme} lt={lt} />
        </group>,
        o.far,
      )}
      <mesh renderOrder={-1000} frustumCulled={false} material={o.show}>
        <planeGeometry args={[2, 2]} />
      </mesh>
      {/* 인물 그림자가 떨어지는 바닥 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, floorY + 0.004, 0]} receiveShadow>
        <planeGeometry args={[14, 7]} />
        <shadowMaterial opacity={theme.dark ? 0.35 : 0.26} depthWrite={false} />
      </mesh>
      {high && <Confetti lt={lt} accent={theme.accent} floorY={floorY} />}
    </>
  );
};

// 환호·우승 장면에 흩날리는 종이 꽃가루
const Confetti: React.FC<{lt: number; accent: string; floorY: number}> = ({lt, accent, floorY}) => {
  const N = 90;
  const geo = useMemo(() => new THREE.PlaneGeometry(0.085, 0.13), []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({side: THREE.DoubleSide}), []);
  const colors = useMemo(() => Array.from({length: N}, (_, i) => new THREE.Color([accent, "#FFD23F", "#FFFFFF", "#FF5C7A", "#4DB8FF"][i % 5])), [accent]);
  const mats = Array.from({length: N}, (_, i) => {
    const fall = 5.2;
    const y = floorY + fall - ((rand(i + 2) * fall + lt * (0.9 + rand(i + 4) * 0.8)) % fall);
    const x = (rand(i) - 0.5) * 5 + Math.sin(lt * 1.7 + i) * 0.18;
    const z = -2.4 + rand(i + 9) * 3.8;
    const on = clamp((lt - 0.05) / 0.2, 0.001);
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(lt * (2 + rand(i) * 3) + i, i, lt * 1.4 + i)), new THREE.Vector3(on, on, on));
  });
  return <Many geo={geo} mat={mat} mats={mats} colors={colors} />;
};
