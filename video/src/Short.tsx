import {ThreeCanvas} from "@remotion/three";
import React from "react";
import {AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig} from "remotion";
import {sceneRange} from "./anim";
import {useFontsReady} from "./fonts";
import {Overlay} from "./Overlay";
import {makeTheme} from "./theme";
import {pointsReveal, World} from "./three/World";
import type {ShortProps} from "./types";

type Cue = {at: number; sfx: string; vol: number};

// 효과음 자리: 장면 전환 휙, 글자·카드 등장 톡, 강조 쿵
function cues(p: ShortProps): Cue[] {
  const out: Cue[] = [];
  p.scenes.forEach((s, i) => {
    const {start} = sceneRange(p.scenes, i, p.duration);
    if (i > 0) out.push({at: start - 0.05, sfx: "whoosh", vol: 0.5});
    const v = s.visual;
    if (v.type === "hook" || v.type === "message") {
      const n = v.lines?.length ?? 0;
      for (let k = 0; k < n; k++) out.push({at: start + 0.15 + k * 0.32, sfx: "pop", vol: 0.55});
      if (v.highlight) out.push({at: start + 0.15 + n * 0.32 + 0.1, sfx: v.type === "hook" ? "hit" : "glint", vol: 0.45});
    } else if (v.type === "stat") {
      out.push({at: start + 1.25, sfx: "glint", vol: 0.35});
      if (v.delta) out.push({at: start + 1.1, sfx: "pop", vol: 0.5});
    } else if (v.type === "compare") {
      (v.items ?? []).forEach((_, k) => out.push({at: start + 0.25 + k * 0.35, sfx: "pop", vol: 0.45}));
    } else if (v.type === "points") {
      pointsReveal(s, v.items?.length ?? 0).forEach((r) => out.push({at: start + r, sfx: "whoosh_soft", vol: 0.32}));
    } else if (v.type === "chat") {
      (v.messages ?? []).forEach((_, k) => out.push({at: start + 0.3 + (k * (s.speech_end - s.start) * 0.8) / Math.max(1, v.messages!.length), sfx: "pop", vol: 0.4}));
    }
  });
  return out.filter((c) => c.at >= 0);
}

export const Short: React.FC<ShortProps> = (p) => {
  const frame = useCurrentFrame();
  const {fps, width, height, durationInFrames} = useVideoConfig();
  const t = frame / fps;
  const theme = makeTheme(p.theme, p.niche);
  const ready = useFontsReady();
  const speaking = (sec: number) => p.scenes.some((s) => sec >= s.start - 0.1 && sec <= s.speech_end + 0.15);
  const music = (f: number) => {
    const sec = f / fps;
    const fadeIn = Math.min(1, sec / 0.6);
    const fadeOut = Math.min(1, (durationInFrames / fps - sec) / 1.2);
    return (speaking(sec) ? 0.13 : 0.24) * fadeIn * Math.max(0, fadeOut);
  };
  return (
    <AbsoluteFill style={{background: theme.background}}>
      {ready && (
        <ThreeCanvas width={width} height={height} shadows camera={{fov: 35, position: [0, 1.6, 10], near: 0.1, far: 100}} gl={{antialias: true}}>
          <World p={p} theme={theme} t={t} />
        </ThreeCanvas>
      )}
      {ready && <Overlay p={p} theme={theme} t={t} />}
      <Audio src={staticFile(p.voice)} />
      {p.music && <Audio src={staticFile(p.music)} loop volume={music} />}
      {cues(p).map((c, k) => (
        <Sequence key={k} from={Math.round(c.at * fps)} durationInFrames={Math.round(1.2 * fps)} layout="none">
          <Audio src={staticFile(`sfx/${c.sfx}.wav`)} volume={c.vol} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
