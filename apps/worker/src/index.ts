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
      for (const d of dates) {
        const failed = await produceDay(b.id, d);
        if (failed) process.exitCode = 1; // GitHub marca la corrida en rojo si algún video falló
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
  } else if (cmd === "verify") {
    const { verifyInstagram } = await import("./publish/instagram.js");
    const { verifyYoutube } = await import("./publish/youtube.js");
    for (const b0 of brands) {
      const b = await load(b0); // también actualiza la config de la marca en la base (dashboard)
      for (const [net, fn] of [["Instagram", verifyInstagram], ["YouTube", verifyYoutube]] as const) {
        const msg = await fn(b).catch((e) => `${b.name}: ${net} ERROR → ${(e as Error).message}`);
        console.log(msg);
        console.log(`::notice title=Conexión ${b.name}::${msg}`);
        if (msg.includes("ERROR")) process.exitCode = 1;
      }
      // Estado de los videos de los últimos 2 días y los próximos 2 (diagnóstico)
      const vids = await db.listVideos(b.id, { since: new Date(Date.now() - 2 * 864e5).toISOString() });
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
