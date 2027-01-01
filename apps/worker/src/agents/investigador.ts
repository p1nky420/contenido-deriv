import { askJSON } from "../llm.js";
import { work } from "../office.js";
import type { Brand, Brief, Research } from "../types.js";

/** Investigador: busca en Google datos actuales y verificables para el tema, con fuentes. */
export async function research(brand: Brand, brief: Brief, videoId: string): Promise<Research> {
  // Datos fijos verificados en la fuente oficial (brands/*.json → "facts"): siempre van y mandan sobre la búsqueda
  const known = ((brand as Brand & { facts?: { fact: string; source: string }[] }).facts ?? []);
  return work(brand.id, "investigador", `Investigando: ${brief.angle}`, async () => {
    const { data, sources } = await askJSON<Omit<Research, "sources">>({
      search: true,
      temperature: 0.3,
      system: `Eres el Investigador de ${brand.name}. Nicho: ${brand.niche}
Buscas en la web información ACTUAL y VERIFICABLE. Nunca inventas cifras. Si algo no está confirmado, no lo incluyes.${known.length ? `\nDatos ya verificados de la fuente oficial (no los contradigas; lo que choque con ellos es falso):\n${known.map((k) => "- " + k.fact).join("\n")}` : ""}`,
      prompt: `Tema asignado por el Director (${brief.format}, ${brief.slot}): "${brief.angle}"

Investiga y devuelve SOLO JSON:
{"topic":"tema final en una frase","facts":[{"fact":"dato concreto y simple","source":"nombre de la fuente"}],"hooks":["3 ideas de gancho de máximo 10 palabras"]}
Entre 3 y 6 facts. Escribe en ${brand.language}.`,
      mock: {
        topic: brief.angle,
        facts: [
          { fact: "Volatility 75 es un índice sintético que simula una volatilidad del 75%.", source: "Deriv" },
          { fact: "Los índices sintéticos se operan 24/7 porque no dependen de un mercado real.", source: "Deriv" },
          { fact: "Mayor volatilidad significa movimientos más grandes en menos tiempo.", source: "Deriv" },
        ],
        hooks: ["Este índice nunca duerme", "75% de volatilidad: qué significa", "Por qué V75 asusta a los novatos"],
      },
    });
    return { ...data, facts: [...known, ...(data.facts ?? [])].slice(0, 10), sources: sources.slice(0, 6) };
  }, videoId);
}
