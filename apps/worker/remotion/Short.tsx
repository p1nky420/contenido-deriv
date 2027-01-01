import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { T } from "./theme";
import { SCENES } from "./scenes";
import { STUDIO_SCENES, StudioBg, StudioCaptions, StudioChrome, isDark } from "./scenes/studio";
import { EditorialBg, EditorialChrome, EditorialScene } from "./scenes/editorial";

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
    {T.layout === "clasico" ? <>
    <div style={{ position: "absolute", top: 240, left: 110, right: 110, display: "flex", justifyContent: "center" }}>
      <div style={{ background: T.white, color: "#000", fontWeight: 800, fontSize: 36, padding: "14px 34px", borderRadius: 14 }}>
        📈 {T.pill}
      </div>
    </div>
    </> : null}
    {/* Aviso legal: una sola línea abajo, legible y centrada (antes iba chiquito arriba) */}
    {(
      <div style={{ position: "absolute", bottom: 46, left: 110, right: 110, textAlign: "center", fontFamily: T.sans, fontWeight: 600, fontSize: 22, color: "rgba(255,255,255,0.75)", textShadow: "0 2px 8px #000" }}>{T.disclaimer}</div>
    )}
    {/* Dónde seguirte: nombre de la red + usuario, claro y legible */}
    <div style={{ position: "absolute", bottom: 130, left: 110, right: 110, display: "flex", justifyContent: "center", gap: 18, flexWrap: "wrap" }}>
      {(T.handleInstagram || T.handleYoutube
        ? [["Instagram", T.handleInstagram], ["YouTube", T.handleYoutube]].filter(([, h]) => h)
        : [["", T.handle]]).map(([net, h]) => (
        <div key={String(net) + h} style={{ display: "flex", alignItems: "center", gap: 10, background: "#000000aa", border: "2px solid #ffffff26",
          borderRadius: 999, padding: "8px 20px", fontSize: 28 }}>
          {net && <span style={{ fontWeight: 800, color: "#ffffffcc" }}>{net}</span>}
          <span style={{ fontWeight: 900, color: T.white }}>{h}</span>
        </div>
      ))}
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
    <div style={{ position: "absolute", bottom: T.layout === "clasico" ? 500 : 330, left: 110, right: 110, boxSizing: "border-box", textAlign: "center",
      fontFamily: T.sans, fontWeight: 900, fontSize: T.layout === "clasico" ? 66 : 84, lineHeight: 1.15, textTransform: "uppercase", color: T.white,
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

/** Escena del estilo studio: fondo propio (claro u oscuro), mockup centrado, subtítulos limpios. */
const StudioWrap: React.FC<{ scene: Scene; i: number }> = ({ scene, i }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const dark = isDark(scene, i);
  const C = STUDIO_SCENES[scene.type] ?? STUDIO_SCENES.bigword;
  const enter = spring({ frame: f, fps, config: { damping: 16, mass: 0.7 } });
  return (
    <AbsoluteFill>
      <StudioBg dark={dark} />
      <AbsoluteFill style={{ transform: `scale(${interpolate(enter, [0, 1], [1.06, 1])})` }}>
        {/* zona segura: el mockup se escala para dejar libre la columna de botones de la derecha */}
        <div style={{ position: "absolute", top: 240, left: 50, width: 1000, height: 1080, transform: "scale(0.82)", transformOrigin: "top left" }}>
          <C scene={scene} dark={dark} />
        </div>
      </AbsoluteFill>
      <StudioCaptions scene={scene} dark={dark} />
      <StudioChrome dark={dark} />
    </AbsoluteFill>
  );
};

const SceneWrap: React.FC<{ scene: Scene }> = ({ scene }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame: f, fps, config: { damping: 14, mass: 0.7 } });
  const C = SCENES[scene.type] ?? SCENES.text;
  // Golpe de zoom al entrar + sacudida corta si la escena es de peligro
  const punch = interpolate(enter, [0, 1], [1.12, 1]);
  const danger = scene.tone === "bad" || scene.trend === "down" || scene.type === "drain" || scene.type === "candles";
  const shake = danger && f < 14 ? Math.sin(f * 2.1) * (14 - f) * 1.4 : 0;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ opacity: enter, transform: `translate(${shake}px, ${interpolate(enter, [0, 1], [30, 0])}px) scale(${punch})` }}>
        <div style={T.layout === "clasico"
          ? { position: "absolute", top: 400, left: 110, right: 110, height: 880 }
          : { position: "absolute", top: T.layout === "dialogo" ? 300 : 170, left: 40, right: 160, height: T.layout === "dialogo" ? 960 : 1040, transform: "scale(1.06)", transformOrigin: "top center" }}>
          <C scene={scene} />
        </div>
      </AbsoluteFill>
      {T.layout === "dialogo" && scene.speaker ? <Speaker scene={scene} /> : null}
      <Captions scene={scene} />
    </AbsoluteFill>
  );
};

/** Escena cinematográfica: foto a pantalla completa (persona real, generada gratis) con zoom lento, título grande y subtítulos. */
const PhotoWrap: React.FC<{ scene: Scene; i: number }> = ({ scene, i }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const dur = Math.max(1, scene.frames ?? 90);
  const c = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
  // Dos "tomas" por foto: a la mitad hay un corte a un plano más cerrado (se siente como cámara real, corte cada ~2 s)
  const cut = dur > 70 ? Math.round(dur / 2) : dur + 1;
  const second = f >= cut;
  const zoom = second ? interpolate(f, [cut, dur], [1.32, 1.42], c) : interpolate(f, [0, cut], [1.06, 1.2], c);
  const dir = i % 2 ? 1 : -1;
  const panX = second ? interpolate(f, [cut, dur], [-40 * dir, -10 * dir], c) : interpolate(f, [0, cut], [40 * dir, -20 * dir], c);
  const panY = second ? interpolate(f, [cut, dur], [-30, -50], c) : interpolate(f, [0, cut], [0, -20], c);
  const flash = second ? interpolate(f, [cut, cut + 3], [0.35, 0], c) : 0;
  const words = String(scene.title ?? "").split(/\s+/).filter(Boolean);
  const accent = String(scene.accent ?? "").split(/\s+/).filter(Boolean);
  const all = [...words.map((w) => ({ w, a: false })), ...accent.map((w) => ({ w, a: true }))];
  const long = (String(scene.title ?? "") + " " + String(scene.accent ?? "")).length > 26;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ overflow: "hidden", background: "#000" }}>
        <Img src={staticFile(String(scene.image))} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${zoom}) translate(${panX}px, ${panY}px)` }} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0) 34%, rgba(0,0,0,0) 52%, rgba(0,0,0,0.8) 100%)" }} />
      {flash ? <AbsoluteFill style={{ background: "#fff", opacity: flash }} /> : null}
      {all.length ? (
        <div style={{ position: "absolute", top: 230, left: 110, right: 110, textAlign: "center",
          fontFamily: T.sans, fontWeight: 900, fontSize: long ? 84 : 100, lineHeight: 1.04, color: "#fff",
          textShadow: "0 6px 30px rgba(0,0,0,.9)", textTransform: "uppercase" }}>
          {/* El texto entra palabra por palabra */}
          {all.map(({ w, a }, k) => {
            const e = spring({ frame: f - 3 - k * 4, fps, config: { damping: 14, stiffness: 180 } });
            return <span key={k} style={{ display: "inline-block", marginRight: 22, opacity: e, transform: `translateY(${interpolate(e, [0, 1], [50, 0])}px) scale(${interpolate(e, [0, 1], [0.8, 1])})`, color: a ? T.poster : "#fff" }}>{w}</span>;
          })}
        </div>
      ) : null}
      <Captions scene={scene} />
    </AbsoluteFill>
  );
};

/** Entrada rápida de cada escena (zoom corto + aparición): los cambios de escena se sienten como cortes de edición. */
const Enter: React.FC<{ children: React.ReactNode; first?: boolean }> = ({ children, first }) => {
  // La primera escena entra sin fundido: el frame 0 ya muestra el gancho completo
  const f = useCurrentFrame() + (first ? 10 : 0);
  const c = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
  return <AbsoluteFill style={{ opacity: interpolate(f, [0, 4], [0, 1], c), transform: `scale(${interpolate(f, [0, 6], [1.07, 1], c)})` }}>{children}</AbsoluteFill>;
};

/** Historia con diálogo: quién habla (con su color) y la hora de la escena, como en los videos de historias. */
const Speaker: React.FC<{ scene: Scene }> = ({ scene }) => {
  const f = useCurrentFrame();
  const name = String(scene.speaker);
  const mentor = /mentor|pap|maestr|coach/i.test(name);
  const pop = interpolate(f, [0, 8], [0.6, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ fontFamily: T.sans, pointerEvents: "none" }}>
      {scene.time ? (
        <div style={{ position: "absolute", top: 90, left: 110, right: 110, textAlign: "center", fontWeight: 900, fontSize: 72, color: T.white, textShadow: "0 4px 18px #000", letterSpacing: 1 }}>{String(scene.time)}</div>
      ) : null}
      <div style={{ position: "absolute", top: scene.time ? 190 : 110, left: 110, right: 110, display: "flex", justifyContent: "center" }}>
        <div style={{ transform: `scale(${pop})`, background: mentor ? T.green : T.gold, color: "#000", fontWeight: 900, fontSize: 40,
          padding: "8px 26px", borderRadius: 999, textTransform: "uppercase", letterSpacing: 2 }}>{name}</div>
      </div>
    </AbsoluteFill>
  );
};

/** Portada (se sube aparte como imagen; el video arranca directo con acción): el gancho en letras gigantes, centrado, para que pare el scroll y se lea en la cuadrícula del perfil. */
export const Poster: React.FC<{ text: string; still?: boolean; overImage?: boolean }> = ({ text, still, overImage }) => {
  const f = useCurrentFrame();
  const fade = still ? 1 : interpolate(f, [0, 30, 42], [1, 1, 0], { extrapolateRight: "clamp" });
  const words = text.toUpperCase().split(/\s+/).filter(Boolean).slice(0, 7);
  const hi = Math.min(words.length - 1, Math.max(0, words.findIndex((w) => w.length >= 5)));
  return (
    <AbsoluteFill style={{ opacity: fade, background: overImage ? "rgba(0,0,0,0.45)" : `radial-gradient(circle at 50% 45%, ${T.card} 0%, ${T.bg} 70%)`, justifyContent: "center", alignItems: "center", padding: "0 90px" }}>
      <div style={{ position: "absolute", top: 300, fontFamily: T.sans, fontWeight: 900, fontSize: 46, letterSpacing: 3 }}>
        <span style={{ color: "#fff" }}>MAT</span><span style={{ color: "#E4262C" }}>FX</span>
      </div>
      <div style={{ fontFamily: T.sans, fontWeight: 900, fontSize: words.join(" ").length > 22 ? 118 : 150, lineHeight: 1.02, textAlign: "center",
        color: T.white, letterSpacing: -2, textShadow: "0 8px 40px rgba(0,0,0,.6)" }}>
        {words.map((w, i) => (
          <span key={i} style={i === hi ? { color: T.bg, background: T.poster, padding: "0 18px", borderRadius: 18, boxDecorationBreak: "clone" } : undefined}>{w} </span>
        ))}
      </div>
    </AbsoluteFill>
  );
};

/** Barra de progreso arriba: muestra cuánto falta y empuja a ver hasta el final. */
const Progress: React.FC<{ total: number }> = ({ total }) => {
  const f = useCurrentFrame();
  return (
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 12, background: "rgba(255,255,255,0.08)" }}>
      <div style={{ width: `${Math.min(100, (f / Math.max(1, total)) * 100)}%`, height: "100%", background: T.style === "studio" ? T.accent : T.green, boxShadow: `0 0 18px ${T.style === "studio" ? T.accent : T.green}` }} />
    </div>
  );
};

const STOP = /^(el|la|los|las|un|una|de|del|y|o|que|en|a|al|por|para|con|tu|su|lo|se|es|no|más|mas)$/i;
/** Texto de portada: una frase completa del gancho (3 a 6 palabras), nunca "Parte 12:" ni una frase cortada a la mitad. */
export function posterText(scenes: Scene[]) {
  const s0 = scenes[0] as Scene & { title?: string; word?: string; voice?: string };
  const clean = (x?: string) => (x ?? "").replace(/^\s*parte\s+[\wáéíóú]+\s*[:.\-–]?\s*/i, "").replace(/\s+/g, " ").trim();
  const title = clean(s0?.title);
  const fromVoice = clean(s0?.voice).split(/(?<=[.?!:;])\s+|[:;—–]\s*|,\s+/)[0]?.replace(/[.:;,]$/, "") ?? "";
  let pick = title.split(" ").length >= 3 && !/[:,]$/.test(title) ? title : fromVoice || title || s0?.word || "";
  let words = pick.split(" ").filter(Boolean);
  if (words.length > 6) words = words.slice(0, 6);
  while (words.length > 2 && STOP.test(words[words.length - 1].replace(/[¿?¡!]/g, ""))) words.pop();
  pick = words.join(" ");
  if (pick.startsWith("¿") && !pick.endsWith("?")) pick += "?";
  return pick || null;
}

export const Short: React.FC<ShortProps> = ({ scenes, audio, brand }) => {
  if (brand) Object.assign(T, brand);
  const studio = T.style === "studio";
  const editorial = T.style === "editorial";
  let from = 0;
  return (
    <AbsoluteFill>
      {studio ? null : editorial ? <EditorialBg /> : <Background />}
      {audio ? <Audio src={staticFile(audio)} /> : null}
      {scenes.map((s, i) => {
        const el = (
          <Sequence key={i} from={from} durationInFrames={s.frames ?? 90}>
            <Enter first={i === 0}>{editorial ? <EditorialScene scene={s} i={i} /> : studio ? <StudioWrap scene={s} i={i} /> : s.type === "photo" && s.image ? <PhotoWrap scene={s} i={i} /> : <SceneWrap scene={s} />}</Enter>
          </Sequence>
        );
        from += s.frames ?? 90;
        return el;
      })}
      {studio ? null : editorial ? <EditorialChrome /> : <Chrome />}
      <Progress total={from} />
    </AbsoluteFill>
  );
};

/** Imagen de portada del Reel (composición "Cover", un solo cuadro). */
export const Cover: React.FC<ShortProps> = ({ scenes, brand }) => {
  if (brand) Object.assign(T, brand);
  const img = scenes.find((s) => s.type === "photo" && s.image)?.image;
  return (
    <AbsoluteFill style={{ background: T.bg }}>
      {img ? <Img src={staticFile(String(img))} style={{ position: "absolute", width: "100%", height: "100%", objectFit: "cover" }} /> : null}
      <Poster still overImage={Boolean(img)} text={posterText(scenes) ?? ""} />
    </AbsoluteFill>
  );
};
