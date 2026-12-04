/**
 * Estilo "studio" (MG Web Studio): fondo fluido, mockups de interfaces que se arman solos,
 * palabras gigantes y subtítulos limpios. Todo dibujado con código (sin fotos ni logos de terceros).
 */
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { T } from "../theme";
import type { Scene } from "../Short";

type P = { scene: Scene };
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const INK = "#121216";
const SOFT = "#6B6B78";
const LINK = "#1a3dd6";
const GOLD = "#F6B91A";
const font = "Inter, Montserrat, sans-serif";

export const isDark = (scene: Scene, i: number) => (scene.mood ? scene.mood === "dark" : i % 2 === 0);

/* ---------- fondo fluido ---------- */
export const StudioBg: React.FC<{ dark: boolean }> = ({ dark }) => {
  const f = useCurrentFrame();
  const base = dark ? T.studioDark : T.studioLight;
  const blobs = dark
    ? [T.accent, T.accent2, "#000000"]
    : [T.studioTint, "#FFFFFF", T.studioTint2];
  return (
    <AbsoluteFill style={{ background: base, overflow: "hidden" }}>
      {/* manchas de color con degradados radiales (sin filter: blur, que hace lento el render) */}
      <AbsoluteFill style={{ background: blobs.map((c, i) => {
        const x = 50 + 38 * Math.sin(f / (70 + i * 17) + i * 2.1);
        const y = 45 + 30 * Math.cos(f / (90 + i * 13) + i * 1.3);
        return `radial-gradient(ellipse 75% 45% at ${x}% ${y}%, ${c}${dark ? "AA" : "EE"} 0%, ${c}00 70%)`;
      }).join(", ") }} />
      {/* vetas suaves tipo tela */}
      <AbsoluteFill style={{ background: `linear-gradient(${115 + Math.sin(f / 60) * 8}deg, transparent 20%, ${dark ? "rgba(255,255,255,0.04)" : "rgba(255,255,255,0.55)"} 38%, transparent 52%, ${dark ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.4)"} 70%, transparent 85%)` }} />
      <AbsoluteFill style={{ background: dark ? "radial-gradient(ellipse at 50% 40%, transparent 35%, rgba(0,0,0,0.6) 100%)" : "none" }} />
    </AbsoluteFill>
  );
};

/* ---------- chrome y subtítulos ---------- */
export const StudioChrome: React.FC<{ dark: boolean }> = ({ dark }) => (
  <div style={{ position: "absolute", bottom: 130, width: "100%", display: "flex", justifyContent: "center", alignItems: "center", gap: 14,
    fontFamily: font, fontWeight: 700, fontSize: 30, color: dark ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.55)" }}>
    <div style={{ width: 46, height: 46, borderRadius: 12, background: dark ? "#fff" : INK, color: dark ? INK : "#fff",
      display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 20 }}>MG</div>
    {T.handle}
  </div>
);

export const StudioCaptions: React.FC<{ scene: Scene; dark: boolean }> = ({ scene, dark }) => {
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
  const on = dark ? "#FFFFFF" : INK;
  const off = dark ? "rgba(255,255,255,0.38)" : "rgba(18,18,22,0.35)";
  return (
    <div style={{ position: "absolute", top: 1360, width: "100%", padding: "0 90px", boxSizing: "border-box",
      fontFamily: font, fontWeight: 900, fontSize: 64, lineHeight: 1.1, letterSpacing: -1, textTransform: "uppercase" }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", columnGap: 20 }}>
        {chunk.map((w, i) => {
          const gi = chunkStart + i;
          const color = gi > idx ? off : hl.includes(clean(w)) ? T.accent : on;
          return <span key={gi} style={{ color }}>{w}</span>;
        })}
      </div>
    </div>
  );
};

/* ---------- piezas ---------- */
const Card: React.FC<{ style?: React.CSSProperties; children: React.ReactNode; delay?: number }> = ({ style, children, delay = 0 }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: f - delay, fps, config: { damping: 15, mass: 0.8 } });
  return (
    <div style={{ background: "#FFFFFF", borderRadius: 34, boxShadow: "0 40px 90px rgba(0,0,0,0.28), 0 0 0 1px rgba(0,0,0,0.05)",
      fontFamily: font, color: INK, opacity: s, transform: `translateY(${interpolate(s, [0, 1], [70, 0])}px) scale(${interpolate(s, [0, 1], [0.94, 1])})`, ...style }}>
      {children}
    </div>
  );
};

const Star: React.FC<{ size: number; filled: number }> = ({ size, filled }) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <defs><clipPath id={`c${size}${filled}`}><rect x="0" y="0" width={24 * filled} height="24" /></clipPath></defs>
    <path d="M12 2l3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.8 5.7 21.4l1.5-7.1L1.8 9.4 9 8.6z" fill="#E3E3E8" />
    <path d="M12 2l3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.8 5.7 21.4l1.5-7.1L1.8 9.4 9 8.6z" fill={GOLD} clipPath={`url(#c${size}${filled})`} />
  </svg>
);

const Stars: React.FC<{ n: number; size?: number; delay?: number }> = ({ n, size = 34, delay = 0 }) => {
  const f = useCurrentFrame();
  return (
    <div style={{ display: "flex", gap: 4 }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Star key={i} size={size} filled={interpolate(f - delay - i * 4, [0, 6], [0, 1], clamp) * Math.max(0, Math.min(1, n - i))} />
      ))}
    </div>
  );
};

const Cursor: React.FC<{ x: number; y: number; click?: boolean }> = ({ x, y, click }) => (
  <svg width="64" height="64" viewBox="0 0 24 24" style={{ position: "absolute", left: x, top: y, transform: `scale(${click ? 0.85 : 1})`, filter: "drop-shadow(0 4px 8px rgba(0,0,0,.35))", zIndex: 5 }}>
    <path d="M3 2l7 19 2.5-7.5L20 11z" fill="#fff" stroke={INK} strokeWidth="1.4" strokeLinejoin="round" />
  </svg>
);

const Typed: React.FC<{ text: string; start: number; speed?: number; caret?: boolean }> = ({ text, start, speed = 1.3, caret = true }) => {
  const f = useCurrentFrame();
  const n = Math.max(0, Math.min(text.length, Math.floor((f - start) / speed)));
  return <>{text.slice(0, n)}{caret && n < text.length ? <span style={{ opacity: Math.floor(f / 6) % 2 }}>|</span> : null}</>;
};

const Pill: React.FC<{ children: React.ReactNode; dark?: boolean; color?: string }> = ({ children, dark, color }) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 10, padding: "10px 22px", borderRadius: 999, fontFamily: font, fontWeight: 800,
    fontSize: 24, letterSpacing: 2, textTransform: "uppercase", background: color ?? (dark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.06)"),
    color: color ? "#fff" : dark ? "#fff" : INK }}>{children}</span>
);

const MiniIcon: React.FC<{ name?: string; size: number; color: string }> = ({ name, size, color }) => {
  const c = { fill: "none", stroke: color, strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const paths: Record<string, React.ReactNode> = {
    tooth: <path {...c} d="M7 3c-3 0-4 3-3 6 1 2 1 4 1.5 7S7 21 8 21s1.5-3 2-5 1-2 2-2 1.5 0 2 2 1 5 2 5 2-2 2.5-5 .5-5 1.5-7c1-3 0-6-3-6-2 0-3 1-5 1S9 3 7 3z" />,
    building: <><path {...c} d="M4 21V5l8-3v19M12 8l8 3v10M2 21h20" /><path {...c} d="M7 8h2M7 12h2M7 16h2M15 14h2M15 17h2" /></>,
    heart: <path {...c} d="M12 20s-7-4.5-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.5-7 10-7 10z" />,
    bag: <><path {...c} d="M5 8h14l-1 13H6z" /><path {...c} d="M9 8V6a3 3 0 016 0v2" /></>,
    calendar: <><rect {...c} x="3" y="5" width="18" height="16" rx="3" /><path {...c} d="M3 10h18M8 3v4M16 3v4M8 14h3" /></>,
    chart: <><path {...c} d="M4 20V4M4 20h16" /><path {...c} d="M7 15l4-4 3 3 5-6" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24">{paths[name ?? "chart"] ?? paths.chart}</svg>;
};

const center: React.CSSProperties = { height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 34 };

/* ---------- escenas ---------- */
const BigWord: React.FC<P & { dark: boolean }> = ({ scene, dark }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const word = String(scene.word ?? scene.title ?? "").toUpperCase().slice(0, 10);
  const size = Math.min(420, 1340 / Math.max(2, word.length));
  const starIn = spring({ frame: f - 10, fps, config: { damping: 8 } });
  return (
    <div style={center}>
      <div style={{ position: "relative", display: "flex", fontFamily: font, fontWeight: 900, fontSize: size, letterSpacing: -size * 0.05, lineHeight: 0.9, color: dark ? "#fff" : INK }}>
        {word.split("").map((ch, i) => {
          const s = spring({ frame: f - i * 2, fps, config: { damping: 12, mass: 0.6 } });
          return <span key={i} style={{ display: "inline-block", transform: `translateY(${interpolate(s, [0, 1], [120, 0])}px)`, opacity: s }}>{ch}</span>;
        })}
        {scene.star ? (
          <div style={{ position: "absolute", right: -size * 0.1, top: -size * 0.75, transform: `translateY(${interpolate(starIn, [0, 1], [-400, 0])}px) rotate(${interpolate(starIn, [0, 1], [-120, 12])}deg)`,
            filter: "drop-shadow(0 10px 30px rgba(246,185,26,0.6))" }}>
            <Star size={Math.max(120, size * 0.6)} filled={1} />
          </div>
        ) : null}
      </div>
      {scene.sub ? <div style={{ fontFamily: font, fontWeight: 600, fontSize: 46, color: dark ? "rgba(255,255,255,0.75)" : SOFT, textAlign: "center", opacity: interpolate(f, [12, 22], [0, 1], clamp) }}>{String(scene.sub)}</div> : null}
    </div>
  );
};

type Result = { site?: string; url?: string; title?: string; desc?: string; stars?: number; badge?: string };
const Serp: React.FC<P> = ({ scene }) => {
  const f = useCurrentFrame();
  const results: Result[] = (scene.results ?? []).slice(0, 3);
  const q = String(scene.query ?? "");
  const typedEnd = 6 + q.length * 1.2;
  return (
    <div style={{ ...center, justifyContent: "flex-start", paddingTop: 40 }}>
      <Card style={{ width: 940, padding: 36 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, border: "2px solid #E4E4EA", borderRadius: 999, padding: "18px 28px", fontSize: 36 }}>
          <svg width="34" height="34" viewBox="0 0 24 24"><circle cx="10" cy="10" r="7" fill="none" stroke={SOFT} strokeWidth="2.4" /><path d="M15 15l6 6" stroke={SOFT} strokeWidth="2.4" strokeLinecap="round" /></svg>
          <Typed text={q} start={6} speed={1.2} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 22, marginTop: 26 }}>
          {results.map((r, i) => {
            const d = typedEnd + 6 + i * 10;
            const o = interpolate(f, [d, d + 8], [0, 1], clamp);
            const hl = Boolean(r.badge);
            return (
              <div key={i} style={{ position: "relative", opacity: o, transform: `translateY(${(1 - o) * 30}px)`, padding: hl ? "22px 24px" : "6px 24px",
                borderRadius: 22, background: hl ? "#FFF8E6" : "transparent", boxShadow: hl ? `0 0 0 3px ${GOLD}` : "none" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={{ width: 44, height: 44, borderRadius: "50%", background: "#EEE", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 22 }}>{(r.site ?? "?")[0]}</div>
                  <div style={{ lineHeight: 1.15 }}>
                    <div style={{ fontSize: 26, fontWeight: 600 }}>{r.site}</div>
                    <div style={{ fontSize: 22, color: SOFT }}>{r.url}</div>
                  </div>
                </div>
                <div style={{ fontSize: 34, color: LINK, fontWeight: 600, marginTop: 10, lineHeight: 1.15 }}>{r.title}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6 }}>
                  <Stars n={Number(r.stars ?? 0)} size={30} delay={d + 6} />
                  <span style={{ fontSize: 22, color: SOFT }}>{r.stars ? `${Number(r.stars).toFixed(1)}` : "Sin reseñas"}</span>
                </div>
                {r.desc ? <div style={{ fontSize: 24, color: SOFT, marginTop: 6 }}>{r.desc}</div> : null}
                {hl ? <div style={{ position: "absolute", top: -22, right: 20 }}><Pill color={INK}>★ {r.badge}</Pill></div> : null}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
};

const Webpage: React.FC<P> = ({ scene }) => {
  const f = useCurrentFrame();
  const btnAt = 34;
  const cx = interpolate(f, [18, btnAt], [880, 540], { ...clamp, easing: (t) => 1 - Math.pow(1 - t, 3) });
  const cy = interpolate(f, [18, btnAt], [1000, 690], { ...clamp, easing: (t) => 1 - Math.pow(1 - t, 3) });
  const clicked = f > btnAt && f < btnAt + 5;
  return (
    <div style={{ ...center, position: "relative" }}>
      <Card style={{ width: 940, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "18px 24px", borderBottom: "1px solid #EEE", background: "#FAFAFC" }}>
          {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => <span key={c} style={{ width: 16, height: 16, borderRadius: "50%", background: c }} />)}
          <div style={{ marginLeft: 14, flex: 1, background: "#EFEFF3", borderRadius: 12, padding: "8px 18px", fontSize: 24, color: SOFT }}>🔒 {String(scene.url ?? "tunegocio.com")}</div>
        </div>
        <div style={{ display: "flex", gap: 34, padding: 36, alignItems: "center" }}>
          <div style={{ width: 330, height: 330, borderRadius: 26, background: `linear-gradient(135deg, ${T.studioTint}, ${T.accent})`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <MiniIcon name={scene.icon} size={180} color="#fff" />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
            <div style={{ fontSize: 22, letterSpacing: 3, color: SOFT, textTransform: "uppercase", fontWeight: 700 }}>{String(scene.kicker ?? "")}</div>
            <div style={{ fontSize: 46, fontWeight: 800, lineHeight: 1.05 }}>{String(scene.title ?? "")}</div>
            <div style={{ fontSize: 56, fontWeight: 900, color: T.accent }}>{String(scene.subtitle ?? "")}</div>
            <Stars n={5} size={28} delay={14} />
            <div style={{ alignSelf: "flex-start", marginTop: 8, background: INK, color: "#fff", borderRadius: 999, padding: "18px 40px", fontSize: 30, fontWeight: 800,
              transform: `scale(${clicked ? 0.93 : 1})`, boxShadow: f > btnAt ? `0 0 0 ${interpolate(f, [btnAt, btnAt + 14], [0, 26], clamp)}px rgba(0,0,0,${interpolate(f, [btnAt, btnAt + 14], [0.25, 0], clamp)})` : "none" }}>
              {String(scene.button ?? "Agendar")}
            </div>
          </div>
        </div>
      </Card>
      <Cursor x={cx} y={cy} click={clicked} />
    </div>
  );
};

type Msg = { from?: string; text?: string };
const Chat: React.FC<P> = ({ scene }) => {
  const f = useCurrentFrame();
  const msgs: Msg[] = (scene.messages ?? []).slice(0, 4);
  const span = Math.max(30, ((scene.speechFrames ?? 120) as number) - 10);
  const step = span / Math.max(1, msgs.length);
  const name = String(scene.name ?? "Cliente");
  return (
    <div style={center}>
      <Card style={{ width: 860, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "24px 30px", background: INK, color: "#fff" }}>
          <div style={{ width: 64, height: 64, borderRadius: "50%", background: T.accent, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 30, fontWeight: 800 }}>{name[0]}</div>
          <div><div style={{ fontSize: 32, fontWeight: 700 }}>{name}</div><div style={{ fontSize: 22, opacity: 0.7 }}>en línea</div></div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18, padding: 30, minHeight: 520, background: "#F4F2EE" }}>
          {msgs.map((m, i) => {
            const t0 = 6 + i * step;
            const biz = m.from === "business";
            if (f < t0) return null;
            const typing = f < t0 + 12;
            const s = interpolate(f, [t0, t0 + 6], [0, 1], clamp);
            return (
              <div key={i} style={{ alignSelf: biz ? "flex-end" : "flex-start", maxWidth: "78%", background: biz ? T.studioTint : "#fff", borderRadius: 26,
                borderBottomRightRadius: biz ? 6 : 26, borderBottomLeftRadius: biz ? 26 : 6, padding: "18px 24px", fontSize: 32, lineHeight: 1.25,
                boxShadow: "0 2px 6px rgba(0,0,0,0.08)", opacity: s, transform: `scale(${0.9 + 0.1 * s})`, transformOrigin: biz ? "right bottom" : "left bottom" }}>
                {typing ? <span style={{ letterSpacing: 6, color: SOFT }}>{".".repeat(1 + (Math.floor(f / 4) % 3))}</span> : m.text}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
};

type Tog = { label?: string; on?: boolean };
const Toggles: React.FC<P> = ({ scene }) => {
  const f = useCurrentFrame();
  const items: Tog[] = (scene.items ?? []).slice(0, 4);
  const firstOn = items.findIndex((x) => x.on);
  return (
    <div style={{ ...center, position: "relative" }}>
      <Card style={{ width: 920, display: "flex", overflow: "hidden" }}>
        <div style={{ width: 110, background: INK, display: "flex", flexDirection: "column", gap: 22, padding: "40px 32px" }}>
          {[0, 1, 2, 3, 4].map((i) => <div key={i} style={{ height: 8, borderRadius: 4, background: i === 2 ? T.accent : "rgba(255,255,255,0.3)" }} />)}
        </div>
        <div style={{ flex: 1, padding: 40 }}>
          <div style={{ fontSize: 46, fontWeight: 800 }}>{String(scene.title ?? "Ajustes")}</div>
          <div style={{ fontSize: 22, letterSpacing: 3, color: SOFT, textTransform: "uppercase", marginTop: 6 }}>{String(scene.subtitle ?? "")}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 20, marginTop: 30 }}>
            {items.map((it, i) => {
              const t = 14 + i * 9;
              const on = it.on ? interpolate(f, [t, t + 6], [0, 1], clamp) : 0;
              const main = i === firstOn;
              return (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 20, padding: main ? "22px 24px" : "10px 24px", borderRadius: 22,
                  background: main ? "#F6F4FF" : "transparent", border: main ? `2px solid ${T.accent}` : "2px solid transparent" }}>
                  <div style={{ flex: 1, fontSize: main ? 36 : 30, fontWeight: main ? 800 : 500, color: main ? INK : SOFT }}>{it.label}</div>
                  <div style={{ width: 96, height: 54, borderRadius: 27, background: on > 0.5 ? T.accent : "#D9D9E0", position: "relative" }}>
                    <div style={{ position: "absolute", top: 5, left: 5 + on * 42, width: 44, height: 44, borderRadius: "50%", background: "#fff", boxShadow: "0 2px 6px rgba(0,0,0,0.2)" }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Card>
    </div>
  );
};

type Side = { label?: string; title?: string; stars?: number };
const Compare: React.FC<P> = ({ scene }) => {
  const good: Side = scene.good ?? {};
  const bad: Side = scene.bad ?? {};
  const col = (s: Side, ok: boolean, d: number) => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 18, width: 440 }}>
      <div style={{ fontFamily: font, fontWeight: 900, fontSize: 28, letterSpacing: 3, color: ok ? T.accent : SOFT }}>{s.label}</div>
      <Card delay={d} style={{ width: 440, padding: 32, boxShadow: ok ? `0 0 0 4px ${GOLD}, 0 40px 90px rgba(0,0,0,0.28)` : "0 30px 70px rgba(0,0,0,0.18)", filter: ok ? "none" : "grayscale(1)" }}>
        <div style={{ fontSize: 34, color: LINK, fontWeight: 700, lineHeight: 1.15, minHeight: 120 }}>{s.title}</div>
        <div style={{ marginTop: 16 }}><Stars n={Number(s.stars ?? (ok ? 5 : 0))} size={46} delay={d + 10} /></div>
      </Card>
    </div>
  );
  return <div style={{ ...center, flexDirection: "row", gap: 40 }}>{col(good, true, 4)}{col(bad, false, 12)}</div>;
};

type Bar = { label?: string; value?: number };
const Stat: React.FC<P & { dark: boolean }> = ({ scene, dark }) => {
  const f = useCurrentFrame();
  const target = parseFloat(String(scene.value ?? "0").replace(",", ".")) || 0;
  const n = interpolate(f, [4, 30], [0, target], { ...clamp, easing: (t) => 1 - Math.pow(1 - t, 3) });
  const shown = Number.isInteger(target) ? Math.round(n).toString() : n.toFixed(1);
  const bars: Bar[] = (scene.bars ?? []).slice(0, 2);
  const max = Math.max(1, ...bars.map((b) => Number(b.value ?? 0)));
  const fg = dark ? "#fff" : INK;
  return (
    <div style={center}>
      {scene.label ? <Pill dark={dark}>● {String(scene.label)}</Pill> : null}
      <div style={{ width: 860, height: 2, background: dark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.15)" }} />
      <div style={{ fontFamily: font, fontWeight: 900, fontSize: 300, letterSpacing: -14, color: fg, lineHeight: 0.9 }}>
        {String(scene.prefix ?? "")}{shown}<span style={{ fontSize: 170, color: T.accent }}>{String(scene.suffix ?? "")}</span>
      </div>
      {bars.length ? (
        <div style={{ width: 760, display: "flex", flexDirection: "column", gap: 22 }}>
          {bars.map((b, i) => {
            const w = interpolate(f, [16 + i * 6, 40 + i * 6], [0, Number(b.value ?? 0) / max], clamp);
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 20, fontFamily: font, fontSize: 28, color: fg }}>
                <div style={{ width: 260, fontWeight: 700, opacity: 0.8 }}>{b.label}</div>
                <div style={{ flex: 1, height: 34, borderRadius: 17, background: dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)" }}>
                  <div style={{ width: `${w * 100}%`, height: "100%", borderRadius: 17, background: i === 0 ? GOLD : "rgba(150,150,160,0.8)" }} />
                </div>
                <div style={{ width: 70, fontWeight: 800 }}>{b.value}</div>
              </div>
            );
          })}
        </div>
      ) : null}
      {scene.source ? <div style={{ fontFamily: font, fontSize: 24, color: dark ? "rgba(255,255,255,0.5)" : SOFT }}>Fuente: {String(scene.source).replace(/^\s*fuente\s*:\s*/i, "")}</div> : null}
    </div>
  );
};

type Note = { app?: string; text?: string };
const APP: Record<string, string> = { WhatsApp: "#25D366", Gmail: "#EA4335", Calendario: "#4285F4", Web: "#7C5CFF" };
const Phone: React.FC<P & { dark: boolean }> = ({ scene, dark }) => {
  const f = useCurrentFrame();
  const notes: Note[] = (scene.notifications ?? []).slice(0, 4);
  const span = Math.max(30, ((scene.speechFrames ?? 120) as number) - 10);
  return (
    <div style={{ ...center, gap: 26 }}>
      {scene.title ? <div style={{ fontFamily: font, fontWeight: 900, fontSize: 60, color: dark ? "#fff" : INK, textAlign: "center", letterSpacing: -1 }}>{String(scene.title)}</div> : null}
      <div style={{ width: 520, height: 900, borderRadius: 70, background: "#0B0B0F", padding: 18, boxShadow: "0 50px 100px rgba(0,0,0,0.45)" }}>
        <div style={{ width: "100%", height: "100%", borderRadius: 54, overflow: "hidden", position: "relative", background: `linear-gradient(160deg, ${T.accent2}, ${T.studioDark})` }}>
          <div style={{ position: "absolute", top: 16, left: "50%", marginLeft: -70, width: 140, height: 38, borderRadius: 20, background: "#000" }} />
          <div style={{ marginTop: 90, textAlign: "center", fontFamily: font, color: "#fff", fontSize: 110, fontWeight: 300 }}>9:41</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: "30px 20px" }}>
            {notes.map((n, i) => {
              const t = 8 + (i * span) / Math.max(1, notes.length);
              const s = interpolate(f, [t, t + 7], [0, 1], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) });
              return (
                <div key={i} style={{ opacity: s, transform: `translateY(${(1 - s) * -60}px)`, background: "rgba(255,255,255,0.92)", borderRadius: 26, padding: "16px 20px",
                  display: "flex", gap: 14, alignItems: "flex-start", fontFamily: font }}>
                  <div style={{ width: 48, height: 48, borderRadius: 12, background: APP[n.app ?? "Web"] ?? T.accent, flexShrink: 0 }} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 20, fontWeight: 700, color: SOFT }}>{n.app}</div>
                    <div style={{ fontSize: 25, color: INK, lineHeight: 1.2 }}>{n.text}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

const Checklist: React.FC<P> = ({ scene }) => {
  const f = useCurrentFrame();
  const items: string[] = (scene.items ?? []).slice(0, 4).map(String);
  const span = Math.max(30, ((scene.speechFrames ?? 120) as number) - 10);
  return (
    <div style={center}>
      <Card style={{ width: 880, padding: 44 }}>
        <div style={{ fontSize: 48, fontWeight: 900, marginBottom: 26, letterSpacing: -1 }}>{String(scene.title ?? "")}</div>
        {items.map((t, i) => {
          const at = 8 + (i * span) / Math.max(1, items.length);
          const done = interpolate(f, [at, at + 6], [0, 1], clamp);
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 22, padding: "18px 0", borderTop: i ? "1px solid #EEE" : "none" }}>
              <div style={{ width: 56, height: 56, borderRadius: "50%", border: `3px solid ${done > 0 ? T.accent : "#D0D0D8"}`, background: done > 0.5 ? T.accent : "transparent",
                display: "flex", alignItems: "center", justifyContent: "center", transform: `scale(${1 + 0.2 * Math.sin(done * Math.PI)})` }}>
                <svg width="30" height="30" viewBox="0 0 24 24"><path d="M5 12l5 5 9-10" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="30" strokeDashoffset={30 * (1 - done)} /></svg>
              </div>
              <div style={{ fontSize: 38, fontWeight: 600, color: done > 0.5 ? INK : SOFT }}>{t}</div>
            </div>
          );
        })}
      </Card>
    </div>
  );
};

const Cta: React.FC<P & { dark: boolean }> = ({ scene, dark }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame: f, fps, config: { damping: 10 } });
  return (
    <div style={center}>
      <div style={{ width: 230, height: 230, borderRadius: 60, background: dark ? "#fff" : INK, color: dark ? INK : "#fff", display: "flex", alignItems: "center", justifyContent: "center",
        fontFamily: font, fontWeight: 900, fontSize: 110, letterSpacing: -6, transform: `scale(${pop})`, boxShadow: `0 30px 80px ${T.accent}66` }}>MG</div>
      <div style={{ fontFamily: font, fontWeight: 900, fontSize: 64, color: dark ? "#fff" : INK, textAlign: "center", letterSpacing: -1 }}>{String(scene.title ?? "")}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 18, width: 760, background: "#fff", borderRadius: 999, padding: "24px 34px", fontFamily: font, fontSize: 40, color: INK,
        boxShadow: `0 0 0 4px ${T.accent}, 0 20px 60px rgba(0,0,0,0.3)` }}>
        <svg width="38" height="38" viewBox="0 0 24 24"><circle cx="10" cy="10" r="7" fill="none" stroke={INK} strokeWidth="2.6" /><path d="M15 15l6 6" stroke={INK} strokeWidth="2.6" strokeLinecap="round" /></svg>
        <Typed text={String(T.handle)} start={10} speed={1.4} />
      </div>
      {scene.keyword ? <div style={{ opacity: interpolate(f, [30, 38], [0, 1], clamp) }}><Pill color={T.accent}>Comenta “{String(scene.keyword)}”</Pill></div> : null}
    </div>
  );
};

export const STUDIO_SCENES: Record<string, React.FC<P & { dark: boolean }>> = {
  bigword: BigWord, serp: Serp, webpage: Webpage, chat: Chat, toggles: Toggles, compare: Compare,
  stat: Stat, phone: Phone, checklist: Checklist, cta: Cta,
};
