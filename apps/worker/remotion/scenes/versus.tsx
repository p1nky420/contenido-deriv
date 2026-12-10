/**
 * Escena "versus": pantalla dividida con el MISMO gráfico operado de dos formas.
 * Izquierda: el principiante entra temprano y le barren el stop (-1R).
 * Derecha: el institucional espera la barrida, entra después y llega al objetivo (+R).
 * Los contadores de R corren vela a vela: carrera visual hasta el final (formato que más retiene en el nicho).
 */
import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { T } from "../theme";
import type { Scene } from "../Short";

// Precio (0 = abajo, 100 = arriba): baja, barre el mínimo y sube fuerte
const PATH = [58, 52, 55, 47, 49, 41, 44, 33, 45, 52, 50, 60, 66, 63, 74, 80];
const LEFT_ENTRY = 3;   // vela donde entra el principiante ("ya cayó mucho")
const LEFT_STOP = 38;
const SWEEP = 7;        // vela que barre los stops
const RIGHT_ENTRY = 8;  // el institucional entra después de la barrida
const RIGHT_STOP = 30;
const MIN = 26, MAX = 86;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

function Panel({ side, shown, w, h, label, action }: { side: "L" | "R"; shown: number; w: number; h: number; label: string; action: string }) {
  const f = useCurrentFrame();
  const y = (v: number) => h - ((v - MIN) / (MAX - MIN)) * h;
  const n = PATH.length - 1;
  const cw = w / (n + 1.5);
  const isL = side === "L";
  const entryI = isL ? LEFT_ENTRY : RIGHT_ENTRY;
  const entry = PATH[entryI];
  const stop = isL ? LEFT_STOP : RIGHT_STOP;
  const risk = entry - stop;
  const visible = Math.min(n, Math.floor(shown));
  const last = PATH[Math.max(1, visible)];
  const stopped = isL && visible >= SWEEP;
  const inTrade = visible >= entryI;
  const r = !inTrade ? 0 : stopped ? -1 : (last - entry) / risk;
  const done = visible >= n;
  const win = !isL && done;
  const color = !inTrade ? T.muted : r >= 0 ? T.green : T.red;
  return (
    <div style={{ width: w, display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ textAlign: "center", fontFamily: T.sans, fontWeight: 900, fontSize: 40, letterSpacing: 1,
        color: isL ? T.red : T.green }}>{label}</div>
      <div style={{ textAlign: "center", fontFamily: T.sans, fontWeight: 700, fontSize: 26, color: T.white, opacity: 0.85, minHeight: 64, lineHeight: 1.2 }}>{action}</div>
      <div style={{ position: "relative", width: w, height: h, background: T.card, borderRadius: 22, border: `2px solid ${isL ? T.red : T.green}44`, overflow: "hidden" }}>
        <svg width={w} height={h}>
          {/* stop y entrada */}
          {inTrade && <line x1={0} x2={w} y1={y(stop)} y2={y(stop)} stroke={T.red} strokeWidth={3} strokeDasharray="10 8" opacity={0.8} />}
          {inTrade && <line x1={(entryI + 0.5) * cw} x2={w} y1={y(entry)} y2={y(entry)} stroke={T.white} strokeWidth={2} opacity={0.5} />}
          {/* velas */}
          {PATH.slice(1, visible + 1).map((c, i) => {
            const o = PATH[i];
            const up = c >= o;
            const x = (i + 0.75) * cw;
            const hi = Math.max(o, c) + 2, lo = Math.min(o, c) - 2;
            return (
              <g key={i}>
                <line x1={x} x2={x} y1={y(hi)} y2={y(lo)} stroke={up ? T.green : T.red} strokeWidth={3} />
                <rect x={x - cw * 0.32} width={cw * 0.64} y={y(Math.max(o, c))} height={Math.max(4, Math.abs(y(o) - y(c)))} fill={up ? T.green : T.red} rx={3} />
              </g>
            );
          })}
          {/* flecha de entrada */}
          {inTrade && (
            <g transform={`translate(${(entryI + 0.75) * cw}, ${y(PATH[entryI]) + 46})`}>
              <polygon points="0,-22 16,6 -16,6" fill={T.white} />
            </g>
          )}
        </svg>
        {stopped && (
          <div style={{ position: "absolute", left: (SWEEP + 0.75) * cw - 30, top: y(RIGHT_STOP) - 10, fontSize: 30, fontWeight: 900, color: T.red, fontFamily: T.sans }}>STOP</div>
        )}
        {/* contador de R */}
        <div style={{ position: "absolute", right: 14, top: 12, fontFamily: T.sans, fontWeight: 900, fontSize: 52, color }}>
          {inTrade ? `${r >= 0 ? "+" : ""}${r.toFixed(1)}R` : "0.0R"}
        </div>
        {/* resultado final */}
        {done && (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center",
            background: `${isL ? T.red : T.green}22`, fontSize: 200, fontWeight: 900, color: isL ? T.red : T.green,
            transform: `scale(${spring({ frame: f % 1000, fps: 30, config: { damping: 12 } }) * 0 + 1})` }}>
            {win ? "✓" : "✗"}
          </div>
        )}
      </div>
    </div>
  );
}

export const VersusScene: React.FC<{ scene: Scene }> = ({ scene }) => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const total = Math.max(60, Number(scene.frames ?? durationInFrames));
  // Las velas avanzan durante el 80% de la escena; el último 20% muestra el resultado
  const shown = interpolate(f, [8, total * 0.8], [0, PATH.length - 1], clamp);
  const s = scene as Scene & { title?: string; left?: string; right?: string; leftAction?: string; rightAction?: string };
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 26 }}>
      {s.title && (
        <div style={{ fontFamily: T.sans, fontWeight: 900, fontSize: 64, color: T.white, textAlign: "center", lineHeight: 1.05, padding: "0 20px" }}>{s.title}</div>
      )}
      <div style={{ display: "flex", gap: 24 }}>
        <Panel side="L" shown={shown} w={400} h={580} label={(s.left ?? "Principiante").toUpperCase()} action={s.leftAction ?? "Compra porque ya cayó mucho"} />
        <Panel side="R" shown={shown} w={400} h={580} label={(s.right ?? "Institucional").toUpperCase()} action={s.rightAction ?? "Espera la barrida y entra después"} />
      </div>
    </div>
  );
};
