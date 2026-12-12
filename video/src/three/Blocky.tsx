// 블록 캐릭터: 상자로 만든 사람. 머리·몸·팔·다리 관절을 돌려 동작을 만들고, 얼굴은 매 프레임 캔버스에 그린다.
import React, {useMemo} from "react";
import * as THREE from "three";
import {clamp, lerp} from "../anim";
import {useFontsReady} from "../fonts";
import {Baseball, SoccerBall, Trophy, useRoundedBox} from "./props";
import {textTexture} from "./textures";

export type Look = {
  skin: string;
  hair: string;
  hairStyle: "short" | "side" | "bald" | "long" | "bun" | "cap";
  cap?: string; // 모자 색 (hairStyle이 cap일 때)
  jacket: string;
  shirt: string;
  tie?: string;
  pants: string;
  shoes: string;
  glasses?: boolean;
  number?: string; // 유니폼 가슴 번호
};

export type Pose = {
  hip: number; // 상체를 앞으로 숙이는 각도
  head: [number, number, number]; // 고개 끄덕(앞뒤), 돌리기(좌우), 갸웃
  lArm: [number, number]; // [앞(-)·뒤(+) 들기, 바깥으로 벌리기(+)]
  rArm: [number, number];
  lLeg: number;
  rLeg: number;
  mouth: number; // 0 닫힘 ~ 1 크게 벌림
  blink: number; // 0 뜸 ~ 1 감음
  brow: number; // -1 걱정 ~ 0 보통 ~ 1 단호
  smile: number; // 0 무표정 ~ 1 웃음
  look: [number, number]; // 눈동자 방향 (-1~1: 왼쪽·위 ~ 오른쪽·아래)
  tool?: number; // 방망이 각도: 0 어깨에 멘 자세, 1 수평으로 휘두름, 2 반대 어깨로 넘김
};

export const REST: Pose = {hip: 0, head: [0, 0, 0], lArm: [0, 0.06], rArm: [0, 0.06], lLeg: 0, rLeg: 0, mouth: 0, blink: 0, brow: 0, smile: 0.3, look: [0, 0]};

const mix2 = (a: [number, number], b: [number, number], k: number): [number, number] => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];

// 색의 밝기 (0 어두움 ~ 1 밝음): 등번호 글자색을 고를 때
function lum(hex: string) {
  const n = parseInt(hex.replace("#", ""), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

// 두 자세를 k(0~1)만큼 섞는다
export function blend(a: Pose, b: Partial<Pose>, k: number): Pose {
  const B = {...a, ...b};
  k = clamp(k);
  return {
    hip: lerp(a.hip, B.hip, k),
    head: [lerp(a.head[0], B.head[0], k), lerp(a.head[1], B.head[1], k), lerp(a.head[2], B.head[2], k)],
    lArm: mix2(a.lArm, B.lArm, k),
    rArm: mix2(a.rArm, B.rArm, k),
    lLeg: lerp(a.lLeg, B.lLeg, k),
    rLeg: lerp(a.rLeg, B.rLeg, k),
    mouth: lerp(a.mouth, B.mouth, k),
    blink: lerp(a.blink, B.blink, k),
    brow: lerp(a.brow, B.brow, k),
    smile: lerp(a.smile, B.smile, k),
    look: mix2(a.look, B.look, k),
    tool: lerp(a.tool ?? 0, B.tool ?? 0, k),
  };
}

// 숨쉬기·눈 깜빡임이 들어간 가만히 서 있기
export function idle(t: number, seed = 0): Pose {
  const b = ((t + seed * 1.7) % 3.4) < 0.13 ? 1 : 0;
  return {
    ...REST,
    head: [0.03 * Math.sin(t * 1.3 + seed), 0.06 * Math.sin(t * 0.6 + seed), 0.02 * Math.sin(t * 0.9)],
    lArm: [0.05 * Math.sin(t * 1.4 + seed), 0.07],
    rArm: [0.05 * Math.sin(t * 1.4 + seed + 1), 0.07],
    blink: b,
  };
}

// 걷기 한 동작 (phase는 걸음 진행, 라디안)
export function walk(phase: number): Partial<Pose> {
  const s = Math.sin(phase);
  return {lLeg: 0.55 * s, rLeg: -0.55 * s, lArm: [-0.45 * s, 0.08], rArm: [0.45 * s, 0.08], head: [0.04, 0, 0]};
}

// 말할 때 입 모양 (음절처럼 열렸다 닫혔다)
export function talkMouth(t: number) {
  const v = 0.55 * Math.sin(t * 15.5) + 0.35 * Math.sin(t * 9.1 + 1.3) + 0.2 * Math.sin(t * 23.7);
  return clamp(v * 0.9 + 0.15);
}

function drawFace(g: CanvasRenderingContext2D, p: Pose, glasses: boolean) {
  const S = 256;
  g.clearRect(0, 0, S, S);
  const eyeY = 120 + p.look[1] * 9;
  const eh = Math.max(5, 46 * (1 - p.blink * 0.9));
  for (const x0 of [90, 166]) {
    const x = x0 + p.look[0] * 10;
    g.fillStyle = "#1B1B24";
    g.beginPath();
    g.ellipse(x, eyeY, 15, eh / 2, 0, 0, Math.PI * 2);
    g.fill();
    if (p.blink < 0.5) {
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.arc(x + 5, eyeY - eh * 0.2, 5.5, 0, Math.PI * 2);
      g.fill();
    }
  }
  // 눈썹: 단호하면 안쪽이 내려가고, 걱정하면 올라간다
  g.strokeStyle = "#24201E";
  g.lineWidth = 11;
  g.lineCap = "round";
  const by = 70;
  g.beginPath();
  g.moveTo(66, by - 5 * p.brow);
  g.lineTo(112, by + 11 * p.brow);
  g.moveTo(190, by - 5 * p.brow);
  g.lineTo(144, by + 11 * p.brow);
  g.stroke();
  if (glasses) {
    g.strokeStyle = "#1A1A22";
    g.lineWidth = 7;
    for (const x of [90, 166]) {
      g.beginPath();
      g.roundRect(x - 34, eyeY - 30, 68, 58, 14);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(124, eyeY - 6);
    g.lineTo(132, eyeY - 6);
    g.stroke();
  }
  // 입
  const my = 190;
  if (p.mouth < 0.08) {
    g.strokeStyle = "#3A1E1E";
    g.lineWidth = 8;
    g.beginPath();
    const curve = 6 + 22 * p.smile;
    g.moveTo(100, my);
    g.quadraticCurveTo(128, my + curve, 156, my);
    g.stroke();
  } else {
    const h = 10 + 38 * p.mouth;
    g.fillStyle = "#4A1520";
    g.beginPath();
    g.roundRect(104, my - h / 2, 48, h, Math.min(20, h / 2));
    g.fill();
    if (h > 22) {
      g.fillStyle = "#D9636F";
      g.beginPath();
      g.ellipse(128, my + h / 2 - 7, 14, 6, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
}

const Mat: React.FC<{c: string; rough?: number}> = ({c, rough = 0.55}) => <meshStandardMaterial color={c} roughness={rough} metalness={0.02} envMapIntensity={rough >= 0.7 ? 0.35 : 1} />;

const Hair: React.FC<{look: Look}> = ({look}) => {
  const c = look.hair;
  if (look.hairStyle === "bald") {
    return (
      <>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.5, -0.02, -0.1]} castShadow>
            <boxGeometry args={[0.08, 0.32, 0.7]} />
            <Mat c={c} />
          </mesh>
        ))}
      </>
    );
  }
  if (look.hairStyle === "cap") {
    const cc = look.cap ?? "#E8473B";
    return (
      <>
        <mesh position={[0, 0.52, -0.02]} castShadow>
          <boxGeometry args={[1.08, 0.26, 1.08]} />
          <Mat c={cc} />
        </mesh>
        <mesh position={[0, 0.42, 0.66]} castShadow>
          <boxGeometry args={[0.9, 0.05, 0.42]} />
          <Mat c={cc} />
        </mesh>
        <mesh position={[0, 0.1, -0.5]}>
          <boxGeometry args={[1.04, 0.36, 0.08]} />
          <Mat c={c} rough={0.7} />
        </mesh>
      </>
    );
  }
  return (
    <>
      <mesh position={[0, 0.5, -0.02]} castShadow>
        <boxGeometry args={[1.05, 0.16, 1.05]} />
        <Mat c={c} rough={0.7} />
      </mesh>
      <mesh position={[0, look.hairStyle === "long" ? -0.05 : 0.22, -0.46]} castShadow>
        <boxGeometry args={[1.06, look.hairStyle === "long" ? 1.0 : 0.56, 0.18]} />
        <Mat c={c} rough={0.7} />
      </mesh>
      {look.hairStyle === "side" && (
        <mesh position={[-0.18, 0.4, 0.47]} rotation={[0, 0, 0.12]} castShadow>
          <boxGeometry args={[0.66, 0.18, 0.14]} />
          <Mat c={c} rough={0.7} />
        </mesh>
      )}
      {look.hairStyle === "long" &&
        [-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.5, 0.05, -0.08]} castShadow>
            <boxGeometry args={[0.12, 0.8, 0.84]} />
            <Mat c={c} rough={0.7} />
          </mesh>
        ))}
      {look.hairStyle === "bun" && (
        <mesh position={[0, 0.66, -0.28]} castShadow>
          <sphereGeometry args={[0.22, 24, 24]} />
          <Mat c={c} rough={0.7} />
        </mesh>
      )}
    </>
  );
};

export type Hold = "phone" | "paper" | "mic" | "gavel" | "bat" | "trophy" | "ball" | "baseball";

// 방망이 방향 (몸 기준): 0 어깨 위로 뒤를 향함 → 1 수평으로 바깥 → 2 반대 어깨 뒤로
function batDir(tool: number, side: number) {
  const A = new THREE.Vector3(-side * 0.35, 0.8, -0.5);
  const B = new THREE.Vector3(side * 0.95, 0.12, 0.35);
  const C = new THREE.Vector3(-side * 0.7, 0.55, -0.45);
  const d = tool <= 1 ? A.lerp(B, clamp(tool)) : B.lerp(C, clamp(tool - 1));
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
}

const Item: React.FC<{item: Hold; side?: -1 | 1; tool?: number}> = ({item, side = 1, tool = 0}) => {
  if (item === "bat") {
    return (
      <group quaternion={batDir(tool, side)}>
        <mesh position={[0, 0.5, 0]} castShadow>
          <cylinderGeometry args={[0.075, 0.035, 1.25, 16]} />
          <meshPhysicalMaterial color="#C8955C" roughness={0.35} clearcoat={0.6} />
        </mesh>
        <mesh position={[0, -0.12, 0]}>
          <cylinderGeometry args={[0.055, 0.055, 0.05, 16]} />
          <meshStandardMaterial color="#2A1B12" roughness={0.5} />
        </mesh>
      </group>
    );
  }
  if (item === "trophy") {
    return (
      <group position={[0, 0.05, 0.12]} scale={0.42}>
        <Trophy small />
      </group>
    );
  }
  if (item === "ball") {
    return (
      <group position={[0, 0.05, 0.3]}>
        <SoccerBall r={0.28} />
      </group>
    );
  }
  if (item === "baseball") {
    return (
      <group position={[0, -0.02, 0.1]}>
        <Baseball r={0.1} />
      </group>
    );
  }
  if (item === "gavel") {
    // 손잡이는 몸 안쪽 앞으로 비스듬히(정면에서 보이게), 머리는 세로: 팔을 내리치면 머리 아랫면이 받침을 친다
    const ang = Math.atan2(-side * 0.26, 0.3);
    return (
      <group position={[0, 0.02, 0]}>
        <mesh position={[-side * 0.13, 0, 0.15]} rotation={[Math.PI / 2, ang, 0, "YXZ"]}>
          <cylinderGeometry args={[0.03, 0.035, 0.4, 10]} />
          <meshStandardMaterial color="#8A5A36" roughness={0.4} />
        </mesh>
        <mesh position={[-side * 0.26, 0, 0.3]} rotation={[0, ang, 0]}>
          <cylinderGeometry args={[0.09, 0.09, 0.3, 20]} />
          <meshStandardMaterial color="#8A5A36" roughness={0.35} />
        </mesh>
      </group>
    );
  }
  if (item === "phone") {
    return (
      <group position={[0, 0.02, 0.12]}>
        <mesh>
          <boxGeometry args={[0.24, 0.44, 0.05]} />
          <meshStandardMaterial color="#15161C" roughness={0.3} metalness={0.4} />
        </mesh>
        <mesh position={[0, 0, 0.027]}>
          <planeGeometry args={[0.2, 0.38]} />
          <meshBasicMaterial color="#5AA8FF" toneMapped={false} />
        </mesh>
      </group>
    );
  }
  if (item === "paper") {
    return (
      <group position={[0, 0.2, 0.18]}>
        <mesh>
          <boxGeometry args={[0.56, 0.74, 0.015]} />
          <meshStandardMaterial color="#FAFAF7" roughness={0.8} />
        </mesh>
        {[0.2, 0.08, -0.04, -0.16].map((y, i) => (
          <mesh key={i} position={[i === 0 ? -0.05 : 0, y, 0.009]}>
            <planeGeometry args={[i === 0 ? 0.3 : 0.42, 0.035]} />
            <meshBasicMaterial color="#9AA3B5" />
          </mesh>
        ))}
      </group>
    );
  }
  return (
    <group position={[0, 0.12, 0.12]} rotation={[0.35, 0, 0]}>
      <mesh>
        <cylinderGeometry args={[0.05, 0.035, 0.42, 12]} />
        <meshStandardMaterial color="#1E1F25" roughness={0.4} metalness={0.5} />
      </mesh>
      <mesh position={[0, 0.27, 0]}>
        <sphereGeometry args={[0.1, 18, 18]} />
        <meshStandardMaterial color="#3A3D46" roughness={0.9} />
      </mesh>
    </group>
  );
};

const Arm: React.FC<{look: Look; side: -1 | 1; a: [number, number]; sleeve: THREE.BufferGeometry; hold?: Hold; tool?: number}> = ({look, side, a, sleeve, hold, tool}) => (
  <group position={[side * 0.72, 1.0, 0]} rotation={[a[0], 0, side * a[1]]}>
    <mesh geometry={sleeve} position={[0, -0.43, 0]} castShadow>
      <Mat c={look.jacket} />
    </mesh>
    <mesh position={[0, -0.95, 0]} castShadow>
      <boxGeometry args={[0.36, 0.22, 0.38]} />
      <Mat c={look.skin} rough={0.6} />
    </mesh>
    {hold && (
      <group position={[0, -1.02, 0]} rotation={[-a[0], 0, -side * a[1], "ZYX"]}>
        <Item item={hold} side={side} tool={tool} />
      </group>
    )}
  </group>
);

export const Blocky: React.FC<{look: Look; pose: Pose; hold?: Hold; holdSide?: -1 | 1}> = ({look, pose, hold, holdSide = 1}) => {
  const head = useRoundedBox(1, 1, 1, 0.12);
  const torso = useRoundedBox(1.0, 1.12, 0.54, 0.08);
  const sleeve = useRoundedBox(0.42, 0.88, 0.44, 0.07);
  const leg = useRoundedBox(0.47, 1.0, 0.5, 0.06);
  const ready = useFontsReady();
  const num = useMemo(
    () => (ready && look.number ? textTexture([look.number], {w: 256, h: 200, size: 170, weight: 900, color: lum(look.jacket) > 0.6 ? "#1B2030" : "#FFFFFF"}) : null),
    [ready, look.number, look.jacket],
  );
  const canvas = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    return c;
  }, []);
  const tex = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [canvas]);
  drawFace(canvas.getContext("2d")!, pose, !!look.glasses);
  tex.needsUpdate = true;
  return (
    <group>
      {/* 다리 */}
      {([-1, 1] as const).map((s) => (
        <group key={s} position={[s * 0.25, 1.1, 0]} rotation={[s < 0 ? pose.lLeg : pose.rLeg, 0, 0]}>
          <mesh geometry={leg} position={[0, -0.5, 0]} castShadow>
            <Mat c={look.pants} />
          </mesh>
          <mesh position={[0, -1.03, 0.05]} castShadow>
            <boxGeometry args={[0.5, 0.14, 0.62]} />
            <Mat c={look.shoes} rough={0.35} />
          </mesh>
        </group>
      ))}
      {/* 상체 (엉덩이 관절 기준으로 숙인다) */}
      <group position={[0, 1.1, 0]} rotation={[pose.hip, 0, 0]}>
        <mesh geometry={torso} position={[0, 0.56, 0]} castShadow>
          <Mat c={look.jacket} />
        </mesh>
        <mesh position={[0, 0.86, 0.272]}>
          <boxGeometry args={[0.34, 0.5, 0.01]} />
          <Mat c={look.shirt} />
        </mesh>
        {num && (
          <mesh position={[0, 0.5, 0.282]}>
            <planeGeometry args={[0.6, 0.47]} />
            <meshBasicMaterial map={num} transparent toneMapped={false} depthWrite={false} />
          </mesh>
        )}
        {look.tie && (
          <>
            <mesh position={[0, 0.66, 0.282]}>
              <boxGeometry args={[0.13, 0.56, 0.02]} />
              <Mat c={look.tie} rough={0.4} />
            </mesh>
            <mesh position={[0, 1.04, 0.284]}>
              <boxGeometry args={[0.17, 0.1, 0.03]} />
              <Mat c={look.tie} rough={0.4} />
            </mesh>
          </>
        )}
        <Arm look={look} side={-1} a={pose.lArm} sleeve={sleeve} hold={holdSide === -1 ? hold : undefined} tool={pose.tool} />
        <Arm look={look} side={1} a={pose.rArm} sleeve={sleeve} hold={holdSide === 1 ? hold : undefined} tool={pose.tool} />
        {/* 목과 머리 */}
        <mesh position={[0, 1.15, 0]}>
          <boxGeometry args={[0.36, 0.1, 0.36]} />
          <Mat c={look.skin} />
        </mesh>
        <group position={[0, 1.18, 0]} rotation={[pose.head[0], pose.head[1], pose.head[2]]}>
          <group position={[0, 0.5, 0]}>
            <mesh geometry={head} castShadow>
              <Mat c={look.skin} rough={0.6} />
            </mesh>
            <mesh position={[0, -0.02, 0.502]}>
              <planeGeometry args={[0.94, 0.94]} />
              <meshStandardMaterial map={tex} transparent roughness={0.6} depthWrite={false} />
            </mesh>
            <Hair look={look} />
          </group>
        </group>
      </group>
    </group>
  );
};
