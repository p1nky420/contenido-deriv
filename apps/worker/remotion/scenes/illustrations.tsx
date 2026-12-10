import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { T } from "../theme";
import type { Scene } from "../Short";

type P = { scene: Scene };
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Íconos dibujados a mano en SVG (trazo neón), cada uno con su propia animación. */
const Icon: React.FC<{ name: string; color: string; size: number }> = ({ name, color, size }) => {
  const f = useCurrentFrame();
  const sw = 10;
  const common = { fill: "none", stroke: color, strokeWidth: sw, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const flicker = 0.85 + 0.15 * Math.sin(f / 2.3);
  const wobble = Math.sin(f / 6) * 4;
  switch (name) {
    case "rocket": {
      const y = interpolate(f, [0, 60], [40, -10], clamp);
      return (
        <svg width={size} height={size} viewBox="0 0 200 200" style={{ transform: `translateY(${y}px)` }}>
          <path d="M100 20 C130 50 135 100 125 140 L75 140 C65 100 70 50 100 20 Z" {...common} />
          <circle cx="100" cy="80" r="14" {...common} />
          <path d="M75 120 L50 150 L75 145 M125 120 L150 150 L125 145" {...common} />
          <path d={`M85 148 Q100 ${185 * flicker} 115 148`} fill={T.gold} stroke={T.gold} strokeWidth={6} opacity={0.9} />
        </svg>
      );
    }
    case "bomb": {
      const pulse = 1 + 0.05 * Math.sin(f / 3);
      return (
        <svg width={size} height={size} viewBox="0 0 200 200" style={{ transform: `scale(${pulse}) rotate(${wobble}deg)` }}>
          <circle cx="95" cy="115" r="55" {...common} />
          <path d="M130 70 L145 55 M145 55 Q160 35 175 40" {...common} />
          <circle cx={175} cy={40} r={6 + 4 * flicker} fill={T.gold} opacity={f % 6 < 3 ? 1 : 0.4} />
          <path d="M70 100 Q80 85 95 85" {...common} strokeWidth={6} opacity={0.6} />
        </svg>
      );
    }
    case "shield": {
      const draw = interpolate(f, [5, 35], [300, 0], clamp);
      return (
        <svg width={size} height={size} viewBox="0 0 200 200">
          <path d="M100 20 L165 45 V100 C165 140 135 165 100 180 C65 165 35 140 35 100 V45 Z" {...common} />
          <path d="M70 100 L92 122 L135 78" {...common} strokeDasharray={300} strokeDashoffset={draw} />
        </svg>
      );
    }
    case "brain": {
      const glow = 0.5 + 0.5 * Math.sin(f / 5);
      return (
        <svg width={size} height={size} viewBox="0 0 200 200" style={{ filter: `drop-shadow(0 0 ${12 * glow}px ${color})` }}>
          <path d="M100 40 C70 30 45 50 50 75 C30 85 35 115 55 120 C55 145 80 160 100 150 Z" {...common} />
          <path d="M100 40 C130 30 155 50 150 75 C170 85 165 115 145 120 C145 145 120 160 100 150 Z" {...common} />
          <path d="M100 45 V150 M70 80 Q85 90 75 105 M130 80 Q115 90 125 105" {...common} strokeWidth={6} />
        </svg>
      );
    }
    case "target": {
      const x = interpolate(f, [5, 22], [-140, 0], clamp);
      return (
        <svg width={size} height={size} viewBox="0 0 200 200">
          <circle cx="100" cy="100" r="70" {...common} />
          <circle cx="100" cy="100" r="42" {...common} />
          <circle cx="100" cy="100" r="12" fill={color} />
          <g transform={`translate(${x}, ${x * 0.6})`}>
            <path d="M100 100 L170 58 M170 58 L160 45 M170 58 L183 62" {...common} stroke={T.gold} />
          </g>
        </svg>
      );
    }
    case "clock": {
      const a = f * 6;
      return (
        <svg width={size} height={size} viewBox="0 0 200 200">
          <circle cx="100" cy="100" r="72" {...common} />
          <path d={`M100 100 L${100 + 45 * Math.sin((a * Math.PI) / 180)} ${100 - 45 * Math.cos((a * Math.PI) / 180)}`} {...common} />
          <path d={`M100 100 L${100 + 30 * Math.sin((a / 12 * Math.PI) / 180)} ${100 - 30 * Math.cos((a / 12 * Math.PI) / 180)}`} {...common} />
          <circle cx="100" cy="100" r="6" fill={color} />
        </svg>
      );
    }
    case "money": {
      const y = Math.sin(f / 7) * 10;
      return (
        <svg width={size} height={size} viewBox="0 0 200 200" style={{ transform: `translateY(${y}px) rotate(${wobble}deg)` }}>
          <rect x="25" y="55" width="150" height="90" rx="12" {...common} />
          <circle cx="100" cy="100" r="25" {...common} />
          <text x="100" y="112" textAnchor="middle" fill={color} fontSize="36" fontWeight="900" fontFamily="Montserrat">$</text>
        </svg>
      );
    }
    case "warning": {
      const on = Math.floor(f / 8) % 2 === 0;
      return (
        <svg width={size} height={size} viewBox="0 0 200 200" style={{ opacity: on ? 1 : 0.55 }}>
          <path d="M100 25 L180 165 H20 Z" {...common} />
          <path d="M100 75 V115" {...common} />
          <circle cx="100" cy="140" r="7" fill={color} />
        </svg>
      );
    }
    case "chartUp":
    case "chartDown": {
      const up = name === "chartUp";
      const hs = up ? [30, 50, 75, 105] : [105, 75, 50, 30];
      return (
        <svg width={size} height={size} viewBox="0 0 200 200">
          {hs.map((h, i) => {
            const g = spring({ frame: f - i * 5, fps: 30, config: { damping: 12 } });
            return <rect key={i} x={30 + i * 38} y={170 - h * g} width="26" height={h * g} rx="5" fill={color} opacity={0.85} />;
          })}
          <path d={up ? "M30 120 L80 95 L115 105 L170 45 M150 45 H170 V65" : "M30 45 L80 80 L115 70 L170 130 M150 130 H170 V110"}
            {...common} stroke={T.white} strokeDasharray={260} strokeDashoffset={interpolate(f, [10, 35], [260, 0], clamp)} />
        </svg>
      );
    }
    case "lock": {
      const close = interpolate(f, [8, 20], [-25, 0], clamp);
      return (
        <svg width={size} height={size} viewBox="0 0 200 200">
          <path d={`M65 95 V${70 + close} C65 30 135 30 135 ${70 + close} V95`} {...common} />
          <rect x="45" y="95" width="110" height="80" rx="14" {...common} />
          <circle cx="100" cy="130" r="9" fill={color} />
        </svg>
      );
    }
    case "fire": {
      const s = flicker;
      return (
        <svg width={size} height={size} viewBox="0 0 200 200" style={{ transform: `scaleY(${s})`, transformOrigin: "50% 90%" }}>
          <path d="M100 20 C130 60 160 80 150 130 C142 165 58 165 50 130 C42 95 75 85 80 55 C95 75 100 60 100 20 Z" {...common} />
          <path d="M100 95 C115 110 120 125 112 140 C105 152 92 150 88 140 C82 125 95 118 100 95 Z" fill={T.gold} stroke="none" opacity={0.85} />
        </svg>
      );
    }
    case "lightbulb": {
      const r = 0.6 + 0.4 * Math.sin(f / 4);
      return (
        <svg width={size} height={size} viewBox="0 0 200 200">
          <path d="M100 30 C65 30 45 60 55 90 C62 110 78 115 78 140 H122 C122 115 138 110 145 90 C155 60 135 30 100 30 Z" {...common} />
          <path d="M80 155 H120 M85 172 H115" {...common} />
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <path key={a} opacity={r} d={`M${100 + 82 * Math.cos((a * Math.PI) / 180)} ${85 + 82 * Math.sin((a * Math.PI) / 180)} L${100 + 96 * Math.cos((a * Math.PI) / 180)} ${85 + 96 * Math.sin((a * Math.PI) / 180)}`} {...common} stroke={T.gold} strokeWidth={6} />
          ))}
        </svg>
      );
    }
    case "trophy": {
      const shine = interpolate(f % 45, [0, 45], [-60, 260]);
      return (
        <svg width={size} height={size} viewBox="0 0 200 200">
          <defs><clipPath id="cup"><path d="M60 30 H140 V80 C140 110 120 125 100 125 C80 125 60 110 60 80 Z" /></clipPath></defs>
          <path d="M60 30 H140 V80 C140 110 120 125 100 125 C80 125 60 110 60 80 Z" {...common} />
          <rect x={shine} y="20" width="18" height="120" fill={T.white} opacity={0.35} clipPath="url(#cup)" transform="skewX(-20)" />
          <path d="M60 45 H35 C35 75 50 85 62 85 M140 45 H165 C165 75 150 85 138 85 M100 125 V150 M70 170 H130 M80 150 H120 V170" {...common} />
        </svg>
      );
    }
    default:
      return <Mascot mood="happy" size={size} talking={false} />;
  }
};

/** FX-1: el robot asistente de MatFx. Parpadea, flota y mueve la boca mientras habla. */
export const Mascot: React.FC<{ mood: string; size: number; talking: boolean }> = ({ mood, size, talking }) => {
  const f = useCurrentFrame();
  const blink = f % 70 > 64 ? 0.15 : 1;
  const mouth = talking ? 6 + 10 * Math.abs(Math.sin(f / 2.2)) : 4;
  const bob = Math.sin(f / 9) * 8;
  const eye = mood === "alert" ? T.red : mood === "thinking" ? T.gold : T.green;
  const light = Math.floor(f / 10) % 2 === 0 ? eye : "#1d2a24";
  return (
    <svg width={size} height={size * 1.15} viewBox="0 0 200 230" style={{ transform: `translateY(${bob}px)` }}>
      <path d="M100 18 V40" stroke={T.white} strokeWidth={6} strokeLinecap="round" />
      <circle cx="100" cy="14" r="9" fill={light} />
      <rect x="35" y="40" width="130" height="105" rx="30" fill="#0f1714" stroke={T.white} strokeWidth={6} />
      <rect x="52" y="62" width="96" height="58" rx="18" fill="#05070a" />
      <ellipse cx="80" cy="88" rx="11" ry={13 * blink} fill={eye} />
      <ellipse cx="120" cy="88" rx="11" ry={13 * blink} fill={eye} />
      {mood === "thinking" ? <path d="M88 108 H112" stroke={eye} strokeWidth={5} strokeLinecap="round" />
        : <rect x="88" y={104} width="24" height={mouth} rx={mouth / 2} fill={eye} />}
      <rect x="20" y="78" width="15" height="34" rx="7" fill={T.white} />
      <rect x="165" y="78" width="15" height="34" rx="7" fill={T.white} />
      <rect x="62" y="150" width="76" height="58" rx="18" fill="#0f1714" stroke={T.white} strokeWidth={6} />
      <text x="100" y="188" textAnchor="middle" fill={T.green} fontSize="24" fontWeight="900" fontFamily="Montserrat">FX</text>
    </svg>
  );
};

const toneColor = (tone?: unknown) => (tone === "bad" ? T.red : tone === "neutral" ? T.gold : T.green);

/** Escena "icon": dibujo animado grande + título. */
export const IconScene: React.FC<P> = ({ scene }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame: f, fps, config: { damping: 9, mass: 0.6 } });
  const col = toneColor(scene.tone);
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 40 }}>
      {scene.label ? <div style={{ fontFamily: T.mono, fontSize: 32, color: col, letterSpacing: 3 }}>// {String(scene.label)}</div> : null}
      <div style={{ transform: `scale(${pop})`, filter: `drop-shadow(0 0 40px ${col}55)` }}>
        <Icon name={String(scene.icon ?? "lightbulb")} color={col} size={520} />
      </div>
      <div style={{ fontFamily: T.sans, fontWeight: 900, fontSize: 84, lineHeight: 1.05, color: T.white, textAlign: "center" }}>
        {String(scene.title ?? "")} {scene.accent ? <span style={{ color: col }}>{String(scene.accent)}</span> : null}
      </div>
    </div>
  );
};

/** Escena "mascot": FX-1 entra y habla con un globo de texto que se escribe solo. */
export const MascotScene: React.FC<P> = ({ scene }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame: f, fps, config: { damping: 11 } });
  const text = String(scene.title ?? "");
  const typed = text.slice(0, Math.floor(interpolate(f, [8, 8 + text.length * 1.2], [0, text.length], clamp)));
  const speaking = (scene.speechFrames ?? 60) as number;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 30 }}>
      <div style={{ position: "relative", background: T.white, color: "#05070a", borderRadius: 40, padding: "36px 44px", maxWidth: 820,
        fontFamily: T.sans, fontWeight: 900, fontSize: 64, lineHeight: 1.1, textAlign: "center", transform: `scale(${enter})` }}>
        {typed}{typed.length < text.length ? <span style={{ opacity: Math.floor(f / 8) % 2 }}>▍</span> : null}
        <div style={{ position: "absolute", bottom: -30, left: "50%", marginLeft: -30, width: 0, height: 0,
          borderLeft: "30px solid transparent", borderRight: "30px solid transparent", borderTop: `34px solid ${T.white}` }} />
      </div>
      <div style={{ transform: `translateY(${interpolate(enter, [0, 1], [400, 0])}px)` }}>
        <Mascot mood={String(scene.mood ?? "alert")} size={420} talking={f < speaking} />
      </div>
    </div>
  );
};
