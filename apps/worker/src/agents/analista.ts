import { db } from "../db.js";
import { askJSON } from "../llm.js";
import { work } from "../office.js";
import { stats, ytFor } from "../publish/youtube.js";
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
    for (const v of vids) await db.updateVideo(v.id, { stats: s[(v.published as any).youtube.id] ?? null });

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
