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
    const all = (await db.listVideos(brand.id, { statuses: ["published"], since }));
    const vids = all.filter((v) => (v.published as any)?.youtube?.id);
    const yt = await ytFor(brand).catch(() => null);
    if (!all.length) return [] as string[];

    const s: Record<string, any> = yt && vids.length ? await stats(yt, vids.map((v) => (v.published as any).youtube.id)).catch(() => ({})) : {};
    // Retención (cuánto del video miran y cuántos se quedan en vez de deslizar): necesita el permiso de estadísticas
    const ret = yt && vids.length ? await retention(yt, vids.map((v) => (v.published as any).youtube.id)).catch((e) => { console.log(`Retención: ${(e as Error).message}`); return null; }) : null;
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

    // Instagram trae la mayoría de las vistas: se mide junto a YouTube, con los segundos que miran cada Reel (retención)
    const ig = igFor(brand);
    const table: Record<string, unknown>[] = [];
    for (const v of all) {
      const pub = (v.published ?? {}) as { instagram?: { id?: string }; youtube?: { id?: string } };
      const i = ig && pub.instagram?.id ? await reelStats(ig, pub.instagram.id).catch(() => null) : null;
      const y = pub.youtube?.id ? s[pub.youtube.id] ?? {} : {};
      table.push({ titulo: v.script?.title ?? v.copy?.youtube.title, gancho: v.script?.scenes?.[0]?.voice?.slice(0, 120), formato: (v.brief as { viral?: string } | null)?.viral ?? v.format,
        hora: new Date(v.slot).toLocaleString("es-EC", { timeZone: brand.timezone, weekday: "short", hour: "2-digit", minute: "2-digit" }),
        ig_vistas: i?.views ?? 0, ig_segundos_vistos: i?.avgWatchS ?? null, ig_compartidos: i?.shares ?? 0, ig_guardados: i?.saved ?? 0, yt_vistas: y.views ?? 0, yt_pct_visto: y.avgPct ?? null });
    }
    table.sort((a, b) => ((b.ig_segundos_vistos as number) ?? 0) - ((a.ig_segundos_vistos as number) ?? 0));
    const secs = table.map((r) => r.ig_segundos_vistos as number | null).filter((x): x is number => typeof x === "number");
    if (secs.length) console.log(`::notice title=Retención Instagram ${brand.name}::${secs.length} Reels · miran en promedio ${(secs.reduce((a, b) => a + b, 0) / secs.length).toFixed(1)} s (meta: 8 s o más)`);
    const { data } = await askJSON<{ insights: string[] }>({
      temperature: 0.3,
      system: `Eres el Analista de ${brand.name}. Sacas conclusiones accionables y honestas; con pocos datos, lo dices.
Lo que más importa es cuántos segundos miran (retención): un video que la gente desliza en 3 segundos no lo muestra nadie. Después, compartidos y guardados; al final, vistas.
Regla de la marca: información verídica y de valor que construya comunidad. NUNCA recomiendes prometer resultados o ganancias, inventar datos, experiencias o porcentajes, ni ganchos engañosos, aunque parezca que rinden.`,
      prompt: `Resultados de Instagram y YouTube de los últimos 14 días, ordenados por segundos vistos en Instagram:
${JSON.stringify(table, null, 1)}

Devuelve SOLO JSON: {"insights":["máx 5 aprendizajes concretos para el Director: qué temas, ganchos y primeras escenas repetir o evitar para que miren más segundos, con el video de ejemplo"]}`,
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
    // Retención primero: las vistas de Instagram valen más cuando miran más segundos (4 s = x1, 8 s = x2, tope x3)
    const keep = typeof igs?.avgWatchS === "number" ? Math.min(3, Math.max(0.5, igs.avgWatchS / 4)) : 1;
    const score = (igs?.views ?? 0) * keep + (yt.views ?? 0) + 15 * ((igs?.comments ?? 0) + (yt.comments ?? 0)) + 4 * ((igs?.likes ?? 0) + (yt.likes ?? 0)) + 10 * ((igs?.saved ?? 0) + (igs?.shares ?? 0));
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
 * Horarios según TUS datos (pedido de Mateo, 1 ene): promedio de vistas de Instagram + YouTube de tus propios videos
 * por hora de publicación (30 días). Un horario solo cambia si otra hora ya probada (3+ videos) rinde al menos
 * 25% más, y como mucho una vez por semana. Antes se usaban las horas de los virales de otras cuentas, que no servían.
 */
export async function planSchedule(brand: Brand) {
  if (brand.slots.length !== 2) return;
  const prev = await db.readJSON<{ fecha?: string; slots?: string[] }>(`insights/${brand.id}/horarios.json`).catch(() => null);
  if (prev?.fecha && Date.now() - Date.parse(prev.fecha) < 7 * 864e5) return;
  const vids = (await db.listVideos(brand.id, { statuses: ["published"], since: new Date(Date.now() - 30 * 864e5).toISOString() })).filter((v) => v.format !== "largo");
  const ig = igFor(brand);
  const by = new Map<string, number[]>();
  for (const v of vids) {
    const pub = v.published as { instagram?: { id?: string } } | null;
    const igs = ig && pub?.instagram?.id ? await reelStats(ig, pub.instagram.id).catch(() => null) : null;
    const yt = (v.stats ?? {}) as { views?: number };
    const h = new Date(v.slot).toLocaleTimeString("en-GB", { timeZone: brand.timezone, hour: "2-digit", minute: "2-digit", hour12: false });
    by.set(h, [...(by.get(h) ?? []), (igs?.views ?? 0) + (yt.views ?? 0)]);
  }
  const avg = new Map([...by].filter(([, xs]) => xs.length >= 3).map(([h, xs]) => [h, xs.reduce((a, b) => a + b, 0) / xs.length]));
  const current = brand.slots.map((x) => x.time);
  const slots = [...current];
  const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  for (let n = 0; n < slots.length; n++) {
    const mine = avg.get(slots[n]);
    if (mine === undefined) continue; // sin datos suficientes de este horario: se queda
    const other = slots[1 - n];
    const better = [...avg].filter(([h, a]) => !slots.includes(h) && Math.abs(mins(h) - mins(other)) >= 240 && a >= mine * 1.25).sort((a, z) => z[1] - a[1])[0];
    if (better) slots[n] = better[0];
  }
  slots.sort();
  const resumen = Object.fromEntries([...by].map(([h, xs]) => [h, { videos: xs.length, promedio: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) }]));
  await db.saveJSON(`insights/${brand.id}/horarios.json`, { fecha: new Date().toISOString().slice(0, 10), slots, antes: current, porque: "vistas promedio de tus propios videos por hora (30 días)", resumen });
  console.log(`::notice title=Horarios ${brand.name}::${JSON.stringify(resumen)}`);
  if (slots.join() !== current.join()) {
    console.log(`::notice title=Horarios ${brand.name}::${current.join(" y ")} → ${slots.join(" y ")}`);
    await say(brand.id, "analista", `Muevo los horarios a ${slots.join(" y ")}: con tus videos esas horas rinden más.`);
  }
}
