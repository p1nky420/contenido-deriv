import { db } from "../db.js";
import { askJSON, watchVideoJSON } from "../llm.js";
import { say, work } from "../office.js";
import { igFor, reelsOf } from "../publish/instagram.js";
import { searchNiche, ytFor } from "../publish/youtube.js";
import type { Brand } from "../types.js";

/**
 * Explorador: una vez por semana busca los Shorts y Reels que mejor funcionan en el nicho,
 * los MIRA con IA, los desarma (gancho, primera imagen, estructura, ritmo, cierre) y saca patrones.
 * Se replica la ESTRUCTURA de lo que funciona, nunca el contenido: el Director y el Guionista lo usan con palabras propias.
 */
export type Breakdown = {
  gancho_voz: string; gancho_pantalla: string; primera_imagen: string; duracion_s: number; cortes_por_10s: number;
  estructura: string[]; cierre: string; tono: string; por_que_funciona: string; idea_para_nosotros: string;
};
export type Find = { source: "youtube" | "instagram"; url: string; title: string; account: string; views?: number; likes: number; comments: number; outlier: number; published?: string; breakdown?: Breakdown };
export type Playbook = {
  semana: string; patrones: string[]; ganchos_modelo: string[]; aperturas: string[]; duracion_ideal: string; temas_calientes: string[]; evitar: string[];
  hallazgos: Find[]; saltadas?: string[]; horas_virales?: Record<string, number>;
};

const PROMPT = `Eres un analista de contenido viral. Mira este video corto completo (imagen y audio) y desármalo.
Devuelve SOLO JSON:
{"gancho_voz":"lo que se dice en los primeros 3 segundos, literal","gancho_pantalla":"texto en pantalla de los primeros 3 segundos",
"primera_imagen":"qué se ve en el primer segundo, en una frase","duracion_s":número,"cortes_por_10s":número aproximado de cambios de plano o de imagen cada 10 segundos,
"estructura":["0-3s: …","3-10s: …","…"] (4 a 7 tramos, qué pasa en cada uno),
"cierre":"cómo termina y qué le pide al público","tono":"cómo habla (cercano, serio, polémico, etc.)",
"por_que_funciona":"2 frases concretas sobre por qué retiene",
"idea_para_nosotros":"cómo adaptar la ESTRUCTURA (no el contenido) a un canal educativo de trading para principiantes en español, sin cara, con personas generadas por IA y gráficos, en palabras simples (sin jerga y sin usar la palabra ICT)"}`;

export async function explore(brand: Brand) {
  const ex0 = (brand as Brand & { explorer?: { queries?: string[]; accounts?: string[] } }).explorer ?? {};
  // Estudio profundo (a pedido): 90 días, más búsquedas (español e inglés) y más videos analizados
  const deep = process.env.EXPLORE_DEEP === "1";
  const ex = deep ? { ...ex0, queries: [...(ex0.queries ?? []),
    "trading shorts viral", "forex trading tips shorts", "smart money concepts shorts", "liquidity sweep trading", "trading psychology shorts",
    "trading en español shorts", "forex en español", "cómo operar trading", "errores de trading principiantes", "trader pov"] } : ex0;
  // Cada día: lo que se hizo viral en los últimos 3 días (lo de ahora, no lo de hace un mes)
  const days = deep ? 90 : Number(process.env.EXPLORE_DAYS || 3);
  const nYt = deep ? 14 : 6;
  return work(brand.id, "investigador", "Explorando qué funciona en el nicho esta semana", async () => {
    const finds: Find[] = [];
    let skipped: string[] = [];

    // 1) YouTube: Shorts de los últimos 30 días que superan por mucho a su propio canal
    const yt = await ytFor(brand);
    if (yt && ex.queries?.length) {
      const shorts = await searchNiche(yt, ex.queries, days).catch((e) => { console.log(`  YouTube: ${(e as Error).message}`); return []; });
      // Solo videos del nicho (las búsquedas generales traen bailes y unboxings virales que no sirven de modelo)
      // Filtro estricto: palabras de trading de verdad, y nada en alfabetos que no sean latinos (videos de otros países y temas)
      const NICHE = /\btrad(e|er|ers|ing|ear|eo)\b|forex|volatil|\bv75\b|sint[eé]tic|synthetic|deriv|scalp|velas|candlestick|smart money|\bsmc\b|liquidez|liquidity|stop ?loss|apalanc|price action|acci[oó]n del precio|cuenta demo|prop ?firm|fondeo|soporte y resistencia|gesti[oó]n de riesgo|risk management/i;
      const FOREIGN = /[\u0400-\u04ff\u0590-\u06ff\u0900-\u0dff\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
      for (const v of shorts.filter((x) => NICHE.test(x.title) && !FOREIGN.test(`${x.title} ${x.channel}`))) {
        const outlier = v.views / Math.max(v.subs, 1000);
        finds.push({ source: "youtube", url: v.url, title: v.title, account: v.channel, views: v.views, likes: v.likes, comments: v.comments, outlier, published: v.published });
      }
    }
    // 2) Instagram: Reels de cuentas de referencia que superan el promedio de su cuenta
    const ig = igFor(brand);
    if (ig && ex.accounts?.length) {
      const { reels, skipped: sk } = await reelsOf(ig, ex.accounts);
      skipped = sk;
      const byAcc = new Map<string, typeof reels>();
      for (const r of reels) byAcc.set(r.account, [...(byAcc.get(r.account) ?? []), r]);
      for (const list of byAcc.values()) {
        const eng = (r: (typeof reels)[number]) => r.likes + 3 * r.comments;
        const avg = list.reduce((a, r) => a + eng(r), 0) / Math.max(list.length, 1);
        for (const r of list) finds.push({ source: "instagram", url: r.url, title: r.caption.split("\n")[0].slice(0, 90), account: r.account, likes: r.likes, comments: r.comments, outlier: eng(r) / Math.max(avg, 1), ...(r.mediaUrl ? { mediaUrl: r.mediaUrl } as object : {}) });
      }
    }
    if (!finds.length) throw new Error("No encontré videos para analizar (revisa YouTube conectado y la lista de cuentas)");

    // 3) Los mejores: 6 de YouTube y 4 de Instagram con más "sorpresa" respecto a su cuenta
    const top = [
      // La mitad por "sorpresa" respecto a su canal y la mitad por vistas absolutas (los más virales del todo)
      ...(() => {
        const yts = finds.filter((f) => f.source === "youtube" && (f.views ?? 0) >= (deep ? 5000 : 1500));
        const byOut = [...yts].sort((a, b) => b.outlier - a.outlier).slice(0, Math.ceil(nYt / 2));
        const byViews = [...yts].sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).filter((f) => !byOut.includes(f)).slice(0, Math.floor(nYt / 2));
        return [...byOut, ...byViews];
      })(),
      ...finds.filter((f) => f.source === "instagram").sort((a, b) => b.outlier - a.outlier).slice(0, 4),
    ];
    for (const f of top) {
      try {
        if (f.source === "youtube") {
          f.breakdown = await watchVideoJSON<Breakdown>({ youtubeUrl: f.url.replace("/shorts/", "/watch?v=") }, PROMPT, mockBreakdown());
        } else {
          const mediaUrl = (f as Find & { mediaUrl?: string }).mediaUrl;
          if (!mediaUrl) continue;
          const buf = Buffer.from(await (await fetch(mediaUrl)).arrayBuffer());
          if (buf.length > 18e6) continue;
          f.breakdown = await watchVideoJSON<Breakdown>({ bytes: buf, mimeType: "video/mp4" }, PROMPT, mockBreakdown());
        }
      } catch (e) { console.log(`  No pude analizar ${f.url}: ${(e as Error).message.slice(0, 120)}`); }
      delete (f as Find & { mediaUrl?: string }).mediaUrl;
    }
    const analyzed = top.filter((f) => f.breakdown);
    // Si la IA no pudo ver ningún video (saturada), igual se aprende de títulos y textos de los videos top
    const basis = analyzed.length
      ? analyzed.map((f, i) => `#${i + 1} ${f.source} · ${f.account} · ${f.views ? f.views + " vistas · " : ""}${f.outlier.toFixed(1)}x su promedio\n${JSON.stringify(f.breakdown)}`).join("\n\n")
      : top.map((f, i) => `#${i + 1} ${f.source} · ${f.account} · ${f.views ? f.views + " vistas · " : ""}${f.outlier.toFixed(1)}x su promedio · título/texto: "${f.title}"`).join("\n");
    if (!analyzed.length) await say(brand.id, "investigador", "Explorador: la IA no pudo ver los videos hoy (saturada). Saco patrones de sus títulos y reintento la semana que viene.");

    // 4) Patrones de la semana
    const { data } = await askJSON<Omit<Playbook, "semana" | "hallazgos">>({
      system: `Eres el estratega de contenido de ${brand.name} (${brand.niche}). Sacas patrones accionables de videos que funcionan, para replicar su ESTRUCTURA con contenido propio. Nunca propones copiar textos.`,
      prompt: `Estos son los videos cortos que mejor funcionaron esta semana en el nicho, ya desarmados:
${basis}

Devuelve SOLO JSON:
{"patrones":["5 a 7 patrones concretos y medibles que se repiten en los que funcionan"],
"ganchos_modelo":["5 MOLDES de gancho con huecos, ej: '¿Por qué [concepto] falla el [número]% de las veces?'"],
"aperturas":["3 a 4 formas de abrir el primer segundo que funcionaron"],
"duracion_ideal":"rango en segundos y por qué",
"temas_calientes":["3 a 5 temas del nicho que hoy están pegando"],
"evitar":["2 a 4 cosas que NO conviene hacer"]}`,
      mock: { patrones: ["(prueba) Gancho con pregunta directa en el primer segundo"], ganchos_modelo: ["¿Por qué [x] falla?"], aperturas: ["Gráfico en movimiento"], duracion_ideal: "25-35 s", temas_calientes: ["Liquidez"], evitar: ["Intros lentas"] },
      temperature: 0.4,
    });
    // A qué hora (Ecuador) se publicaron los virales del nicho: el Analista lo usa para mover los horarios
    const horas: Record<string, number> = {};
    for (const f of finds) {
      if (!f.published || (f.views ?? 0) < 1000) continue;
      const h = new Date(f.published).toLocaleTimeString("en-GB", { timeZone: brand.timezone, hour: "2-digit", hour12: false }).slice(0, 2);
      horas[h] = (horas[h] ?? 0) + Math.log10(f.views ?? 1);
    }
    const playbook: Playbook = { semana: new Date().toISOString().slice(0, 10), ...data, hallazgos: top, saltadas: skipped, horas_virales: horas };
    const prevHoras = (await db.readJSON<{ horas?: Record<string, number>; muestras?: number }>(`insights/${brand.id}/horas-virales.json`).catch(() => null)) ?? {};
    const acc: Record<string, number> = { ...(prevHoras.horas ?? {}) };
    for (const [h, w] of Object.entries(horas)) acc[h] = +((acc[h] ?? 0) * 0.9 + w).toFixed(2);
    await db.saveJSON(`insights/${brand.id}/horas-virales.json`, { fecha: playbook.semana, horas: acc, muestras: (prevHoras.muestras ?? 0) + Object.keys(horas).length });
    await db.saveJSON(`insights/${brand.id}/explorador.json`, playbook);

    // El Director y el Guionista leen estos aprendizajes (junto con los del Analista)
    const current = (brand.insights ?? []).filter((i) => !i.startsWith("Nicho:"));
    await db.setBrandInsights(brand.id, [
      ...current,
      ...data.patrones.slice(0, 5).map((p) => `Nicho: ${p}`),
      `Nicho: duración ideal ${data.duracion_ideal}`,
      ...data.ganchos_modelo.slice(0, 5).map((g) => `Nicho gancho: ${g}`),
      ...data.aperturas.slice(0, 3).map((a) => `Nicho apertura: ${a}`),
      ...data.temas_calientes.slice(0, 4).map((t) => `Nicho tema: ${t}`),
    ]);
    await say(brand.id, "investigador", `Explorador: analicé ${analyzed.length} videos top del nicho. Patrones nuevos listos para el Director y el Guionista.`);
    return playbook;
  });
}

function mockBreakdown(): Breakdown {
  return { gancho_voz: "(prueba)", gancho_pantalla: "", primera_imagen: "", duracion_s: 30, cortes_por_10s: 4, estructura: [], cierre: "", tono: "", por_que_funciona: "", idea_para_nosotros: "" };
}
