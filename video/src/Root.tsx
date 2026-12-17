import React from "react";
import {CalculateMetadataFunction, Composition} from "remotion";
import sample from "./sample.json";
import {Profile, ProfileProps} from "./Profile";
import {Short} from "./Short";
import type {ShortProps} from "./types";

const FPS = 30;

const metadata: CalculateMetadataFunction<ShortProps> = ({props}) => ({
  durationInFrames: Math.ceil(props.duration * FPS),
});

export const Root: React.FC = () => (
  <>
  <Composition
    id="Short"
    component={Short}
    width={1080}
    height={1920}
    fps={FPS}
    durationInFrames={Math.ceil((sample as ShortProps).duration * FPS)}
    defaultProps={sample as ShortProps}
    calculateMetadata={metadata}
  />
  {/* 채널 프로필 사진 (1080×1080 한 장) */}
  <Composition
    id="Profile"
    component={Profile}
    width={1080}
    height={1080}
    fps={FPS}
    durationInFrames={1}
    defaultProps={{account: "aitech"} as ProfileProps}
  />
  </>
);
