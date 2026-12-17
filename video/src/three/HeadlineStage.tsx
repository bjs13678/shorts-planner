// headline 장면의 3D 배경: 글자 뒤에서 천천히 도는 빛 고리와 떠다니는 조각들 (글자는 Overlay가 그린다)
import React from "react";
import {easeOut, prog, rand} from "../anim";
import {Theme} from "../theme";
import {Glow} from "./props";

export const HeadlineStage: React.FC<{theme: Theme; lt: number}> = ({theme, lt}) => {
  const k = easeOut(prog(lt, 0, 0.8));
  return (
    <group>
      <Glow color={theme.accent} size={7} opacity={(theme.dark ? 0.35 : 0.22) * k} z={-2} />
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[0, 0, -1.2 - i * 0.6]} rotation={[0.9 + i * 0.35 + lt * 0.12 * (i % 2 ? -1 : 1), lt * 0.18 + i, 0.3 * i]} scale={k * (1.45 + i * 0.4)}>
          <torusGeometry args={[1, 0.012 + 0.006 * (2 - i), 8, 120]} />
          <meshBasicMaterial color={i === 1 ? "#FFFFFF" : theme.accent} transparent opacity={i === 1 ? 0.3 : 0.55} toneMapped={false} />
        </mesh>
      ))}
      {Array.from({length: 10}, (_, i) => {
        const a = rand(i) * Math.PI * 2;
        const r = 2.2 + rand(i + 9) * 1.2;
        return (
          <mesh key={i} position={[Math.cos(a + lt * 0.15) * r, Math.sin(a + lt * 0.15) * r * 1.3, -1.5 - rand(i + 3) * 2]} rotation={[lt * 0.6 + i, lt * 0.4 + i * 2, 0]} scale={(0.08 + rand(i + 5) * 0.1) * k}>
            <boxGeometry args={[1, 1, 1]} />
            <meshPhysicalMaterial color={i % 3 === 0 ? theme.accent : theme.dark ? "#DDE3F3" : "#FFFFFF"} roughness={0.3} clearcoat={0.8} />
          </mesh>
        );
      })}
    </group>
  );
};
