/**
 * Escena "chart": dibuja conceptos de trading institucional (ICT / Smart Money) con velas animadas.
 * Cada patrón es una serie de velas generada a mano + anotaciones (líneas, cajas, etiquetas) que aparecen en orden.
 */
import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { T } from "../theme";
import type { Scene } from "../Short";

type C = [number, number, number, number]; // open, high, low, close (0 = abajo, 100 = arriba)
type Note =
  | { kind: "line"; y: number; from: number; to: number; label: string; color: string; dash?: boolean }
  | { kind: "box"; x0: number; x1: number; y0: number; y1: number; label: string; color: string }
  | { kind: "tag"; i: number; y: number; label: string; color: string; up?: boolean };

const G = T.green, R = T.red, Y = T.gold;

/** Une puntos de cierre en velas con mechas pequeñas. */
function path(points: number[], wick = 2.5): C[] {
  const out: C[] = [];
  for (let i = 1; i < points.length; i++) {
    const o = points[i - 1], c = points[i];
    out.push([o, Math.max(o, c) + wick, Math.min(o, c) - wick, c]);
  }
  return out;
}

const PATTERNS: Record<string, { candles: C[]; notes: Note[] }> = {
  estructura_alcista: {
    candles: path([20, 34, 28, 46, 38, 58, 50, 70, 62, 82]),
    notes: [
      { kind: "tag", i: 1, y: 36, label: "HH", color: G, up: true }, { kind: "tag", i: 2, y: 26, label: "HL", color: G },
      { kind: "tag", i: 4, y: 59, label: "HH", color: G, up: true }, { kind: "tag", i: 5, y: 48, label: "HL", color: G },
      { kind: "tag", i: 8, y: 83, label: "HH", color: G, up: true },
    ],
  },
  estructura_bajista: {
    candles: path([82, 66, 74, 54, 62, 42, 50, 30, 38, 18]),
    notes: [
      { kind: "tag", i: 1, y: 64, label: "LL", color: R }, { kind: "tag", i: 2, y: 76, label: "LH", color: R, up: true },
      { kind: "tag", i: 4, y: 40, label: "LL", color: R }, { kind: "tag", i: 5, y: 64, label: "LH", color: R, up: true },
      { kind: "tag", i: 8, y: 16, label: "LL", color: R },
    ],
  },
  bos: {
    candles: path([24, 40, 32, 52, 44, 50, 46, 64, 72]),
    notes: [{ kind: "line", y: 53, from: 2, to: 8, label: "BOS", color: G, dash: true }, { kind: "tag", i: 6, y: 74, label: "cierre arriba", color: G, up: true }],
  },
  choch: {
    candles: path([30, 48, 40, 62, 54, 70, 60, 64, 46, 50, 34]),
    notes: [
      { kind: "line", y: 53, from: 3, to: 9, label: "CHoCH", color: R, dash: true },
      { kind: "tag", i: 5, y: 72, label: "último alto", color: Y, up: true },
    ],
  },
  liquidez: {
    candles: path([40, 66, 52, 67, 50, 66, 48, 58, 44]),
    notes: [
      { kind: "line", y: 68.5, from: 0, to: 9, label: "$$$ stops de compra", color: Y, dash: true },
      { kind: "line", y: 41, from: 0, to: 9, label: "$$$ stops de venta", color: Y, dash: true },
    ],
  },
  barrida: {
    candles: [...path([40, 64, 50, 65, 52]), [65, 76, 63, 60] as C, ...path([60, 46, 34, 26])],
    notes: [
      { kind: "line", y: 67.5, from: 0, to: 5, label: "iguales máximos", color: Y, dash: true },
      { kind: "tag", i: 4, y: 78, label: "barrida", color: R, up: true },
    ],
  },
  fvg: {
    candles: [[30, 36, 27, 34], [34, 37, 30, 35], [35, 66, 34, 64], [64, 72, 48, 69], [69, 74, 62, 66], [66, 68, 52, 55], [55, 57, 42, 46], [46, 70, 44, 68]],
    notes: [{ kind: "box", x0: 1, x1: 8, y0: 37, y1: 48, label: "FVG", color: G }, { kind: "tag", i: 6, y: 40, label: "vuelve al hueco", color: Y }],
  },
  orderblock: {
    candles: [[52, 55, 44, 46], [46, 49, 38, 40], [40, 64, 39, 62], [62, 78, 60, 76], [76, 80, 66, 68], [68, 70, 47, 49], [49, 66, 45, 64]],
    notes: [{ kind: "box", x0: 1, x1: 7, y0: 38, y1: 49, label: "Order Block", color: G }],
  },
  premium_descuento: {
    candles: path([20, 50, 38, 80, 64, 70, 46, 52, 36, 44]),
    notes: [
      { kind: "box", x0: 0, x1: 9, y0: 50, y1: 82, label: "PREMIUM (vender)", color: R },
      { kind: "box", x0: 0, x1: 9, y0: 18, y1: 50, label: "DESCUENTO (comprar)", color: G },
      { kind: "line", y: 50, from: 0, to: 9, label: "50% equilibrio", color: Y },
    ],
  },
  amd: {
    candles: path([50, 54, 48, 53, 49, 52, 36, 46, 62, 74, 86]),
    notes: [
      { kind: "box", x0: 0, x1: 5, y0: 45, y1: 57, label: "Acumulación", color: Y },
      { kind: "tag", i: 5, y: 33, label: "Manipulación", color: R },
      { kind: "tag", i: 7, y: 80, label: "Distribución", color: G, up: true },
    ],
  },
  killzones: {
    candles: path([40, 42, 41, 44, 56, 50, 62, 60, 61, 48, 70, 64, 58]),
    notes: [
      { kind: "box", x0: 3, x1: 6, y0: 15, y1: 90, label: "Londres 2–5 am", color: G },
      { kind: "box", x0: 8, x1: 11, y0: 15, y1: 90, label: "Nueva York 7–10 am", color: Y },
    ],
  },
  ote: {
    // Impulso, retroceso a la zona 62–79 % de Fibonacci (OTE) y continuación
    candles: path([22, 30, 26, 48, 44, 68, 64, 80, 70, 58, 46, 38, 36, 52, 70, 86]),
    notes: [
      { kind: "line", y: 80, from: 6, to: 14, label: "máximo del impulso", color: T.muted, dash: true },
      { kind: "line", y: 50, from: 6, to: 14, label: "50 %", color: Y, dash: true },
      { kind: "box", x0: 9, x1: 14, y0: 32.6, y1: 42.8, label: "OTE 62–79 %", color: G },
      { kind: "tag", i: 11, y: 32, label: "entrada", color: G },
    ],
  },
  desplazamiento: {
    // Rango lento y luego velas grandes que rompen estructura con fuerza (dejan hueco)
    candles: [[40, 43, 38, 42], [42, 45, 39, 40], [40, 44, 38, 43], [43, 46, 41, 42], [42, 45, 40, 44], [44, 66, 43, 65], [65, 84, 63, 82], [82, 86, 76, 79], [79, 88, 77, 86]],
    notes: [
      { kind: "line", y: 46, from: 0, to: 8, label: "estructura", color: Y, dash: true },
      { kind: "tag", i: 6, y: 86, label: "desplazamiento", color: G, up: true },
      { kind: "box", x0: 4, x1: 6, y0: 45, y1: 63, label: "hueco", color: G },
    ],
  },
};
PATTERNS.ob = PATTERNS.orderblock;
PATTERNS.estructura = PATTERNS.estructura_alcista;

export const ChartScene: React.FC<{ scene: Scene }> = ({ scene }) => {
  const f = useCurrentFrame();
  const p = PATTERNS[String(scene.pattern ?? "estructura_alcista")] ?? PATTERNS.estructura_alcista;
  const W = 900, H = 640, pad = 30;
  const n = p.candles.length;
  const cw = (W - pad * 2) / n;
  const x = (i: number) => pad + cw * i + cw / 2;
  const y = (v: number) => H - pad - (v / 100) * (H - pad * 2);
  const perCandle = 4;
  const notesStart = n * perCandle + 4;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 28 }}>
      {scene.title ? (
        <div style={{ fontFamily: T.sans, fontWeight: 900, fontSize: 76, lineHeight: 1.05, color: T.white, textAlign: "center" }}>
          {String(scene.title)} {scene.accent ? <span style={{ color: T.green }}>{String(scene.accent)}</span> : null}
        </div>
      ) : null}
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", background: "rgba(255,255,255,0.03)", borderRadius: 28, border: "1px solid rgba(255,255,255,0.08)" }}>
        {[0.25, 0.5, 0.75].map((g) => <line key={g} x1={0} x2={W} y1={H * g} y2={H * g} stroke="rgba(255,255,255,0.05)" />)}
        {/* zonas (cajas) detrás de las velas */}
        {p.notes.map((nt, k) => {
          if (nt.kind !== "box") return null;
          const o = interpolate(f, [notesStart + k * 6, notesStart + k * 6 + 8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          const x0 = pad + cw * nt.x0, x1 = Math.min(W - pad, pad + cw * nt.x1);
          return (
            <g key={k} opacity={o}>
              <rect x={x0} y={y(nt.y1)} width={(x1 - x0) * o} height={y(nt.y0) - y(nt.y1)} fill={nt.color} fillOpacity={0.14} stroke={nt.color} strokeOpacity={0.6} strokeWidth={2} rx={6} />
            </g>
          );
        })}
        {/* velas */}
        {p.candles.map(([o, h, l, c], i) => {
          const t = interpolate(f, [i * perCandle, i * perCandle + perCandle], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          if (t <= 0) return null;
          const col = c >= o ? G : R;
          const top = y(Math.max(o, c)), bot = y(Math.min(o, c));
          const bodyH = Math.max(3, (bot - top) * t);
          return (
            <g key={i}>
              <line x1={x(i)} x2={x(i)} y1={y(h)} y2={y(l)} stroke={col} strokeWidth={3} opacity={t} />
              <rect x={x(i) - cw * 0.3} y={c >= o ? bot - bodyH : top} width={cw * 0.6} height={bodyH} fill={col} rx={3} />
            </g>
          );
        })}
        {/* líneas y etiquetas encima */}
        {p.notes.map((nt, k) => {
          const o = interpolate(f, [notesStart + k * 6, notesStart + k * 6 + 8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          if (nt.kind === "line") {
            const x0 = pad + cw * nt.from, x1 = Math.min(W - pad, pad + cw * nt.to);
            return (
              <g key={k} opacity={o}>
                <line x1={x0} x2={x0 + (x1 - x0) * o} y1={y(nt.y)} y2={y(nt.y)} stroke={nt.color} strokeWidth={4} strokeDasharray={nt.dash ? "14 10" : undefined} />
                <rect x={x1 - 260} y={y(nt.y) - 44} width={260} height={36} rx={8} fill="rgba(5,7,10,0.85)" />
                <text x={x1 - 12} y={y(nt.y) - 18} textAnchor="end" fill={nt.color} fontFamily="Montserrat" fontWeight={900} fontSize={24}>{nt.label}</text>
              </g>
            );
          }
          if (nt.kind === "box") {
            const x0 = pad + cw * nt.x0;
            const wLab = nt.label.length * 15 + 24;
            return (
              <g key={k} opacity={o}>
                <rect x={x0 + 8} y={y(nt.y1) + 8} width={wLab} height={36} rx={8} fill="rgba(5,7,10,0.88)" />
                <text x={x0 + 20} y={y(nt.y1) + 34} fill={nt.color} fontFamily="Montserrat" fontWeight={900} fontSize={24}>{nt.label}</text>
              </g>
            );
          }
          if (nt.kind === "tag") {
            const ty = nt.up ? y(nt.y) - 16 : y(nt.y) + 34;
            return (
              <text key={k} x={x(nt.i)} y={ty} textAnchor="middle" fill={nt.color} fontFamily="Montserrat" fontWeight={900} fontSize={28} opacity={o}
                transform={`translate(0 ${(1 - o) * 12})`}>{nt.label}</text>
            );
          }
          return null;
        })}
      </svg>
    </div>
  );
};
