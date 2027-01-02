/**
 * Ganchos: 26 fórmulas + puntaje de gancho + humanizador, adaptados al español.
 *
 * Basado en "instagram-agent-skill" de Jake Schincariol (hooks.json, hookscore.py, humanize.py),
 * licencia MIT: https://github.com/Jakeschincariol/instagram-agent-skill
 * Copyright (c) 2026 Jake Schincariol. Se adaptaron las plantillas y las listas de palabras al español.
 *
 * Qué mide el puntaje: 5 propiedades de texto que comparten los ganchos que retienen
 * (largo decible en ~2 s, algo concreto, algo en juego, lo interesante al inicio, hablarle a alguien).
 * Qué NO es: un predictor de vistas. Sirve para descartar ganchos flojos, no para elegir entre dos buenos.
 */

export const HOOK_FORMULAS: { id: number; name: string; template: string; onScreen: string }[] = [
  { id: 1, name: "Confesión de costo", template: "{Monto exacto} es lo que me costó {un error}.", onScreen: "ERROR DE $500" },
  { id: 2, name: "Orden negativa", template: "Deja de {acción común}. Haz {alternativa} en su lugar.", onScreen: "DEJA DE HACER ESTO" },
  { id: 3, name: "Nadie te dice", template: "Nadie te dice que {verdad incómoda sobre lo que quieren}.", onScreen: "NADIE TE LO DICE" },
  { id: 4, name: "El reemplazo", template: "{Esto} reemplazó a {algo caro} por {precio}.", onScreen: "$2.000 → $12" },
  { id: 5, name: "Colapso de tiempo", template: "Esto antes me tomaba {mucho tiempo}. Ahora toma {poco}.", onScreen: "5 HORAS → 20 MIN" },
  { id: 6, name: "El recibo", template: "Hice {cosa} durante {N días}. Estos son los números reales.", onScreen: "60 DÍAS. NÚMEROS REALES" },
  { id: 7, name: "Mal y bien", template: "Estás haciendo {cosa} mal, y no es tu culpa. {El arreglo}.", onScreen: "LO ESTÁS HACIENDO MAL" },
  { id: 8, name: "Filtración interna", template: "Pasé {N años} {dentro de eso}. Esto es lo que nunca decimos.", onScreen: "6 AÑOS ADENTRO" },
  { id: 9, name: "Róbate esto", template: "Róbate este {recurso}. Me tomó {tiempo} dejarlo bien.", onScreen: "RÓBATE ESTO" },
  { id: 10, name: "Si te pasa esto, mira", template: "Si {situación concreta}, esto lo arregla en {poco tiempo}.", onScreen: "¿TE PASA ESTO?" },
  { id: 11, name: "Lista con favorito", template: "{N} {cosas} que {resultado}. La número {k} nadie la usa.", onScreen: "5 COSAS. LA #4 ES LA CLAVE" },
  { id: 12, name: "La objeción", template: "\"{Objeción que dicen de verdad}.\" Bien. Esta versión funciona igual.", onScreen: "\"NO TENGO TIEMPO\"" },
  { id: 13, name: "Antes y después", template: "{Lo viejo}. {Lo nuevo}. {Una frase con la palanca}.", onScreen: "ANTES / AHORA" },
  { id: 14, name: "El llamado", template: "{Grupo concreto}, esto es lo que llevan ignorando.", onScreen: "DENTISTAS DE QUITO" },
  { id: 15, name: "Registro de fracasos", template: "Mis primeros {N} {intentos} no sirvieron. Esto cambió en el {N+1}.", onScreen: "47 FRACASOS Y LUEGO ESTO" },
  { id: 16, name: "La pregunta textual", template: "\"{Pregunta tal cual la hacen}\": me la hacen cada semana.", onScreen: "ME LO PREGUNTAN SIEMPRE" },
  { id: 17, name: "Cara a cara", template: "{A} contra {B}. Probé los dos {tiempo} y uno arrasó.", onScreen: "A vs B" },
  { id: 18, name: "Demo en frío", template: "{Empieza ya haciendo la cosa}. Mira lo que pasa.", onScreen: "MIRA ESTO" },
  { id: 19, name: "La fecha límite", template: "{Algo} cambia el {fecha}. Haz {acción} antes.", onScreen: "ANTES DEL VIERNES" },
  { id: 20, name: "Permiso", template: "No necesitas {lo que todos dicen que necesitas}.", onScreen: "NO NECESITAS ESTO" },
  { id: 21, name: "Empezar a media frase", template: "…y ahí fue cuando {el giro}.", onScreen: "Y AHÍ PASÓ" },
  { id: 22, name: "Dicho al revés", template: "{Dicho conocido, invertido}.", onScreen: "EL QUE ARRIESGA PIERDE" },
  { id: 23, name: "La estadística", template: "El {N}% de {grupo} {dato sorprendente}.", onScreen: "EL 80% PIERDE" },
  { id: 24, name: "La revelación", template: "Este es el nuevo {algo}.", onScreen: "EL NUEVO" },
  { id: 25, name: "Resultado ajeno", template: "Hubo un {persona} que {resultado} en {tiempo}.", onScreen: "EN UN MES" },
  { id: 26, name: "El superlativo", template: "La forma más {rápida / barata / segura} de {algo} es {respuesta}.", onScreen: "LA MÁS RÁPIDA" },
  { id: 27, name: "Pregunta directa", template: "¿{Haces esto concreto} cuando {situación}? {Lo que te cuesta, dicho en simple}.", onScreen: "¿TU STOP ESTÁ AQUÍ?" },
  { id: 28, name: "Así se ve", template: "Así se ve {el error o el patrón} en el gráfico de {mercado}.", onScreen: "ASÍ SE VE" },
  { id: 29, name: "La cuenta simple", template: "Si arriesgas {N}% por operación y pierdes {M} seguidas, tu cuenta queda en {el resultado exacto de multiplicar}.", onScreen: "10 PÉRDIDAS AL 10%" },
];

export const HOOK_RULES = [
  "Escribe la frase hablada y el texto en pantalla por separado. En pantalla, máximo 6 palabras.",
  "Sin introducción: el video empieza en la frase que normalmente dirías en el segundo seis.",
  "Di el número. 'Mucho' no es un número.",
  "Si el gancho le sirve a cualquiera del nicho, no es tu gancho: pon lo que solo esta marca puede decir.",
  "El gancho promete algo: entrégalo antes de la mitad o se pierde la retención.",
  "No prometas listas ('3 errores', 'el tercero…') a menos que el video muestre todos los puntos uno por uno.",
  "Habla como persona, no como sistema: nada de 'análisis completado', 'detecté', 'procesando'.",
  "El gancho NUNCA revela la solución ni la respuesta: plantea el problema, el costo o la pregunta. La respuesta llega después.",
];

/* ---------------- puntaje ---------------- */
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const WORD_RE = /[\p{L}0-9$%'’-]+/gu;
const words = (t: string) => (t.replace(/(?<=\d)[.,](?=\d)/g, "").match(WORD_RE) ?? []);

const NUMBER_RE = /\$\s?\d[\d.,]*|\b\d[\d.,]*\s?(%|k\b|x\b|h\b|horas?\b|min\b|minutos?\b|dias?\b|días?\b|semanas?\b|meses?\b|años?\b)?/giu;
const SPOKEN_NUMBERS = new Set(("cero dos tres cuatro cinco seis siete ocho nueve diez once doce quince veinte treinta cuarenta cincuenta sesenta setenta ochenta noventa cien ciento mil millon millones docena mitad doble triple").split(" "));
const MONEY_WORDS = new Set(("dolares dolar plata por ciento porciento centavos ganancia ganancias sueldo arriendo ventas clientes pacientes citas").split(" "));
const STAKES = new Set((
  "deja dejes nunca mal error errores perdi perdiste pierdes pierde perder perdida costo cuesta cuestan quiebra quebro fallo falla fracaso " +
  "nadie no ni jamas peor odio odias estafa mentira mienten verdad secreto oculto escondido robo roba antes hasta sin solo " +
  "pero excepto problema riesgo peligro cuidado ojo arrepient deberias todavia ya contra vs realmente gratis pagas pagaste " +
  "vacia vacian quema quemas pierden ignoras ignoran prohibido nunca"
).split(" "));
const WEAK_OPENERS = ["hola", "bueno", "ok", "oye", "chicos", "amigos", "bienvenid", "hoy", "basicamente", "honestamente", "mira", "escucha",
  "quiero", "te voy", "les voy", "voy a", "en este video", "en el video de hoy", "sabias que", "alguna vez", "una de las", "hay ", "esto es", "como "];
const IMPERATIVES = new Set("deja roba copia borra prueba mira lee guarda usa haz escribe manda toma empieza nunca evita revisa activa".split(" "));
const DEALBREAKERS: [RegExp, string][] = [
  [/^\s*(no (hagas|des) scroll|deja de deslizar)/i, "Pide atención en vez de ganarla"],
  [/\b(en (este|el) (video|reel)( de hoy)?|te voy a (mostrar|enseñar)|hoy te (explico|cuento|enseño))\b/i, "Introducción de video: empieza en lo interesante"],
  [/^\s*(hola|que tal|bienvenid)/i, "Saludo"],
  [/(^|\s)#\w+/, "Hashtag en el gancho"],
];

const clamp = (n: number) => Math.max(0, Math.min(100, n));

export function scoreHook(text: string) {
  const w = words(text);
  const low = w.map((x) => norm(x).replace(/['’]/g, ""));
  const n = w.length;
  // 1) largo: 5–12 palabras se dicen en ~2–4 s
  let length = n >= 5 && n <= 12 ? 100 : n < 5 ? clamp(100 - (5 - n) * 20) : clamp(100 - (n - 12) * 11);
  if (text.trim().length > 70) length = clamp(length - 12);
  // 2) concreto: números, montos, nombres propios
  const nums = (text.match(NUMBER_RE) ?? []).filter((x) => x.trim());
  const propers = w.slice(1).filter((x) => /^\p{Lu}\p{Ll}{2,}/u.test(x));
  const spoken = low.filter((x) => SPOKEN_NUMBERS.has(x) || MONEY_WORDS.has(x));
  const hits = nums.length + propers.length + spoken.length;
  const specificity = hits === 0 ? 15 : clamp(45 + hits * 30);
  // 3) algo en juego
  const stakeHits = new Set(low.filter((x) => STAKES.has(x) || [...STAKES].some((s) => s.length > 5 && x.startsWith(s))));
  if (/\$\s?\d/.test(text)) stakeHits.add("$");
  const stakes = stakeHits.size === 0 ? 20 : stakeHits.size === 1 ? 70 : 100;
  // 4) lo interesante al principio
  const opener = low.slice(0, 4).join(" ");
  const weak = WEAK_OPENERS.find((o) => opener.startsWith(norm(o)));
  const payload = low.findIndex((x, i) => STAKES.has(x) || SPOKEN_NUMBERS.has(x) || MONEY_WORDS.has(x) || /^\$?\d/.test(w[i]) || (i > 0 && /^\p{Lu}\p{Ll}{2,}/u.test(w[i])));
  let frontload = payload < 0 ? 30 : payload <= 3 ? 100 : payload <= 6 ? 70 : 40;
  if (weak) frontload = clamp(frontload - 30);
  // 5) le habla a alguien
  const t = ` ${norm(text)} `;
  const address = /\b(tu|tus|te|ti|tienes|haces|estas|usted|ustedes|tuyo|pierdes|sabes|quieres|necesitas)\b/.test(t) ? 100
    : IMPERATIVES.has(low[0] ?? "") ? 90
    : /\b(yo|mi|me|nosotros|nuestro)\b/.test(t) ? 70 : 35;

  const parts = { length, specificity, stakes, frontload, address };
  const vals = Object.values(parts);
  const flags = DEALBREAKERS.filter(([re]) => re.test(text)).map(([, m]) => m);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const score = Math.round(clamp(mean * 0.6 + Math.min(...vals) * 0.4 - flags.length * 15));
  const verdict = score >= 70 && Math.min(...vals) >= 55 && !flags.length ? "FUERTE" : score >= 50 ? "OK" : "DÉBIL";
  const weakest = (Object.entries(parts).sort((a, b) => a[1] - b[1])[0] ?? ["", 0])[0];
  return { score, verdict, parts, flags, weakest };
}

/* ---------------- humanizador ---------------- */
// Caracteres que un teclado humano no escribe (marcas de agua de IA, espacios raros).
const INVISIBLE = /[​-‏‪-‮⁠-⁤﻿­]|[\u{E0000}-\u{E007F}]/gu;
// Muletillas típicas de texto generado por IA en español.
const SLOP: [RegExp, string][] = [
  [/\ben el (vertiginoso|cambiante|dinámico) mundo (actual|de hoy|del [\p{L} ]+)\b,?\s*/giu, ""],
  [/\b(sumérgete|adéntrate) en\b/giu, "mira"],
  [/\bdesbloquea(r)? (todo )?(el|tu) potencial\b/giu, "mejora"],
  [/\b(revolucionar|revoluciona)\b/giu, "cambia"],
  [/\bpotenciar (al máximo )?/giu, "mejorar "],
  [/\bpotencia (al máximo )?/giu, "mejora "],
  [/\bno es solo ([^.,]+?), es\b/giu, "es más que $1:"],
  [/\b(sin lugar a dudas|cabe destacar que|es importante (destacar|mencionar|recordar) que)\b,?\s*/giu, ""],
  [/\b(en conclusión|en resumen),?\s*/giu, ""],
  [/\btestimonio de\b/giu, "prueba de"],
];

// Relleno y frases de "sistema" que hacen que el video suene a robot o a clickbait vacío.
export const FILLER: RegExp[] = [
  /\bespera(,|\.)? (que )?(falta|esto|aqu[ií]|viene|lo m[aá]s)/iu,
  /\bfalta lo m[aá]s importante\b/iu,
  /\b(pero )?aqu[ií] viene lo (peor|mejor|bueno|importante)\b/iu,
  /\bqu[eé]date hasta el final\b/iu,
  /\bno te lo vas a creer\b/iu,
  /\b(an[aá]lisis|pago|proceso|escaneo|diagn[oó]stico) completado\b/iu,
  /\b(detect[eé]|procesando|calculando|iniciando sistema)\b/iu,
  /\b(bucle abierto|re-?gancho|open ?loop|payoff|hook)\b/iu,
  /(^|\s)\/\/\s*\w+/u,
  /\bal final (te )?revelar[eé]\b/iu,
  /\by el tercero es el que\b/iu,
];
/** Frases de relleno encontradas en un texto (vacío si está limpio). */
export function findFiller(text: string): string[] {
  return FILLER.map((re) => text.match(re)?.[0]).filter((x): x is string => !!x);
}

/** Limpia texto (voz, captions, títulos): invisibles, rayas largas y muletillas de IA. */
export function humanize(s: string): string {
  let out = s.normalize("NFC").replace(INVISIBLE, "");
  out = out.replace(/\s*—\s*/g, ", ").replace(/\s–\s/g, ", ");
  for (const [re, rep] of SLOP) out = out.replace(re, rep);
  out = out.replace(/ ,/g, ",").replace(/,\s*,/g, ",").replace(/\s{2,}/g, " ").replace(/^,\s*/, "").trim();
  return out && s.trim()[0] === s.trim()[0]?.toUpperCase() ? out[0].toUpperCase() + out.slice(1) : out;
}

/** Aplica humanize a todos los strings de un objeto (guion, copy). */
export function humanizeDeep<T>(v: T): T {
  if (typeof v === "string") return humanize(v) as T;
  if (Array.isArray(v)) return v.map(humanizeDeep) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, humanizeDeep(x)])) as T;
  return v;
}
