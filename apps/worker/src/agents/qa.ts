import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { askJSON } from "../llm.js";
import { work } from "../office.js";
import { findFiller } from "../hooks.js";
import type { Brand, QA, Script } from "../types.js";

/** Control de calidad: mira frames reales del video + el guion y puntúa contra la rúbrica de la marca. */
export async function review(brand: Brand, videoId: string, script: Script, file: string, seconds: number): Promise<QA> {
  return work(brand.id, "qa", `Revisando: ${script.title}`, async () => {
    // Chequeos duros (no dependen de la IA)
    const hard: string[] = [];
    if (seconds < 20) hard.push(`Muy corto (${seconds.toFixed(0)} s, mínimo 20)`);
    if (seconds > 60) hard.push(`Muy largo (${seconds.toFixed(0)} s, máximo 60)`);
    if (script.scenes[script.scenes.length - 1]?.type !== "cta") hard.push("Falta la escena final de CTA");
    // Relleno o frases de "sistema" en voz o pantalla: se rehace sí o sí
    const texts = script.scenes.flatMap((sc) => Object.values(sc).filter((x): x is string => typeof x === "string"));
    const filler = [...new Set(texts.flatMap(findFiller))];
    if (filler.length) hard.push(`Relleno o frase robótica que hay que quitar: ${filler.map((f) => `"${f}"`).join(", ")}. Reemplázala por contenido concreto.`);
    // Momento para compartir por DM (la señal que más alcance da en Reels)
    if (!/m[aá]nd[aá](selo|le|lo)|p[aá]sa(selo|le|lo)|env[ií](a|á)(selo|le|lo)|comp[aá]rte(lo|selo)|etiqueta a|a tu (amig|pana|primo|herman|compa)|a ese (amig|pana)|a alguien que|a quien (siempre|todav)/i.test(texts.join(" ")))
      hard.push('Falta el momento para compartir: agrega una frase tipo "Mándaselo a tu amigo que siempre pone el stop debajo del mínimo" (específica de este tema), antes del cierre.');
    // Misma frase repetida en dos escenas
    const voices = script.scenes.map((sc) => (sc.voice ?? "").toLowerCase().replace(/[^\p{L}\s]/gu, "").trim()).filter(Boolean);
    if (new Set(voices).size < voices.length) hard.push("Dos escenas dicen lo mismo. Cada escena debe aportar algo nuevo.");

    // 6 frames repartidos en el video para que la IA los vea
    const dir = resolve(dirname(file), "frames");
    mkdirSync(dir, { recursive: true });
    const every = Math.max(1, seconds / 6);
    execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", "1.2", "-i", file, "-vf", `fps=1/${every.toFixed(2)},scale=540:-1`, "-frames:v", "6", resolve(dir, "f%02d.jpg")]);
    const images = readdirSync(dir).filter((f) => f.endsWith(".jpg")).sort()
      .map((f) => ({ mimeType: "image/jpeg", data: readFileSync(resolve(dir, f)).toString("base64") }));

    const { data } = await askJSON<{ score: number; issues: string[]; fixes: string[]; violations: string[] }>({
      temperature: 0.2,
      images,
      system: `Eres el jefe de Control de Calidad de ${brand.name}. Eres exigente: un 8 es bueno, un 10 es excepcional. No regalas puntos.`,
      prompt: `Revisa este Short. Tienes ${images.length} frames del video en orden y el guion.
Guion (voz por escena):
${script.scenes.map((s, i) => `${i + 1}. [${s.type}] ${s.voice}`).join("\n")}
Duración: ${seconds.toFixed(0)} s.

Rúbrica:\n${brand.quality.rubric.map((r) => "- " + r).join("\n")}
Revisa también en los frames: legibilidad, textos encimados entre sí${brand.copy.riskWarning ? ", que se vea el aviso de riesgo" : ""}.
IMPORTANTE sobre los subtítulos: salen A PROPÓSITO en bloques de 2-3 palabras que van cambiando (estilo karaoke), así que es normal que una frase aparezca incompleta en un frame ("PARA ABRIR TU"). Eso NO es un error. Las imágenes están reducidas: no marques palabras "pegadas" salvo que sea evidente.

Además, revisa estas reglas de la marca (para el equipo de Cumplimiento):
${brand.compliance.rules.map((r) => "- " + r).join("\n")}

Devuelve SOLO JSON: {"score": número 0-10 con un decimal, "issues": ["problemas concretos"], "fixes": ["instrucciones concretas para el Guionista"], "violations": ["regla rota y el texto exacto que la rompe; vacío si cumple todo"]}`,
      mock: { score: 8.7, issues: ["La escena 4 se siente algo larga"], fixes: ["Acortar la voz de la escena 4 a una frase"], violations: [] },
    });
    // A veces el modelo devuelve la nota como texto ("7,5") o no la devuelve: sin esto el pipeline caía con "reading 'toFixed'"
    const raw = Number(String((data as { score?: unknown }).score ?? "").replace(",", "."));
    if (!Number.isFinite(raw)) hard.push("La revisión no devolvió una nota válida");
    const base = Number.isFinite(raw) ? Math.max(0, Math.min(10, raw)) : 0;
    const score = hard.length ? Math.min(base, 6) : base;
    return { score, issues: [...hard, ...(data.issues ?? [])], fixes: data.fixes ?? [], pass: score >= brand.quality.minScore, violations: data.violations ?? [] };
  }, videoId);
}
