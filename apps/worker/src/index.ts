import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT } from "./env.js";
import { db } from "./db.js";
import { produceDay } from "./pipeline.js";
import { publishDue } from "./agents/publicador.js";
import { analyze } from "./agents/analista.js";
import { ROLES, type Brand } from "./types.js";

const [cmd, ...args] = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };

function brandsFromDisk(): Brand[] {
  const dir = resolve(ROOT, "brands");
  return readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(resolve(dir, f), "utf8")));
}

function today(tz: string) {
  return new Date().toLocaleDateString("en-CA", { timeZone: tz });
}

function tomorrow(tz: string) {
  const d = new Date(Date.now() + 864e5);
  return d.toLocaleDateString("en-CA", { timeZone: tz }); // YYYY-MM-DD
}

async function main() {
  const only = flag("brand");
  // Marcas en pausa ("paused": true en brands/*.json): no producen ni publican hasta activarlas
  let brands = brandsFromDisk().filter((b) => (!only || b.id === only) && !(b as Brand & { paused?: boolean }).paused);
  // Prueba de voz en el dashboard: marca aparte para no ocupar los horarios reales
  if (process.env.SIMULADO_BRAND === "1") brands = brands.map((b) => ({ ...b, id: `${b.id}-prueba`, name: `${b.name} (prueba)` }));
  if (!brands.length) throw new Error("No hay marcas en brands/");
  // Horarios según los datos (los elige el Analista cada semana): reemplazan las horas de brands/*.json
  brands = await Promise.all(brands.map(async (b) => {
    const h = await db.readJSON<{ slots?: string[] }>(`insights/${b.id}/horarios.json`).catch(() => null);
    if (!h?.slots?.length || h.slots.length !== b.slots.length || !h.slots.every((t) => /^\d{2}:\d{2}$/.test(t))) return b;
    return { ...b, slots: b.slots.map((s, i) => ({ ...s, time: h.slots![i] })) };
  }));

  // Marca nueva en brands/ que aún no está en la base: se crea al vuelo
  const load = async (b: (typeof brands)[number]) => {
    await db.upsertBrand({ ...(await db.getBrand(b.id).catch(() => ({}))), ...b });
    return db.getBrand(b.id);
  };

  if (cmd === "seed") {
    for (const b of brands) {
      await db.upsertBrand(b);
      for (const r of ROLES) await db.setAgent(b.id, r, { status: "libre", task: "Listo para trabajar", progress: 0 });
      console.log(`✓ Marca ${b.name} y sus 9 agentes cargados`);
    }
  } else if (cmd === "produce") {
    if (process.env.SIMULADO_BRAND === "1") for (const b of brands) await db.upsertBrand(b);
    for (const b of brands) {
      // Solo en modo prueba se puede probar otro estilo (ESTILO=editorial) sin tocar la marca real
      if (process.env.DRY_RUN === "1" && process.env.ESTILO) (b as { visual: { style?: string } }).visual.style = process.env.ESTILO;
      await db.upsertBrand({ ...(await db.getBrand(b.id).catch(() => ({}))), ...b }); // aplica cambios de brands/*.json
      // Sin --date: rescata lo pendiente de hoy (horarios que aún no pasan) y produce mañana
      const dates = flag("date") ? [flag("date")!] : [today(b.timezone), tomorrow(b.timezone)];
      // Rehacer (a pedido): lo que aún no salió de esas fechas se vuelve a hacer con los formatos virales nuevos
      if (process.env.REHACER === "1") {
        const pend = (await db.listVideos(b.id, { since: new Date().toISOString() }))
          .filter((v) => !["published", "publishing"].includes(v.status) && dates.some((d) => new Date(v.slot).toLocaleDateString("en-CA", { timeZone: b.timezone }) === d));
        for (const v of pend) await db.updateVideo(v.id, { status: "rejected", brief: { ...(v.brief ?? {}), viral: undefined } as never, feedback: [v.status === "rejected" && v.feedback ? v.feedback : null, "Usa el formato de la rotación (batalla, historia en chat, dilema, reto, remix o promo) y cierra con comentar DEMO."].filter(Boolean).join("\n") });
        console.log(`  ${b.name}: ${pend.length} videos se rehacen con el formato nuevo`);
      }
      // Un video a la vez (pedido de Mateo, 20 dic): si ya hay uno bueno esperando su hora, no se produce otro.
      // Solo se rehacen los que pediste cambiar. Cuando ese sale, la próxima corrida hace el siguiente episodio.
      const upcoming = (await db.listVideos(b.id, { since: new Date(Date.now() - 3600e3).toISOString() }))
        .filter((v) => v.format !== "largo" && ["awaiting_approval", "approved", "publishing"].includes(v.status) && v.video_path && v.qa?.pass && v.compliance?.pass !== false);
      let budget = upcoming.length ? 0 : 1;
      if (upcoming.length) console.log(`  ${b.name}: ya hay un video listo para las ${upcoming.map((v) => v.slot).sort()[0]}; no produzco otro`);
      for (const d of dates) {
        const before = (await db.listVideos(b.id, { since: new Date().toISOString() })).filter((v) => !["failed", "rejected"].includes(v.status)).length;
        const failed = await produceDay(b.id, d, budget);
        if (failed) process.exitCode = 1; // GitHub marca la corrida en rojo si algún video falló
        const after = (await db.listVideos(b.id, { since: new Date().toISOString() })).filter((v) => !["failed", "rejected"].includes(v.status)).length;
        if (after > before || failed) budget = 0; // ya se hizo (o se intentó) el de esta corrida
      }
    }
  } else if (cmd === "publish") {
    const { answerYoutube } = await import("./agents/respondedor.js");
    for (const b of brands) {
      const lb = await load(b);
      await publishDue(lb);
      await answerYoutube(lb).catch((e) => console.log(`Respondedor YouTube ${b.name}: ${(e as Error).message}`));
    }
  } else if (cmd === "explore") {
    const { explore } = await import("./agents/explorador.js");
    for (const b of brands) {
      const lb = await load(b);
      if (!(lb as typeof lb & { explorer?: unknown }).explorer) continue;
      const pb = await explore(lb).catch((e) => { console.log(`::error title=Explorador ${b.name}::${(e as Error).message}`); return null; });
      if (pb) {
        console.log(`::notice title=Explorador ${b.name}::${pb.hallazgos.filter((h) => h.breakdown).length} videos analizados · ${pb.patrones.length} patrones`);
        console.log(JSON.stringify({ patrones: pb.patrones, ganchos: pb.ganchos_modelo, aperturas: pb.aperturas, duracion: pb.duracion_ideal, temas: pb.temas_calientes, evitar: pb.evitar,
          top: pb.hallazgos.slice(0, 10).map((h) => ({ src: h.source, acc: h.account, views: h.views, x: +h.outlier.toFixed(1), title: h.title, gancho: h.breakdown?.gancho_voz, porque: h.breakdown?.por_que_funciona, dur: h.breakdown?.duracion_s, cortes: h.breakdown?.cortes_por_10s })) }, null, 1));
      }
    }
  } else if (cmd === "horarios") {
    // Fija los horarios a mano (ej. HORARIOS="13:00,18:00"); el Analista no los vuelve a mover en 7 días
    const slots = String(process.env.HORARIOS ?? "").split(",").map((x) => x.trim()).filter((x) => /^\d{2}:\d{2}$/.test(x)).sort();
    for (const b of brands) {
      if (slots.length !== b.slots.length) { console.log(`::error title=Horarios::${b.name} necesita ${b.slots.length} horas`); continue; }
      await db.saveJSON(`insights/${b.id}/horarios.json`, { fecha: new Date().toISOString().slice(0, 10), slots, porque: "fijado a mano (pedido de Mateo)" });
      console.log(`::notice title=Horarios ${b.name}::${slots.join(" y ")}`);
    }
  } else if (cmd === "resumen") {
    // Resumen semanal: los 3 mejores y los 3 peores de los últimos 7 días, con formato y diseño
    const { igFor, reelStats } = await import("./publish/instagram.js");
    const { ytFor, stats } = await import("./publish/youtube.js");
    for (const b of brands) {
      const dias = Number(process.env.RESUMEN_DIAS || 7);
      const vids = (await db.listVideos(b.id, { statuses: ["published"], since: new Date(Date.now() - dias * 864e5).toISOString() }));
      const ig = igFor(b); const yt = await ytFor(b).catch(() => null);
      const ytIds = vids.map((v) => (v.published as { youtube?: { id?: string } } | null)?.youtube?.id).filter(Boolean) as string[];
      const ys: Record<string, { views: number; likes?: number; comments?: number }> = {};
      if (yt) for (let k = 0; k < ytIds.length; k += 50) Object.assign(ys, await stats(yt, ytIds.slice(k, k + 50)).catch((e) => { console.log(`YT stats: ${(e as Error).message.slice(0, 120)}`); return {}; }));
      type Row = { v: (typeof vids)[number]; igv: number; sh: number; sv: number; yv: number; fmt: string; layout: string; igl: number; igc: number; yl: number; yc: number; ret?: number };
      const rows: Row[] = [];
      for (const v of vids) {
        const p = (v.published ?? {}) as { instagram?: { id?: string }; youtube?: { id?: string } };
        const i = ig && p.instagram?.id ? await reelStats(ig, p.instagram.id).catch(() => null) : null;
        const yv = p.youtube?.id ? ys[p.youtube.id]?.views ?? 0 : 0;
        const layout = Math.floor(Date.parse(v.slot) / (12 * 3600e3)) % 2 ? "pantalla completa" : "clásico";
        const fmt = (v.brief as { viral?: string } | null)?.viral ?? "antiguo";
        const yy = p.youtube?.id ? ys[p.youtube.id] : undefined;
        rows.push({ v, igv: i?.views ?? 0, sh: i?.shares ?? 0, sv: i?.saved ?? 0, yv, fmt, layout: fmt === "dialogo" ? "diálogo" : layout, igl: i?.likes ?? 0, igc: i?.comments ?? 0, yl: yy?.likes ?? 0, yc: yy?.comments ?? 0, ret: i?.avgWatchS });
      }
      rows.sort((a, z) => z.igv + z.yv - (a.igv + a.yv));
      const line = (r: Row) => `${r.v.slot.slice(5, 10)} · IG ${r.igv} vistas, ${r.sh} compartidos, ${r.sv} guardados · YT ${r.yv} · formato ${r.fmt} · diseño ${r.layout} · ${(r.v.script?.title ?? "").slice(0, 70)}`;
      console.log(`::notice title=${b.name} · ${rows.length} videos en 7 días · IG ${rows.reduce((a, r) => a + r.igv, 0)} vistas · YT ${rows.reduce((a, r) => a + r.yv, 0)}::resumen`);
      if (process.env.RESUMEN_TODO === "1") {
        // Inventario completo: un video por línea, en orden de fecha
        const tot = { igv: 0, igl: 0, igc: 0, sh: 0, sv: 0, yv: 0, yl: 0, yc: 0 };
        for (const r of [...rows].sort((a, z) => a.v.slot.localeCompare(z.v.slot))) {
          const p = (r.v.published ?? {}) as Record<string, { id?: string } | undefined>;
          for (const k of Object.keys(tot) as (keyof typeof tot)[]) tot[k] += (r as unknown as Record<string, number>)[k] ?? 0;
          console.log(`VIDEO ${r.v.slot.slice(0, 16)} | ${r.v.format ?? ""} | IG ${p.instagram?.id ? `${r.igv} vistas ${r.igl} likes ${r.igc} coment ${r.sh} compart ${r.sv} guard ${r.ret ?? "?"} s vistos` : "no"} | YT ${p.youtube?.id ? `${r.yv} vistas ${r.yl} likes ${r.yc} coment` : "no"} | TT ${p.tiktok?.id ? "sí" : "no"} | ${(r.v.script?.title ?? "").slice(0, 80)}`);
        }
        console.log(`TOTAL ${rows.length} videos | ${JSON.stringify(tot)}`);
        const sb = (db as unknown as { sb?: { from: (t: string) => any } }).sb;
        if (sb) {
          const since = new Date(Date.now() - dias * 864e5).toISOString();
          const { data: logs } = await sb.from("logs").select("created_at, message").eq("brand_id", b.id).gte("created_at", since).ilike("message", "%DM%").order("created_at", { ascending: false }).limit(60);
          console.log(`DMS ${logs?.length ?? 0}`);
          for (const l of logs ?? []) console.log(`DM ${String(l.created_at).slice(0, 16)} ${String(l.message).replace(/@\S+/g, "@usuario").slice(0, 160)}`);
        }
      }
      rows.slice(0, 3).forEach((r) => console.log(`::notice title=MEJOR::${line(r)}`));
      rows.slice(-3).reverse().forEach((r) => console.log(`::notice title=PEOR::${line(r)}`));
      const pesos = await db.readJSON(`insights/${b.id}/formatos.json`).catch(() => null) as { weights?: Record<string, number>; resumen?: string } | null;
      if (pesos) console.log(`::notice title=PESOS::${JSON.stringify(pesos.weights)} · ${String(pesos.resumen ?? "").slice(0, 300)}`);
    }
  } else if (cmd === "verify") {
    const { verifyInstagram, checkDm } = await import("./publish/instagram.js");
    if (process.env.REVISAR_DM === "1") {
      for (const b0 of brands) for (const l of await checkDm(await load(b0)).catch((e) => [`ERROR ${(e as Error).message}`])) console.log(`DMCHECK ${b0.id} ${l.replace(/@\S+/g, "@usuario")}`);
    }
    const { verifyYoutube } = await import("./publish/youtube.js");
    const { verifyTiktok } = await import("./publish/tiktok.js");
    for (const b0 of brands) {
      const b = await load(b0); // también actualiza la config de la marca en la base (dashboard)
      // TikTok es opcional: si no está conectado no marca la corrida en rojo
      console.log(`::notice title=Conexión ${b.name}::${await verifyTiktok(b).catch((e) => `${b.name}: TikTok ERROR → ${(e as Error).message}`)}`);
      for (const [net, fn] of [["Instagram", verifyInstagram], ["YouTube", verifyYoutube]] as const) {
        const msg = await fn(b).catch((e) => `${b.name}: ${net} ERROR → ${(e as Error).message}`);
        console.log(msg);
        console.log(`::notice title=Conexión ${b.name}::${msg}`);
        if (msg.includes("ERROR")) process.exitCode = 1;
      }
      // Estado de los videos de los últimos 2 días y los próximos 2 (diagnóstico)
      const vids = await db.listVideos(b.id, { since: new Date(Date.now() - 6 * 864e5).toISOString() });
      for (const v of vids.filter((x) => new Date(x.slot).getTime() < Date.now() + 10 * 864e5))
        console.log(`::notice title=${b.name} ${v.slot.slice(5, 16)}::${v.slot.slice(5, 16)} · ${v.status}${v.video_path ? "" : " (sin mp4)"} · formato ${(v.brief as { viral?: string } | null)?.viral ?? "antiguo"} · QA ${(v.qa as { score?: number } | null)?.score ?? "-"} · ${String(v.script?.scenes?.[0]?.voice ?? "").slice(0, 90)} · ${v.script?.title ?? v.brief?.angle ?? "-"}${v.feedback ? " · " + String(v.feedback).slice(0, 120) : ""}`);
    }
  } else if (cmd === "yt-delete") {
    // Uso: yt-delete <marca> <idVideo1,idVideo2>
    const { ytFor, deleteVideo } = await import("./publish/youtube.js");
    const [brandId, ids = ""] = args;
    const b = brands.find((x) => x.id === brandId);
    if (!b) throw new Error(`Marca desconocida: ${brandId}`);
    const yt = await ytFor(await load(b));
    if (!yt) throw new Error("YouTube no está conectado para esa marca");
    for (const id of ids.split(",").map((x) => x.trim()).filter(Boolean)) {
      await deleteVideo(yt, id);
      console.log(`::notice title=YouTube borrado::${b.name}: ${id}`);
    }
  } else if (cmd === "limpiar") {
    // Limpieza de la bandeja (pedida por Mateo, 20 dic): por horario queda solo el mejor video que pasa calidad y reglas.
    // Los demás se archivan (estado "failed" con nota ARCHIVADO): no se borran, no se muestran y no se publican.
    for (const b of brands) {
      const recentAll = await db.listVideos(b.id, { since: new Date(Date.now() - 12 * 3600e3).toISOString() });
      const done = new Set(recentAll.filter((v) => ["published", "publishing", "approved"].includes(v.status)).map((v) => v.slot));
      const vids = recentAll.filter((v) => v.format !== "largo" && v.status === "awaiting_approval");
      const bySlot = new Map<string, typeof vids>();
      for (const v of vids) bySlot.set(v.slot, [...(bySlot.get(v.slot) ?? []), v]);
      let kept = 0, archived = 0;
      for (const [, list] of bySlot) {
        const good = list.filter((v) => v.video_path && v.qa?.pass && v.compliance?.pass !== false).sort((a, c) => (c.qa?.score ?? 0) - (a.qa?.score ?? 0));
        // ARCHIVAR_TODO=1: se archiva todo lo que esperaba (pedido de Mateo, 20 dic: arrancar ya con el estilo nuevo)
        const keep = process.env.ARCHIVAR_TODO === "1" || (list[0] && done.has(list[0].slot)) ? undefined : good[0];
        for (const v of list) {
          if (v === keep) { kept++; continue; }
          await db.updateVideo(v.id, { status: "failed", feedback: `ARCHIVADO: limpieza de la bandeja (${keep ? "había uno mejor en este horario" : "no llegó al puntaje o no cumple las reglas"})` });
          archived++;
        }
      }
      console.log(`::notice title=Limpieza ${b.name}::Quedan ${kept} videos buenos (uno por horario) y archivé ${archived}`);
    }
  } else if (cmd === "image-test") {
    // Prueba rápida de las claves de imágenes gratis: genera una sola foto y dice qué proveedor respondió
    const { generateImage } = await import("./images.js");
    const { mkdirSync } = await import("node:fs");
    mkdirSync(".tmp/imagen-prueba", { recursive: true });
    const got = await generateImage("a young latino trader smiling at a candlestick chart on his phone at night, city lights", ".tmp/imagen-prueba/prueba.jpg", 4242);
    if (got) console.log(`::notice title=Imagen de prueba::Lista con ${got}`);
    else { console.log("::error title=Imagen de prueba::Ningún proveedor dio imagen. Revisa el aviso de arriba (Account ID o token)."); process.exitCode = 1; }
  } else if (cmd === "tutorial") {
    // Tutorial largo semanal (solo YouTube): se produce y queda por aprobar para su horario del domingo
    const { makeTutorial } = await import("./agents/tutorial.js");
    for (const b of brands) {
      if (!(b as Brand & { tutorials?: string[] }).tutorials?.length) continue;
      await db.upsertBrand({ ...(await db.getBrand(b.id).catch(() => ({}))), ...b });
      await makeTutorial(await db.getBrand(b.id), flag("date"));
    }
  } else if (cmd === "analyze") {
    for (const b of brands) console.log(await analyze(await load(b)));
  } else {
    console.log("Uso: produce [--brand matfx] [--date 2026-12-01] | publish | analyze | seed");
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  console.log(`::error title=La fábrica se detuvo::${String(e?.message ?? e).replace(/\s+/g, " ").slice(0, 400)}`);
  process.exit(1);
});
