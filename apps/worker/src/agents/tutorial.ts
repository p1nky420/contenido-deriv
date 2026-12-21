import { db } from "../db.js";
import { askJSON } from "../llm.js";
import { say, work } from "../office.js";
import { humanizeDeep } from "../hooks.js";
import { slotToUtc } from "../pipeline.js";
import { research } from "./investigador.js";
import { writeCopy } from "./copywriter.js";
import { edit } from "./editor.js";
import { check } from "./cumplimiento.js";
import { SCENE_CATALOG } from "./guionista.js";
import { withCta } from "../cta.js";
import type { Brand, Brief, Scene, Script } from "../types.js";

/**
 * Tutorial largo semanal (6 a 9 minutos): lo que más vistas y registros trae en el nicho, porque sale en las búsquedas
 * durante años. Se publica solo en YouTube, con el link en la descripción. Queda "por aprobar": Mateo lo mira antes.
 */
export async function makeTutorial(base: Brand, when?: string) {
  const brand = withCta(base, { ctaKind: "broker" } as Brief);
  const topics = (base as Brand & { tutorials?: string[] }).tutorials ?? [];
  if (!topics.length) { console.log("  No hay temas de tutorial en brands/*.json (tutorials)"); return; }
  const done = (await db.listVideos(brand.id, { since: new Date(Date.now() - 365 * 864e5).toISOString() }))
    .filter((v) => v.format === "largo" && v.status !== "failed").map((v) => v.brief?.angle ?? "");
  const topic = topics.find((t) => !done.includes(t)) ?? topics[done.length % topics.length];
  // Domingo 10:00 de la marca (o la fecha pedida)
  const now = new Date();
  const day = when ?? (() => { const d = new Date(now); d.setUTCDate(d.getUTCDate() + ((7 - d.getUTCDay()) % 7 || 7)); return d.toLocaleDateString("en-CA", { timeZone: brand.timezone }); })();
  const slot = slotToUtc(day, "10:00", brand.timezone);
  const brief: Brief = { slot: "10:00", format: "largo", angle: topic, why: "Tutorial largo semanal (búsquedas en YouTube)", ctaKind: "broker" };
  const v = await db.createVideo({ brand_id: brand.id, slot, format: "largo", status: "research", brief });
  try {
    const r = await research(brand, brief, v.id);
    await db.updateVideo(v.id, { status: "script", research: r });
    // Guion y textos se revisan con las reglas de la marca ANTES de renderizar; si no pasan, se corrigen y se revisan otra vez
    // (hasta 4 vueltas, para no gastar sin fin). Lo que falte por obligación (aviso de riesgo, relación de afiliado) se agrega solo.
    const MAX = 4;
    let script!: Script, copy!: Awaited<ReturnType<typeof writeCopy>>, comp!: Awaited<ReturnType<typeof check>>;
    let fix: string[] = [];
    for (let n = 1; n <= MAX; n++) {
      script = await writeTutorial(brand, topic, r.facts.map((f) => f.fact), v.id, fix);
      await db.updateVideo(v.id, { status: "copy", script, attempts: n });
      copy = await writeCopy(brand, script, r, v.id);
      copy.youtube.title = script.title.slice(0, 95); // el título del tutorial es la búsqueda exacta
      for (const line of [brand.copy.riskWarning, brand.copy.affiliateDisclosure]) {
        if (line && !copy.youtube.description.includes(line)) copy.youtube.description = `${copy.youtube.description.trim()}\n\n${line}`;
      }
      comp = await check(brand, v.id, script, copy, []);
      if (comp.pass) break;
      fix = comp.violations;
      await say(brand.id, "director", `Tutorial devuelto al Guionista (${n}/${MAX}): ${fix.join("; ").slice(0, 200)}`, v.id);
      console.log(`  Tutorial no pasó las reglas (${n}/${MAX}): ${fix.join(" | ").slice(0, 300)}`);
    }
    await db.updateVideo(v.id, { status: "editing", copy });
    const { path, seconds } = await edit(brand, v.id, script, slot);
    await db.updateVideo(v.id, {
      // Siempre queda esperando tu aprobación (nunca se publica solo). Si tras las vueltas aún rompe una regla, la nota dice cuál.
      status: "awaiting_approval", video_path: path, compliance: comp,
      feedback: comp.pass ? `Tutorial largo (${Math.round(seconds / 60)} min): revísalo y apruébalo; sale en YouTube a su hora.` : `OJO: tras ${MAX} correcciones aún no pasa las reglas de la marca: ${comp.violations.join("; ")}. Revísalo antes de aprobar.`,
    } as never);
    await say(brand.id, "director", `Tutorial listo para revisar: "${script.title}" (${Math.round(seconds / 60)} min).`, v.id);
    console.log(`::notice title=Tutorial ${brand.name}::${script.title} · ${Math.round(seconds)} s · ${comp.pass ? "pasó las reglas, por aprobar" : "por aprobar, pero aún rompe: " + comp.violations.join(" | ").slice(0, 300)}`);
  } catch (e) {
    await db.updateVideo(v.id, { status: "failed", feedback: (e as Error).message.slice(0, 400) });
    throw e;
  }
}

async function writeTutorial(brand: Brand, topic: string, facts: string[], videoId: string, fix: string[] = []): Promise<Script> {
  return work(brand.id, "guionista", `Tutorial: ${topic}`, async () => {
    const { data } = await askJSON<Script>({
      temperature: 0.7,
      system: `Eres el Guionista de tutoriales de ${brand.name}. Personaje: ${brand.voice.persona}. Audiencia: ${brand.audience}
Reglas que nunca rompes:\n${brand.compliance.rules.map((x) => "- " + x).join("\n")}`,
      prompt: `Escribe el guion de un TUTORIAL de YouTube de 6 a 8 minutos: ENTRE 850 y 1150 palabras habladas.
Tema (es lo que la gente busca en YouTube): "${topic}"
Datos verificados (usa SOLO estos para cifras): ${facts.join(" | ") || "(sin datos: no uses cifras)"}

Estructura:
1. Gancho de 2 frases que diga qué va a lograr el espectador al terminar (sin prometer ganancias).
2. Para quién es y qué vas a ver (los pasos).
3. Los pasos o partes, en orden, cada uno con su ejemplo concreto en una cuenta demo.
4. Los errores típicos y cómo evitarlos.
5. Resumen en 3 puntos y cierre: "${brand.cta.spoken}"
Palabras simples para alguien que nunca operó: si aparece un término técnico, se explica en la misma frase.
Nunca prometas ganancias ni muestres resultados personales. La práctica es siempre en demo y el trading tiene riesgo.

Escenas disponibles:${SCENE_CATALOG}
- 22 a 32 escenas. Usa 6 a 9 escenas "photo" (personas reales en situaciones del tema) repartidas en todo el video, alternadas con "chart", "cards", "stat", "candles", "gauge" y "text". Nunca dos "photo" seguidas.
- Al empezar cada paso, una escena "text" con label "PASO N" y el nombre del paso.
- En "voice" escribe los números con letras. Textos en pantalla de máximo 6 palabras. Sin jerga en pantalla.
- La última escena es "cta".

${fix.length ? `\nLa versión anterior NO pasó las reglas de la marca. Corrige esto sí o sí (no uses esas frases ni en voz, ni en pantalla, ni en el título):\n${fix.map((x) => "- " + x).join("\n")}\n` : ""}
Devuelve SOLO JSON: {"title":"título del video: la búsqueda exacta + beneficio, máx 70 caracteres","scenes":[{"type":"...","voice":"...","highlight":["..."], ...campos}]}`,
      mock: { title: topic.slice(0, 70), scenes: [{ type: "text", label: "TUTORIAL", title: topic.slice(0, 30), voice: `Hoy vas a aprender ${topic}.` }, { type: "cta", title: "Cuenta demo", keyword: brand.cta.keyword, voice: brand.cta.spoken }] as Scene[] },
    });
    const s = humanizeDeep(data);
    const scenes = (s.scenes ?? []).filter((x) => x && typeof x.voice === "string" && x.voice.trim()).slice(0, 40);
    if (scenes.length < 8) throw new Error("El guion del tutorial salió muy corto");
    if (scenes[scenes.length - 1].type !== "cta") scenes.push({ type: "cta", title: brand.cta.linkLabel, keyword: brand.cta.keyword, voice: brand.cta.spoken, highlight: [] });
    return { title: s.title || topic, scenes };
  }, videoId);
}
