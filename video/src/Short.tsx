import {ThreeCanvas} from "@remotion/three";
import React, {useMemo} from "react";
import {AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig} from "remotion";
import {sceneRange} from "./anim";
import {useFontsReady} from "./fonts";
import {Overlay} from "./Overlay";
import {makeTheme} from "./theme";
import {World} from "./three/World";
import {MediaLayer} from "./Real";
import {beds, cues, ducker, isLong, sfxFile, type Cue} from "./sound";
import type {ShortProps} from "./types";

// 3D 뒤에서 천천히 움직이는 빛 (배경이 멈춰 보이지 않게)
const Backdrop: React.FC<{t: number; accent: string; id: string}> = ({t, accent, id}) => {
  const x1 = 50 + Math.sin(t * 0.35) * 18;
  const y1 = 32 + Math.cos(t * 0.27) * 8;
  const x2 = 50 + Math.cos(t * 0.22) * 30;
  const y2 = 70 + Math.sin(t * 0.31) * 10;
  if (id === "clay") {
    return (
      <AbsoluteFill
        style={{
          background: `radial-gradient(40% 25% at ${x1}% ${y1}%, rgba(255,255,255,0.75), transparent 70%), radial-gradient(45% 30% at ${x2}% ${y2}%, ${accent}22, transparent 70%)`,
        }}
      />
    );
  }
  const streak = ((t * 0.18) % 1.6) - 0.3;
  return (
    <AbsoluteFill
      style={{
        background:
          `radial-gradient(45% 28% at ${x1}% ${y1}%, ${accent}38, transparent 70%), radial-gradient(50% 30% at ${x2}% ${y2}%, ${id === "news" ? "#2B6BFF33" : "#6A3CFF2E"}, transparent 70%)` +
          (id === "news" ? `, linear-gradient(115deg, transparent ${streak * 100 - 8}%, rgba(255,255,255,0.06) ${streak * 100}%, transparent ${streak * 100 + 8}%)` : ""),
      }}
    />
  );
};

export const Short: React.FC<ShortProps> = (p) => {
  const frame = useCurrentFrame();
  const {fps, width, height, durationInFrames} = useVideoConfig();
  const t = frame / fps;
  const theme = makeTheme(p.theme, p.niche);
  const ready = useFontsReady();
  const gs = p.glScale ?? 1;
  const {shots, long, duck} = useMemo(() => ({shots: cues(p), long: beds(p), duck: ducker(p)}), [p]);
  // 긴 소리(함성 등)는 말하는 동안 낮추고 끝을 부드럽게 줄인다
  const shotVol = (c: Cue) => (isLong(c) ? (f: number) => c.vol * duck(c.at + f / fps) * Math.min(1, Math.max(0, (c.len ?? 1.2) - f / fps) / 0.35) : c.vol);
  const speaking = (sec: number) => p.scenes.some((s) => sec >= s.start - 0.1 && sec <= s.speech_end + 0.15);
  const music = (f: number) => {
    const sec = f / fps;
    const fadeIn = Math.min(1, sec / 0.6);
    const fadeOut = Math.min(1, (durationInFrames / fps - sec) / 1.2);
    return (speaking(sec) ? 0.13 : 0.24) * fadeIn * Math.max(0, fadeOut);
  };
  return (
    <AbsoluteFill style={{background: theme.background}}>
      <Backdrop t={t} accent={theme.accent} id={theme.id} />
      {ready && (
        <div style={{position: "absolute", left: 0, top: 0, width: Math.round(width * gs), height: Math.round(height * gs), transform: `scale(${1 / gs})`, transformOrigin: "0 0"}}>
          <ThreeCanvas width={Math.round(width * gs)} height={Math.round(height * gs)} shadows={theme.floor === "shadow"} camera={{fov: 35, position: [0, 1.6, 10], near: 0.1, far: 100}} gl={{antialias: true}}>
            <World p={p} theme={theme} t={t} />
          </ThreeCanvas>
        </div>
      )}
      <MediaLayer p={p} theme={theme} />
      {ready && <Overlay p={p} theme={theme} t={t} />}
      <Audio src={staticFile(p.voice)} />
      {p.music && <Audio src={staticFile(p.music)} loop volume={music} />}
      {shots.map((c, k) => (
        <Sequence key={k} from={Math.round(c.at * fps)} durationInFrames={Math.round((c.len ?? 1.2) * fps)} layout="none">
          <Audio src={staticFile(sfxFile(c.sfx))} volume={shotVol(c)} />
        </Sequence>
      ))}
      {long.map((b, k) => {
        const len = Math.max(1, Math.round((b.end - b.start) * fps));
        return (
          <Sequence key={`bed${k}`} from={Math.round(b.start * fps)} durationInFrames={len} layout="none">
            <Audio src={staticFile(sfxFile(b.sfx))} loop volume={(f) => b.vol * duck(b.start + f / fps) * Math.min(1, f / (0.4 * fps)) * Math.min(1, Math.max(0, len - f) / (0.45 * fps))} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
