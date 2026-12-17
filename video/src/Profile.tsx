// 채널 프로필 사진: "한스푼" 숟가락에 계정 주제 물건 하나를 담은 정사각 이미지.
// 렌더: npx remotion still src/index.ts Profile out.png --props='{"account":"aitech"}'
import {useThree} from "@react-three/fiber";
import {ThreeCanvas} from "@remotion/three";
import React, {useLayoutEffect, useMemo} from "react";
import {AbsoluteFill} from "remotion";
import * as THREE from "three";
import {RoomEnvironment} from "three/examples/jsm/environments/RoomEnvironment.js";
import {useFontsReady} from "./fonts";
import {makeTheme, Theme} from "./theme";
import {Chip, Coin, Glow, SoccerBall} from "./three/props";

export type ProfileProps = {account: "aitech" | "econ" | "sports"};

const LOOK: Record<ProfileProps["account"], {bg: [string, string, string]; glow: string; accent: string}> = {
  // AI·테크: 보라 바탕 + 하늘색으로 빛나는 AI 칩
  aitech: {bg: ["#A08CFF", "#6E4DFF", "#3A1EB5"], glow: "#C4B5FD", accent: "#0B4A63"},
  // 경제·시사: 정당 색을 피한 청록 바탕 + 금색 원화 동전
  econ: {bg: ["#22C3B1", "#0E9384", "#04504A"], glow: "#FDE68A", accent: "#2DD4BF"},
  // 스포츠: 주황 바탕 + 축구공
  sports: {bg: ["#FFA35C", "#F2661C", "#A3360A"], glow: "#FFE2C7", accent: "#FB923C"},
};

const Env: React.FC = () => {
  const {gl, scene} = useThree();
  useMemo(() => {
    const pm = new THREE.PMREMGenerator(gl);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 1.0;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.1;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
  }, [gl, scene]);
  return null;
};

const Cam: React.FC = () => {
  const {camera} = useThree();
  useLayoutEffect(() => {
    camera.position.set(0.3, 4.1, 6.5);
    camera.lookAt(-0.2, 0.6, 0.3);
  }, [camera]);
  return null;
};

// 은 숟가락: 타원 오목 그릇 + 납작한 손잡이. 그릇 바닥 가운데가 원점, 손잡이는 -x 쪽.
const Spoon: React.FC = () => {
  const bowl = useMemo(() => {
    const pts = [
      [0, 0], [0.35, 0.015], [0.65, 0.07], [0.88, 0.18], [1.0, 0.34], [0.985, 0.37],
      [0.95, 0.355], [0.84, 0.215], [0.61, 0.115], [0.33, 0.065], [0, 0.05],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.LatheGeometry(pts, 96);
  }, []);
  const handle = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-0.02, 0.12);
    s.lineTo(-0.45, 0.09);
    s.quadraticCurveTo(-1.6, 0.12, -2.5, 0.3);
    s.quadraticCurveTo(-3.3, 0.42, -3.3, 0);
    s.quadraticCurveTo(-3.3, -0.42, -2.5, -0.3);
    s.quadraticCurveTo(-1.6, -0.12, -0.45, -0.09);
    s.lineTo(-0.02, -0.12);
    s.closePath();
    return new THREE.ExtrudeGeometry(s, {depth: 0.07, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 4, curveSegments: 48});
  }, []);
  const mat = (
    <meshPhysicalMaterial color="#D5DAE4" metalness={1} roughness={0.22} clearcoat={0.5} side={THREE.DoubleSide} envMapIntensity={1.0} />
  );
  return (
    <group>
      <mesh geometry={bowl} scale={[1.3, 1, 1]} castShadow receiveShadow>
        {mat}
      </mesh>
      <group position={[-1.24, 0.27, 0]} rotation={[0, 0, -0.12]}>
        <mesh geometry={handle} rotation={[-Math.PI / 2, 0, 0]} castShadow>
          {mat}
        </mesh>
      </group>
    </group>
  );
};

const Hero: React.FC<{account: ProfileProps["account"]; theme: Theme}> = ({account, theme}) => {
  if (account === "aitech")
    return (
      <group position={[0, 0.95, 0]} rotation={[-0.5, 0.18, 0]} scale={0.68}>
        <Chip theme={theme} t={1.47} label="AI" />
      </group>
    );
  if (account === "econ")
    return (
      <group position={[0, 0.92, 0]} rotation={[-0.45, 0.22, 0]} scale={1.25}>
        <Coin symbol="₩" r={0.62} />
      </group>
    );
  return (
    <group position={[0, 0.82, 0]} rotation={[0.3, 0.6, 0]}>
      <SoccerBall r={0.9} />
    </group>
  );
};

export const Profile: React.FC<ProfileProps> = ({account}) => {
  const ready = useFontsReady();
  const look = LOOK[account];
  const theme = useMemo(() => ({...makeTheme("clay", "ai"), accent: look.accent}), [look.accent]);
  return (
    <AbsoluteFill style={{background: `radial-gradient(75% 75% at 50% 42%, ${look.bg[0]} 0%, ${look.bg[1]} 55%, ${look.bg[2]} 100%)`}}>
      {ready && (
        <ThreeCanvas width={1080} height={1080} shadows camera={{fov: 30, position: [0, 4.6, 6.4], near: 0.1, far: 100}} gl={{antialias: true}}>
          <Env />
          <Cam />
          <ambientLight intensity={0.5} />
          <hemisphereLight args={["#ffffff", look.bg[2], 0.6]} />
          <directionalLight
            position={[3, 8, 5]}
            intensity={2.6}
            castShadow
            shadow-mapSize-width={2048}
            shadow-mapSize-height={2048}
            shadow-camera-left={-8}
            shadow-camera-right={8}
            shadow-camera-top={8}
            shadow-camera-bottom={-8}
            shadow-camera-far={40}
            shadow-bias={-0.0005}
            shadow-radius={6}
          />
          <directionalLight position={[-5, 3, -4]} intensity={1.6} color={look.glow} />
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]} receiveShadow>
            <planeGeometry args={[30, 30]} />
            <shadowMaterial opacity={0.28} depthWrite={false} />
          </mesh>
          <group rotation={[0, 0.95, 0]}>
            <Spoon />
          </group>
          <group position={[0, 1.0, -0.5]} rotation={[-0.62, 0, 0]}>
            <Glow color={look.glow} size={4.6} opacity={0.55} z={0} />
          </group>
          <Hero account={account} theme={theme} />
        </ThreeCanvas>
      )}
    </AbsoluteFill>
  );
};
