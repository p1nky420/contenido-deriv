import { askJSON } from "../llm.js";
import { work } from "../office.js";
import type { Brand, Compliance, Copy, Script } from "../types.js";

/** Cumplimiento: reglas duras por código + revisión de la IA contra las reglas de la marca. */
export async function check(brand: Brand, videoId: string, script: Script, copy: Copy): Promise<Compliance> {
  return work(brand.id, "cumplimiento", `Revisando reglas: ${script.title}`, async () => {
    const screenText = script.scenes.map((s) => [s.title, s.accent, s.value, ...(Array.isArray(s.items) ? s.items : [])].filter(Boolean).join(" ")).join(" ");
    const all = [script.scenes.map((s) => s.voice).join(" "), screenText, copy.youtube.title, copy.youtube.description, copy.tiktok.caption, copy.instagram.caption].join("\n");

    const violations: string[] = [];
    for (const p of brand.compliance.bannedPatterns) {
      const m = all.match(new RegExp(p, "i"));
      if (m) violations.push(`Frase prohibida: "${m[0]}"`);
    }
    if (!copy.youtube.description.includes(brand.copy.riskWarning)) violations.push("Falta el aviso de riesgo en la descripción");
    if (!copy.youtube.description.includes(brand.copy.affiliateDisclosure)) violations.push("Falta declarar la relación de afiliado");

    const { data } = await askJSON<{ violations: string[] }>({
      temperature: 0,
      system: `Eres el oficial de Cumplimiento de ${brand.name}. Detectas cualquier cosa que pueda causar un reclamo, una sanción de la plataforma o que el socio comercial cancele la cuenta. Eres estricto pero no inventas problemas.`,
      prompt: `Reglas:\n${brand.compliance.rules.map((r) => "- " + r).join("\n")}

Contenido a revisar:
${all}

Devuelve SOLO JSON: {"violations":["regla rota y el texto exacto que la rompe"]} (lista vacía si todo cumple).`,
      mock: { violations: [] },
    });
    violations.push(...data.violations);
    return { pass: violations.length === 0, violations };
  }, videoId);
}
