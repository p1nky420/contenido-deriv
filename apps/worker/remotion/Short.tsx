import React from "react";
import { AbsoluteFill, Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { T } from "./theme";
import { SCENES } from "./scenes";

export type Scene = {
  type: string;
  voice: string;
  highlight?: string[];
  frames?: number; // duración total de la escena (la calcula build.py)
  speechFrames?: number; // duración del audio hablado
  [k: string]: any;
};
export type ShortProps = { scenes: Scene[]; audio: string; brand?: Partial<typeof T> };

const Background: React.FC = () => {
  const f = useCurrentFrame();
  const offset = (f * 0.6) % 80;
  return (
    <AbsoluteFill style={{ background: T.bg }}>
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(${T.grid} 2px, transparent 2px), linear-gradient(90deg, ${T.grid} 2px, transparent 2px)`,
          backgroundSize: "80px 80px",
          backgroundPosition: `0 ${offset}px`,
        }}
      />
      {/* velas fantasma de fondo */}
      {Array.from({ length: 14 }).map((_, i) => {
        const up = (i * 7) % 3 !== 0;
        const h = 60 + ((i * 53) % 140);
        const y = 1500 - ((f * (0.8 + (i % 4) * 0.25) + i * 160) % 1700);
        return (
          <div key={i} style={{ position: "absolute", left: 40 + i * 75, top: y, width: 22, height: h,
            background: up ? T.green : T.red, opacity: 0.05, borderRadius: 3 }} />
        );
      })}
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, transparent 30%, rgba(0,0,0,0.75) 100%)" }} />
    </AbsoluteFill>
  );
};

const Chrome: React.FC = () => (
  <AbsoluteFill style={{ fontFamily: T.sans }}>
    <div style={{ position: "absolute", top: 120, width: "100%", display: "flex", justifyContent: "center" }}>
      <div style={{ background: T.white, color: "#000", fontWeight: 800, fontSize: 36, padding: "14px 34px", borderRadius: 14 }}>
        📈 {T.pill}
      </div>
    </div>
    <div style={{ position: "absolute", top: 205, width: "100%", textAlign: "center", fontFamily: T.mono, fontSize: 24, color: T.muted, letterSpacing: 1 }}>
      {T.disclaimer}
    </div>
    <div style={{ position: "absolute", bottom: 150, width: "100%", textAlign: "center", fontFamily: T.mono, fontSize: 28, color: T.green, opacity: 0.6, letterSpacing: 4 }}>
      {T.handle}
    </div>
  </AbsoluteFill>
);

// Subtítulos palabra por palabra (bloques de 3 palabras)
const Captions: React.FC<{ scene: Scene }> = ({ scene }) => {
  const f = useCurrentFrame();
  const words = scene.voice.replace(/\s+/g, " ").trim().split(" ");
  const speech = scene.speechFrames ?? scene.frames ?? 90;
  const weights = words.map((w) => w.length + 2);
  const total = weights.reduce((a, b) => a + b, 0);
  let acc = 0;
  const starts = weights.map((w) => { const s = (acc / total) * speech; acc += w; return s; });
  let idx = starts.findIndex((s, i) => f >= s && (i === starts.length - 1 || f < starts[i + 1]));
  if (idx < 0) idx = words.length - 1;
  const chunkStart = Math.floor(idx / 3) * 3;
  const chunk = words.slice(chunkStart, chunkStart + 3);
  const hl = (scene.highlight ?? []).map((h) => h.toLowerCase());
  const clean = (w: string) => w.toLowerCase().replace(/[.,!?¿¡:;…"]/g, "");
  return (
    <div style={{ position: "absolute", bottom: 440, width: "100%", padding: "0 80px", boxSizing: "border-box", textAlign: "center",
      fontFamily: T.sans, fontWeight: 900, fontSize: 66, lineHeight: 1.15, textTransform: "uppercase", color: T.white,
      textShadow: "0 6px 24px rgba(0,0,0,0.9)" }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", columnGap: 22, rowGap: 6 }}>
        {chunk.map((w, i) => {
          const gi = chunkStart + i;
          const active = gi === idx;
          const color = hl.includes(clean(w)) ? T.green : active ? T.gold : T.white;
          return (
            <span key={gi} style={{ color, opacity: gi <= idx ? 1 : 0.35, display: "inline-block",
              transform: active ? "scale(1.06)" : "none" }}>{w}</span>
          );
        })}
      </div>
    </div>
  );
};

const SceneWrap: React.FC<{ scene: Scene }> = ({ scene }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame: f, fps, config: { damping: 18 } });
  const C = SCENES[scene.type] ?? SCENES.text;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ opacity: enter, transform: `translateY(${interpolate(enter, [0, 1], [40, 0])}px)` }}>
        <div style={{ position: "absolute", top: 300, left: 60, right: 60, height: 1000 }}>
          <C scene={scene} />
        </div>
      </AbsoluteFill>
      <Captions scene={scene} />
    </AbsoluteFill>
  );
};

export const Short: React.FC<ShortProps> = ({ scenes, audio, brand }) => {
  if (brand) Object.assign(T, brand);
  let from = 0;
  return (
    <AbsoluteFill>
      <Background />
      {audio ? <Audio src={staticFile(audio)} /> : null}
      {scenes.map((s, i) => {
        const el = (
          <Sequence key={i} from={from} durationInFrames={s.frames ?? 90}>
            <SceneWrap scene={s} />
          </Sequence>
        );
        from += s.frames ?? 90;
        return el;
      })}
      <Chrome />
    </AbsoluteFill>
  );
};
