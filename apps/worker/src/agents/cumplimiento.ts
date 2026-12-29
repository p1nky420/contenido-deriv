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
    const pcts = [...`${screenText} ${script.title} ${copy.youtube.title} ${copy.instagram.caption} ${copy.tiktok.caption}`.matchAll(/(\d+(?:[.,]\d+)?)\s?%/g)].map((m) => m[1].replace(",", "."));
    // La voz dice los números con letras ("setenta y tres por ciento"): también cuentan
    const U: Record<string, number> = { un: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9 };
    const D: Record<string, number> = { diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, "dieciséis": 16, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100 };
    const voice = script.scenes.map((s) => s.voice ?? "").join(" ").toLowerCase();
    for (const m of voice.matchAll(/([a-záéíóúñ]+)(?:\s+y\s+([a-záéíóúñ]+))?\s+por\s+ciento/g)) {
      const a = m[1], b = m[2];
      let n: number | undefined;
      if (b && D[a] && U[b]) n = D[a] + U[b];
      else if (!b && (D[a] || U[a])) n = D[a] ?? U[a];
      else if (!b && /^veinti/.test(a)) n = 20 + (U[a.replace(/^veinti/, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")] ?? 0);
      if (n) pcts.push(String(n));
    }
    for (const n of new Set(pcts)) {
      if (!SIMPLE.has(n) && !new RegExp(`(^|[^\\d])${n.replace(".", "[.,]")}\\s?(%|por ciento)`).test(facts)) violations.push(`Dato sin fuente: "${n}%" no sale de la investigación (no inventes estadísticas)`);
    }
    // Las reglas de criterio (promesas, señales, etc.) ya las revisó la IA en la misma llamada de QA,
    // así cada video gasta una llamada menos de la cuota de Gemini.
    violations.push(...aiViolations);
    return { pass: violations.length === 0, violations };
  }, videoId);
}
