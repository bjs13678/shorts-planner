import {ThreeCanvas} from "@remotion/three";
import React from "react";
import {AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig} from "remotion";
import {sceneRange} from "./anim";
import {useFontsReady} from "./fonts";
import {Overlay} from "./Overlay";
import {makeTheme} from "./theme";
import {flashTimes} from "./three/ActStage";
import {bballHits, GAVEL_HITS, KICK_AT, SWING_AT, THROW_AT} from "./three/acting";
import {headlineTimes} from "./Overlay";
import {flowReveal} from "./three/FlowStage";
import {calloutTimes} from "./three/ObjectStage";
import {pointsReveal, World} from "./three/World";
import {CHART_DRAW, MediaLayer, SOURCE_HL_AT} from "./Real";
import {mapFlowTimes} from "./three/MapStage";
import {SCALE_CRANE, SCALE_GROW} from "./three/ScaleStage";
import type {ShortProps} from "./types";

type Cue = {at: number; sfx: string; vol: number; len?: number};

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
    } else if (v.type === "act") {
      // 재연 장면: 걸어 들어오는 발소리, 단상 카메라 셔터, 박수·환호, 의사봉, 공 차기·타격·투구
      const acts = [v.do, v.with?.do];
      if (acts.includes("walk_in")) out.push({at: start + 0.05, sfx: "steps", vol: 0.55, len: 1.4});
      if (acts.includes("clap")) out.push({at: start + 0.1, sfx: "clap", vol: 0.45, len: 2.1});
      if (acts.includes("cheer")) out.push({at: start + 0.05, sfx: "cheer", vol: 0.35, len: 2.5});
      flashTimes(s).forEach((f) => out.push({at: start + f - 0.04, sfx: "shutter", vol: 0.3, len: 0.5}));
      if (acts.includes("gavel")) GAVEL_HITS.forEach((h) => out.push({at: start + h - 0.03, sfx: "gavel", vol: 0.6, len: 0.4}));
      if (acts.includes("kick")) out.push({at: start + KICK_AT - 0.02, sfx: "kick", vol: 0.7, len: 0.4});
      if (acts.includes("swing")) out.push({at: start + SWING_AT - 0.01, sfx: "bat", vol: 0.6, len: 0.5});
      if (acts.includes("throw")) out.push({at: start + THROW_AT - 0.05, sfx: "whoosh_soft", vol: 0.45});
      const span = s.speech_end - s.start;
      const hits = bballHits({do: v.do}, span);
      hits.bounce.forEach((h) => out.push({at: start + h - 0.01, sfx: "bounce", vol: v.do === "dribble" ? 0.4 : 0.5, len: 0.4}));
      hits.swish.forEach((h) => out.push({at: start + h - 0.03, sfx: "swish", vol: 0.6, len: 0.4}));
      if (v.do === "shoot") out.push({at: start + hits.swish[0] + 0.1, sfx: "cheer", vol: 0.3, len: 2.2});
    } else if (v.type === "object") {
      if (v.motion === "drive" || v.motion === "fly") out.push({at: start + 0.05, sfx: "whoosh", vol: 0.45});
      calloutTimes(s, Math.min(3, v.callouts?.length ?? 0)).forEach((c) => out.push({at: start + c, sfx: "pop", vol: 0.45}));
    } else if (v.type === "headline") {
      const tm = headlineTimes(Math.min(3, v.lines?.length ?? 0));
      tm.lines.forEach((c) => out.push({at: start + c, sfx: "whoosh_soft", vol: 0.35}));
      if (v.highlight) out.push({at: start + tm.hl, sfx: "hit", vol: 0.5});
    } else if (v.type === "photo") {
      out.push({at: start + 0.02, sfx: "shutter", vol: 0.3, len: 0.5});
      const n = v.lines?.length ?? 0;
      for (let k = 0; k < n; k++) out.push({at: start + 0.15 + k * 0.3, sfx: "pop", vol: 0.45});
    } else if (v.type === "clip") {
      const n = v.lines?.length ?? 0;
      for (let k = 0; k < n; k++) out.push({at: start + 0.15 + k * 0.3, sfx: "pop", vol: 0.45});
    } else if (v.type === "source") {
      out.push({at: start + 0.12, sfx: "pop", vol: 0.5});
      if (v.highlight) out.push({at: start + SOURCE_HL_AT, sfx: "glint", vol: 0.4});
    } else if (v.type === "quote") {
      out.push({at: start + 0.1, sfx: "pop", vol: 0.5});
      out.push({at: start + 0.5, sfx: "tick", vol: 0.25, len: 0.6});
    } else if (v.type === "chart") {
      out.push({at: start + CHART_DRAW.at, sfx: "whoosh_soft", vol: 0.35});
      out.push({at: start + CHART_DRAW.at + CHART_DRAW.dur, sfx: "glint", vol: 0.4});
    } else if (v.type === "map") {
      // 지도: 날아 들어가는 휙, 흐름마다 톡, 마지막에 반짝
      out.push({at: start + 0.05, sfx: "whoosh_soft", vol: 0.4});
      const ft = mapFlowTimes(s, Math.min(3, v.flows?.length ?? 0));
      ft.forEach((c) => out.push({at: start + c, sfx: "pop", vol: 0.45}));
      if (ft.length) out.push({at: start + ft[ft.length - 1] + 0.9, sfx: "glint", vol: 0.35});
    } else if (v.type === "place") {
      out.push({at: start + 0.05, sfx: "whoosh", vol: 0.45});
      if (v.place === "stadium") out.push({at: start + 0.6, sfx: "cheer", vol: 0.3, len: 2.5});
    } else if (v.type === "screen") {
      const kind = v.kind ?? (v.score ? "score" : v.alerts ? "alerts" : "ticker");
      if (kind === "ticker") {
        (v.rows ?? []).slice(0, 6).forEach((_, k) => out.push({at: start + 0.35 + k * 0.22, sfx: "pop", vol: 0.4}));
        out.push({at: start + 0.4, sfx: "tick", vol: 0.22, len: 0.9});
      } else if (kind === "score") {
        out.push({at: start + 0.5, sfx: "tick", vol: 0.25, len: 0.8});
        out.push({at: start + 1.35, sfx: "hit", vol: 0.45});
      } else {
        (v.alerts ?? []).slice(0, 4).forEach((_, k) => out.push({at: start + 0.45 + k * 0.55, sfx: "glint", vol: 0.35}));
      }
    } else if (v.type === "swarm") {
      const mode = v.mode ?? (v.total ? "fill" : "stack");
      if (mode === "fill") {
        out.push({at: start + 0.6, sfx: "tick", vol: 0.25, len: 1.2});
        out.push({at: start + 2.0, sfx: "glint", vol: 0.35});
      } else if (mode === "flow") {
        out.push({at: start + 0.7, sfx: "whoosh_soft", vol: 0.35});
        out.push({at: start + 2.9, sfx: "glint", vol: 0.35});
      } else {
        (v.items ?? []).slice(0, 4).forEach((_, k) => out.push({at: start + 0.25 + k * 0.2, sfx: "tick", vol: 0.25, len: 0.8}));
      }
    } else if (v.type === "scale") {
      const n = Math.min(4, v.items?.length ?? 0);
      out.push({at: start + 0.1, sfx: "pop", vol: 0.4});
      out.push({at: start + SCALE_CRANE.at, sfx: "whoosh_soft", vol: 0.4});
      for (let k = 1; k < n; k++) out.push({at: start + SCALE_CRANE.at + k * 0.35 + SCALE_GROW * 0.7, sfx: "pop", vol: 0.45});
      out.push({at: start + SCALE_CRANE.at + SCALE_CRANE.dur, sfx: "hit", vol: 0.4});
    } else if (v.type === "flow") {
      const steps = (v.steps ?? v.items ?? []).slice(0, 4);
      flowReveal(s, steps.length).forEach((c, k) => out.push({at: start + c, sfx: k === steps.length - 1 ? "glint" : "pop", vol: 0.45}));
    }
  });
  return out.filter((c) => c.at >= 0);
}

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
      {cues(p).map((c, k) => (
        <Sequence key={k} from={Math.round(c.at * fps)} durationInFrames={Math.round((c.len ?? 1.2) * fps)} layout="none">
          <Audio src={staticFile(`sfx/${c.sfx}.wav`)} volume={c.vol} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
