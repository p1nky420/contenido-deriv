import { askJSON } from "../llm.js";
import { work } from "../office.js";
import type { Brand, Brief, Video } from "../types.js";

/** Director: arma la parrilla del día — un tema y ángulo por horario, sin repetir lo reciente. */
export async function planDay(brand: Brand, date: string, recent: Video[]): Promise<Brief[]> {
  return work(brand.id, "director", `Armando la parrilla del ${date}`, async () => {
    const recentTitles = recent
      .map((v) => `- [${v.slot.slice(0, 10)}] ${v.script?.title ?? v.brief?.angle ?? ""}${v.script?.scenes?.[0]?.voice ? ` — gancho: "${v.script.scenes[0].voice.slice(0, 100)}"` : ""}`)
      .join("\n") || "(ninguno)";
    const { data } = await askJSON<{ plan: Brief[] }>({
      system: `Eres el Director de contenido de la marca ${brand.name}. Nicho: ${brand.niche} Audiencia: ${brand.audience}
Decides qué se publica cada día. Buscas variedad, temas con demanda real y ángulos con gancho fuerte.
Reglas de la marca que nunca se rompen:\n${brand.compliance.rules.map((r) => "- " + r).join("\n")}`,
      prompt: `Fecha: ${date}. Horarios del día:
${brand.slots.map((s) => `- ${s.time} · formato "${s.format}": ${s.description}`).join("\n")}

Videos recientes (NO repetir tema ni gancho):
${recentTitles}

Aprendizajes del Analista:
${(brand.insights ?? []).map((i) => "- " + i).join("\n") || "(aún no hay datos)"}

Devuelve JSON: {"plan":[{"slot":"HH:MM","format":"...","angle":"tema y ángulo concreto en una frase","why":"por qué hoy"}]} con un elemento por horario.`,
      mock: {
        plan: brand.slots.map((s, i) => ({
          slot: s.time,
          format: s.format,
          angle: ["Qué es Volatility 75 y por qué se mueve así", "La regla del 1%: cómo sobrevive tu cuenta", "Deriv Bot: el bloque que evita que tu bot se quede sin saldo"][i % 3],
          why: "Ejemplo (modo prueba)",
        })),
      },
    });
    return brand.slots.map((s) => data.plan.find((p) => p.slot === s.time) ?? { slot: s.time, format: s.format, angle: s.description, why: "" });
  });
}
