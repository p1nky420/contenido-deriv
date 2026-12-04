import { db } from "../db.js";
import { askJSON } from "../llm.js";
import { work } from "../office.js";
import { stats, ytFor } from "../publish/youtube.js";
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
    return data.insights;
  });
}
