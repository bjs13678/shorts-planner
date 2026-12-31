// 사건 창고 셋째: 농구공이 림을 맞고 튕겨 나옴 (빗나간 슛·자유투).
import React, {useMemo, useRef} from "react";
import * as THREE from "three";
import {easeInOut, lerp, prog} from "../../anim";
import {Cine, useStudio} from "./cine";
import {Bokeh, Floor, glide, Haze, ShotProps, Sun, useCam, V3} from "./kit";
import {at, flex, fly, MISS, RIM, shakeNet} from "./rimout";
import {lace, useHoop, useNet} from "./ShotsEvent2";
import {Ball, useBasketball} from "./ShotsTech";

const G = 12, ROW = 7, DY = 0.285, HINGE = -1.28, FLOOR = -12.8; // 그물 한 바퀴 매듭 수, 줄 수, 줄 간격, 림이 백보드에 달린 자리, 코트 바닥(림 아래 3.05m)
export const RimOut: React.FC<ShotProps> = ({lt, frame, samples, len}) => {
  const k = glide(lt, len), tex = useBasketball(), {R} = RIM, {rim, board} = useHoop(R), net = useNet(G * ROW * 2), ball = useRef<THREE.Group>(null);
  const sim = useMemo(() => {
    const f = fly(MISS, len + 0.1), tilt = flex(f, len + 0.1), rest: V3[] = [], ties: [number, number][] = [];
    for (let j = 0; j <= ROW; j++) for (let i = 0; i < G; i++) { const a = ((i + (j % 2) * 0.5) / G) * Math.PI * 2, r = lerp(R - 0.03, 0.56, (j / ROW) ** 0.75); rest.push([Math.cos(a) * r, -0.06 - j * DY, Math.sin(a) * r]); }
    for (let j = 0; j < ROW; j++) for (let i = 0; i < G; i++) { const o = j % 2, down = (n: number) => (j + 1) * G + ((n + G) % G); ties.push([j * G + i, down(i - 1 + o)], [j * G + i, down(i + o)]); }
    return {f, tilt, ties, net: shakeNet(f, tilt, rest, ties, G, 30, len + 0.1)};
  }, [len, R]);
  const tilt = sim.tilt[Math.min(sim.tilt.length - 1, Math.round(lt * 240))], now = at(sim.f, lt);
  useMemo(() => { const p = sim.net[Math.min(sim.net.length - 1, Math.round(lt * 30))]; lace(net, sim.ties.map(([a, b]) => [p[a], p[b]] as [V3, V3]), 0.021); }, [lt, net, sim]);
  // 셔터가 열려 있는 동안 공이 움직인 만큼 번지게
  const shutter = (s: number) => { const q = at(sim.f, lt + s); ball.current?.position.set(...q.p); ball.current?.quaternion.set(...q.q); };
  useStudio([{at: [-6, 8, 4], size: [6, 3], power: 18, color: "#FFF4E2"}, {at: [6, 7, 5], size: [6, 3], power: 16}, {at: [0, 9, -6], size: [8, 3], power: 9, color: "#CFE0FF"}], "#0E0B0D", 0.85);
  const chase = easeInOut(prog(lt, 0.9, 1.2)) - easeInOut(prog(lt, 2.3, 2.2)), jolt = tilt * 0.5; // 떨어지는 공을 조금 따라갔다가 림으로 돌아온다. 부딪힐 때 화면도 살짝 떨린다
  useCam([lerp(6.0, 5.4, k), lerp(2.7, 2.3, k), lerp(5.3, 6.0, k)], [lerp(-0.2, -0.1, k) - 0.15 * chase, -0.62 - 0.3 * chase + jolt, 0.4 + 0.45 * chase], 42);
  return (<>
    <color attach="background" args={["#0B0A12"]} /><fog attach="fog" args={["#150F14", 24, 80]} />
    {/* 관중석·광고판(글자 없음)·코트 바닥: 모두 초점 밖 */}
    <group rotation={[0, 0.8, 0]}><Haze at={[0, 1, -30]} size={[70, 34]} color="#C9762E" a={0.36} />
      <Bokeh n={420} z={-27} w={56} y={[-9.6, 12]} size={0.75} colors={["#FFC98A", "#FFF0D8", "#FF8A5A", "#8FB6FF"]} a={0.34} />
      {[-2, -1, 0, 1, 2].map((i) => <mesh key={i} position={[i * 11, -11.5, -25]}><planeGeometry args={[10.7, 2.3]} /><meshBasicMaterial color={new THREE.Color(i % 2 ? "#2F6BFF" : "#FF5A1F").multiplyScalar(0.8)} toneMapped={false} fog={false} /></mesh>)}</group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR + 0.02, 5.6]} renderOrder={2}><planeGeometry args={[20.6, 24.4]} /><meshPhysicalMaterial color="#5E1D12" roughness={0.35} envMapIntensity={0.6} /></mesh>
    {[[0, -6.6, 63, 0.3], [-10.3, 5.6, 0.3, 24.4], [10.3, 5.6, 0.3, 24.4]].map(([x, z, w, h]) => <mesh key={`${x}${z}`} rotation={[-Math.PI / 2, 0, 0]} position={[x, FLOOR + 0.04, z]} renderOrder={3}><planeGeometry args={[w, h]} /><meshPhysicalMaterial color="#A8A29A" roughness={0.35} /></mesh>)}
    <Floor kind="parquet" size={110} repeat={5} y={FLOOR} bump={0.2} env={0.6} tint="#8A7462" />
    <Sun at={[-1.5, 7, 5]} power={3.6} color="#FFF4E4" soft={0.7} box={6} /><directionalLight position={[5, -3, 3]} intensity={0.9} color="#FFE2C2" />
    <group position={[0, 1.35, -1.62]} rotation={[tilt * 0.12, 0, 0]}><mesh material={board.glass}><planeGeometry args={[7.5, 4.4]} /></mesh><mesh material={board.lines} position={[0, 0, 0.01]}><planeGeometry args={[7.5, 4.4]} /></mesh><mesh material={board.pad} position={[0, -2.26, 0]}><boxGeometry args={[7.6, 0.18, 0.2]} /></mesh></group>
    <mesh geometry={rim.bracket} material={rim.m} position={[0, -0.05, HINGE]} castShadow /><mesh material={rim.m} position={[0, -0.12, -1.57]} castShadow><boxGeometry args={[0.95, 0.6, 0.06]} /></mesh>
    <group position={[0, 0, HINGE]} rotation={[tilt, 0, 0]}><group position={[0, 0, -HINGE]}>
      <mesh geometry={rim.g} material={rim.m} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow />
      {Array.from({length: G}, (_, i) => { const a = (i / G) * Math.PI * 2; return <mesh key={i} geometry={rim.hook} material={rim.m} position={[Math.cos(a) * R, -0.07, Math.sin(a) * R]} rotation={[0, -a, 0]} />; })}
    </group></group>
    <primitive object={net} />
    {now.p[1] > -9 && <group ref={ball} position={now.p} quaternion={now.q} userData={{shutter}}><group rotation={[0.4, 0.5, 0.2]} scale={RIM.ball * 2}><Ball t={tex} coat={0.12} /></group></group>}
    <Cine samples={samples} focus={new THREE.Vector3(0.2, 0, 0.5)} aperture={0.055} exposure={1.0} bloom={0.5} threshold={1.8} frame={frame} />
  </>);
};
