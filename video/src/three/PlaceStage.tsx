// place 장면: 뉴스가 일어나는 장소를 도형으로 짓고 카메라가 그 안으로 날아 들어간다.
// exchange(거래소 시세판 방) · stadium(경기장) · factory(반도체 공장 통로) · assembly(본회의장)
// 전광판 글자는 기획안의 board 값만 쓴다 (숫자를 지어내지 않는다: 비면 무늬만)
import {useThree} from "@react-three/fiber";
import React, {useLayoutEffect, useMemo, useRef} from "react";
import * as THREE from "three";
import {clamp, easeInOut, lerp, prog, rand} from "../anim";
import {FONT} from "../fonts";
import {DOWN, Theme, UP} from "../theme";
import type {Scene} from "../types";
import {glowTexture} from "./textures";

type V3 = [number, number, number];
type Shot = {from: V3; fromLook: V3; to: V3; toLook: V3; drift: V3};

export const PLACE_FLY = 2.4;

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

const tokColor = (tok: string, base: string) => (/▲|^\+/.test(tok) ? UP : /▼|^[-−]/.test(tok) ? DOWN : base);

// LED 전광판: 줄마다 글자, 등락 표시는 빨강(▲·+)·파랑(▼·−), 점 격자를 덮어 LED처럼
function boardTexture(lines: string[], o: {w: number; h: number; ink: string; bg: string; accent: string; big?: boolean}) {
  return canvasTex(o.w, o.h, (g) => {
    g.fillStyle = o.bg;
    g.fillRect(0, 0, o.w, o.h);
    const rows = lines.slice(0, 5);
    if (!rows.length) {
      // 글자 없이 움직이는 막대 무늬만
      for (let i = 0; i < 40; i++) {
        g.fillStyle = (i % 3 === 0 ? o.accent : i % 3 === 1 ? UP : DOWN) + "AA";
        const hh = (0.2 + rand(i) * 0.6) * o.h * 0.7;
        g.fillRect(40 + i * ((o.w - 80) / 40), o.h * 0.85 - hh, (o.w - 80) / 40 - 8, hh);
      }
    }
    const lh = o.h / Math.max(rows.length, o.big ? 2 : 3);
    rows.forEach((line, r) => {
      let size = Math.round(lh * (o.big && r === 0 ? 0.62 : 0.5));
      const y = lh * (r + 0.5) + (rows.length < (o.big ? 2 : 3) ? (o.h - lh * rows.length) / 2 : 0);
      g.font = `900 ${size}px ${FONT}`;
      while (size > 20 && g.measureText(line).width > o.w * 0.92) {
        size -= 4;
        g.font = `900 ${size}px ${FONT}`;
      }
      g.textBaseline = "middle";
      const toks = line.split(/(\s+)/);
      const total = g.measureText(line).width;
      let x = (o.w - total) / 2;
      for (const tk of toks) {
        g.fillStyle = tokColor(tk, r === 0 && o.big ? o.accent : o.ink);
        g.fillText(tk, x, y);
        x += g.measureText(tk).width;
      }
      if (r < rows.length - 1) {
        g.fillStyle = "rgba(255,255,255,0.08)";
        g.fillRect(o.w * 0.04, lh * (r + 1), o.w * 0.92, 3);
      }
    });
    // LED 점 격자
    g.fillStyle = "rgba(0,0,0,0.35)";
    for (let x = 0; x < o.w; x += 6) g.fillRect(x, 0, 2, o.h);
    for (let y = 0; y < o.h; y += 6) g.fillRect(0, y, o.w, 2);
  });
}

// 모니터 화면: 숫자 없는 캔들 무늬
export function chartScreen(seed: number) {
  return canvasTex(256, 160, (g) => {
    g.fillStyle = "#06101F";
    g.fillRect(0, 0, 256, 160);
    let y = 80;
    for (let i = 0; i < 22; i++) {
      const up = rand(seed * 31 + i) > 0.45;
      const h = 8 + rand(seed * 17 + i) * 26;
      y = clamp(y + (up ? -1 : 1) * rand(seed + i * 7) * 14, 30, 130);
      g.fillStyle = up ? UP : DOWN;
      g.fillRect(8 + i * 11, y - h / 2, 7, h);
      g.fillRect(11 + i * 11, y - h / 2 - 6, 1.5, h + 12);
    }
  });
}

// 같은 모양을 여러 개 (책상·의자·관중)
export const Many: React.FC<{geo: THREE.BufferGeometry; mat: THREE.Material; mats: THREE.Matrix4[]; colors?: THREE.Color[]}> = ({geo, mat, mats, colors}) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    mats.forEach((x, i) => m.setMatrixAt(i, x));
    if (colors) colors.forEach((c, i) => m.setColorAt(i, c));
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [mats, colors]);
  return <instancedMesh ref={ref} args={[geo, mat, Math.max(1, mats.length)]} frustumCulled={false} castShadow={false} receiveShadow={false} />;
};

export const M = (x: number, y: number, z: number, ry = 0, s: V3 = [1, 1, 1]) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(...s));

const Board: React.FC<{lines: string[]; w: number; h: number; pos: V3; rotY?: number; theme: Theme; big?: boolean; glow?: number}> = ({lines, w, h, pos, rotY = 0, theme, big, glow = 1}) => {
  const tex = useMemo(() => boardTexture(lines, {w: 1600, h: Math.round((1600 * h) / w), ink: "#FFE9B0", bg: "#05070D", accent: theme.accent, big}), [lines.join("|"), w, h, theme.accent, big]);
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      <mesh position={[0, 0, -0.06]}>
        <boxGeometry args={[w + 0.25, h + 0.25, 0.1]} />
        <meshStandardMaterial color="#111520" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial map={tex} toneMapped={false} color={new THREE.Color(glow, glow, glow)} />
      </mesh>
    </group>
  );
};

// ---------- 거래소 시세판 방 ----------
const Exchange: React.FC<{v: Scene["visual"]; theme: Theme; lt: number}> = ({v, theme, lt}) => {
  const dark = theme.dark;
  const lines = v.board ?? [];
  const desks = useMemo(() => {
    const out: THREE.Matrix4[] = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) out.push(M(-3.6 + c * 2.4, 0.38, 2.6 - r * 2.4));
    return out;
  }, []);
  const mons = useMemo(() => {
    const out: THREE.Matrix4[] = [];
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 4; c++)
        for (const dx of [-0.42, 0.42])
          out.push(new THREE.Matrix4().compose(new THREE.Vector3(-3.6 + c * 2.4 + dx, 1.08, 2.6 - r * 2.4 - 0.2), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, dx * -0.35, 0)), new THREE.Vector3(1, 1, 1)));
    return out;
  }, []);
  const deskGeo = useMemo(() => new THREE.BoxGeometry(1.9, 0.76, 0.85), []);
  const deskMat = useMemo(() => new THREE.MeshStandardMaterial({color: dark ? "#1C2233" : "#F4EEE6", roughness: 0.5, metalness: dark ? 0.4 : 0}), [dark]);
  const monGeo = useMemo(() => new THREE.PlaneGeometry(0.78, 0.48), []);
  const monMat = useMemo(() => new THREE.MeshBasicMaterial({map: chartScreen(3), toneMapped: false}), []);
  const tickerTex = useMemo(
    () =>
      canvasTex(2048, 186, (g) => {
        g.fillStyle = "#05070D";
        g.fillRect(0, 0, 2048, 186);
        g.font = `900 110px ${FONT}`;
        g.textBaseline = "middle";
        const text = lines.length ? lines.join("   ·   ") + "   ·   " : "";
        let x = 10;
        while (text && x < 2048) {
          for (const tk of text.split(/(\s+)/)) {
            g.fillStyle = tokColor(tk, "#FFE9B0");
            g.fillText(tk, x, 96);
            x += g.measureText(tk).width;
          }
        }
        g.fillStyle = "rgba(0,0,0,0.35)";
        for (let xx = 0; xx < 2048; xx += 6) g.fillRect(xx, 0, 2, 186);
      }, [1, 1]),
    [lines.join("|")],
  );
  tickerTex.offset.x = lt * 0.06;
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[30, 30]} />
        <meshStandardMaterial color={dark ? "#0A0E18" : "#E9E3F2"} roughness={0.22} metalness={dark ? 0.7 : 0.1} />
      </mesh>
      <mesh position={[0, 3.5, -8.2]}>
        <planeGeometry args={[16, 8]} />
        <meshStandardMaterial color={dark ? "#0B0F1A" : "#DCD6EA"} roughness={0.8} />
      </mesh>
      <Board lines={lines} w={4.6} h={3.0} pos={[0, 3.3, -8]} theme={theme} />
      <mesh position={[0, 1.45, -7.95]}>
        <planeGeometry args={[4.6, 0.42]} />
        <meshBasicMaterial map={tickerTex} toneMapped={false} />
      </mesh>
      {[-1, 1].map((sd) =>
        [0, 1, 2, 3, 4].map((k) => (
          <mesh key={`${sd}${k}`} position={[sd * 5.4, 3, -7 + k * 2.6]}>
            <boxGeometry args={[0.08, 5, 0.08]} />
            <meshBasicMaterial color={theme.accent} toneMapped={false} />
          </mesh>
        )),
      )}
      {[0, 1, 2, 3].map((k) => (
        <mesh key={k} position={[0, 8, 0 - k * 3]}>
          <boxGeometry args={[9, 0.06, 0.35]} />
          <meshBasicMaterial color={dark ? "#5E6FA8" : "#FFFFFF"} toneMapped={false} />
        </mesh>
      ))}
      <Many geo={deskGeo} mat={deskMat} mats={desks} />
      <Many geo={monGeo} mat={monMat} mats={mons} />
      <pointLight position={[0, 4, -5]} intensity={dark ? 30 : 18} distance={16} color="#FFE2A8" />
      <pointLight position={[0, 5, 4]} intensity={dark ? 14 : 20} distance={16} color={dark ? "#9FB4FF" : "#FFFFFF"} />
    </group>
  );
};

// ---------- 경기장 ----------
function fieldTexture(sport: string, accent: string) {
  if (sport === "basketball") {
    return canvasTex(1400, 760, (g) => {
      for (let i = 0; i < 40; i++) {
        const l = 0.5 + 0.5 * rand(i * 3.1);
        g.fillStyle = `rgb(${Math.round(196 + 22 * l)}, ${Math.round(140 + 18 * l)}, ${Math.round(84 + 14 * l)})`;
        g.fillRect(0, i * 19, 1400, 19);
      }
      g.strokeStyle = "#FFFFFF";
      g.lineWidth = 8;
      g.strokeRect(40, 40, 1320, 680);
      g.beginPath();
      g.moveTo(700, 40);
      g.lineTo(700, 720);
      g.stroke();
      g.beginPath();
      g.arc(700, 380, 90, 0, Math.PI * 2);
      g.stroke();
      for (const sd of [0, 1]) {
        const x = sd ? 1360 : 40;
        g.fillStyle = accent + "99";
        g.fillRect(sd ? x - 280 : x, 260, 280, 240);
        g.strokeRect(sd ? x - 280 : x, 260, 280, 240);
        g.beginPath();
        g.arc(x, 380, 330, sd ? Math.PI * 0.5 : -Math.PI * 0.5, sd ? Math.PI * 1.5 : Math.PI * 0.5);
        g.stroke();
      }
    });
  }
  if (sport === "baseball") {
    return canvasTex(1400, 1400, (g) => {
      for (let i = 0; i < 14; i++) {
        g.fillStyle = i % 2 ? "#2E8B3E" : "#34994A";
        g.fillRect(0, i * 100, 1400, 100);
      }
      g.fillStyle = "#C8875A";
      g.beginPath();
      g.moveTo(700, 1250);
      g.arc(700, 1250, 560, -Math.PI * 0.75, -Math.PI * 0.25);
      g.closePath();
      g.globalAlpha = 0.35;
      g.fill();
      g.globalAlpha = 1;
      g.fillStyle = "#C8875A";
      g.beginPath();
      g.moveTo(700, 1250);
      g.lineTo(950, 1000);
      g.lineTo(700, 750);
      g.lineTo(450, 1000);
      g.closePath();
      g.fill();
      g.fillStyle = "#34994A";
      g.beginPath();
      g.moveTo(700, 1180);
      g.lineTo(880, 1000);
      g.lineTo(700, 820);
      g.lineTo(520, 1000);
      g.closePath();
      g.fill();
      g.strokeStyle = "#FFFFFF";
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(700, 1250);
      g.lineTo(150, 700);
      g.moveTo(700, 1250);
      g.lineTo(1250, 700);
      g.stroke();
      g.fillStyle = "#FFFFFF";
      for (const [x, y] of [[700, 1250], [950, 1000], [700, 750], [450, 1000]]) g.fillRect(x - 12, y - 12, 24, 24);
    });
  }
  return canvasTex(1400, 900, (g) => {
    for (let i = 0; i < 14; i++) {
      g.fillStyle = i % 2 ? "#2F8F43" : "#37A04D";
      g.fillRect(i * 100, 0, 100, 900);
    }
    g.strokeStyle = "#FFFFFF";
    g.lineWidth = 7;
    g.strokeRect(40, 40, 1320, 820);
    g.beginPath();
    g.moveTo(700, 40);
    g.lineTo(700, 860);
    g.stroke();
    g.beginPath();
    g.arc(700, 450, 110, 0, Math.PI * 2);
    g.stroke();
    for (const sd of [0, 1]) {
      const x = sd ? 1360 : 40;
      g.strokeRect(sd ? x - 210 : x, 220, 210, 460);
      g.strokeRect(sd ? x - 80 : x, 340, 80, 220);
    }
  });
}

export const fieldSize = (sport?: string) => (sport === "basketball" ? {fw: 14, fd: 7.6, tiers: 5} : sport === "baseball" ? {fw: 16, fd: 16, tiers: 6} : {fw: 18, fd: 11.6, tiers: 7});

const Stadium: React.FC<{v: Scene["visual"]; theme: Theme; lt: number}> = ({v, theme, lt}) => {
  const dark = theme.dark;
  const sport = v.sport ?? "soccer";
  const arena = sport === "basketball";
  const {fw, fd, tiers} = fieldSize(sport);
  const field = useMemo(() => fieldTexture(sport, theme.accent), [sport, theme.accent]);
  const {steps, seats, seatColors} = useMemo(() => {
    const steps: THREE.Matrix4[] = [];
    const seats: {x: number; y: number; z: number; a: number}[] = [];
    const seatColors: THREE.Color[] = [];
    const neutral = dark ? ["#2A2F3B", "#3B4150", "#4A5060"] : ["#D9D4E6", "#C9C3D8", "#EDEAF4"];
    const loud = [theme.accent, "#FFFFFF", "#E8233B", "#2B6BFF"];
    const rx0 = fw / 2 + 1.6, rz0 = fd / 2 + 1.6;
    for (let k = 0; k < tiers; k++) {
      const rx = rx0 + k * 1.15, rz = rz0 + k * 1.15;
      const y = 0.45 + k * 0.62;
      const n = 72 + k * 6;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const x = ca * rx, z = sa * rz;
        const seg = ((2 * Math.PI) / n) * Math.max(rx, rz) * 1.05;
        steps.push(M(x, y / 2, z, -a + Math.PI / 2, [seg, y, 1.15]));
        for (let row = 0; row < 2; row++)
          for (let s = 0; s < 3; s++) {
            const off = (s - 1) * (seg / 3);
            const rad = row ? 0.28 : -0.22;
            seats.push({x: x + ca * rad - sa * off, y: y + 0.16, z: z + sa * rad + ca * off, a});
            const r = rand(k * 997 + i * 13 + s * 5 + row * 3);
            seatColors.push(new THREE.Color(r < 0.55 ? neutral[Math.floor(r * 100) % 3] : loud[Math.floor(r * 1000) % 4]));
          }
      }
    }
    return {steps, seats, seatColors};
  }, [fw, fd, tiers, theme.accent, dark]);
  // 관중 파도타기
  const crowd = seats.map((s, i) => {
    const wave = Math.max(0, Math.sin(lt * 2.2 - s.a * 3)) ** 6;
    return new THREE.Matrix4().makeTranslation(s.x, s.y + Math.sin(lt * 9 + i) * 0.025 + wave * 0.22, s.z);
  });
  const stepGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const stepMat = useMemo(() => new THREE.MeshStandardMaterial({color: dark ? "#1B2234" : "#E9E4F3", roughness: 0.8}), [dark]);
  const headGeo = useMemo(() => new THREE.SphereGeometry(0.12, 10, 8), []);
  const headMat = useMemo(() => new THREE.MeshStandardMaterial({roughness: 0.6}), []);
  const spark = useMemo(() => glowTexture("#FFFFFF"), []);
  const lines = v.board ?? [];
  const top = 0.45 + tiers * 0.62;
  const R = Math.max(fw, fd) / 2 + tiers * 1.15 + 2.5;
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <planeGeometry args={[90, 90]} />
        <meshStandardMaterial color={dark ? "#070A12" : "#DDE7D5"} roughness={1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <planeGeometry args={[fw + 2.6, fd + 2.6]} />
        <meshStandardMaterial color={arena ? "#6B4A2E" : "#2A7A3A"} roughness={0.9} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, sport === "baseball" ? Math.PI / 2 : 0]} position={[0, 0.02, 0]}>
        <planeGeometry args={[fw, fd]} />
        <meshStandardMaterial map={field} roughness={0.85} />
      </mesh>
      <Many geo={stepGeo} mat={stepMat} mats={steps} />
      <Many geo={headGeo} mat={headMat} mats={crowd} colors={seatColors} />
      <mesh position={[0, top + 1.4, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, fd / fw, 1]}>
        <torusGeometry args={[R - 1.2, 0.25, 8, 80]} />
        <meshStandardMaterial color={dark ? "#20283C" : "#FFFFFF"} metalness={0.5} roughness={0.4} />
      </mesh>
      {[0, 1, 2, 3].map((k) => {
        const a = Math.PI / 4 + (k * Math.PI) / 2;
        const p: V3 = [Math.cos(a) * (fw / 2 + tiers * 1.15 + 1.5), top + 2.4, Math.sin(a) * (fd / 2 + tiers * 1.15 + 1.5)];
        return (
          <group key={k} position={p}>
            <mesh>
              <boxGeometry args={[1.6, 0.6, 0.2]} />
              <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
            </mesh>
            <sprite scale={[5, 5, 1]}>
              <spriteMaterial map={spark} transparent opacity={dark ? 0.8 : 0.4} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
            </sprite>
          </group>
        );
      })}
      {lines.length > 0 && (
        <group>
          {[-1, 1].map((sd) => (
            <mesh key={sd} position={[-(fw / 2 + 1.45), 1.0, sd * 2.6]}>
              <boxGeometry args={[0.15, 2.0, 0.15]} />
              <meshStandardMaterial color="#2A3040" metalness={0.6} roughness={0.4} />
            </mesh>
          ))}
          <Board lines={lines.slice(0, 3)} w={6.5} h={2.6} pos={[-(fw / 2 + 1.4), 3.3, 0]} rotY={Math.PI / 2} theme={theme} big />
        </group>
      )}
      <pointLight position={[0, 9, 0]} intensity={dark ? 60 : 30} distance={30} color="#FFFFFF" />
    </group>
  );
};

// ---------- 반도체 공장 통로 ----------
function waferTexture(accent: string) {
  return canvasTex(512, 512, (g) => {
    const grd = g.createLinearGradient(0, 0, 512, 512);
    grd.addColorStop(0, "#7A5CFF");
    grd.addColorStop(0.35, "#38BDF8");
    grd.addColorStop(0.65, "#34D399");
    grd.addColorStop(1, accent);
    g.fillStyle = grd;
    g.beginPath();
    g.arc(256, 256, 250, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.clip();
    g.strokeStyle = "rgba(255,255,255,0.55)";
    g.lineWidth = 2;
    for (let x = 16; x < 512; x += 30) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, 512);
      g.stroke();
      g.beginPath();
      g.moveTo(0, x);
      g.lineTo(512, x);
      g.stroke();
    }
    g.restore();
  });
}

export const Factory: React.FC<{v: Scene["visual"]; theme: Theme; lt: number}> = ({v, theme, lt}) => {
  const dark = theme.dark;
  const lines = v.board ?? [];
  const machines = useMemo(() => {
    const out: THREE.Matrix4[] = [];
    for (let k = 0; k < 10; k++) for (const sd of [-1, 1]) out.push(M(sd * 2.6, 1.15, 2 - k * 3.1, 0, [2.0, 2.3, 2.6]));
    return out;
  }, []);
  const panels = useMemo(() => {
    const out: THREE.Matrix4[] = [];
    for (let k = 0; k < 10; k++) for (const sd of [-1, 1]) out.push(new THREE.Matrix4().compose(new THREE.Vector3(sd * 1.59, 1.45, 2 - k * 3.1), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (-sd * Math.PI) / 2, 0)), new THREE.Vector3(1, 1, 1)));
    return out;
  }, []);
  const lamps = useMemo(() => {
    const out: THREE.Matrix4[] = [];
    for (let k = 0; k < 12; k++) for (const x of [-1.2, 1.2]) out.push(M(x, 4.15, 3 - k * 2.6));
    return out;
  }, []);
  const boxGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const machMat = useMemo(() => new THREE.MeshStandardMaterial({color: dark ? "#D9DEE8" : "#FFFFFF", roughness: 0.35, metalness: 0.15}), [dark]);
  const panelGeo = useMemo(() => new THREE.PlaneGeometry(1.1, 0.7), []);
  const panelMat = useMemo(() => new THREE.MeshBasicMaterial({map: chartScreen(7), toneMapped: false}), []);
  const lampGeo = useMemo(() => new THREE.BoxGeometry(1.4, 0.05, 1.6), []);
  const lampMat = useMemo(() => new THREE.MeshBasicMaterial({color: dark ? "#FFD27A" : "#FFF4E0", toneMapped: false}), [dark]);
  const floor = useMemo(
    () =>
      canvasTex(128, 128, (g) => {
        g.fillStyle = dark ? "#2A2F3A" : "#F1F1F4";
        g.fillRect(0, 0, 128, 128);
        g.fillStyle = dark ? "#1A1E27" : "#D9DAE2";
        for (let i = 0; i < 128; i += 16) {
          g.fillRect(i, 0, 3, 128);
          g.fillRect(0, i, 128, 3);
        }
      }, [10, 40]),
    [dark],
  );
  const wafer = useMemo(() => waferTexture(theme.accent), [theme.accent]);
  // 천장 레일 위를 오가는 웨이퍼 운반 상자
  const pods = [0, 1, 2, 3, 4, 5].map((k) => {
    const lane = k % 2 ? 1.2 : -1.2;
    const z = ((((k * 6.3 + lt * (k % 2 ? 2.2 : -2.6)) % 30) + 30) % 30) - 26;
    return (
      <group key={k} position={[lane, 3.55, z]}>
        <mesh>
          <boxGeometry args={[0.5, 0.45, 0.5]} />
          <meshStandardMaterial color="#F4F6FA" roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.26, 0]}>
          <boxGeometry args={[0.2, 0.08, 0.2]} />
          <meshBasicMaterial color={theme.accent} toneMapped={false} />
        </mesh>
      </group>
    );
  });
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -10]}>
        <planeGeometry args={[12, 44]} />
        <meshStandardMaterial map={floor} roughness={0.45} metalness={0.2} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 4.3, -10]}>
        <planeGeometry args={[12, 44]} />
        <meshStandardMaterial color={dark ? "#1E222C" : "#F7F7FA"} roughness={0.9} />
      </mesh>
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[sd * 3.8, 2.2, -10]} rotation={[0, (-sd * Math.PI) / 2, 0]}>
          <planeGeometry args={[44, 4.4]} />
          <meshStandardMaterial color={dark ? "#2B303C" : "#EEF0F6"} roughness={0.8} />
        </mesh>
      ))}
      <Many geo={boxGeo} mat={machMat} mats={machines} />
      <Many geo={panelGeo} mat={panelMat} mats={panels} />
      <Many geo={lampGeo} mat={lampMat} mats={lamps} />
      {[-1.2, 1.2].map((x) => (
        <mesh key={x} position={[x, 3.85, -10]}>
          <boxGeometry args={[0.12, 0.12, 44]} />
          <meshStandardMaterial color="#9AA3B5" metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
      {pods}
      {/* 통로 끝에서 도는 웨이퍼 */}
      <group position={[0, 2.0, -12]} rotation={[-0.25, lt * 0.5, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[1.25, 1.25, 0.04, 64]} />
          <meshStandardMaterial color="#C9D2E8" metalness={0.9} roughness={0.15} />
        </mesh>
        {[1, -1].map((sd) => (
          <mesh key={sd} position={[0, 0, sd * 0.022]} rotation={[0, sd > 0 ? 0 : Math.PI, 0]}>
            <circleGeometry args={[1.24, 64]} />
            <meshStandardMaterial map={wafer} metalness={0.6} roughness={0.2} emissive="#4060FF" emissiveIntensity={dark ? 0.35 : 0.1} />
          </mesh>
        ))}
      </group>
      {lines.length > 0 && <Board lines={lines.slice(0, 2)} w={3.4} h={0.85} pos={[0, 3.75, -13.8]} theme={theme} big />}
      <pointLight position={[0, 3.6, -3]} intensity={dark ? 22 : 18} distance={14} color={dark ? "#FFD27A" : "#FFFFFF"} />
      <pointLight position={[0, 3.6, -12]} intensity={dark ? 26 : 18} distance={14} color={dark ? "#FFD27A" : "#FFFFFF"} />
    </group>
  );
};

// ---------- 본회의장 ----------
const Assembly: React.FC<{v: Scene["visual"]; theme: Theme; lt: number}> = ({v, theme, lt}) => {
  const dark = theme.dark;
  const lines = v.board ?? [];
  const C = -7;
  const ROWS = 7;
  const radOf = (r: number) => 3.4 + r * 1.0;
  const {desks, people, heads, colors} = useMemo(() => {
    const desks: THREE.Matrix4[] = [];
    const people: THREE.Matrix4[] = [];
    const heads: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    for (let r = 0; r < ROWS; r++) {
      const rad = radOf(r);
      const n = 11 + r * 3;
      const y = r * 0.24;
      for (let i = 0; i < n; i++) {
        const a = lerp(-1.1, 1.1, i / (n - 1));
        const sa = Math.sin(a), ca = Math.cos(a);
        const dx = sa * (rad - 0.25), dz = C + ca * (rad - 0.25);
        desks.push(M(dx, y + 0.42, dz, a, [0.72, 0.08, 0.38]));
        desks.push(M(dx - sa * 0.17, y + 0.21, dz - ca * 0.17, a, [0.72, 0.42, 0.05]));
        if (rand(r * 101 + i) < 0.8) {
          const px = sa * (rad + 0.2), pz = C + ca * (rad + 0.2);
          people.push(M(px, y + 0.52, pz, a));
          heads.push(M(px, y + 0.93, pz, a));
          colors.push(new THREE.Color(["#1F2433", "#2A3148", "#3A3F4F", "#1B2B45", "#4A4F5E"][Math.floor(rand(i * 7 + r) * 5)]));
        }
      }
    }
    return {desks, people, heads, colors};
  }, []);
  const boxGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const deskMat = useMemo(() => new THREE.MeshStandardMaterial({color: dark ? "#8A6244" : "#C89B72", roughness: 0.45}), [dark]);
  const bodyGeo = useMemo(() => new THREE.CapsuleGeometry(0.16, 0.3, 6, 12), []);
  const bodyMat = useMemo(() => new THREE.MeshStandardMaterial({roughness: 0.7}), []);
  const headGeo = useMemo(() => new THREE.SphereGeometry(0.12, 14, 12), []);
  const headMat = useMemo(() => new THREE.MeshStandardMaterial({color: "#E7C3A1", roughness: 0.6}), []);
  const carpet = dark ? "#1A2C4A" : "#BCD0EA";
  const ring = 0.6 + 0.4 * Math.sin(lt * 1.5);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color={carpet} roughness={0.95} />
      </mesh>
      {Array.from({length: ROWS - 1}, (_, k) => k + 1).map((r) => (
        <group key={r}>
          <mesh position={[0, r * 0.24 + 0.002, C]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[radOf(r) - 0.6, radOf(r) + 0.4, 64, 1, -Math.PI / 2 - 1.2, 2.4]} />
            <meshStandardMaterial color={carpet} roughness={0.95} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, r * 0.24 - 0.12, C]}>
            <cylinderGeometry args={[radOf(r) - 0.6, radOf(r) - 0.6, 0.24, 64, 1, true, -1.2, 2.4]} />
            <meshStandardMaterial color={dark ? "#5A4030" : "#B08660"} roughness={0.6} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}
      <Many geo={boxGeo} mat={deskMat} mats={desks} />
      <Many geo={bodyGeo} mat={bodyMat} mats={people} colors={colors} />
      <Many geo={headGeo} mat={headMat} mats={heads} />
      {/* 발언대 · 의장석 · 뒷벽 */}
      <mesh position={[0, 0.55, C + 1.5]}>
        <boxGeometry args={[1.0, 1.1, 0.6]} />
        <meshStandardMaterial color={dark ? "#7A5638" : "#D2A57C"} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.6, C - 0.6]}>
        <boxGeometry args={[5, 1.2, 1.3]} />
        <meshStandardMaterial color={dark ? "#5E412B" : "#C69A70"} roughness={0.45} />
      </mesh>
      <mesh position={[0, 2.2, C - 1.5]}>
        <boxGeometry args={[10, 4.4, 0.3]} />
        <meshStandardMaterial color={dark ? "#3B2A1D" : "#E9D8C4"} roughness={0.6} />
      </mesh>
      {lines.length > 0 && <Board lines={lines.slice(0, 3)} w={3.8} h={1.4} pos={[0, 2.8, C - 1.3]} theme={theme} big />}
      <mesh position={[0, 8, -3]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[7, 0.12, 8, 96]} />
        <meshBasicMaterial color={theme.accent} toneMapped={false} transparent opacity={0.5 + 0.5 * ring} />
      </mesh>
      <mesh position={[0, 2, -3]}>
        <sphereGeometry args={[14, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={dark ? "#0E1626" : "#F3EEE6"} roughness={0.9} side={THREE.BackSide} />
      </mesh>
      <pointLight position={[0, 6.5, -4]} intensity={dark ? 40 : 30} distance={20} color="#FFF1DC" />
      <pointLight position={[0, 4, 3]} intensity={dark ? 16 : 12} distance={16} color="#FFFFFF" />
    </group>
  );
};

const SHOTS: Record<string, Shot> = {
  exchange: {from: [-2.2, 1.2, 13], fromLook: [0, 2.4, -8], to: [0.5, 2.3, 6.8], toLook: [0, 2.75, -8], drift: [-0.05, 0.01, -0.12]},
  factory: {from: [0, 2.6, 8], fromLook: [0, 1.8, -20], to: [0.25, 1.75, 1.2], toLook: [0, 1.95, -12], drift: [0, 0, -0.25]},
  assembly: {from: [0, 11, 10], fromLook: [0, 1, -6], to: [1.2, 6.2, 4.5], toLook: [0, 2.3, -7], drift: [-0.1, 0, -0.06]},
};

function shotFor(kind: string, v: Scene["visual"]): Shot {
  if (kind === "stadium") {
    // 관중석 안쪽(앞줄 바로 위)까지 들어와 멈춘다. 바깥에서 멈추면 화면 아래 절반이 관중석 뒷벽만 보인다.
    // 전광판은 위쪽 제목 꼬리표 아래에 오게 조금 내려다본다
    const {fw} = fieldSize(v.sport);
    return {from: [fw / 2 + 13, 24, 9], fromLook: [-8, 0, 0], to: [fw / 2 + 3, 3.7, 0], toLook: [-(fw / 2 + 1.4), 1.75, 0], drift: [-0.15, 0, 0]};
  }
  return SHOTS[kind] ?? SHOTS.exchange;
}

export const PlaceStage: React.FC<{scene: Scene; theme: Theme; lt: number}> = ({scene, theme, lt}) => {
  const v = scene.visual;
  const kind = v.place && ["exchange", "stadium", "factory", "assembly"].includes(v.place) ? v.place : "exchange";
  const shot = shotFor(kind, v);
  const {camera} = useThree();
  const p = easeInOut(prog(lt, 0, PLACE_FLY));
  useLayoutEffect(() => {
    const after = Math.max(0, lt - PLACE_FLY);
    const pos = new THREE.Vector3(...shot.from).lerp(new THREE.Vector3(...shot.to), p);
    const look = new THREE.Vector3(...shot.fromLook).lerp(new THREE.Vector3(...shot.toLook), p);
    pos.add(new THREE.Vector3(...shot.drift).multiplyScalar(after));
    if (kind === "stadium") pos.z += Math.sin(after * 0.45) * 1.2;
    camera.position.copy(pos);
    camera.lookAt(look);
  }, [camera, p, lt, kind, shot]);
  const {scene: root} = useThree();
  const fogCol = theme.dark ? "#05070D" : "#F3EEF8";
  useLayoutEffect(() => {
    root.fog = new THREE.Fog(fogCol, kind === "stadium" ? 30 : 14, kind === "stadium" ? 70 : 38);
    return () => {
      root.fog = null;
    };
  }, [root, fogCol, kind]);
  return (
    <group>
      {kind === "exchange" && <Exchange v={v} theme={theme} lt={lt} />}
      {kind === "stadium" && <Stadium v={v} theme={theme} lt={lt} />}
      {kind === "factory" && <Factory v={v} theme={theme} lt={lt} />}
      {kind === "assembly" && <Assembly v={v} theme={theme} lt={lt} />}
    </group>
  );
};
