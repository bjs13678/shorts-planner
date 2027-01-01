// 라켓 경기 무대: 탁구대·네트·코트 바닥과 오가는 공. 자리와 시간은 racket.ts가 정한다.
import React, {useMemo} from "react";
import * as THREE from "three";
import type {Theme} from "../theme";
import type {Scene} from "../types";
import {kitOf, Point, racketBall, racketLay, sportOf} from "./racket";

const tex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

const Net: React.FC<{x: number; y: number; h: number; z: [number, number]; lift?: number}> = ({x, y, h, z, lift = 0}) => {
  const d = z[1] - z[0], mid = (z[0] + z[1]) / 2;
  const mesh = useMemo(() => {
    const t = tex(128, 128, (g) => { g.strokeStyle = "rgba(20,24,34,0.95)"; g.lineWidth = 12; g.strokeRect(0, 0, 128, 128); });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(Math.round(d * 9), Math.max(2, Math.round(h * 9)));
    return t;
  }, [d, h]);
  return (
    <group position={[x, y + lift, mid]}>
      <mesh position={[0, h / 2, 0]} rotation={[0, Math.PI / 2, 0]}><planeGeometry args={[d, h]} /><meshStandardMaterial map={mesh} transparent side={THREE.DoubleSide} depthWrite={false} roughness={0.9} /></mesh>
      <mesh position={[0, h, 0]} castShadow><boxGeometry args={[0.035, 0.06, d]} /><meshStandardMaterial color="#FFFFFF" roughness={0.6} /></mesh>
      {[-d / 2, d / 2].map((p) => <mesh key={p} position={[0, (h - lift) / 2, p]} castShadow><boxGeometry args={[0.07, h + lift + 0.06, 0.07]} /><meshStandardMaterial color="#2A2E3A" roughness={0.4} metalness={0.5} /></mesh>)}
    </group>
  );
};

const Table: React.FC<{net: number; half: number; top: number; z: [number, number]}> = ({net, half, top, z}) => {
  const d = z[1] - z[0], mid = (z[0] + z[1]) / 2;
  const face = useMemo(() => tex(1600, 800, (g) => {
    g.fillStyle = "#1C5FC4";
    g.fillRect(0, 0, 1600, 800);
    g.strokeStyle = "#FFFFFF";
    g.lineWidth = 26;
    g.strokeRect(13, 13, 1574, 774);
    g.fillStyle = "#FFFFFF";
    g.fillRect(0, 396, 1600, 9);
  }), []);
  return (
    <group position={[net, 0, mid]}>
      <mesh position={[0, top - 0.045, 0]} castShadow receiveShadow><boxGeometry args={[half * 2, 0.09, d]} /><meshStandardMaterial color="#123E86" roughness={0.5} /></mesh>
      <mesh position={[0, top + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[half * 2, d]} /><meshStandardMaterial map={face} roughness={0.42} /></mesh>
      {[-1, 1].flatMap((a) => [-1, 1].map((b) => <mesh key={`${a}${b}`} position={[a * (half - 0.35), top / 2 - 0.05, b * (d / 2 - 0.2)]} castShadow><boxGeometry args={[0.09, top - 0.1, 0.09]} /><meshStandardMaterial color="#23272F" roughness={0.4} metalness={0.5} /></mesh>))}
      {[-1, 1].map((a) => <mesh key={a} position={[a * (half - 0.35), 0.35, 0]}><boxGeometry args={[0.06, 0.06, d - 0.4]} /><meshStandardMaterial color="#23272F" roughness={0.4} metalness={0.5} /></mesh>)}
      <Net x={0} y={top} h={kitOf("tabletennis").net} z={[-d / 2 - 0.1, d / 2 + 0.1]} />
    </group>
  );
};

// 코트 바닥: 탁구는 붉은 매트, 테니스는 파란 코트, 배드민턴은 초록 매트
const Ground: React.FC<{sport: string; net: number}> = ({sport, net}) => {
  const map = useMemo(() => tex(1600, 800, (g) => {
    g.fillStyle = sport === "tennis" ? "#2E7D5B" : sport === "badminton" ? "#14805E" : "#A8323A";
    g.fillRect(0, 0, 1600, 800);
    if (sport === "tabletennis") return;
    if (sport === "tennis") { g.fillStyle = "#2B62B8"; g.fillRect(150, 110, 1300, 580); }
    g.strokeStyle = "#FFFFFF";
    g.lineWidth = 9;
    g.strokeRect(150, 110, 1300, 580);
    g.strokeRect(150, 180, 1300, 440);
    g.beginPath();
    for (const x of sport === "tennis" ? [480, 1120] : [620, 980]) { g.moveTo(x, 180); g.lineTo(x, 620); }
    if (sport === "tennis") { g.moveTo(480, 400); g.lineTo(1120, 400); } else { g.moveTo(150, 400); g.lineTo(620, 400); g.moveTo(980, 400); g.lineTo(1450, 400); }
    g.stroke();
  }), [sport]);
  return <mesh rotation={[-Math.PI / 2, 0, 0]} position={[net, 0.006, 0.9]} receiveShadow><planeGeometry args={[18, 9.6]} /><meshStandardMaterial map={map} roughness={0.7} /></mesh>;
};

// 셔틀콕: 코르크가 날아가는 쪽을 본다
const Shuttle: React.FC<{r: number; dir: THREE.Vector3}> = ({r, dir}) => (
  <group quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)}>
    <mesh position={[0, r * 0.7, 0]} castShadow><sphereGeometry args={[r * 0.55, 20, 16]} /><meshStandardMaterial color="#F3E7D2" roughness={0.6} /></mesh>
    <mesh position={[0, r * 0.45, 0]}><cylinderGeometry args={[r * 0.57, r * 0.57, r * 0.22, 20]} /><meshStandardMaterial color="#D8232F" roughness={0.5} /></mesh>
    <mesh position={[0, -r * 0.75, 0]} castShadow><cylinderGeometry args={[r * 0.5, r * 1.25, r * 2.2, 16, 1, true]} /><meshStandardMaterial color="#FFFFFF" roughness={0.8} side={THREE.DoubleSide} emissive="#FFFFFF" emissiveIntensity={0.25} /></mesh>
  </group>
);

export const RacketSet: React.FC<{v: Scene["visual"]; theme: Theme; lt: number; a: Point; b?: Point; shadow: THREE.Texture}> = ({v, lt, a, b, shadow}) => {
  const sport = sportOf(v), kit = kitOf(sport), {net} = racketLay(v), z: [number, number] = sport === "tabletennis" ? [-0.85, 1.15] : [-2.3, 2.9];
  const now = racketBall(v, lt, a, b), back = racketBall(v, lt - 0.012, a, b);
  const dir = new THREE.Vector3(0, 1, 0);
  if (now && back) { const d = new THREE.Vector3(now[0] - back[0], now[1] - back[1], now[2] - back[2]); if (d.length() > 1e-4) dir.copy(d.normalize()); else dir.set(0.5, -0.8, 0).normalize(); }
  const color = sport === "tennis" ? "#D7F03A" : "#FFFFFF";
  const over = now && sport === "tabletennis" && Math.abs(now[0] - net) < kit.half && now[2] > z[0] && now[2] < z[1] ? kit.top : 0;
  return (
    <group>
      <Ground sport={sport} net={net} />
      {sport === "tabletennis" ? <Table net={net} half={kit.half} top={kit.top} z={z} /> : <Net x={net} y={0} h={sport === "badminton" ? 0.95 : kit.net} lift={sport === "badminton" ? kit.net - 0.95 : 0} z={z} />}
      {now && (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[now[0], over + 0.02, now[2]]} renderOrder={4}><planeGeometry args={[kit.r * 4.4, kit.r * 3.4]} /><meshBasicMaterial map={shadow} transparent opacity={0.75} depthWrite={false} /></mesh>
          {/* 지나온 자리에 남는 꼬리 */}
          {[1, 2, 3, 4, 5, 6].map((n) => {
            const q = racketBall(v, lt - n * 0.014, a, b);
            return q && <mesh key={n} position={q}><sphereGeometry args={[kit.r * (1 - n * 0.09), 14, 10]} /><meshBasicMaterial color={color} transparent opacity={0.34 - n * 0.045} depthWrite={false} /></mesh>;
          })}
          <group position={now}>
            {sport === "badminton" ? <Shuttle r={kit.r} dir={dir} /> : <mesh castShadow><sphereGeometry args={[kit.r, 28, 20]} /><meshStandardMaterial color={color} roughness={0.5} emissive={color} emissiveIntensity={0.35} /></mesh>}
          </group>
        </>
      )}
    </group>
  );
};
