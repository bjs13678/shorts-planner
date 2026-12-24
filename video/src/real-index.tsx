// 실사풍 3D 창고 영상을 만드는 입구 (매일 영상과 분리). scripts/video/make_cine.py가 부른다.
import {ThreeCanvas} from "@remotion/three";
import React from "react";
import {AbsoluteFill, Composition, registerRoot, useCurrentFrame, useVideoConfig} from "remotion";
import {useFontsReady} from "./fonts";
import {RealObject} from "./three/real/RealObject";
import {SHOTS} from "./three/real/shots";
import {makeTheme} from "./theme";
import type {ThemeId, Visual} from "./types";

type P = {shot: string; samples: number; scale: number};
const View: React.FC<P> = ({shot, samples, scale}) => {
  const frame = useCurrentFrame();
  const {width, height, fps, durationInFrames} = useVideoConfig();
  const Shot = SHOTS[shot];
  const w = Math.round(width * scale), h = Math.round(height * scale);
  return (
    <AbsoluteFill style={{background: "#000"}}>
      <div style={{width: w, height: h, transform: `scale(${1 / scale})`, transformOrigin: "0 0"}}>
        <ThreeCanvas width={w} height={h} shadows camera={{fov: 38, position: [0, 1, 4], near: 0.05, far: 60}} gl={{antialias: false, preserveDrawingBuffer: true}}>
          <Shot lt={frame / fps} frame={frame} samples={samples} len={durationInFrames / fps} />
        </ThreeCanvas>
      </div>
    </AbsoluteFill>
  );
};
// 기획 비서가 조립한 물건 한 장면 (scripts/video/real_objects.py)
type O = {visual: Visual; secs: number; samples: number; theme: ThemeId; niche: string};
const Obj: React.FC<O> = ({visual, samples, theme, niche}) => {
  const {dark, accent} = makeTheme(theme, niche);
  const frame = useCurrentFrame();
  const {width, height, fps, durationInFrames} = useVideoConfig();
  if (!useFontsReady()) return null;
  return (
    <AbsoluteFill style={{background: "#000"}}>
      <RealObject visual={visual} lt={frame / fps} frame={frame} len={durationInFrames / fps} samples={samples} dark={dark} accent={accent} width={width} height={height} />
    </AbsoluteFill>
  );
};
registerRoot(() => (<>
  <Composition id="Object" component={Obj} width={1080} height={1920} fps={30} durationInFrames={150} defaultProps={{visual: {type: "object", parts: []}, secs: 5, samples: 16, theme: "neon", niche: "market"} as O} calculateMetadata={({props}) => ({durationInFrames: Math.round(props.secs * 30)})} />
  <Composition id="Real" component={View} width={1080} height={1920} fps={30} durationInFrames={180} defaultProps={{shot: "soccer", samples: 16, scale: 1} as P} />
</>));
