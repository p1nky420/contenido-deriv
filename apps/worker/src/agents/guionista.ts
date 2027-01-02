import { askJSON } from "../llm.js";
import { db } from "../db.js";
import { hookOf, jaccard } from "./repeticion.js";
import { FORMATS, pickFormat, remixSource, type FormatId } from "../formats.js";
import { say, work } from "../office.js";
import { HOOK_FORMULAS, HOOK_RULES, humanizeDeep, scoreHook } from "../hooks.js";
import type { Brand, Brief, Research, Scene, Script } from "../types.js";

/** Catálogo de escenas que sabe dibujar la plantilla de Remotion (estilo "terminal", MatFx). */
export const SCENE_CATALOG = `
- "hook": gráfico de una métrica que cae o sube (úsalo muy poco; NO es obligatorio para abrir). Campos: title, accent, trend ("down"|"up"), metricLabel (ej. "SALDO DEMO"), prefix ("$"), from, to (números).
- "stat": un número gigante. Campos: label, value (texto corto, ej "75%" o "24/7"), title, accent, tone ("good"|"bad"|"neutral"), source (opcional).
- "cards": 2 o 3 tarjetas numeradas. Campos: title, accent, items (2-3 textos de máx 3 palabras), tone ("good"|"bad").
- "drain": barras que se pierden por arriesgar mucho. Campos: label, title, accent, risk (número, % por operación).
- "candles": velas con una caída fuerte. Campos: label, title, accent, showStop (true para mostrar un stop loss).
- "terminal": consola con líneas que aparecen. Campos: label, title, accent, cmd, lines ([{"t":"texto","c":"ok"|"bad"|"alert"}], máx 8).
- "gauge": medidor de riesgo. Campos: label, title, accent, value (texto, ej "1–2%"), needle (0 a 1).
- "text": título simple. Campos: label, title, accent.
- "icon": un dibujo animado grande que ilustra la idea. Campos: label, title, accent, icon (uno de: "rocket","bomb","shield","brain","target","clock","money","warning","chartUp","chartDown","lock","fire","lightbulb","trophy"), tone ("good"|"bad"|"neutral").
- "story": CHAT DE WHATSAPP (mini historia). Campos: name (nombre del contacto, ej. "Mentor" o "Carlos"), messages: [{"from":"novato"|"mentor","text":"mensaje corto, lenguaje real, puede llevar emoji"}] (3 a 5 mensajes), title opcional (máx 5 palabras). Dura 6 a 9 segundos.
- "versus": PANTALLA DIVIDIDA con el mismo gráfico operado de dos formas: a la izquierda el principiante entra temprano y le barren el stop (-1R), a la derecha el institucional espera la barrida, entra después y gana (+2R). Los contadores corren vela a vela. Campos: title (máx 5 palabras), left (ej. "Principiante"), right (ej. "Institucional"), leftAction (qué hace mal, máx 6 palabras), rightAction (qué hace bien, máx 6 palabras). La voz narra la carrera mientras pasa ("mira, este entra aquí… y le saltan el stop; este espera…"). Dura 8 a 10 segundos.
- "chart": gráfico de velas animado que DIBUJA un concepto de trading institucional. Campos: pattern (uno de: "estructura_alcista","estructura_bajista","bos","choch","liquidez","barrida","fvg","orderblock","ote","desplazamiento","premium_descuento","amd","killzones"; DEBE ser el concepto del que habla ESA escena: OTE → "ote", Order Block → "orderblock"), title (máx 5 palabras), accent (máx 4 palabras). Es la escena principal para explicar conceptos: úsala 1 o 2 veces.
- "photo": ESCENA CINEMATOGRÁFICA a pantalla completa con una PERSONA real (foto generada por IA, con movimiento lento). Es lo que mejor retiene en este canal. Campos: prompt (descripción EN INGLÉS de la foto: quién es la persona (ej. "young latino man, 25"), qué emoción muestra (preocupación, sorpresa, alivio, concentración), qué hace (mira su celular o laptop con un gráfico de velas rojo o verde, se agarra la cabeza, sonríe), dónde está (cuarto de noche, café, oficina) y la luz (neón, luz de pantalla, atardecer); SIN texto, letras, logos ni marcas), title (máx 5 palabras, se ve grande encima de la foto), accent (opcional, máx 3 palabras).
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
  editorial: `- ESTILO EDITORIAL (como kemet.capital, el canal que Mateo quiere replicar): fondo negro, sin personas ni fotos. Cada escena es una frase grande en pantalla y abajo un gráfico de velas que se dibuja, un número grande o una lista corta.
- Usa SOLO estos tipos: "chart" (la mayoría), "stat" (1 como máximo, con value corto tipo "1 vela" o "75%"), "cards" (1 como máximo, con label y 2 a 4 items de 1 a 3 palabras) y "cta" al final. Nada de "photo", "story", "versus" ni personajes.
- En cada escena, "title" son las palabras grises y "accent" la palabra clave que va resaltada en un recuadro (1 o 2 palabras). Juntas forman UNA frase corta y clara de máximo 6 palabras que se entiende sola, como "Una sola" + "vela al día" o "más dinero" + "pierdes".
- "label" de los "chart" es una etiqueta corta en mayúsculas de lo que muestra el gráfico (ej "V75 · 1 MINUTO", "TU STOP AQUÍ").
- Una sola idea en todo el video, contada como historia: la frase de cada escena continúa la anterior. Gancho en la escena 1 que hace pensar "ese soy yo".
- SIN JERGA: palabras de todos los días; si hace falta un concepto técnico, se dice con palabras simples.
- Nada de "me costó $..." ni ganancias o pérdidas propias inventadas: el número es una cuenta simple (1%, 1 vela, 32 veces) o un dato real de V75 (abierto 24/7, volatilidad del 75%).
- PROHIBIDO inventar estadísticas ("-27% de errores", "el 90% pierde"): un "stat" solo lleva una cuenta que se puede hacer a mano o un dato de la investigación.
- PROHIBIDO inventar experimentos o experiencias propias ("registré 20 días", "comparé 5 entradas", "probé los dos", "me costó $250"): un "experimento" se plantea como algo que el espectador puede probar en su cuenta demo ("pruébalo 20 operaciones en demo"), nunca como algo que ya hicimos con resultados.
- REGLA DE MATEO: información verídica y de valor. Todo lo que dice el video es cierto y comprobable, enseña algo que sirve para operar mejor y da ganas de aprender, practicar y volver por el siguiente video de la comunidad. Nunca promete ganancias y, cuando el tema es arriesgar dinero, recuerda que el trading tiene riesgo.
- La escena 1 es un "chart": el gráfico ya se mueve desde el primer segundo y su frase en pantalla es una pregunta directa al espectador o una verdad que le pega ("¿Tu stop está aquí?", "Así se quema una cuenta").`,
  terminal: `- MEZCLA PERSONAS Y GRÁFICOS: usa 2 o 3 escenas "photo" (personas reales con una emoción clara) y 1 o 2 escenas "chart" que dibujen la idea. Alterna foto y gráfico; nunca dos "photo" seguidas ni todo el video en gráficos.
- SIN JERGA: el título, el gancho y los textos en pantalla usan palabras de todos los días. Prohibido en pantalla y en el título: IPDA, CHoCH, BOS, FVG, OTE, order block, breaker, mitigation, Judas Swing, killzone, displacement, SMT, premium/descuento, AMD. Si el tema necesita un concepto técnico, descríbelo con palabras simples ("la vela gigante que deja un hueco", "el punto donde se rompe la tendencia") sin nombrarlo.
- Temas que la gente entiende y comparte: errores comunes, reglas de oro, psicología (miedo, ansiedad, revancha), cuentas pequeñas, la cuenta demo, situaciones reales de un principiante.
- Es un video EDUCATIVO: el valor es que el espectador entienda el concepto y lo pueda reconocer en un gráfico. Da la definición correcta, un ejemplo y el error común.
- No menciones brokers, plataformas ni cuentas en el cuerpo del video. Solo el cierre (CTA) dice lo que corresponde.
- No digas "ICT" ni "Inner Circle Trader" (es la marca de otra persona).
- Nunca digas ni escribas "sin riesgo", "cero riesgo", "seguro" ni "garantizado": en trading siempre hay riesgo. El gancho genera curiosidad sin prometer ganancias.`,
  studio: `- Es un video que MUESTRA, no que cuenta: casi todas las escenas son mockups (serp, webpage, chat, toggles, compare, phone). Usa al menos 3 mockups distintos.
- Usa 1 o 2 "bigword" como golpe visual en los momentos clave (la palabra que el espectador debe recordar).
- Los mockups usan ejemplos realistas de negocios de Ecuador (clínicas, consultorios, estudios de arquitectura, tiendas). Nombres de negocios inventados y genéricos, nunca marcas reales.
- Cada mockup muestra EXACTAMENTE lo que dice la voz en esa escena (si la voz habla de velocidad de carga, el mockup muestra la web cargando o un número de segundos, no otra cosa).
- No prometas resultados ("duplica tus citas", "más ventas seguro"): habla de lo que el cliente ve y hace, y usa cifras solo si vienen de los datos verificados con su fuente.
- Nunca prometas "primer lugar en Google", resultados garantizados ni cifras de clientes que no estén en los datos verificados.`,
};

/**
 * Corrector: aplica SOLO las correcciones del QA/Cumplimiento sobre el guion anterior (mismo gancho, mismo formato,
 * mismas escenas salvo lo señalado). Así cada vuelta mejora la nota en vez de empezar de cero con errores nuevos.
 */
export async function fixScript(brand: Brand, previous: Script, feedback: string, videoId: string): Promise<Script> {
  return work(brand.id, "guionista", `Corrigiendo: ${previous.title}`, async () => {
    const { data } = await askJSON<Script>({
      temperature: 0.4,
      system: `Eres el Corrector de guiones de ${brand.name}. Recibes un guion que ya funciona y una lista de correcciones.
Aplicas TODAS las correcciones y no cambias nada más: mismo gancho (escena 1 igual), mismo formato, mismo orden de escenas y mismo cierre.
Reglas que nunca rompes:\n${brand.compliance.rules.map((x) => "- " + x).join("\n")}`,
      prompt: `GUION ACTUAL (JSON):
${JSON.stringify({ title: previous.title, scenes: previous.scenes })}

CORRECCIONES A APLICAR (todas):
${feedback}

Cómo corregir:
- Sigla o término sin explicar → explícalo en la misma frase la primera vez ("I P D A, o sea, el mapa de liquidez que usan los institucionales") o cámbialo por palabras simples.
- Texto en pantalla raro, cortado o con símbolos sobrantes → reescríbelo limpio y corto (máximo 6 palabras), sin "|", corchetes ni marcadores.
- Texto que se encima o no cabe → acórtalo.
- Relleno, repetición o frase robótica → reemplázala por contenido concreto.
- Mantén entre 80 y 100 palabras habladas; números en "voice" con letras. La última escena sigue terminando con: "${brand.cta.spoken}"

Devuelve SOLO el guion corregido en el mismo JSON: {"title":"...","scenes":[...]}`,
      mock: previous,
    });
    const script = matchCharts(normalize(brand, humanizeDeep(data)));
    if (script.scenes[0] && previous.scenes[0]) script.scenes[0].voice = previous.scenes[0].voice;
    script.hook = previous.hook;
    return script;
  }, videoId);
}

/** Concepto → dibujo. El orden importa: primero lo más específico. */
const CONCEPT_PATTERNS: [RegExp, string][] = [
  [/\bote\b|fibonacci|retroceso [oó]ptimo|zona [oó]ptima|optimal trade/i, "ote"],
  [/desplaz/i, "desplazamiento"],
  [/fair value|\bfvg\b|hueco|ineficiencia|imbalance/i, "fvg"],
  [/order ?block|bloque de [oó]rden|\bob\b/i, "orderblock"],
  [/choch|cambio de car[aá]cter/i, "choch"],
  [/\bbos\b|ruptura de estructura|rompe(r)? (la )?estructura/i, "bos"],
  [/barrid|stop hunt|caza de stops|cacer[ií]a/i, "barrida"],
  [/liquidez|\bbsl\b|\bssl\b|stops? (de|del)/i, "liquidez"],
  [/premium|descuento|equilibrio|dealing|rango/i, "premium_descuento"],
  [/\bamd\b|acumulaci[oó]n|manipulaci[oó]n|distribuci[oó]n/i, "amd"],
  [/kill ?zone|sesi[oó]n de|londres|nueva york/i, "killzones"],
  [/bajista|m[aá]ximos m[aá]s bajos/i, "estructura_bajista"],
  [/alcista|m[aá]ximos m[aá]s altos|estructura/i, "estructura_alcista"],
];
const conceptOf = (text: string) => CONCEPT_PATTERNS.find(([re]) => re.test(text))?.[1];

/**
 * Cada gráfico dibuja lo que se está diciendo en ESA escena (si habla de OTE, sale el OTE, no el Order Block).
 * Si la escena no nombra un concepto, usa el del título del video. Dos gráficos del mismo video no repiten dibujo.
 */
function matchCharts(script: Script): Script {
  const main = conceptOf(script.title ?? "");
  const used = new Set<string>();
  // Primeros 2 segundos: una persona con una emoción clara (lo que más retiene en el canal), o un gráfico en movimiento
  const s0 = script.scenes[0];
  if (s0 && !["photo", "chart", "versus", "story"].includes(s0.type))
    script.scenes[0] = { ...s0, type: "photo", prompt: (s0 as Scene & { prompt?: string }).prompt ?? `young latino trader, worried face, looking at a red candlestick chart on his phone at night in his room, neon light. Scene about: ${s0.title ?? ""}` } as Scene;
  // Una foto sin descripción no sirve: se arma una a partir de lo que dice la escena
  script.scenes = script.scenes.map((sc) => sc.type === "photo" && !(sc as Scene & { prompt?: string }).prompt
    ? { ...sc, prompt: `cinematic photo of a young latino trader reacting to the market, related to: ${sc.title ?? ""}` } as Scene : sc);
  script.scenes = script.scenes.map((sc) => {
    // Sin robot: ni la mascota ni el ícono de robot
    if (sc.type === "mascot") return { ...sc, type: "icon", icon: "lightbulb", label: "TIP", tone: "neutral" } as Scene;
    if (sc.type === "icon" && (sc as Scene & { icon?: string }).icon === "robot") return { ...sc, icon: "lightbulb" } as Scene;
    if (sc.type !== "chart") return sc;
    const own = conceptOf(`${sc.title ?? ""} ${sc.accent ?? ""} ${sc.voice ?? ""}`);
    let pattern = own ?? (main && !used.has(main) ? main : String((sc as Scene & { pattern?: string }).pattern ?? main ?? "estructura_alcista"));
    if (used.has(pattern) && !own) return { ...sc, type: "icon", icon: "lightbulb", label: "CLAVE", tone: "neutral" } as Scene;
    used.add(pattern);
    return { ...sc, pattern } as Scene;
  });
  return script;
}

export async function writeScript(brand: Brand, brief: Brief, r: Research, videoId: string, feedback?: string | null): Promise<Script> {
  const task = feedback ? `Reescribiendo guion: ${r.topic}` : `Escribiendo guion: ${r.topic}`;
  const style = brand.visual.style ?? "terminal";
  return work(brand.id, "guionista", task, async () => {
    const hook = await pickHook(brand, brief, r, videoId, feedback);
    const opening = await pickOpening(brand, videoId, style);
    const { data } = await askJSON<Script>({
      temperature: 0.9,
      system: `Eres el Guionista de Shorts verticales de ${brand.name}.${(brand as typeof brand & { goal?: string }).goal ? `\nOBJETIVO DE NEGOCIO: ${(brand as typeof brand & { goal?: string }).goal}` : ""}
Personaje de la voz: ${brand.voice.persona}
Audiencia: ${brand.audience}
Reglas que nunca rompes:\n${brand.compliance.rules.map((x) => "- " + x).join("\n")}
Estándar de calidad:\n${brand.quality.rubric.map((x) => "- " + x).join("\n")}`,
      prompt: `Escribe el guion de un Short de 30 a 40 segundos: ENTRE 80 y 100 palabras habladas en total (cuenta las palabras antes de responder).
Formato: ${brief.format}. Tema: ${r.topic}${brief.episode && brand.series ? `\nEs el EPISODIO ${brief.episode} de la serie "${brand.series.name}". NO pongas "Parte ${brief.episode}" ni números de episodio en el título ni en pantalla: cada video se entiende solo.` : ""}
Datos verificados (usa SOLO estos, no inventes cifras):
${r.facts.map((f) => `- ${f.fact}${f.source ? ` (${f.source})` : ""}`).join("\n")}
Ideas de gancho: ${r.hooks.join(" | ")}
${feedback ? `\nCORRECCIONES OBLIGATORIAS de la revisión anterior:\n${feedback}\n` : ""}
${opening.sequences ? `Orden de escenas de los últimos videos (NO repitas ese mismo orden; arma una secuencia distinta que encaje con ESTE tema):\n${opening.sequences}\n` : ""}PROHIBIDO usar "mascot" o el ícono "robot": no hay robot en los videos.
${(brand.insights ?? []).filter((i) => /^Nicho( apertura)?:/.test(i)).length ? `Lo que funciona en el nicho esta semana (úsalo para decidir ritmo, apertura y duración):\n${(brand.insights ?? []).filter((i) => /^Nicho( apertura)?:/.test(i)).map((i) => "- " + i.replace(/^Nicho( apertura)?:\s*/, "")).join("\n")}\n` : ""}${opening.format ? `${FORMATS[opening.format].rule}\n` : ""}${opening.format === "promo" ? `DATOS DEL BROKER (los únicos que puedes usar):\n${((brand as typeof brand & { promoFacts?: string[] }).promoFacts ?? []).map((f) => "- " + f).join("\n")}\n` : ""}${opening.remix ? `VIDEO ORIGINAL (${opening.remix.account}, ${opening.remix.views ?? "?"} vistas): "${opening.remix.title}"\nDesarmado: ${JSON.stringify(opening.remix.breakdown)}\n` : ""}PRIMERA IMAGEN: la escena 1 es de tipo "${opening.type}"${opening.hint ? ` (${opening.hint})` : ""}. Así cada video arranca distinto a los anteriores; dibuja con ese tipo algo propio de ESTE tema.
GANCHO YA ELEGIDO Y PROBADO (fórmula "${hook.formula}", puntaje ${hook.score}/100). ${opening.format === "dialogo" ? `La escena 1 la dice un personaje y usa la IDEA de este gancho con sus propias palabras: "${hook.voice}"` : `La escena 1 lleva EXACTAMENTE esta voz: "${hook.voice}"`}
PORTADA: el "title" de la escena 1 es el texto gigante de la portada (lo que se ve en la cuadrícula del perfil). Frase COMPLETA de 3 a 6 palabras que se entienda sola y dé ganas de abrir ("¿No sabes dónde entrar?", "Tu stop está en el peor lugar", "75% rompe la estructura"). Números con cifras. PROHIBIDO "Parte N", frases cortadas ("Rompe la") o terminar en artículo o preposición.
y su texto en pantalla (title o word) es: "${hook.onScreen}". No lo cambies; el resto del guion cumple la promesa de ese gancho.

Escenas disponibles:${style === "studio" ? STUDIO_CATALOG : SCENE_CATALOG}

MOMENTO PARA COMPARTIR (obligatorio): justo antes del cierre, una frase que dé ganas de mandar el video por DM a alguien concreto, ligada a ESTE tema. Ej.: "Mándaselo a tu amigo que siempre entra tarde", "Pásale esto a quien quemó su cuenta por no poner stop". Nada genérico como "compártelo".
CÓMO SE ESCRIBE (lo más importante):
La gente se queda hasta el final cuando entiende y cada frase le enseña algo nuevo, no por frases de suspenso.
- UNA sola idea por video, contada como se la explicarías a un amigo que recién empieza, en este orden natural:
  la escena 1 abre con el gancho; luego qué es (definición simple en una frase); cómo se ve o cómo pasa (con la escena visual que lo dibuja);
  un ejemplo concreto con números o una situación real; el error que comete casi todo el mundo; qué hacer en cambio; y el cierre.
- Cada escena CONTINÚA la anterior: retoma lo que se acaba de decir y avanza un paso. Sin saltar de tema, sin ideas sueltas.
  Usa conectores naturales cuando ayuden: "por ejemplo", "o sea", "por eso", "ojo", "entonces".
- Si aparece una sigla o un término técnico, se explica en la misma frase la primera vez que se dice.
- Lo que promete el gancho se cumple con contenido real dentro del video. Si el gancho dice "tres", el video muestra los tres.
- PROHIBIDO el relleno y el suspenso vacío: "espera", "falta lo más importante", "aquí viene lo peor", "quédate hasta el final",
  "no te lo vas a creer", "al final te revelo", "análisis completado", "detecté", "procesando". Tampoco repitas una idea con otras palabras.
- Escribe en español neutro y hablado, con frases cortas y completas, como habla una persona real (no como un sistema ni un anuncio).
- Nunca escribas en "voice" ni en pantalla nombres de partes del guion (gancho, desarrollo, pago, cierre) ni etiquetas en inglés.
- El cierre (última escena "cta") resume en una frase lo aprendido y su voz termina con: "${brand.cta.spoken}"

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
          { type: "stat", label: "ABIERTO", value: "24/7", title: "Este índice", accent: "nunca duerme", tone: "neutral",
            voice: "Hay un índice que nunca cierra. Ni fines de semana, ni feriados.", highlight: ["nunca", "duerme"] },
          { type: "text", label: "QUÉ ES", title: "Volatility 75:", accent: "un índice sintético",
            voice: "Se llama Volatility setenta y cinco. Es un índice sintético: no depende de ninguna empresa ni país.", highlight: ["sintético"] },
          { type: "stat", label: "VOLATILIDAD", value: "75%", title: "Movimientos", accent: "más grandes", tone: "bad",
            voice: "Simula una volatilidad del setenta y cinco por ciento. Traducción: se mueve fuerte y rápido.", highlight: ["setenta", "cinco", "rápido"] },
          { type: "candles", label: "EL RIESGO", title: "Sin stop loss", accent: "duele", showStop: true,
            voice: "Por eso, entrar sin stop loss en este índice es la forma más rápida de vaciar una cuenta.", highlight: ["stop", "loss"] },
          { type: "gauge", label: "MI RECOMENDACIÓN", title: "Arriesga máximo", value: "1–2%", needle: 0.15,
            voice: "Por eso, arriesga máximo uno o dos por ciento por operación, y practica primero.", highlight: ["uno", "dos", "practica"] },
          { type: "cta", title: "El broker que", accent: "recomiendo", keyword: brand.cta.keyword,
            voice: `Antes de arriesgar dinero, entiende el riesgo. ${brand.cta.spoken}`, highlight: [brand.cta.keyword.toLowerCase()] },
        ],
      },
    });
    const script = matchCharts(normalize(brand, humanizeDeep(data)));
    // Garantiza que la escena 1 diga el gancho ganador aunque el modelo lo haya parafraseado
    // (En la historia con diálogo el gancho lo dice un personaje con sus palabras: no se reemplaza)
    if (script.scenes[0] && hook.voice && opening.format !== "dialogo") script.scenes[0].voice = hook.voice;
    // Estilo editorial: el video abre SIEMPRE con el gráfico moviéndose (los primeros 2 segundos deciden si se quedan)
    if (style === "editorial" && script.scenes[0] && script.scenes[0].type !== "chart") script.scenes[0] = { ...script.scenes[0], type: "chart" } as Scene;
    if (opening.format === "dialogo") script.scenes = script.scenes.map((sc, i) => ({ ...sc, speaker: sc.speaker ?? (i % 2 ? "mentor" : "novato") }));
    // El robot no puede salir en todos los videos ni más de una vez: si sobra, pasa a ser un dibujo con la misma idea
    let mascots = 0;
    script.scenes = script.scenes.map((sc) => {
      if (sc.type !== "mascot") return sc;
      mascots++;
      return { ...sc, type: "icon", icon: "lightbulb", label: "TIP", tone: "neutral" } as Scene;
    });
    if (script.scenes[0] && script.scenes[0].type !== opening.type && opening.recent.includes(script.scenes[0].type))
      console.log(`  Inicio repetido (${script.scenes[0].type}); se pidió ${opening.type}`);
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
  // Marcas que solo dicen cosas verificables (MatFx): fuera las fórmulas que piden experiencias, montos o estadísticas inventadas
  const truth = (brand as Brand & { hooks?: { ban?: number[]; rules?: string[] } }).hooks;
  const formulas = HOOK_FORMULAS.filter((f) => !(truth?.ban ?? []).includes(f.id)).map((f) => `${f.id}. ${f.name}: ${f.template}  [pantalla: ${f.onScreen}]`).join("\n");
  const factsText = r.facts.map((f) => f.fact).join(" ");
  let best: (H & { score: number; verdict: string }) | null = null;
  let note = "";
  // Ganchos ya usados (90 días, cualquier estado): no se pueden repetir ni parafrasear
  const used = (await db.listVideos(brand.id, { since: new Date(Date.now() - 90 * 864e5).toISOString() }))
    .filter((x) => x.id !== videoId).map((x) => hookOf(x.script)).filter(Boolean);
  const usedList = used.slice(-40).map((h) => `- ${h.slice(0, 110)}`).join("\n");
  const starts = [...new Set(used.slice(-15).map((h) => h.toLowerCase().replace(/[¿¡,.:;!?"]/g, "").split(/\s+/).slice(0, 2).join(" ")).filter((x) => x.length > 3))];
  for (let round = 0; round < 2; round++) {
    const { data } = await askJSON<{ hooks: H[] }>({
      temperature: 1,
      system: `Eres el especialista en ganchos de ${brand.name}. Personaje de la voz: ${brand.voice.persona}. Audiencia: ${brand.audience}
Reglas de la marca:\n${brand.compliance.rules.map((x) => "- " + x).join("\n")}
Reglas de gancho:\n${[...HOOK_RULES, ...(truth?.rules ?? [])].map((x) => "- " + x).join("\n")}`,
      prompt: `Tema del video: ${r.topic} (formato ${brief.format}).
Datos verificados que puedes usar: ${r.facts.map((f) => f.fact).join(" | ")}
${feedback ? `Corrección de la revisión anterior: ${feedback}\n` : ""}${note}
${usedList ? `GANCHOS YA USADOS (prohibido repetirlos o decir lo mismo con otras palabras):\n${usedList}\n` : ""}${starts.length ? `PROHIBIDO empezar con estas palabras (ya se usaron mucho): ${starts.map((x) => `"${x}"`).join(", ")}. Tampoco "nadie te dice" ni "deja de".\n` : ""}
Fórmulas disponibles:\n${formulas}
${(brand.insights ?? []).filter((i) => i.startsWith("Nicho gancho:")).length ? `\nMoldes de gancho que están funcionando esta semana en el nicho (adapta la forma con palabras propias, nunca copies):\n${(brand.insights ?? []).filter((i) => i.startsWith("Nicho gancho:")).map((i) => "- " + i.slice(13).trim()).join("\n")}` : ""}

Escribe 3 ganchos con 3 fórmulas DISTINTAS que encajen de verdad con el tema. Cada uno: frase hablada de 5 a 12 palabras, con un número o algo concreto, algo en juego, y hablándole al espectador (tú). Sin saludos ni "en este video". Números con dígitos en la frase.
Devuelve JSON: {"hooks":[{"formula":"nombre de la fórmula","voice":"frase hablada","onScreen":"texto en pantalla, máx 6 palabras"}]}`,
      mock: { hooks: [{ formula: "Confesión de costo", voice: "Este error te vacía la cuenta demo en 10 minutos", onScreen: "ERROR DE 10 MINUTOS" }] },
    }).catch(() => ({ data: { hooks: [] as H[] } }));
    for (const h of data.hooks ?? []) {
      if (!h?.voice) continue;
      const st = h.voice.toLowerCase().replace(/[¿¡,.:;!?"]/g, "").split(/\s+/).slice(0, 2).join(" ");
      if (starts.includes(st) || /^(nadie te dice|deja de)\b/i.test(h.voice.replace(/^[¿¡]/, ""))) { note = `"${h.voice}" arranca igual que otros videos. Usa otro arranque.`; continue; }
      if (used.some((u) => jaccard(h.voice, u) >= 0.4)) { note = `"${h.voice}" ya se usó en otro video. Escribe ganchos nuevos.`; continue; }
      if (truth) {
        const both = `${h.voice} ${h.onScreen}`;
        // Experiencias propias inventadas ("me costó $250", "registré 20 días", "comparé 5 entradas")
        if (/(^|[^\p{L}])(me cost[oó]|perd[ií]|gan[eé]|registr[eé]|compar[eé]|prob[eé]|hice|oper[eé]|anotaba|me tomaba|me tom[oó]|mis primeros)(?![\p{L}\p{N}])/iu.test(both)) { note = `"${h.voice}" cuenta una experiencia propia que no se puede comprobar. Escribe uno que sea verdad para cualquiera.`; continue; }
        const pct = [...both.matchAll(/(\d+(?:[.,]\d+)?)\s?%/g)].map((m) => m[1]).filter((n) => !new RegExp(`(^|[^\\d])${n.replace(/[.,]/, "[.,]")}\\s?(%|por ciento)`).test(factsText) && !["1", "2", "5", "10", "75", "100"].includes(n));
        if (pct.length) { note = `"${h.voice}" usa un porcentaje (${pct.join(", ")}%) que no está en los datos verificados. No inventes estadísticas.`; continue; }
      }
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
/** El modelo a veces deja nombres de campos como texto en pantalla ("highlight", "accent"): se quitan. */
const FIELD_NAMES = /^(highlight|accent|title|label|value|keyword|tone|voice|items|texto|acento|resaltado)$/i;
function normalize(brand: Brand, s: Script): Script {
  for (const sc of s.scenes ?? []) for (const k of ["title", "accent", "label", "value"] as const) {
    const v = (sc as Record<string, unknown>)[k];
    if (typeof v === "string" && FIELD_NAMES.test(v.trim())) (sc as Record<string, unknown>)[k] = "";
  }
  const studio = brand.visual.style === "studio";
  const known = new Set(studio
    ? ["bigword", "serp", "webpage", "chat", "toggles", "compare", "stat", "phone", "checklist", "cta"]
    : ["hook", "stat", "cards", "drain", "candles", "terminal", "gauge", "text", "icon", "chart", "versus", "story", "photo", "cta"]);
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


/** Elige el tipo de la primera escena: distinto a los inicios de los últimos videos, para que no todos arranquen igual. */
async function pickOpening(brand: Brand, videoId: string, style: string) {
  const options: { type: string; hint?: string }[] = style === "studio"
    ? [{ type: "bigword" }, { type: "serp", hint: "la búsqueda en Google del cliente" }, { type: "chat", hint: "un mensaje real de un cliente" },
       { type: "webpage" }, { type: "compare" }, { type: "stat" }, { type: "phone" }, { type: "toggles" }]
    : [{ type: "chart", hint: "el patrón del tema dibujándose" }, { type: "stat", hint: "un número que sorprenda" },
       { type: "icon", hint: "un dibujo grande que resuma la idea" }, { type: "text", hint: "una pregunta o afirmación fuerte" },
       { type: "cards", hint: "las 2-3 piezas del tema" }, { type: "gauge" }, { type: "candles" }, { type: "terminal" }, { type: "hook" }];
  const recentVids = await db.listVideos(brand.id, { since: new Date(Date.now() - 30 * 864e5).toISOString() });
  const last = recentVids.filter((v) => v.id !== videoId && v.script?.scenes?.[0]).sort((a, b) => b.slot.localeCompare(a.slot)).slice(0, 5);
  const recent = last.map((v) => v.script!.scenes[0].type);
  const sequences = last.slice(0, 3).map((v) => `- ${v.script!.scenes.map((sc) => sc.type).join(" → ")}`).join("\n");
  // Formato viral del video: rota por peso (lo que mejor rinde sale más) y no repite el del video anterior
  const me = recentVids.find((v) => v.id === videoId);
  const prevFormats = last.map((v) => (v.brief as { viral?: string } | null)?.viral ?? "").filter(Boolean);
  const format: FormatId | null = style === "studio" ? null : ((me?.brief as { viral?: FormatId } | null)?.viral ?? await pickFormat(brand, videoId, prevFormats));
  let fmt = format;
  let remix: Awaited<ReturnType<typeof remixSource>> | null = null;
  if (fmt === "remix") {
    const used = recentVids.filter((v) => v.id !== videoId).map((v) => (v.brief as { remixOf?: string } | null)?.remixOf ?? "").filter(Boolean);
    remix = await remixSource(brand, used);
    if (!remix) fmt = "batalla"; // sin videos analizados todavía: otro formato
  }
  if (fmt && me && ((me.brief as { viral?: string } | null)?.viral !== fmt || remix))
    await db.updateVideo(videoId, { brief: { ...(me.brief ?? {}), viral: fmt, ...(remix ? { remixOf: remix.url } : {}) } as never });
  const mascotOk = !last.slice(0, 3).some((v) => v.script!.scenes.some((sc) => sc.type === "mascot"));
  const fresh = options.filter((o) => !recent.includes(o.type));
  const pool = fresh.length ? fresh : options;
  // Variedad estable por video (no al azar en cada reintento)
  const h = [...videoId].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  // Historia y batalla abren con su propia escena
  const first = fmt === "historia" ? { type: "story", hint: "el chat del principiante" }
    : style === "studio" ? null
    : style === "editorial" ? { type: "chart", hint: "el gráfico de V75 ya en movimiento desde el primer segundo, mostrando la situación del gancho" }
    : { type: "photo", hint: "una persona real con una emoción fuerte (preocupación, sorpresa, alivio) frente a su celular o laptop con un gráfico" };
  return { ...(first ?? pool[h % pool.length]), recent, sequences, mascotOk, format: fmt, remix };
}
