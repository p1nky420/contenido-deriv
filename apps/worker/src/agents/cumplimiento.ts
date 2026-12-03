import { work } from "../office.js";
import type { Brand, Compliance, Copy, Script } from "../types.js";

/** Cumplimiento: reglas duras por código (frases prohibidas, avisos) + lo que detectó la IA en la revisión de QA. */
export async function check(brand: Brand, videoId: string, script: Script, copy: Copy, aiViolations: string[] = []): Promise<Compliance> {
  return work(brand.id, "cumplimiento", `Revisando reglas: ${script.title}`, async () => {
    const screenText = script.scenes.map((s) => [s.title, s.accent, s.value, ...(Array.isArray(s.items) ? s.items : [])].filter(Boolean).join(" ")).join(" ");
    const all = [script.scenes.map((s) => s.voice).join(" "), screenText, copy.youtube.title, copy.youtube.description, copy.tiktok.caption, copy.instagram.caption].join("\n");

    const violations: string[] = [];
    for (const p of brand.compliance.bannedPatterns) {
      const m = all.match(new RegExp(p, "i"));
      if (m) violations.push(`Frase prohibida: "${m[0]}"`);
    }
    if (brand.copy.riskWarning && !copy.youtube.description.includes(brand.copy.riskWarning)) violations.push("Falta el aviso de riesgo en la descripción");
    if (brand.copy.affiliateDisclosure && !copy.youtube.description.includes(brand.copy.affiliateDisclosure)) violations.push("Falta declarar la relación de afiliado");

    // Las reglas de criterio (promesas, señales, etc.) ya las revisó la IA en la misma llamada de QA,
    // así cada video gasta una llamada menos de la cuota de Gemini.
    violations.push(...aiViolations);
    return { pass: violations.length === 0, violations };
  }, videoId);
}
