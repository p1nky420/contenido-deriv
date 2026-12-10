import { StoryScene } from "./story";
import { VersusScene } from "./versus";
import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig, Easing } from "remotion";
import { T } from "../theme";
import type { Scene } from "../Short";
import { IconScene, MascotScene } from "./illustrations";
import { ChartScene } from "./chart";

type P = { scene: Scene };
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const Label: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color }) => (
  <div style={{ fontFamily: T.mono, fontSize: 32, color: color ?? T.green, letterSpacing: 3, marginBottom: 24 }}>// {children}</div>
);

const Title: React.FC<{ text: string; accent?: string; size?: number; accentColor?: string }> = ({ text, accent, size = 92, accentColor }) => (
  <div style={{ fontFamily: T.sans, fontWeight: 900, fontSize: size, lineHeight: 1.05, color: T.white }}>
    {text} {accent ? <span style={{ color: accentColor ?? T.green }}>{accent}</span> : null}
  </div>
);

const Card: React.FC<{ children: React.ReactNode; style?: React.CSSProperties; border?: string }> = ({ children, style, border }) => (
  <div style={{ background: T.card, border: `3px solid ${border ?? T.border}`, borderRadius: 28, padding: 36, ...style }}>{children}</div>
);

// ---------- escenas ----------

const TextScene: React.FC<P> = ({ scene }) => (
  <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height: "100%" }}>
    {scene.label ? <Label>{scene.label}</Label> : null}
    <Title text={scene.title} accent={scene.accent} />
  </div>
);

const Hook: React.FC<P> = ({ scene }) => {
  const f = useCurrentFrame();
  const down = scene.trend !== "up";
  const base = [0, -40, 30, -10, 60, 140, 110, 220, 300, 280, 420];
  const pts = down ? base : base.map((p) => 420 - p);
  const prog = interpolate(f, [5, 45], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const W = 940, H = 420;
  const path = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${(i / (pts.length - 1)) * W} ${60 + p * 0.85}`).join(" ");
  const from: number = Number(scene.from ?? (down ? 10000 : 1000)), to: number = Number(scene.to ?? (down ? 0 : 10000));
  const bal = Math.round(interpolate(prog, [0, 1], [Number(from), Number(to)]));
  const lineColor = down ? T.red : T.green;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
      <Title text={scene.title} accent={scene.accent} accentColor={lineColor} size={96} />
      <Card border={down ? "rgba(255,59,92,0.35)" : T.border}>
        <div style={{ fontFamily: T.mono, fontSize: 30, color: T.muted }}>{scene.metricLabel ?? "SALDO DEMO"}</div>
        <div style={{ fontFamily: T.mono, fontSize: 96, fontWeight: 700, color: down && bal < 3000 ? T.red : T.white }}>
          {scene.prefix ?? "$"}{bal.toLocaleString("en-US")}
        </div>
        <svg width={W - 72} height={H * 0.95} viewBox={`0 0 ${W} ${H}`}>
          <path d={path} fill="none" stroke={lineColor} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray={2000} strokeDashoffset={2000 * (1 - prog)} />
        </svg>
      </Card>
    </div>
  );
};

const Cards: React.FC<P> = ({ scene }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const items: string[] = scene.items ?? ["1", "2", "3"];
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", gap: 60 }}>
      <Title text={scene.title} accent={scene.accent} />
      <div style={{ display: "flex", gap: 30 }}>
        {items.map((it, i) => {
          const s = spring({ frame: f - 10 - i * 10, fps, config: { damping: 12 } });
          return (
            <Card key={i} border={scene.tone === "good" ? T.border : "rgba(255,59,92,0.4)"} style={{ flex: 1, height: 460, display: "flex", flexDirection: "column",
              alignItems: "center", justifyContent: "center", transform: `scale(${s})` }}>
              <div style={{ fontFamily: T.sans, fontWeight: 900, fontSize: 120, color: scene.tone === "good" ? T.green : T.red }}>{i + 1}</div>
              <div style={{ fontFamily: T.mono, fontSize: 34, color: T.white, marginTop: 10, textAlign: "center", lineHeight: 1.2 }}>{it}</div>
            </Card>
          );
        })}
      </div>
    </div>
  );
};

const Drain: React.FC<P> = ({ scene }) => {
  const f = useCurrentFrame();
  const steps = 5;
  const per = Math.max(10, ((scene.speechFrames ?? 120) - 20) / steps);
  const done = Math.min(steps, Math.floor(Math.max(0, f - 15) / per) + (f > 15 ? 1 : 0));
  const pct = scene.risk ?? 20;
  const bal = Math.max(0, 100 - done * pct);
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", gap: 40 }}>
      {scene.label ? <Label color={T.red}>{scene.label}</Label> : null}
      <Title text={scene.title} accent={scene.accent} accentColor={T.red} size={84} />
      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", fontFamily: T.mono, fontSize: 34, color: T.muted }}>
          <span>RIESGO POR TRADE</span><span style={{ color: T.red }}>{pct}%</span>
        </div>
        <div style={{ display: "flex", gap: 16, marginTop: 30 }}>
          {Array.from({ length: steps }).map((_, i) => (
            <div key={i} style={{ flex: 1, height: 120, borderRadius: 16, background: i < done ? T.red : "rgba(255,255,255,0.08)",
              display: "flex", alignItems: "center", justifyContent: "center", fontFamily: T.mono, fontSize: 30, color: "#000", fontWeight: 700 }}>
              {i < done ? "✗" : ""}
            </div>
          ))}
        </div>
        <div style={{ fontFamily: T.mono, fontSize: 110, fontWeight: 700, marginTop: 40, color: bal === 0 ? T.red : T.white }}>
          CUENTA: {bal}%
        </div>
      </Card>
    </div>
  );
};

const Candles: React.FC<P> = ({ scene }) => {
  const f = useCurrentFrame();
  const data = [
    [50, 60, 45, 58], [58, 66, 55, 63], [63, 70, 60, 61], [61, 64, 52, 55], [55, 68, 54, 66],
    [66, 74, 64, 71], [71, 73, 62, 64], [64, 69, 60, 67], [67, 70, 20, 24],
  ]; // o,h,l,c
  const W = 880, H = 760, cw = W / data.length;
  const y = (v: number) => H - ((v - 10) / 70) * H;
  const shown = Math.floor(interpolate(f, [5, 40], [1, data.length], clamp));
  const crash = interpolate(f, [40, 60], [0, 1], clamp);
  const sl = scene.showStop ? interpolate(f, [(scene.speechFrames ?? 120) * 0.55, (scene.speechFrames ?? 120) * 0.55 + 12], [0, 1], clamp) : 0;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", gap: 30 }}>
      {scene.label ? <Label color={T.red}>{scene.label}</Label> : null}
      <Title text={scene.title} accent={scene.accent} accentColor={T.red} size={84} />
      <Card style={{ position: "relative" }}>
        <svg width={W} height={H}>
          {data.slice(0, shown).map(([o, h, l, c], i) => {
            const last = i === data.length - 1;
            const cc = last ? o + (c - o) * crash : c;
            const ll = last ? o + (l - o) * crash : l;
            const up = cc >= o;
            const col = up ? T.green : T.red;
            const x = i * cw + cw * 0.2;
            return (
              <g key={i}>
                <line x1={x + cw * 0.3} x2={x + cw * 0.3} y1={y(h)} y2={y(ll)} stroke={col} strokeWidth={5} />
                <rect x={x} width={cw * 0.6} y={y(Math.max(o, cc))} height={Math.max(4, Math.abs(y(o) - y(cc)))} fill={col} rx={4} />
              </g>
            );
          })}
          {sl > 0 ? (
            <g opacity={sl}>
              <line x1={0} x2={W} y1={y(58)} y2={y(58)} stroke={T.gold} strokeWidth={5} strokeDasharray="18 12" />
              <rect x={0} y={y(58) + 14} width={560} height={54} rx={8} fill="#000" opacity={0.85} /><text x={14} y={y(58) + 52} fill={T.gold} fontFamily="DejaVu Sans Mono" fontSize={32} fontWeight={700}>STOP LOSS = pérdida limitada</text>
            </g>
          ) : null}
        </svg>
        {crash > 0.6 && sl === 0 ? (
          <div style={{ position: "absolute", right: 40, top: 40, background: T.red, color: "#000", fontFamily: T.mono, fontWeight: 700,
            fontSize: 36, padding: "10px 20px", borderRadius: 10 }}>SIN STOP LOSS</div>
        ) : null}
      </Card>
    </div>
  );
};

const Terminal: React.FC<P> = ({ scene }) => {
  const f = useCurrentFrame();
  const lines: { t: string; c?: string }[] = scene.lines ?? [];
  const per = Math.max(6, ((scene.speechFrames ?? 120) * 0.85) / Math.max(1, lines.length));
  const shown = Math.floor(f / per) + 1;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", gap: 30 }}>
      {scene.label ? <Label color={T.red}>{scene.label}</Label> : null}
      <Title text={scene.title} accent={scene.accent} accentColor={T.red} size={84} />
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "18px 28px", borderBottom: `2px solid ${T.border}`, fontFamily: T.mono, fontSize: 26, color: T.muted }}>
          <span style={{ color: T.red }}>●</span> <span style={{ color: T.gold }}>●</span> <span style={{ color: T.green }}>●</span>  ~/{scene.cmd ?? "bot"}
        </div>
        <div style={{ padding: 36, fontFamily: T.mono, fontSize: 50, lineHeight: 1.5 }}>
          {lines.slice(0, shown).map((l, i) => {
            const blink = l.c === "alert" ? (Math.floor(f / 8) % 2 === 0 ? 1 : 0.35) : 1;
            const color = l.c === "alert" ? T.red : l.c === "ok" ? T.green : l.c === "bad" ? T.red : T.white;
            return <div key={i} style={{ color, opacity: blink, fontWeight: l.c === "alert" ? 700 : 400 }}>{"> "}{l.t}</div>;
          })}
        </div>
      </Card>
    </div>
  );
};

const Gauge: React.FC<P> = ({ scene }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: f - 10, fps, config: { damping: 10 } });
  const target = scene.needle ?? 0.18; // 0 = izq, 1 = der
  const ang = -180 + 180 * target * s;
  const R = 340, cx = 470, cy = 420;
  const arc = (a0: number, a1: number, col: string) => {
    const p = (a: number) => [cx + R * Math.cos((a * Math.PI) / 180), cy + R * Math.sin((a * Math.PI) / 180)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    return <path d={`M ${x0} ${y0} A ${R} ${R} 0 0 1 ${x1} ${y1}`} stroke={col} strokeWidth={46} fill="none" />;
  };
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: 20 }}>
      {scene.label ? <Label>{scene.label}</Label> : null}
      <Title text={scene.title} accent={scene.accent} size={84} />
      <svg width={940} height={480}>
        {arc(-180, -120, T.green)}{arc(-118, -62, T.gold)}{arc(-60, 0, T.red)}
        <line x1={cx} y1={cy} x2={cx + (R - 60) * Math.cos((ang * Math.PI) / 180)} y2={cy + (R - 60) * Math.sin((ang * Math.PI) / 180)}
          stroke={T.white} strokeWidth={14} strokeLinecap="round" />
        <circle cx={cx} cy={cy} r={26} fill={T.white} />
        <text x={cx - R} y={cy + 60} fill={T.muted} fontFamily="DejaVu Sans Mono" fontSize={30}>SEGURO</text>
        <text x={cx + R - 200} y={cy + 60} fill={T.muted} fontFamily="DejaVu Sans Mono" fontSize={30}>ALTO RIESGO</text>
      </svg>
      <div style={{ fontFamily: T.sans, fontWeight: 900, fontSize: 130, color: T.green, opacity: s }}>{scene.value ?? "1–2%"}</div>
    </div>
  );
};

const Cta: React.FC<P> = ({ scene }) => {
  const f = useCurrentFrame();
  const word: string = scene.keyword ?? "DEMO";
  const typed = word.slice(0, Math.floor(interpolate(f, [20, 20 + word.length * 5], [0, word.length], clamp)));
  const pulse = 1 + 0.04 * Math.sin(f / 5);
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: 60 }}>
      <Title text={scene.title} accent={scene.accent} size={88} />
      {/* Logo de la marca: MAT blanco + FX rojo, como el de Instagram */}
      <div style={{ transform: `scale(${pulse})`, display: "flex", flexDirection: "column", alignItems: "center", gap: 6,
        padding: "34px 56px", borderRadius: 36, background: "#000", border: "3px solid #ffffff22", boxShadow: "0 0 80px #E4262C33" }}>
        <div style={{ fontFamily: T.sans, fontWeight: 900, fontSize: 132, letterSpacing: 4, lineHeight: 1 }}>
          <span style={{ color: "#fff" }}>MAT</span><span style={{ color: "#E4262C" }}>FX</span>
        </div>
        <div style={{ fontFamily: T.sans, fontWeight: 700, fontSize: 26, letterSpacing: 10, color: "#ffffffaa" }}>TRADING INSTITUCIONAL</div>
      </div>
      <div style={{ width: 860, background: T.white, borderRadius: 999, padding: "26px 30px", display: "flex", alignItems: "center", gap: 24 }}>
        <div style={{ width: 70, height: 70, borderRadius: 99, background: "#111", color: T.green, fontWeight: 900, fontFamily: T.sans,
          display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, letterSpacing: 1 }}><span style={{ color: "#fff" }}>M</span><span style={{ color: "#E4262C" }}>FX</span></div>
        <div style={{ flex: 1, fontFamily: T.sans, fontWeight: 900, fontSize: 56, color: "#000", letterSpacing: 2 }}>
          {typed}{typed.length < word.length ? <span style={{ opacity: Math.floor(f / 8) % 2 }}>|</span> : null}
        </div>
        <div style={{ width: 70, height: 70, borderRadius: 99, background: "#1D9BF0", color: "#fff", fontSize: 40,
          display: "flex", alignItems: "center", justifyContent: "center" }}>↑</div>
      </div>
    </div>
  );
};

const Stat: React.FC<P> = ({ scene }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: f - 5, fps, config: { damping: 14 } });
  const col = scene.tone === "bad" ? T.red : scene.tone === "neutral" ? T.gold : T.green;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", gap: 40 }}>
      {scene.label ? <Label color={col}>{scene.label}</Label> : null}
      <div style={{ fontFamily: T.sans, fontWeight: 900, fontSize: 220, lineHeight: 1, color: col, transform: `scale(${0.6 + 0.4 * s})`, transformOrigin: "left center" }}>{scene.value}</div>
      <Title text={scene.title} accent={scene.accent} size={76} />
      {scene.source ? <div style={{ fontFamily: T.mono, fontSize: 28, color: T.muted }}>Fuente: {String(scene.source).replace(/^\s*fuente\s*:\s*/i, "")}</div> : null}
    </div>
  );
};

export const SCENES: Record<string, React.FC<P>> = {
  versus: VersusScene as React.FC<P>,
  story: StoryScene as React.FC<P>,
  text: TextScene, hook: Hook, cards: Cards, drain: Drain, candles: Candles, terminal: Terminal, gauge: Gauge, cta: Cta, stat: Stat, icon: IconScene, mascot: MascotScene, chart: ChartScene,
};
