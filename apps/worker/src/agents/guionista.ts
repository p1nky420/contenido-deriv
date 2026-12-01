import { askJSON } from "../llm.js";
import { work } from "../office.js";
import type { Brand, Brief, Research, Scene, Script } from "../types.js";

/** Catálogo de escenas que sabe dibujar la plantilla de Remotion. */
export const SCENE_CATALOG = `
- "hook": gráfico de una métrica que cae o sube. Campos: title, accent, trend ("down"|"up"), metricLabel (ej. "SALDO DEMO"), prefix ("$"), from, to (números).
- "stat": un número gigante. Campos: label, value (texto corto, ej "75%" o "24/7"), title, accent, tone ("good"|"bad"|"neutral"), source (opcional).
- "cards": 2 o 3 tarjetas numeradas. Campos: title, accent, items (2-3 textos de máx 3 palabras), tone ("good"|"bad").
- "drain": barras que se pierden por arriesgar mucho. Campos: label, title, accent, risk (número, % por operación).
- "candles": velas con una caída fuerte. Campos: label, title, accent, showStop (true para mostrar un stop loss).
- "terminal": consola con líneas que aparecen. Campos: label, title, accent, cmd, lines ([{"t":"texto","c":"ok"|"bad"|"alert"}], máx 8).
- "gauge": medidor de riesgo. Campos: label, title, accent, value (texto, ej "1–2%"), needle (0 a 1).
- "text": título simple. Campos: label, title, accent.
- "cta": cierre. Campos: title, accent, keyword.
Todas llevan "voice" (lo que dice la voz) y "highlight" (1-3 palabras de la voz que se pintan en los subtítulos).`;

export async function writeScript(brand: Brand, brief: Brief, r: Research, videoId: string, feedback?: string | null): Promise<Script> {
  const task = feedback ? `Reescribiendo guion: ${r.topic}` : `Escribiendo guion: ${r.topic}`;
  return work(brand.id, "guionista", task, async () => {
    const { data } = await askJSON<Script>({
      temperature: 0.9,
      system: `Eres el Guionista de Shorts verticales de ${brand.name}.
Personaje de la voz: ${brand.voice.persona}
Audiencia: ${brand.audience}
Reglas que nunca rompes:\n${brand.compliance.rules.map((x) => "- " + x).join("\n")}
Estándar de calidad:\n${brand.quality.rubric.map((x) => "- " + x).join("\n")}`,
      prompt: `Escribe el guion de un Short de 30 a 40 segundos: ENTRE 80 y 100 palabras habladas en total (cuenta las palabras antes de responder).
Formato: ${brief.format}. Tema: ${r.topic}
Datos verificados (usa SOLO estos, no inventes cifras):
${r.facts.map((f) => `- ${f.fact}${f.source ? ` (${f.source})` : ""}`).join("\n")}
Ideas de gancho: ${r.hooks.join(" | ")}
${feedback ? `\nCORRECCIONES OBLIGATORIAS de la revisión anterior:\n${feedback}\n` : ""}
Escenas disponibles:${SCENE_CATALOG}

Reglas del guion:
- 5 a 6 escenas. La primera es el gancho (hook, stat o text) y debe atrapar en 2 segundos.
- La última es "cta" con keyword "${brand.cta.keyword}" y su voz termina con: "${brand.cta.spoken}"
- En "voice" escribe los números con letras ("veinte por ciento", no "20%"). Frases cortas.
- Los textos en pantalla (title, accent, items) son cortos: máximo 6 palabras.
- "accent" CONTINÚA la frase de "title" y nunca repite sus palabras (title "Arriesga" + accent "solo el 1%", NO title "Práctica" + accent "práctica").
- Los textos en pantalla son copy final para el público: NUNCA nombres de colores, notas de diseño, corchetes ni marcadores (nada de "ROJO", "AZUL", "[dato]").
- Nunca digas ni escribas "sin riesgo", "cero riesgo", "seguro" ni "garantizado": en trading siempre hay riesgo.
- Usa escenas visuales variadas; no repitas el mismo tipo seguido.

Devuelve SOLO JSON: {"title":"título interno","scenes":[{"type":"...","voice":"...","highlight":["..."], ...campos}]}`,
      mock: {
        title: "Volatility 75 explicado en 40 segundos",
        scenes: [
          { type: "stat", label: "ANÁLISIS", value: "24/7", title: "Este índice", accent: "nunca duerme", tone: "neutral",
            voice: "Análisis completado. Hay un índice que nunca duerme. Ni fines de semana, ni feriados.", highlight: ["nunca", "duerme"] },
          { type: "text", label: "QUÉ ES", title: "Volatility 75:", accent: "un índice sintético",
            voice: "Se llama Volatility setenta y cinco. Es un índice sintético: no depende de ninguna empresa ni país.", highlight: ["sintético"] },
          { type: "stat", label: "VOLATILIDAD", value: "75%", title: "Movimientos", accent: "más grandes", tone: "bad",
            voice: "Simula una volatilidad del setenta y cinco por ciento. Traducción: se mueve fuerte y rápido.", highlight: ["setenta", "cinco", "rápido"] },
          { type: "candles", label: "EL RIESGO", title: "Sin stop loss", accent: "duele", showStop: true,
            voice: "Por eso, entrar sin stop loss en este índice es la forma más rápida de vaciar una cuenta.", highlight: ["stop", "loss"] },
          { type: "gauge", label: "MI RECOMENDACIÓN", title: "Arriesga máximo", value: "1–2%", needle: 0.15,
            voice: "Mi recomendación: arriesga máximo uno o dos por ciento por operación, y practica primero.", highlight: ["uno", "dos", "practica"] },
          { type: "cta", title: "Practica primero", accent: "en demo", keyword: brand.cta.keyword,
            voice: `Practica en demo antes de arriesgar dinero real. ${brand.cta.spoken}`, highlight: ["demo", "gratis"] },
        ],
      },
    });
    return normalize(brand, data);
  }, videoId);
}

/** Corrige lo que el modelo pueda dejar mal: tipos desconocidos, CTA final, campos vacíos. */
function normalize(brand: Brand, s: Script): Script {
  const known = new Set(["hook", "stat", "cards", "drain", "candles", "terminal", "gauge", "text", "cta"]);
  let scenes: Scene[] = (s.scenes ?? [])
    .filter((x) => x && typeof x.voice === "string" && x.voice.trim())
    .map((x) => ({ ...x, type: known.has(String(x.type)) ? x.type : "text", title: x.title ?? "", highlight: x.highlight ?? [] }));
  if (!scenes.length) throw new Error("El guion llegó vacío");
  const last = scenes[scenes.length - 1];
  if (last.type !== "cta") {
    scenes.push({ type: "cta", title: "Practica primero", accent: "en demo", keyword: brand.cta.keyword, voice: brand.cta.spoken, highlight: [brand.cta.keyword.toLowerCase()] });
  } else {
    last.keyword = brand.cta.keyword;
  }
  scenes = scenes.slice(0, 8);
  return { title: s.title || "Sin título", scenes };
}
