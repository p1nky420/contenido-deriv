import { work } from "../office.js";
import type { Brand, Compliance, Copy, Script } from "../types.js";

/** Cumplimiento: reglas duras por código (frases prohibidas, avisos) + lo que detectó la IA en la revisión de QA. */
export async function check(brand: Brand, videoId: string, script: Script, copy: Copy, aiViolations: string[] = [], facts = ""): Promise<Compliance> {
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

    // Porcentajes en pantalla o en el título que no salen de la investigación ni son una cuenta simple: se consideran inventados
    const SIMPLE = new Set(["1", "2", "3", "5", "9", "10", "20", "25", "50", "65", "75", "90", "100"]); // cuentas de los episodios (ej. 10 pérdidas al 1% dejan ~90%)
    const pcts = [...`${screenText} ${script.title} ${copy.youtube.title}`.matchAll(/(\d+(?:[.,]\d+)?)\s?%/g)].map((m) => m[1].replace(",", "."));
    for (const n of new Set(pcts)) {
      if (!SIMPLE.has(n) && !new RegExp(`(^|[^\\d])${n.replace(".", "[.,]")}\\s?(%|por ciento)`).test(facts)) violations.push(`Dato sin fuente: "${n}%" no sale de la investigación (no inventes estadísticas)`);
    }
    // Las reglas de criterio (promesas, señales, etc.) ya las revisó la IA en la misma llamada de QA,
    // así cada video gasta una llamada menos de la cuota de Gemini.
    violations.push(...aiViolations);
    return { pass: violations.length === 0, violations };
  }, videoId);
}
