/**
 * Formatos virales que rotan. Salen del estudio de los Shorts que más funcionan en el nicho.
 * Cada video del día se "empaqueta" en uno de estos formatos (el tema lo sigue decidiendo el Director/la serie).
 * El Analista mide cada semana qué formato rinde más y le da más peso (formatos.json).
 */
import { db } from "./db.js";
import type { Brand } from "./types.js";

export type FormatId = "cine" | "clase" | "batalla" | "historia" | "dialogo" | "dilema" | "reto" | "remix" | "promo";

export const FORMATS: Record<FormatId, { name: string; rule: string }> = {
  cine: {
    name: "Cine con frase fuerte",
    rule: `FORMATO CINE (copiado de los Shorts de MatFx con más vistas, como "¿Qué tipo de trader eres?"): video corto de 5 escenas y 55 a 70 palabras habladas (este formato manda sobre el número de escenas y palabras de las reglas generales). Escenas 1, 2 y 4 son "photo": una persona real en una situación del tema con una emoción clara (frustración frente al celular, calma con su plan, sorpresa), y cada una lleva UNA frase fuerte en pantalla de máximo 5 palabras. Aquí sí puede haber dos "photo" seguidas. La escena 3 es un "chart" o "candles" que muestra la idea en el gráfico. Una sola idea en todo el video, dicha simple para alguien que nunca operó. Gancho: una pregunta o verdad incómoda que haga pensar "ese soy yo". Antes del cierre, la frase para mandárselo a un amigo. Última escena: el cierre de la marca.`,
  },
  clase: {
    name: "Clase rápida",
    rule: `FORMATO CLASE: explica el tema paso a paso con al menos 1 escena "chart" que lo dibuje. Revelación por capas: el gráfico empieza limpio y se va llenando.`,
  },
  batalla: {
    name: "Batalla",
    rule: `FORMATO BATALLA: el video gira alrededor de una escena "versus" en la escena 2 o 3 (principiante vs institucional aplicado a ESTE tema). El gancho plantea quién gana; la voz narra la carrera mientras pasa; el cierre pregunta "¿tú cuál de los dos eres?" y luego termina con el cierre de la marca.`,
  },
  historia: {
    name: "Historia en chat",
    rule: `FORMATO HISTORIA: arranca con una escena "story" (chat de WhatsApp): el principiante le escribe desesperado a su mentor por algo que le pasó con ESTE tema (ej. "bro compré y se fue abajo 😭", "me sacaron del stop otra vez"), 3 a 5 mensajes cortos, con emojis y lenguaje real. Luego el mentor lo explica con una escena "chart" o "versus". La voz cuenta la historia en tercera persona ("Esto le pasó a…") o lee el chat con naturalidad. Cierre: "¿te ha pasado?" y el cierre de la marca.`,
  },
  dialogo: {
    name: "Historia con diálogo",
    rule: `FORMATO HISTORIA CON DIÁLOGO (como los videos de historias que se hacen virales): una escena corta entre dos personajes que hablan entre ellos, NO un narrador. Cada escena lleva "speaker" ("novato" o "mentor"; también vale "mamá" o "amigo" si la historia lo pide) y su "voice" es SOLO lo que dice ese personaje, en primera persona y con lenguaje real ecuatoriano/latino. La escena 1 lleva además "time" con la hora de la situación (ej. "5:12 AM", "11:47 PM") y abre con un conflicto que engancha ("¿Por qué sigues despierto?", "Bro, me volvieron a sacar del stop"). Alternan personajes; el visual de cada escena dibuja lo que se dice (chart del concepto, story, versus, stat). El mentor explica ESTE tema en palabras simples. Antes del cierre, el novato o el mentor dice la frase para mandárselo a alguien. Última escena (cta, speaker "mentor"): el cierre de la marca.`,
  },
  dilema: {
    name: "Dilema A o B",
    rule: `FORMATO DILEMA: en los primeros 3 segundos plantea dos opciones sobre ESTE tema ("¿Compras en la ruptura o esperas la barrida?") y pide al espectador que elija antes de seguir ("elige una antes de seguir"). Luego muestra en el gráfico cuál era la correcta y por qué. Cierre: "¿cuál elegiste?" y el cierre de la marca.`,
  },
  remix: {
    name: "Remix de un viral",
    rule: `FORMATO REMIX: haz TU versión de un video que se hizo viral en el nicho (abajo va desarmado). Toma el mismo tema, la misma promesa, la misma estructura por tramos y el mismo tipo de gancho y de apertura, pero escribe TODO con palabras propias y el estilo de la marca: prohibido copiar frases textuales del original. Mejóralo: más claro, con el gráfico que lo dibuja y cierra con el cierre de la marca.`,
  },
  promo: {
    name: "Promo del broker",
    rule: `FORMATO PROMO (de vez en cuando): un video que muestra por qué recomendamos este broker para practicar. Elige 1 o 2 datos de la lista de DATOS DEL BROKER y cuéntalos de forma concreta y visual (ej. un "stat" con el depósito mínimo, "cards" con los métodos de retiro, "phone" o "icon" con la cuenta demo). Usa SOLO esos datos, tal como están: no inventes cifras, no digas "instantáneo" para retiros al banco, no prometas ganancias. Somos afiliados, no el broker: habla como alguien que lo usa y lo recomienda. Siempre menciona que se practica primero en demo y que el trading tiene riesgo. Cierre: el cierre de la marca.`,
  },
  reto: {
    name: "Reto con cifra chica",
    rule: `FORMATO RETO: aterriza ESTE tema con una cifra chica y real (cuenta demo de $100, riesgo de $1 por operación, 10 operaciones) y una respuesta que va contra lo que la gente espera. Nunca prometas ganancias ni muestres resultados inventados: todo es en demo y como ejemplo. Cierre: "¿tú qué harías con $100?" y el cierre de la marca.`,
  },
};

// "clase" (el formato anterior) queda apagado a pedido de Mateo: solo formatos virales
const DEFAULT_WEIGHTS: Record<FormatId, number> = { cine: 4, clase: 0, batalla: 2, historia: 2, dialogo: 2.5, dilema: 1.5, reto: 1, remix: 2, promo: 1 };

export async function formatWeights(brand: Brand): Promise<Record<FormatId, number>> {
  const saved = await db.readJSON<{ weights?: Record<FormatId, number> }>(`insights/${brand.id}/formatos.json`).catch(() => null);
  return { ...DEFAULT_WEIGHTS, ...(saved?.weights ?? {}), cine: Math.max(4, saved?.weights?.cine ?? 0), clase: 0 };
}

/** Elige el formato del video: por peso, sin repetir el del video anterior; estable por video (no cambia en reintentos). */
export async function pickFormat(brand: Brand, videoId: string, previous: string[]): Promise<FormatId> {
  const w = await formatWeights(brand);
  // En el estilo editorial (sin personajes) no van los formatos de diálogo, chat ni batalla
  const skip: FormatId[] = (brand.visual as { style?: string })?.style === "editorial" ? ["historia", "dialogo", "batalla"] : [];
  const ids = (Object.keys(FORMATS) as FormatId[]).filter((id) => id !== previous[0] && w[id] > 0 && !skip.includes(id));
  const total = ids.reduce((a, id) => a + w[id], 0);
  const h = ([...videoId].reduce((a, c) => (a * 131 + c.charCodeAt(0)) >>> 0, 17) % 10000) / 10000;
  let acc = 0;
  for (const id of ids) { acc += w[id] / total; if (h <= acc) return id; }
  return ids[ids.length - 1] ?? "clase";
}

/** Video viral (del Explorador) para remixar: el de mayor "sorpresa" que todavía no se usó. */
export async function remixSource(brand: Brand, usedUrls: string[]) {
  const pb = await db.readJSON<{ hallazgos?: { url: string; title: string; account: string; views?: number; outlier: number; breakdown?: Record<string, unknown> }[] }>(`insights/${brand.id}/explorador.json`).catch(() => null);
  return (pb?.hallazgos ?? []).filter((h) => h.breakdown && !usedUrls.includes(h.url)).sort((a, b) => b.outlier - a.outlier)[0] ?? null;
}
