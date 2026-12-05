import { askJSON } from "../llm.js";
import { db } from "../db.js";
import { hookOf, jaccard } from "./repeticion.js";
import { say, work } from "../office.js";
import { HOOK_FORMULAS, HOOK_RULES, humanizeDeep, scoreHook } from "../hooks.js";
import type { Brand, Brief, Research, Scene, Script } from "../types.js";

/** Catálogo de escenas que sabe dibujar la plantilla de Remotion (estilo "terminal", MatFx). */
export const SCENE_CATALOG = `
- "hook": gráfico de una métrica que cae o sube. Campos: title, accent, trend ("down"|"up"), metricLabel (ej. "SALDO DEMO"), prefix ("$"), from, to (números).
- "stat": un número gigante. Campos: label, value (texto corto, ej "75%" o "24/7"), title, accent, tone ("good"|"bad"|"neutral"), source (opcional).
- "cards": 2 o 3 tarjetas numeradas. Campos: title, accent, items (2-3 textos de máx 3 palabras), tone ("good"|"bad").
- "drain": barras que se pierden por arriesgar mucho. Campos: label, title, accent, risk (número, % por operación).
- "candles": velas con una caída fuerte. Campos: label, title, accent, showStop (true para mostrar un stop loss).
- "terminal": consola con líneas que aparecen. Campos: label, title, accent, cmd, lines ([{"t":"texto","c":"ok"|"bad"|"alert"}], máx 8).
- "gauge": medidor de riesgo. Campos: label, title, accent, value (texto, ej "1–2%"), needle (0 a 1).
- "text": título simple. Campos: label, title, accent.
- "icon": un dibujo animado grande que ilustra la idea. Campos: label, title, accent, icon (uno de: "rocket","bomb","shield","brain","target","clock","money","warning","chartUp","chartDown","lock","fire","lightbulb","trophy","robot"), tone ("good"|"bad"|"neutral").
- "mascot": FX-1, el robot asistente de la marca, aparece y dice una frase en un globo. Campos: title (lo que dice el globo, máx 8 palabras), mood ("alert"|"happy"|"thinking"). Úsalo para re-enganchar a mitad del video ("Espera, falta lo más importante").
- "chart": gráfico de velas animado que DIBUJA un concepto de trading institucional. Campos: pattern (uno de: "estructura_alcista","estructura_bajista","bos","choch","liquidez","barrida","fvg","orderblock","premium_descuento","amd","killzones"), title (máx 5 palabras), accent (máx 4 palabras). Es la escena principal para explicar conceptos: úsala 1 o 2 veces.
- "cta": cierre. Campos: title, accent, keyword.
Todas llevan "voice" (lo que dice la voz) y "highlight" (1-3 palabras de la voz que se pintan en los subtítulos).`;

/** Estilo "studio" (MG Web Studio): mockups de interfaces limpias, palabras gigantes, fondo fluido. */
export const STUDIO_CATALOG = `
Todas las escenas aceptan "mood": "dark" (fondo oscuro) o "light" (fondo claro). Alterna dark y light para dar ritmo.
- "bigword": UNA palabra gigante que llena la pantalla (el golpe visual). Campos: word (1 palabra, máx 9 letras), sub (opcional, frase corta debajo), star (true para que caiga una estrella dorada).
- "serp": resultados de Google. Campos: query (lo que busca el cliente, ej "dentista quito norte"), results ([{"site":"nombre","url":"dominio.com","title":"título del resultado","desc":"descripción corta","stars":0-5,"badge":"texto corto opcional, ej TU COMPETENCIA"}], 2-3 resultados).
- "webpage": una web en un navegador. Campos: url, kicker (texto chico arriba), title, subtitle (precio o dato), button (texto del botón), icon ("tooth","building","heart","bag","calendar","chart").
- "chat": conversación de WhatsApp. Campos: name (nombre del contacto o negocio), messages ([{"from":"client"|"business","text":"..."}], 2-4 mensajes cortos).
- "toggles": panel de ajustes con interruptores que se encienden. Campos: title, subtitle, items ([{"label":"...","on":true|false}], 3-4).
- "compare": dos tarjetas lado a lado, una con y otra sin. Campos: good ({"label":"CON WEB","title":"...","stars":5}), bad ({"label":"SIN WEB","title":"...","stars":0}).
- "stat": un número gigante que cuenta. Campos: value (número), prefix (opcional), suffix (ej "%"), label (texto chico, ej "DATO DE GOOGLE"), source (opcional), bars (opcional, [{"label":"...","value":número}] 2 barras para comparar).
- "phone": un celular que recibe notificaciones. Campos: title (texto arriba del celular, opcional), notifications ([{"app":"WhatsApp"|"Gmail"|"Calendario"|"Web","text":"..."}], 2-4).
- "checklist": lista que se va marcando. Campos: title, items (3-4 textos cortos).
- "cta": cierre con la barra de búsqueda del perfil. Campos: title, keyword.
Todas llevan "voice" (lo que dice la voz) y "highlight" (1-3 palabras de la voz que se pintan en los subtítulos).`;

const STYLE_RULES: Record<string, string> = {
  terminal: `- Explica el concepto con al menos 1 escena "chart" (el gráfico que lo dibuja). Usa como máximo 1 "mascot". Varía los tipos; no repitas el mismo seguido.
- Es un video EDUCATIVO: el valor es que el espectador entienda el concepto y lo pueda reconocer en un gráfico. Da la definición correcta, un ejemplo y el error común.
- No menciones brokers, plataformas ni cuentas en el cuerpo del video. Solo el cierre (CTA) dice lo que corresponde.
- Siglas en "voice" separadas para que la voz las deletree: "I C T", "I P D A", "F V G", "B O S", "CHoCH" se dice "choch".
- Nunca digas ni escribas "sin riesgo", "cero riesgo", "seguro" ni "garantizado": en trading siempre hay riesgo. El gancho genera curiosidad sin prometer ganancias.`,
  studio: `- Es un video que MUESTRA, no que cuenta: casi todas las escenas son mockups (serp, webpage, chat, toggles, compare, phone). Usa al menos 3 mockups distintos.
- Usa 1 o 2 "bigword" como golpe visual en los momentos clave (la palabra que el espectador debe recordar).
- Los mockups usan ejemplos realistas de negocios de Ecuador (clínicas, consultorios, estudios de arquitectura, tiendas). Nombres de negocios inventados y genéricos, nunca marcas reales.
- Cada mockup muestra EXACTAMENTE lo que dice la voz en esa escena (si la voz habla de velocidad de carga, el mockup muestra la web cargando o un número de segundos, no otra cosa).
- No prometas resultados ("duplica tus citas", "más ventas seguro"): habla de lo que el cliente ve y hace, y usa cifras solo si vienen de los datos verificados con su fuente.
- Nunca prometas "primer lugar en Google", resultados garantizados ni cifras de clientes que no estén en los datos verificados.`,
};

export async function writeScript(brand: Brand, brief: Brief, r: Research, videoId: string, feedback?: string | null): Promise<Script> {
  const task = feedback ? `Reescribiendo guion: ${r.topic}` : `Escribiendo guion: ${r.topic}`;
  const style = brand.visual.style ?? "terminal";
  return work(brand.id, "guionista", task, async () => {
    const hook = await pickHook(brand, brief, r, videoId, feedback);
    const { data } = await askJSON<Script>({
      temperature: 0.9,
      system: `Eres el Guionista de Shorts verticales de ${brand.name}.
Personaje de la voz: ${brand.voice.persona}
Audiencia: ${brand.audience}
Reglas que nunca rompes:\n${brand.compliance.rules.map((x) => "- " + x).join("\n")}
Estándar de calidad:\n${brand.quality.rubric.map((x) => "- " + x).join("\n")}`,
      prompt: `Escribe el guion de un Short de 30 a 40 segundos: ENTRE 80 y 100 palabras habladas en total (cuenta las palabras antes de responder).
Formato: ${brief.format}. Tema: ${r.topic}${brief.episode && brand.series ? `\nEs el EPISODIO ${brief.episode} de la serie "${brand.series.name}". El título empieza con "Parte ${brief.episode}:". Puedes mencionar al inicio o al final que es parte de una serie.` : ""}
Datos verificados (usa SOLO estos, no inventes cifras):
${r.facts.map((f) => `- ${f.fact}${f.source ? ` (${f.source})` : ""}`).join("\n")}
Ideas de gancho: ${r.hooks.join(" | ")}
${feedback ? `\nCORRECCIONES OBLIGATORIAS de la revisión anterior:\n${feedback}\n` : ""}
GANCHO YA ELEGIDO Y PROBADO (fórmula "${hook.formula}", puntaje ${hook.score}/100). La escena 1 lleva EXACTAMENTE esta voz: "${hook.voice}"
y su texto en pantalla (title o word) es: "${hook.onScreen}". No lo cambies; el resto del guion cumple la promesa de ese gancho.

Escenas disponibles:${style === "studio" ? STUDIO_CATALOG : SCENE_CATALOG}

OBJETIVO Nº1: QUE LO VEAN HASTA EL FINAL. Escribe para retención, no para informar.

Estructura obligatoria:
1. GANCHO (escena 1, máx 2 segundos hablados): usa UNA de estas fórmulas, nunca un saludo ni "hoy te explico":
   contradicción, error caro, pregunta que duele, número raro y concreto o promesa de secreto, siempre con palabras PROPIAS del tema de este video (nunca frases genéricas que sirvan para cualquier video).
2. BUCLE ABIERTO (escena 1 o 2): promete algo que solo se revela al final (algo concreto de ESTE tema que solo se revela al final). Eso obliga a quedarse.
3. DESARROLLO con un RE-GANCHO cada 2 escenas: giro, dato sorprendente, "pero aquí viene lo peor", o una escena "mascot" ("Espera, que esto es lo importante").
4. PAGO: cumple la promesa del bucle abierto justo antes del cierre. El dato más fuerte va al final, no al principio.
5. CTA (última escena "cta"): corto, después del pago. Su voz termina con: "${brand.cta.spoken}"

Reglas:
- 6 a 7 escenas, entre 80 y 100 palabras habladas en total (cuéntalas). Frases cortas, ritmo rápido, cero relleno.
${STYLE_RULES[style] ?? STYLE_RULES.terminal}
- En "voice" escribe los números con letras ("veinte por ciento", no "20%").
- Los textos en pantalla (title, accent, items) son cortos: máximo 6 palabras.
- "accent" CONTINÚA la frase de "title" y nunca repite sus palabras (title "Arriesga" + accent "solo el 1%", NO title "Práctica" + accent "práctica").
- Los textos en pantalla son copy final para el público: NUNCA nombres de colores, notas de diseño, corchetes ni marcadores.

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
    const script = normalize(brand, humanizeDeep(data));
    // Garantiza que la escena 1 diga el gancho ganador aunque el modelo lo haya parafraseado
    if (script.scenes[0] && hook.voice) script.scenes[0].voice = hook.voice;
    script.hook = { formula: hook.formula, score: hook.score, verdict: hook.verdict };
    return script;
  }, videoId);
}

/**
 * Paso 1 del Guionista: 3 ganchos con fórmulas distintas → puntaje → gana el mejor.
 * Si el mejor queda bajo 50, se pide una segunda tanda con la debilidad señalada.
 */
async function pickHook(brand: Brand, brief: Brief, r: Research, videoId: string, feedback?: string | null) {
  type H = { formula: string; voice: string; onScreen: string };
  const formulas = HOOK_FORMULAS.map((f) => `${f.id}. ${f.name}: ${f.template}  [pantalla: ${f.onScreen}]`).join("\n");
  let best: (H & { score: number; verdict: string }) | null = null;
  let note = "";
  // Ganchos ya usados (90 días, cualquier estado): no se pueden repetir ni parafrasear
  const used = (await db.listVideos(brand.id, { since: new Date(Date.now() - 90 * 864e5).toISOString() }))
    .filter((x) => x.id !== videoId).map((x) => hookOf(x.script)).filter(Boolean);
  const usedList = used.slice(-40).map((h) => `- ${h.slice(0, 110)}`).join("\n");
  for (let round = 0; round < 2; round++) {
    const { data } = await askJSON<{ hooks: H[] }>({
      temperature: 1,
      system: `Eres el especialista en ganchos de ${brand.name}. Personaje de la voz: ${brand.voice.persona}. Audiencia: ${brand.audience}
Reglas de la marca:\n${brand.compliance.rules.map((x) => "- " + x).join("\n")}
Reglas de gancho:\n${HOOK_RULES.map((x) => "- " + x).join("\n")}`,
      prompt: `Tema del video: ${r.topic} (formato ${brief.format}).
Datos verificados que puedes usar: ${r.facts.map((f) => f.fact).join(" | ")}
${feedback ? `Corrección de la revisión anterior: ${feedback}\n` : ""}${note}
${usedList ? `GANCHOS YA USADOS (prohibido repetirlos o decir lo mismo con otras palabras):\n${usedList}\n` : ""}
Fórmulas disponibles:\n${formulas}

Escribe 3 ganchos con 3 fórmulas DISTINTAS que encajen de verdad con el tema. Cada uno: frase hablada de 5 a 12 palabras, con un número o algo concreto, algo en juego, y hablándole al espectador (tú). Sin saludos ni "en este video". Números con dígitos en la frase.
Devuelve JSON: {"hooks":[{"formula":"nombre de la fórmula","voice":"frase hablada","onScreen":"texto en pantalla, máx 6 palabras"}]}`,
      mock: { hooks: [{ formula: "Confesión de costo", voice: "Este error te vacía la cuenta demo en 10 minutos", onScreen: "ERROR DE 10 MINUTOS" }] },
    }).catch(() => ({ data: { hooks: [] as H[] } }));
    for (const h of data.hooks ?? []) {
      if (!h?.voice) continue;
      if (used.some((u) => jaccard(h.voice, u) >= 0.4)) { note = `"${h.voice}" ya se usó en otro video. Escribe ganchos nuevos.`; continue; }
      const s = scoreHook(h.voice);
      if (!best || s.score > best.score) best = { ...h, score: s.score, verdict: s.verdict };
      if (s.score < 50) note = `El intento anterior quedó débil en "${s.weakest}". Mejóralo.`;
    }
    if (best && best.score >= 50) break;
  }
  const chosen = best ?? { formula: "libre", voice: "", onScreen: "", score: 0, verdict: "—" };
  await say(brand.id, "guionista", `Gancho elegido (${chosen.formula}, ${chosen.score}/100 ${chosen.verdict}): "${chosen.voice}"`, videoId);
  return chosen;
}

/** Corrige lo que el modelo pueda dejar mal: tipos desconocidos, CTA final, campos vacíos. */
function normalize(brand: Brand, s: Script): Script {
  const studio = brand.visual.style === "studio";
  const known = new Set(studio
    ? ["bigword", "serp", "webpage", "chat", "toggles", "compare", "stat", "phone", "checklist", "cta"]
    : ["hook", "stat", "cards", "drain", "candles", "terminal", "gauge", "text", "icon", "mascot", "chart", "cta"]);
  const fallback = studio ? "bigword" : "text";
  let scenes: Scene[] = (s.scenes ?? [])
    .filter((x) => x && typeof x.voice === "string" && x.voice.trim())
    .map((x) => ({ ...x, type: known.has(String(x.type)) ? x.type : fallback, ...(studio && !known.has(String(x.type)) ? { word: String(x.title ?? x.word ?? "").split(" ")[0] } : {}), title: x.title ?? "", highlight: x.highlight ?? [] }));
  if (!scenes.length) throw new Error("El guion llegó vacío");
  const last = scenes[scenes.length - 1];
  if (last.type !== "cta") {
    scenes.push({ type: "cta", title: brand.cta.linkLabel, accent: "", keyword: brand.cta.keyword, voice: brand.cta.spoken, highlight: [brand.cta.keyword.toLowerCase()] });
  } else {
    last.keyword = brand.cta.keyword;
  }
  scenes = scenes.slice(0, 9);
  return { title: s.title || "Sin título", scenes };
}
