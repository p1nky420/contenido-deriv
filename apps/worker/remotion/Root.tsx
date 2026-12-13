import { Composition } from "remotion";
import { Cover, Short, ShortProps } from "./Short";

export const FPS = 30;

export const Root = () => (
  <>
  <Composition id="Cover" component={Cover as any} width={1080} height={1920} fps={FPS} durationInFrames={1} defaultProps={{ scenes: [], audio: "" } as ShortProps} />
  <Composition
    id="Short"
    component={Short as any}
    width={1080}
    height={1920}
    fps={FPS}
    durationInFrames={300}
    defaultProps={{ scenes: [], audio: "" } as ShortProps}
    calculateMetadata={({ props }) => {
      const p = props as unknown as ShortProps;
      const total = p.scenes.reduce((a, s) => a + (s.frames ?? 90), 0);
      return { durationInFrames: Math.max(total, 30) };
    }}
  />
  </>
);
