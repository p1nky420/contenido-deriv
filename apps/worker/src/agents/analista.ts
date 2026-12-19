import { db } from "../db.js";
import { askJSON } from "../llm.js";
import { work } from "../office.js";
import { retention, stats, ytFor } from "../publish/youtube.js";
import { igFor, reelStats } from "../publish/instagram.js";
import { FORMATS, formatWeights, type FormatId } from "../formats.js";
import { say } from "../office.js";
import type { Brand } from "../types.js";

/** Analista: mide lo publicado y deja aprendizajes para el Director. */
export async function analyze(brand: Brand) {
  return work(brand.id, "analista", "Midiendo los videos de las últimas 2 semanas", async () => {
    const since = new Date(Date.now() - 14 * 864e5).toISOString();
    const vids = (await db.listVideos(brand.id, { statuses: ["published"], since }))
      .filter((v) => (v.published as any)?.youtube?.id);
    const yt = await ytFor(brand);
    if (!vids.length || !yt) return [] as string[];

    const s = await stats(yt, vids.map((v) => (v.published as any).youtube.id));
    // Retención (cuánto del video miran y cuántos se quedan en vez de deslizar): necesita el permiso de estadísticas
    const ret = await retention(yt, vids.map((v) => (v.published as any).youtube.id)).catch((e) => { console.log(`Retención: ${(e as Error).message}`); return null; });
    if (!ret) await say(brand.id, "analista", "YouTube todavía no me deja ver la retención: toca \"Conectar YouTube\" en el dashboard y acepta el permiso de estadísticas.");
    for (const v of vids) {
      const id = (v.published as any).youtube.id;
      await db.updateVideo(v.id, { stats: s[id] ? { ...s[id], ...(ret?.[id] ? { avgPct: ret[id].avgPct, avgSec: ret[id].avgSec, engagedViews: ret[id].engagedViews } : {}) } : null });
      s[id] = { ...(s[id] ?? { views: 0, likes: 0, comments: 0 }), ...(ret?.[id] ?? {}) } as never;
    }
    if (ret && Object.keys(ret).length) {
      const rows = Object.values(ret);
      const pct = rows.reduce((a, r) => a + r.avgPct, 0) / rows.length;
      const eng = rows.filter((r) => r.engagedViews !== undefined && r.views > 0);
      const stay = eng.length ? (100 * eng.reduce((a, r) => a + (r.engagedViews ?? 0), 0)) / Math.max(1, eng.reduce((a, r) => a + r.views, 0)) : null;
      console.log(`::notice title=Retención ${brand.name}::${rows.length} videos · ven en promedio el ${pct.toFixed(0)}% del video${stay !== null ? ` · ${stay.toFixed(0)}% se queda en vez de deslizar` : ""} (meta: 80% visto y 70% que se queda)`);
    }
    await clicks(brand).catch((e) => console.log(`Clics: ${(e as Error).message}`));
    await planSchedule(brand).catch((e) => console.log(`Horarios: ${(e as Error).message}`));

    const table = vids
      .map((v) => ({ title: v.copy?.youtube.title, format: v.format, slot: v.slot, ...s[(v.published as any).youtube.id] }))
      .sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
    const { data } = await askJSON<{ insights: string[] }>({
      temperature: 0.3,
      system: `Eres el Analista de ${brand.name}. Sacas conclusiones accionables y honestas; con pocos datos, lo dices.`,
      prompt: `Resultados (YouTube) de los últimos 14 días, ordenados por vistas:
${JSON.stringify(table, null, 1)}

Devuelve SOLO JSON: {"insights":["máx 5 aprendizajes concretos para el Director: qué temas, ganchos, formatos u horarios repetir o evitar"]}`,
      mock: { insights: ["(modo prueba) Los ganchos con números concretos retienen más."] },
    });
    await db.setBrandInsights(brand.id, data.insights);
    await reviewFormats(brand).catch((e) => console.log(`Revisión de formatos: ${(e as Error).message}`));
    return data.insights;
  });
}


/**
 * Revisión de formatos: mide cuánto rindió cada formato viral (vistas + comentarios + likes en Instagram y YouTube)
 * en las últimas 2 semanas y le da más peso al que mejor funciona. Los formatos sin datos conservan su peso (se siguen probando).
 */
export async function reviewFormats(brand: Brand) {
  const since = new Date(Date.now() - 14 * 864e5).toISOString();
  const vids = (await db.listVideos(brand.id, { statuses: ["published"], since })).filter((v) => (v.brief as { viral?: string } | null)?.viral);
  if (!vids.length) return;
  const ig = igFor(brand);
  const rows: { format: FormatId; score: number }[] = [];
  let noInsights = "";
  for (const v of vids) {
    const pub = v.published as { instagram?: { id?: string } } | null;
    const yt = (v.stats ?? {}) as { views?: number; likes?: number; comments?: number };
    const igs = ig && pub?.instagram?.id ? await reelStats(ig, pub.instagram.id) : null;
    if (igs?.insightsError) noInsights = igs.insightsError;
    const score = (igs?.views ?? 0) + (yt.views ?? 0) + 15 * ((igs?.comments ?? 0) + (yt.comments ?? 0)) + 4 * ((igs?.likes ?? 0) + (yt.likes ?? 0)) + 10 * ((igs?.saved ?? 0) + (igs?.shares ?? 0));
    rows.push({ format: (v.brief as unknown as { viral: FormatId }).viral, score });
  }
  const by = new Map<FormatId, number[]>();
  for (const r of rows) by.set(r.format, [...(by.get(r.format) ?? []), r.score]);
  const avg = [...by].map(([f, xs]) => ({ format: f, videos: xs.length, promedio: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) }));
  const max = Math.max(1, ...avg.map((a) => a.promedio));
  const weights = await formatWeights(brand);
  // Con 2+ videos el peso pasa a depender del rendimiento (entre 0.5 y 4)
  for (const a of avg) if (a.videos >= 2) weights[a.format] = +(0.5 + 3.5 * (a.promedio / max)).toFixed(2);
  // El promo se cuela de vez en cuando, nunca domina la parrilla (el valor atrae, el promo convierte)
  weights.promo = Math.min(weights.promo ?? 1, 1.5);
  avg.sort((a, b) => b.promedio - a.promedio);
  await db.saveJSON(`insights/${brand.id}/formatos.json`, { fecha: new Date().toISOString().slice(0, 10), weights, resumen: avg, ...(noInsights ? { aviso: "Sin permiso de estadísticas de Instagram: se mide con likes y comentarios." } : {}) });
  const top = avg[0];
  await say(brand.id, "analista", `Formatos de las últimas 2 semanas: ${avg.map((a) => `${FORMATS[a.format].name} ${a.promedio} (${a.videos})`).join(" · ")}. ${top ? `El que más rinde: ${FORMATS[top.format].name}; sale más seguido.` : ""}`);
}


/**
 * Clics al link de cada red (bit.ly), para saber qué red trae más registros. Necesita BITLY_TOKEN (gratis en bitly.com).
 */
export async function clicks(brand: Brand) {
  const token = process.env.BITLY_TOKEN;
  if (!token) return;
  const links = { youtube: brand.cta.links?.youtube || brand.cta.link, instagram: brand.cta.links?.instagram || brand.cta.link, tiktok: brand.cta.links?.tiktok || "" };
  const out: Record<string, number> = {};
  for (const [net, url] of Object.entries(links)) {
    const m = /bit\.ly\/([\w-]+)/i.exec(url ?? "");
    if (!m) continue;
    const r = await fetch(`https://api-ssl.bitly.com/v4/bitlinks/bit.ly/${m[1]}/clicks/summary?unit=day&units=7`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) { console.log(`  Bitly ${net}: ${r.status}`); continue; }
    out[net] = (await r.json()).total_clicks ?? 0;
  }
  if (!Object.keys(out).length) return;
  await db.saveJSON(`insights/${brand.id}/clics.json`, { fecha: new Date().toISOString().slice(0, 10), ultimos7dias: out });
  const line = Object.entries(out).map(([n, c]) => `${n} ${c}`).join(" · ");
  console.log(`::notice title=Clics al link ${brand.name} (7 días)::${line}`);
  await say(brand.id, "analista", `Clics al link en los últimos 7 días: ${line}.`);
}

/**
 * Horarios según los datos: elige la mejor hora de la mañana (7 a 13) y la mejor de la tarde/noche (17 a 22)
 * según a qué hora se publicaron los virales del nicho. Cambia como mucho una vez por semana y con suficientes datos.
 * La parrilla nueva la toman la producción y la publicación (que corre cada hora).
 */
export async function planSchedule(brand: Brand) {
  if (brand.slots.length !== 2) return;
  const h = await db.readJSON<{ horas?: Record<string, number>; muestras?: number }>(`insights/${brand.id}/horas-virales.json`).catch(() => null);
  if (!h?.horas || (h.muestras ?? 0) < 15) return;
  const prev = await db.readJSON<{ fecha?: string; slots?: string[] }>(`insights/${brand.id}/horarios.json`).catch(() => null);
  if (prev?.fecha && Date.now() - Date.parse(prev.fecha) < 7 * 864e5) return;
  const best = (from: number, to: number) => {
    let top = -1, score = -1;
    for (let x = from; x <= to; x++) { const w = h.horas![String(x).padStart(2, "0")] ?? 0; if (w > score) { score = w; top = x; } }
    return score > 0 ? `${String(top).padStart(2, "0")}:00` : null;
  };
  const am = best(7, 13), pm = best(17, 22);
  if (!am || !pm) return;
  const slots = [am, pm];
  const current = brand.slots.map((x) => x.time);
  await db.saveJSON(`insights/${brand.id}/horarios.json`, { fecha: new Date().toISOString().slice(0, 10), slots, antes: current, porque: "horas en que se publicaron los virales del nicho (últimas semanas)" });
  if (slots.join() !== current.join()) {
    console.log(`::notice title=Horarios ${brand.name}::${current.join(" y ")} → ${slots.join(" y ")}`);
    await say(brand.id, "analista", `Muevo los horarios a ${slots.join(" y ")}: es cuando se publican los virales del nicho.`);
  }
}
