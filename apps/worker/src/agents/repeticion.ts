import { db } from "../db.js";
import { askJSON } from "../llm.js";
import { say } from "../office.js";
import type { Brand, Script, Video } from "../types.js";

/**
 * Revisión de repetición: antes de renderizar, compara el guion nuevo con los videos
 * de los últimos 90 días (tema, título y gancho). Si se parece demasiado, se devuelve al Guionista.
 */
const STOP = new Set("para como esto esta este estos estas pero porque cuando donde sobre entre tiene tienes hacer puedes desde hasta todo todos cada solo sino tambien mucho muchos menos mas antes despues nunca siempre aqui ahora".split(" "));

const tokens = (t: string) =>
  new Set(t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ñ ]/g, " ")
    .split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w)));

export function jaccard(a: string, b: string) {
  const A = tokens(a), B = tokens(b);
  if (A.size < 2 || B.size < 2) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

export const hookOf = (s?: Script | null) => s?.scenes?.[0]?.voice ?? "";
const topicOf = (v: Video) => `${v.research?.topic ?? ""} ${v.brief?.angle ?? ""}`;

/** Quita lo que comparten todos los episodios ("Parte 2:", el nombre de la serie) para comparar solo el tema. */
const core = (brand: Brand, t: string) => {
  let out = t.replace(/\bparte\s+[\wáéíóú]+\s*[:.\-–]?/gi, " ").replace(/\bep(isodio)?\.?\s*\d+/gi, " ");
  for (const name of [brand.series?.name, "Trading institucional desde cero"].filter(Boolean) as string[]) out = out.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), " ");
  return out;
};

export async function checkRepeat(brand: Brand, v: Video, script: Script): Promise<string | null> {
  // Solo cuenta lo que el público vio o va a ver: no los intentos fallidos/rechazados ni otras versiones de ESTE mismo video
  const sameEpisode = (x: Video) => x.slot === v.slot || (v.brief?.episode != null && x.brief?.episode === v.brief.episode && (x.brief?.series ?? "") === (v.brief?.series ?? ""));
  const recent = (await db.listVideos(brand.id, { since: new Date(Date.now() - 90 * 864e5).toISOString() }))
    .filter((x) => x.id !== v.id && x.script && ["published", "approved", "publishing", "awaiting_approval"].includes(x.status) && !sameEpisode(x));
  if (!recent.length) return null;

  // 1) Comparación directa de palabras (rápida y sin IA)
  for (const x of recent) {
    const t = jaccard(core(brand, script.title), core(brand, x.script!.title));
    const h = jaccard(hookOf(script), hookOf(x.script));
    const tp = jaccard(topicOf(v), topicOf(x));
    if (t >= 0.5 || h >= 0.5 || tp >= 0.6) {
      const what = t >= 0.5 ? "el título" : h >= 0.5 ? "el gancho" : "el tema";
      return `Se repite ${what} con "${x.script!.title}" (${x.slot.slice(0, 10)}).`;
    }
  }

  // 2) Revisión con IA: detecta repeticiones aunque estén dichas con otras palabras
  const list = recent.slice(0, 40).map((x, i) => `${i + 1}. [${x.slot.slice(0, 10)}] ${x.script!.title} — gancho: "${hookOf(x.script).slice(0, 120)}"`).join("\n");
  const { data } = await askJSON<{ repeated: boolean; with: string; reason: string }>({
    system: "Eres el revisor de repetición de una marca de contenido. Tu único trabajo es evitar que el público vea el mismo video dos veces.",
    prompt: `Videos ya hechos:\n${list}\n\nVideo nuevo:\nTítulo: ${script.title}\nGancho: "${hookOf(script)}"\nIdea: ${script.scenes.map((s) => s.voice).join(" ").slice(0, 600)}

¿El video nuevo repite el MISMO tema con el MISMO ángulo, o usa el mismo gancho, que alguno de la lista? Tratar el mismo tema general con un ángulo claramente distinto NO es repetir.
Devuelve JSON: {"repeated": true|false, "with": "título del video repetido o vacío", "reason": "explicación corta"}`,
    mock: { repeated: false, with: "", reason: "" },
    temperature: 0.1,
  }).catch(() => ({ data: { repeated: false, with: "", reason: "" } }));
  return data.repeated ? `Se repite con "${data.with}": ${data.reason}` : null;
}

export async function reviewRepeat(brand: Brand, v: Video, script: Script) {
  const r = await checkRepeat(brand, v, script);
  await say(brand.id, "qa", r ? `${script.title}: ${r}` : `${script.title}: tema y gancho nuevos, no se repite`, v.id);
  return r;
}
