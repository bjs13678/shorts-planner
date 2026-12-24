import {ThreeCanvas} from "@remotion/three";
import React, {useMemo} from "react";
import {AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig} from "remotion";
import {clamp, easeOut, HUSH, twistAt} from "./anim";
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

// 반전: 직전 한 박자는 색이 빠지며 어두워지고, 시작하는 순간 확 다가오며 흔들린다 (제목과 자막은 그대로)
function twistLook(d: number): React.CSSProperties | undefined {
  if (d > -HUSH && d < 0) {
    const k = easeOut((d + HUSH) / 0.22);
    return {filter: `grayscale(${k}) brightness(${1 - 0.6 * k})`, transform: `scale(${1 + 0.035 * k})`};
  }
  if (d >= 0 && d < 0.45) {
    const k = Math.pow(1 - d / 0.45, 2);
    return {filter: `contrast(${1 + 0.3 * k}) saturate(${1 + 0.4 * k})`, transform: `translate(${Math.sin(d * 96) * 17 * k}px, ${Math.cos(d * 83) * 11 * k}px) scale(${1.02 + 0.13 * k})`};
  }
  return undefined;
}

export const Short: React.FC<ShortProps> = (p) => {
  const frame = useCurrentFrame();
  const {fps, width, height, durationInFrames} = useVideoConfig();
  const t = frame / fps;
  const theme = makeTheme(p.theme, p.niche);
  const ready = useFontsReady();
  const gs = p.glScale ?? 1;
  const {shots, long, duck} = useMemo(() => ({shots: cues(p), long: beds(p), duck: ducker(p)}), [p]);
  // 긴 소리(함성 등)는 말하는 동안 낮추고 끝을 부드럽게 줄인다
  const shotVol = (c: Cue) => (isLong(c) ? (f: number) => c.vol * duck(c.at + f / fps) * hushAt(c.at + f / fps) * Math.min(1, Math.max(0, (c.len ?? 1.2) - f / fps) / 0.35) : c.vol);
  const speaking = (sec: number) => p.scenes.some((s) => sec >= s.start - 0.1 && sec <= s.speech_end + 0.15);
  // 음악: 반전 직전에 뚝 끊겼다 반전과 함께 돌아온다. 끝은 결말 방식에 따라
  // 카타르시스 = 마지막 장면에서 차오름, 클리프행어 = 마지막 말과 함께 뚝 끊김, 미러링 = 줄지 않고 첫 장면으로 이어짐
  const twist = twistAt(p);
  const tail = p.scenes[p.scenes.length - 1];
  const lastStart = [...p.scenes].reverse().find((s) => !s.cut)?.start ?? 0;
  const hushAt = (sec: number) => (twist !== null && sec < twist + 0.05 && sec > twist - HUSH - 0.1 ? clamp((twist - HUSH - sec) / 0.1) : 1);
  const music = (f: number) => {
    const sec = f / fps;
    const total = durationInFrames / fps;
    const fadeIn = Math.min(1, sec / (p.ending === "mirror" ? 0.15 : 0.6));
    const fadeOut = clamp((total - sec) / (p.ending === "mirror" ? 0.12 : p.ending === "catharsis" ? 0.5 : 1.2));
    const swell = p.ending === "catharsis" ? 1 + 0.9 * clamp((sec - lastStart) / 1.2) : 1;
    const stop = p.ending === "cliffhanger" ? 1 - clamp((sec - tail.speech_end + 0.05) / 0.1) : 1;
    return (speaking(sec) ? 0.13 : 0.24) * fadeIn * fadeOut * hushAt(sec) * swell * stop;
  };
  const look = twist === null ? undefined : twistLook(t - twist);
  const flash = twist !== null && t >= twist && t < twist + 0.3 ? 0.8 * Math.exp(-(t - twist) * 17) : 0;
  return (
    <AbsoluteFill style={{background: theme.background}}>
      <AbsoluteFill style={look}>
        <Backdrop t={t} accent={theme.accent} id={theme.id} />
        {ready && (
          <div style={{position: "absolute", left: 0, top: 0, width: Math.round(width * gs), height: Math.round(height * gs), transform: `scale(${1 / gs})`, transformOrigin: "0 0"}}>
            <ThreeCanvas width={Math.round(width * gs)} height={Math.round(height * gs)} shadows={theme.floor === "shadow"} camera={{fov: 35, position: [0, 1.6, 10], near: 0.1, far: 100}} gl={{antialias: true}}>
              <World p={p} theme={theme} t={t} />
            </ThreeCanvas>
          </div>
        )}
        <MediaLayer p={p} theme={theme} />
      </AbsoluteFill>
      {flash > 0.01 && <AbsoluteFill style={{background: "#fff", opacity: flash}} />}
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
            <Audio src={staticFile(sfxFile(b.sfx))} loop volume={(f) => b.vol * duck(b.start + f / fps) * hushAt(b.start + f / fps) * Math.min(1, f / (0.4 * fps)) * Math.min(1, Math.max(0, len - f) / (0.45 * fps))} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
