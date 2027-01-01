import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { T } from "../theme";
import type { Scene } from "../Short";

/**
 * Estilo "editorial" (pedido de Mateo, 20 dic): fondo negro limpio, todo centrado, frase grande arriba que entra
 * palabra por palabra con la palabra clave resaltada en un recuadro, y abajo un gráfico de velas realista que se
 * dibuja con precios, hora y etiquetas en letra de máquina. Sin fotos: solo animación hecha con código.
 */
const ACCENT = () => T.green;
const MUTED = "#7d7d7d";
const BG = "#050505";
const c = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Números pseudoaleatorios estables por escena (el mismo video siempre se ve igual). */
function rng(seed: number) {
  let s = seed % 2147483647 || 7;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
function seedOf(scene: Scene, i: number) {
  return [...String(scene.voice ?? "")].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 97 + i);
}

export const EditorialBg: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 55%, rgba(255,255,255,0.05) 0%, rgba(0,0,0,0) 60%)" }} />
  </AbsoluteFill>
);

/** Marca de agua chica arriba, como firma del canal. */
export const EditorialChrome: React.FC = () => (
  <AbsoluteFill style={{ pointerEvents: "none" }}>
    <div style={{ position: "absolute", top: 150, left: 0, right: 0, textAlign: "center", fontFamily: T.mono, fontSize: 26, letterSpacing: 10, color: "rgba(255,255,255,0.28)" }}>
      M A T F X
    </div>
    <div style={{ position: "absolute", bottom: 46, left: 110, right: 110, textAlign: "center", fontFamily: T.sans, fontWeight: 600, fontSize: 22, color: "rgba(255,255,255,0.6)" }}>
      {T.disclaimer}
    </div>
  </AbsoluteFill>
);

/** Titular: palabras grises que entran una por una y la palabra clave en blanco dentro de un recuadro de color. */
const Headline: React.FC<{ title?: string; accent?: string; top?: number; hot?: boolean }> = ({ title, accent, top = 230, hot }) => {
  // En la primera escena el texto ya está completo en el frame 0: el espectador decide en 1 o 2 segundos si se queda
  const f = useCurrentFrame() + (hot ? 60 : 0);
  const { fps } = useVideoConfig();
  const a0 = String(title ?? "").split(/\s+/).filter(Boolean);
  const b = String(accent ?? "").split(/\s+/).filter(Boolean);
  // Si el título ya termina con la palabra resaltada, no se repite ("TU STOP stop")
  const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}%]/gu, "");
  const bset = new Set(b.map(norm));
  let a = a0.filter((w, k) => !(k >= a0.length - b.length && bset.has(norm(w))));
  // Si la palabra resaltada ya está dentro del título ("V75: índice sintético 75%" + "índice sintético"), se quita del título
  if (b.length) {
    const an = a.map(norm), bn = b.map(norm);
    for (let k = 0; k + bn.length <= an.length; k++) if (bn.every((w, j) => an[k + j] === w)) { a = [...a.slice(0, k), ...a.slice(k + bn.length)]; break; }
  }
  const len = (a.join(" ") + " " + b.join(" ")).length;
  const size = len > 34 ? 76 : len > 22 ? 90 : 108;
  const boxIn = spring({ frame: f - 4 - a.length * 4, fps, config: { damping: 18 } });
  return (
    <div style={{ position: "absolute", top, left: 90, right: 90, textAlign: "center", fontFamily: T.sans, fontSize: size, lineHeight: 1.12 }}>
      {a.map((w, k) => {
        const e = spring({ frame: f - 2 - k * 4, fps, config: { damping: 16, stiffness: 170 } });
        return <span key={k} style={{ display: "inline-block", margin: "0 12px", fontWeight: 500, color: MUTED, opacity: e, transform: `translateY(${interpolate(e, [0, 1], [30, 0])}px)` }}>{w}</span>;
      })}
      {b.length ? (
        <span style={{ display: "inline-block", position: "relative", margin: "0 12px", padding: "0 16px", fontWeight: 800, color: "#fff", opacity: boxIn,
          transform: `scale(${interpolate(boxIn, [0, 1], [0.85, 1])})` }}>
          <span style={{ position: "absolute", inset: 0, border: `3px solid ${ACCENT()}`, background: "rgba(255,255,255,0.06)", borderRadius: 6 }} />
          {[[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y], k) => (
            <span key={k} style={{ position: "absolute", width: 14, height: 14, borderRadius: 7, background: ACCENT(), left: x ? undefined : -7, right: x ? -7 : undefined, top: y ? undefined : -7, bottom: y ? -7 : undefined }} />
          ))}
          <span style={{ position: "relative" }}>{b.join(" ")}</span>
        </span>
      ) : null}
    </div>
  );
};

/** Gráfico de velas que se dibuja solo, con eje de precios, precio actual, hora y una caja punteada de zona. */
const Chart: React.FC<{ scene: Scene; i: number; top?: number; height?: number }> = ({ scene, i, top = 620, height = 900 }) => {
  const f0 = useCurrentFrame();
  // Primera escena: el gráfico ya está en movimiento desde el frame 0 (nada de pantalla negra al empezar)
  const f = i === 0 ? f0 + Math.round(Math.max(30, scene.frames ?? 90) * 0.45) : f0;
  const dur = Math.max(30, scene.frames ?? 90);
  const r = rng(seedOf(scene, i));
  const N = 34;
  const up = !/bad|cae|pierd|baja|error/i.test(`${scene.tone ?? ""} ${scene.title ?? ""} ${scene.accent ?? ""}`);
  const candles: { o: number; c: number; h: number; l: number }[] = [];
  let p = 100;
  for (let k = 0; k < N; k++) {
    const drift = (up ? 0.35 : -0.35) + (k > N * 0.7 ? (up ? 0.4 : -0.6) : 0);
    const o = p, cl = p + drift + (r() - 0.5) * 2.6;
    candles.push({ o, c: cl, h: Math.max(o, cl) + r() * 1.2, l: Math.min(o, cl) - r() * 1.2 });
    p = cl;
  }
  const hi = Math.max(...candles.map((x) => x.h)), lo = Math.min(...candles.map((x) => x.l));
  const W = 860, H = height, X0 = 0, cw = (W - 150) / N;
  const y = (v: number) => 30 + ((hi - v) / (hi - lo)) * (H - 90);
  const shown = Math.floor(interpolate(f, [0, dur * 0.7], [4, N], c));
  const last = candles[Math.max(0, shown - 1)];
  const base = 6.83 + (seedOf(scene, i) % 40) / 1000;
  const price = (v: number) => (base + (v - 100) / 1000).toFixed(3);
  const sec = 29 * 60 + 40 + Math.floor(f / 30);
  const clock = `15:${String(Math.floor(sec / 60) % 60).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
  const lx = X0 + (shown - 1) * cw + cw / 2;
  const fadeIn = i === 0 ? 1 : interpolate(f, [0, 8], [0, 1], c);
  return (
    <div style={{ position: "absolute", top, left: 110, width: W, height: H, opacity: fadeIn }}>
      <div style={{ position: "absolute", top: -70, left: 0, right: 150, textAlign: "center", fontFamily: T.mono, fontSize: 52, letterSpacing: 6, color: "#e8e8e8" }}>{clock}</div>
      <div style={{ position: "absolute", top: -10, left: 0, fontFamily: T.mono, fontSize: 22, color: MUTED, letterSpacing: 2 }}>{String(scene.label ?? "VOLATILITY 75 · 1M").toUpperCase()}</div>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        {Array.from({ length: 7 }).map((_, k) => {
          const v = hi - ((hi - lo) * k) / 6;
          return <g key={k}>
            <line x1={0} x2={W - 150} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,0.05)" />
            <text x={W - 130} y={y(v) + 7} fill={MUTED} fontFamily="DejaVu Sans Mono, monospace" fontSize={20}>{price(v)}</text>
          </g>;
        })}
        {candles.slice(0, shown).map((k, n) => {
          const x = X0 + n * cw + cw / 2;
          const g = k.c >= k.o;
          const col = g ? "#e9e9e9" : "#6b6b6b";
          return <g key={n}>
            <line x1={x} x2={x} y1={y(k.h)} y2={y(k.l)} stroke={col} strokeWidth={2} />
            <rect x={x - cw * 0.32} y={y(Math.max(k.o, k.c))} width={cw * 0.64} height={Math.max(3, Math.abs(y(k.o) - y(k.c)))} fill={g ? col : "none"} stroke={col} strokeWidth={2} />
          </g>;
        })}
        {/* hora y precio actual */}
        <line x1={lx} x2={lx} y1={0} y2={H - 40} stroke={ACCENT()} strokeOpacity={0.6} strokeWidth={2} />
        <line x1={0} x2={W - 150} y1={y(last.c)} y2={y(last.c)} stroke="rgba(255,255,255,0.35)" strokeDasharray="6 8" />
        <rect x={W - 142} y={y(last.c) - 18} width={136} height={36} rx={4} fill="#fff" />
        <text x={W - 132} y={y(last.c) + 8} fill="#000" fontFamily="DejaVu Sans Mono, monospace" fontWeight={700} fontSize={21}>{price(last.c)}</text>
        {/* zona punteada en la última parte: lo que la escena explica */}
        {shown > N * 0.6 ? (() => {
          const a = Math.floor(N * 0.62), b2 = Math.min(shown, N) - 1;
          const zs = candles.slice(a, b2 + 1);
          const zt = Math.max(...zs.map((z) => z.h)), zb = Math.min(...zs.map((z) => z.l));
          return <rect x={X0 + a * cw} y={y(zt) - 10} width={(b2 - a + 1) * cw} height={y(zb) - y(zt) + 20} fill="none" stroke={ACCENT()} strokeWidth={2.5} strokeDasharray="10 8" rx={6} />;
        })() : null}
      </svg>
      <div style={{ position: "absolute", top: -2, left: lx - 50, width: 100, textAlign: "center", background: ACCENT(), color: "#000", fontFamily: T.mono, fontWeight: 700, fontSize: 20, borderRadius: 6, padding: "4px 0" }}>
        {clock.slice(0, 5)}
      </div>
    </div>
  );
};

/** Número grande que cuenta, en letra de máquina, con su etiqueta. */
/** Tamaño del número grande para que la palabra más larga quepa en el ancho (mono: ~0,62 em por letra). */
const statSize = (v: string) => Math.max(90, Math.min(280, Math.floor(860 / (0.64 * Math.max(1, ...v.split(/\s+/).map((w) => w.length))))));
const Stat: React.FC<{ scene: Scene }> = ({ scene }) => {
  const f = useCurrentFrame();
  const raw = String(scene.value ?? "");
  const m = raw.match(/^([^\d-]*)(-?[\d.,]+)(.*)$/);
  const target = m ? Number(m[2].replace(/,/g, "")) : NaN;
  const shown = Number.isFinite(target) ? `${m![1]}${Math.round(interpolate(f, [4, 34], [0, target], c)).toLocaleString("es")}${m![3]}` : raw;
  return (
    <div style={{ position: "absolute", top: 720, left: 110, right: 110, textAlign: "center" }}>
      <div style={{ fontFamily: T.mono, fontSize: 30, letterSpacing: 6, color: MUTED }}>{String(scene.label ?? "").toUpperCase()}</div>
      <div style={{ marginTop: 20, fontFamily: T.mono, fontWeight: 700, fontSize: statSize(raw), lineHeight: 1.05, color: "#fff", letterSpacing: 4, overflowWrap: "break-word" }}>{shown}</div>
      <div style={{ margin: "26px auto 0", width: interpolate(f, [10, 40], [0, 520], c), height: 6, background: ACCENT(), borderRadius: 3 }} />
    </div>
  );
};

/** Etiquetas en recuadros que aparecen una por una (como una lista de indicadores). */
const Chips: React.FC<{ scene: Scene }> = ({ scene }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const items = (Array.isArray(scene.items) ? scene.items : []).map(String).slice(0, 6);
  return (
    <div style={{ position: "absolute", top: 700, left: 110, right: 110 }}>
      <div style={{ textAlign: "center", fontFamily: T.mono, fontSize: 28, letterSpacing: 6, color: MUTED, marginBottom: 34 }}>{String(scene.label ?? "").toUpperCase()}</div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 26 }}>
        {items.map((t, k) => {
          const e = spring({ frame: f - 6 - k * 9, fps, config: { damping: 16 } });
          return <div key={k} style={{ opacity: e, transform: `translateX(${interpolate(e, [0, 1], [k % 2 ? 60 : -60, 0])}px)`, minWidth: 560, textAlign: "center",
            border: `2px solid ${k === items.length - 1 ? ACCENT() : "rgba(255,255,255,0.25)"}`, borderRadius: 10, padding: "22px 30px",
            fontFamily: T.mono, fontSize: 52, color: "#fff" }}><span style={{ color: ACCENT(), marginRight: 18 }}>{String(k + 1).padStart(2, "0")}</span>{t}</div>;
        })}
      </div>
    </div>
  );
};

/** Cierre: a dónde ir, sin rodeos. */
const Cta: React.FC<{ scene: Scene }> = ({ scene }) => {
  const f = useCurrentFrame();
  const pulse = 1 + 0.03 * Math.sin(f / 5);
  return (
    <>
      <Headline title={String(scene.title ?? "Practica gratis")} accent={String(scene.accent || "en demo")} top={520} />
      <div style={{ position: "absolute", top: 980, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        <div style={{ transform: `scale(${pulse})`, border: `3px solid ${ACCENT()}`, borderRadius: 14, padding: "26px 48px", fontFamily: T.mono, fontWeight: 700, fontSize: 46, letterSpacing: 4, color: "#fff" }}>
          COMENTA “{String(scene.keyword || "DEMO").toUpperCase()}”
        </div>
      </div>
      <div style={{ position: "absolute", top: 1130, left: 0, right: 0, textAlign: "center", fontFamily: T.mono, fontSize: 34, letterSpacing: 2, color: "rgba(255,255,255,0.7)", opacity: interpolate(f, [12, 22], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}>
        y te mando el link de la cuenta demo gratis
      </div>
    </>
  );
};

export const EditorialScene: React.FC<{ scene: Scene; i: number }> = ({ scene, i }) => {
  const t = scene.type;
  if (t === "cta") return <Cta scene={scene} />;
  const items = Array.isArray(scene.items) && scene.items.length >= 2;
  return (
    <AbsoluteFill>
      <Headline title={scene.title ?? scene.label} accent={scene.accent} hot={i === 0} />
      {t === "stat" && scene.value ? <Stat scene={scene} /> : t === "cards" && items ? <Chips scene={scene} /> : <Chart scene={scene} i={i} />}
    </AbsoluteFill>
  );
};
