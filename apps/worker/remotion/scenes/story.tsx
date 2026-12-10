/**
 * Escena "story": mini historia en un chat tipo WhatsApp (modo oscuro).
 * Un principiante le escribe desesperado a su mentor y el mentor le responde.
 * Los mensajes aparecen uno por uno, con "escribiendo…", al ritmo de la voz.
 */
import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { T } from "../theme";
import type { Scene } from "../Short";

type Msg = { from?: string; text?: string };
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const StoryScene: React.FC<{ scene: Scene }> = ({ scene }) => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const s = scene as Scene & { name?: string; messages?: Msg[]; title?: string };
  const msgs = (s.messages ?? []).filter((m) => m.text).slice(0, 5);
  const total = Math.max(60, Number(scene.frames ?? durationInFrames));
  const step = (total * 0.85) / Math.max(1, msgs.length);
  const name = String(s.name ?? "Mentor");
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 22 }}>
      {s.title && <div style={{ fontFamily: T.sans, fontWeight: 900, fontSize: 58, color: T.white, textAlign: "center", lineHeight: 1.05 }}>{s.title}</div>}
      <div style={{ width: 820, borderRadius: 34, overflow: "hidden", border: `2px solid ${T.border}`, background: "#0B141A", boxShadow: "0 30px 80px rgba(0,0,0,.5)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "22px 28px", background: "#1F2C34" }}>
          <div style={{ width: 62, height: 62, borderRadius: "50%", background: T.poster, color: T.bg, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: T.sans, fontWeight: 900, fontSize: 30 }}>{name[0]}</div>
          <div style={{ fontFamily: T.sans }}>
            <div style={{ fontSize: 32, fontWeight: 800, color: "#E9EDEF" }}>{name}</div>
            <div style={{ fontSize: 22, color: "#8696A0" }}>en línea</div>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: "26px 24px", minHeight: 560, fontFamily: T.sans }}>
          {msgs.map((m, i) => {
            const t0 = 4 + i * step;
            if (f < t0) return null;
            const me = m.from !== "mentor"; // el principiante escribe desde "mi" lado (derecha, verde)
            const typing = f < t0 + 14;
            const a = interpolate(f, [t0, t0 + 6], [0, 1], clamp);
            return (
              <div key={i} style={{ alignSelf: me ? "flex-end" : "flex-start", maxWidth: "80%", background: me ? "#005C4B" : "#202C33", color: "#E9EDEF",
                borderRadius: 22, borderBottomRightRadius: me ? 6 : 22, borderBottomLeftRadius: me ? 22 : 6, padding: "16px 22px",
                fontSize: 34, lineHeight: 1.25, opacity: a, transform: `translateY(${(1 - a) * 14}px)` }}>
                {typing ? <span style={{ letterSpacing: 6, color: "#8696A0" }}>{".".repeat(1 + (Math.floor(f / 4) % 3))}</span> : m.text}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
