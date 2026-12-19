import { resolve } from "node:path";
import { db } from "../db.js";
import { TMP } from "../env.js";
import { say, work } from "../office.js";
import { comment, uploadShort, ytFor } from "../publish/youtube.js";
import { commentReel, igFor, uploadReel } from "../publish/instagram.js";
import { tiktokFor, uploadTiktok } from "../publish/tiktok.js";
import { tiktokSafe } from "./copywriter.js";
import type { Brand, Video } from "../types.js";
import { hookOf, jaccard } from "./repeticion.js";

/** Cuánto atraso se tolera para publicar un horario que ya pasó (igual que la aprobación a la hora). */
const LATE_WINDOW_MS = 12 * 3600e3;

function slotUtc(date: string, time: string, tz: string): string {
  const guess = new Date(`${date}T${time}:00Z`);
  const off = new Date(guess.toLocaleString("en-US", { timeZone: tz })).getTime() - new Date(guess.toLocaleString("en-US", { timeZone: "UTC" })).getTime();
  return new Date(guess.getTime() - off).toISOString();
}

/**
 * Orden de la serie: lo que está por aprobar o aprobado de la serie actual ocupa los próximos horarios en orden de episodio
 * (Parte 1, Parte 2...). Lo pendiente del formato o la serie anterior se descarta para que nunca salga.
 */
async function compactSeries(brand: Brand) {
  const serie = brand.series?.name;
  if (!serie) return;
  const now = Date.now();
  const since = new Date(now - 14 * 864e5).toISOString();
  const pend = await db.listVideos(brand.id, { statuses: ["awaiting_approval", "approved"], since });
  for (const v of pend) {
    if (v.format === "largo") continue; // el tutorial semanal tiene su propio horario
    const viral = (v.brief as { viral?: string } | null)?.viral;
    if (v.brief?.series !== serie || !viral) {
      await db.updateVideo(v.id, { status: "failed", feedback: "DESCARTADO: formato o serie anterior (no se publica)" } as never);
    }
  }
  // Trabajos a medias de la serie vieja (p. ej. de una producción cancelada): fuera, para que no se reciclen
  const half = await db.listVideos(brand.id, { statuses: ["idea", "research", "script", "copy", "editing", "qa", "compliance"], since });
  for (const v of half) if (v.brief?.series !== serie && v.format !== "largo")
    await db.updateVideo(v.id, { status: "failed", feedback: "DESCARTADO: trabajo a medias de la serie anterior" } as never);
  const mine = pend.filter((v) => v.video_path && v.brief?.series === serie && (v.brief as { viral?: string } | null)?.viral && v.format !== "largo")
    .sort((a, b) => (a.brief?.episode ?? 0) - (b.brief?.episode ?? 0) || (b.qa?.score ?? 0) - (a.qa?.score ?? 0));
  // Un video por episodio (el mejor); los demás siguen en la bandeja sin horario propio. Las copias de virales no tienen episodio: cada una cuenta sola.
  const seen = new Set<number | string>();
  const dedup = mine.filter((v) => { const e = v.brief?.episode ?? v.id; if (seen.has(e)) return false; seen.add(e); return true; });
  // Orden: las copias de virales mantienen su lugar en la fila; los episodios de la serie salen en orden de número
  const bySlot = [...dedup].sort((a, b) => a.slot.localeCompare(b.slot));
  const eps = dedup.filter((v) => typeof v.brief?.episode === "number");
  let k = 0;
  const list = bySlot.map((v) => (typeof v.brief?.episode === "number" ? eps[k++] : v));
  if (!list.length) return;
  const used = new Set((await db.listVideos(brand.id, { statuses: ["publishing", "published"], since: new Date(now - 864e5).toISOString() })).map((v) => new Date(v.slot).getTime()));
  const times = brand.slots.map((x) => x.time).sort();
  const free: string[] = [];
  for (let d = 0; d < 30 && free.length < list.length; d++) {
    const date = new Date(now + d * 864e5).toLocaleDateString("en-CA", { timeZone: brand.timezone });
    for (const time of times) {
      const iso = slotUtc(date, time, brand.timezone);
      const t = new Date(iso).getTime();
      if (t > now + 10 * 60e3 && !used.has(t) && free.length < list.length) free.push(iso);
    }
  }
  for (let i = 0; i < list.length && i < free.length; i++) {
    if (list[i].slot !== free[i]) await db.updateVideo(list[i].id, { slot: free[i] } as never);
  }
}

/**
 * Reacomodo: si aprobaste varios videos para el mismo horario, el de mejor calidad se queda y los demás
 * pasan al siguiente horario libre (nunca se descartan). Un horario está libre si no tiene otro video aprobado o publicado.
 */
export async function reslotApproved(brand: Brand) {
  const now = Date.now();
  await compactSeries(brand);
  const since = new Date(now - 12 * 3600e3).toISOString();
  // Aprobados que se quedaron sin salir (p. ej. GitHub estuvo detenido): vuelven a la cola en los próximos horarios
  const approved = (await db.listVideos(brand.id, { statuses: ["approved"], since: new Date(now - 14 * 864e5).toISOString() })).filter((v) => v.video_path && v.format !== "largo");
  // Videos en una hora que ya no es de la parrilla (p. ej. 17:00 tras cambiar horarios) también se reacomodan
  const grid = new Set(brand.slots.map((x) => x.time));
  const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: brand.timezone, hour: "2-digit", minute: "2-digit" });
  // Por aprobar fuera de la parrilla, o de la serie actual cuyo horario ya pasó: se mueven al siguiente horario libre
  const serie = brand.series?.name;
  const pending = (await db.listVideos(brand.id, { statuses: ["awaiting_approval"], since: new Date(now - 14 * 864e5).toISOString() }))
    .filter((v) => v.video_path && v.format !== "largo" && (!grid.has(hhmm(v.slot)) || (new Date(v.slot).getTime() < now - 3 * 3600e3 && (!serie || v.brief?.series === serie))));
  const busy = await db.listVideos(brand.id, { statuses: ["approved", "publishing", "published"], since });
  const taken = new Set(busy.filter((v) => v.status !== "approved").map((v) => new Date(v.slot).getTime()));
  approved.sort((a, b) => a.slot.localeCompare(b.slot) || (b.qa?.score ?? 0) - (a.qa?.score ?? 0));
  const extras: Video[] = [];
  extras.push(...pending);
  for (const v of approved) {
    const t = new Date(v.slot).getTime();
    if (!grid.has(hhmm(v.slot)) || t < now - 3 * 3600e3) extras.push(v);
    else if (taken.has(t)) extras.push(v); // ya hay otro (publicado, o aprobado con mejor nota) en ese horario
    else taken.add(t);
  }
  if (!extras.length) return;
  const times = brand.slots.map((x) => x.time).sort();
  for (const v of extras) {
    let placed = "";
    for (let d = 0; d < 21 && !placed; d++) {
      const date = new Date(now + d * 864e5).toLocaleDateString("en-CA", { timeZone: brand.timezone });
      for (const time of times) {
        const iso = slotUtc(date, time, brand.timezone);
        const t = new Date(iso).getTime();
        if (t <= now + 10 * 60e3 || taken.has(t)) continue;
        placed = iso; taken.add(t); break;
      }
    }
    if (!placed) continue;
    await db.updateVideo(v.id, { slot: placed } as never);
    const when = new Date(placed).toLocaleString("es-EC", { timeZone: brand.timezone, weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    await say(brand.id, "publicador", `"${v.script?.title}" ya tenía otro video en su horario: lo pasé a ${when}.`, v.id);
  }
}

/**
 * Nunca se deja de subir: si llegó la hora de un horario y no hay nada listo (se está rehaciendo, lo devolviste, etc.),
 * se adelanta el siguiente video ya aprobado a este horario. El que se estaba rehaciendo toma después un horario libre.
 */
async function fillEmptySlot(brand: Brand) {
  const now = Date.now();
  const today = new Date(now).toLocaleDateString("en-CA", { timeZone: brand.timezone });
  const yesterday = new Date(now - 864e5).toLocaleDateString("en-CA", { timeZone: brand.timezone });
  // El horario de la parrilla más reciente que ya llegó (hasta 12 h atrás: GitHub a veces lanza la publicación
  // con 5 h o más de atraso, y antes con 3 h el video se pasaba a otro horario y ese horario quedaba vacío)
  const current = [yesterday, today].flatMap((d) => brand.slots.map((x) => slotUtc(d, x.time, brand.timezone)))
    .filter((iso) => { const t = new Date(iso).getTime(); return t <= now && t > now - LATE_WINDOW_MS; })
    .sort().pop();
  if (!current) return;
  const at = new Date(current).getTime();
  const inSlot = (await db.listVideos(brand.id, { statuses: ["approved", "publishing", "published"], since: new Date(at - 60e3).toISOString(), until: new Date(at + 60e3).toISOString() })).filter((v) => v.format !== "largo");
  if (inSlot.length) return;
  const next = (await db.listVideos(brand.id, { statuses: ["approved"], since: new Date(now).toISOString() }))
    .filter((v) => v.video_path && v.format !== "largo")
    .sort((a, b) => a.slot.localeCompare(b.slot))[0];
  if (!next) {
    console.log(`::warning title=${brand.name}::Horario ${current.slice(11, 16)} UTC sin video y no hay otro aprobado para adelantar`);
    return;
  }
  await db.updateVideo(next.id, { slot: current } as never);
  await say(brand.id, "publicador", `El video de esta hora no estaba listo: adelanté "${next.script?.title}" para no dejar el horario vacío.`, next.id);
}

/** Publicador: sube los videos aprobados cuya hora ya llegó. */
export async function publishDue(brand: Brand) {
  // Aprobación automática (pedida por Mateo): si llegó la hora y el video pasó calidad y cumplimiento, sale aunque no lo haya aprobado.
  // Para frenarlo, Mateo pide cambios antes de la hora. Solo aplica a horarios de las últimas 12 horas (GitHub a veces se atrasa varias horas).
  if (brand.approveAtSlot !== false) {
    const now = Date.now();
    const waiting = await db.listVideos(brand.id, { statuses: ["awaiting_approval"], since: new Date(now - 12 * 3600e3).toISOString(), until: new Date(now).toISOString() });
    const taken = new Set((await db.listVideos(brand.id, { statuses: ["approved", "publishing", "published"], since: new Date(now - 12 * 3600e3).toISOString(), until: new Date(now).toISOString() })).map((x) => x.slot));
    // Uno por horario: el de mejor calidad
    waiting.sort((a, b) => (b.qa?.score ?? 0) - (a.qa?.score ?? 0));
    for (const v of waiting) {
      if (!v.video_path || !v.qa?.pass || v.compliance?.pass === false) continue;
      if (taken.has(v.slot)) continue;
      taken.add(v.slot);
      await db.updateVideo(v.id, { status: "approved" });
      await say(brand.id, "publicador", `Aprobado automáticamente: "${v.script?.title}" (calidad ${Number(v.qa?.score ?? 0).toFixed(1)}, cumple las reglas). Llegó la hora y no pediste cambios.`, v.id);
    }
  }
  await reslotApproved(brand);
  await fillEmptySlot(brand);
  let due = await db.listVideos(brand.id, { statuses: ["approved"], until: new Date().toISOString() });
  // Nunca dos videos en el mismo horario: si ya salió uno, o hay varios aprobados, queda el de mejor calidad
  const publishedSlots = new Set((await db.listVideos(brand.id, { statuses: ["published", "publishing"], since: new Date(Date.now() - 3 * 864e5).toISOString() })).map((x) => x.slot));
  due.sort((a, b) => a.slot.localeCompare(b.slot) || (b.qa?.score ?? 0) - (a.qa?.score ?? 0));
  const keep: Video[] = [];
  for (const v of due) {
    if (publishedSlots.has(v.slot) || keep.some((k) => k.slot === v.slot)) {
      await db.updateVideo(v.id, { status: "failed", feedback: "DUPLICADO: ya salió otro video en este horario. No se publica." });
      await say(brand.id, "publicador", `No publiqué "${v.script?.title}": ya hay otro video en ese horario.`, v.id);
      continue;
    }
    keep.push(v);
  }
  // Si GitHub se atrasó y hay varios horarios pendientes, sale uno por revisión (el más antiguo); el resto en la siguiente
  due = keep.slice(0, 1);
  if (!due.length) {
    await db.setAgent(brand.id, "publicador", { status: "libre", task: "Nada pendiente por publicar", progress: 0 });
    return;
  }
  // Control final: nunca publicar dos videos con el mismo gancho (ni contra lo ya publicado ni entre sí)
  const published = await db.listVideos(brand.id, { statuses: ["published"], since: new Date(Date.now() - 90 * 864e5).toISOString() });
  const seen: Video[] = [...published];
  const ok: Video[] = [];
  for (const v of due) {
    const twin = seen.find((x) => jaccard(hookOf(v.script), hookOf(x.script)) >= 0.5);
    if (twin) {
      await db.updateVideo(v.id, { status: "rejected", feedback: `REPETICIÓN: el gancho es casi igual al de "${twin.script?.title}". Escribe un gancho y un ángulo totalmente nuevos.` });
      await say(brand.id, "publicador", `No publiqué "${v.script?.title}": empieza igual que "${twin.script?.title}". Lo devolví para rehacerlo.`, v.id);
      continue;
    }
    seen.push(v); ok.push(v);
  }
  for (const v of ok) {
    await work(brand.id, "publicador", `Publicando: ${v.copy?.youtube.title ?? v.id}`, async () => {
      await db.updateVideo(v.id, { status: "publishing" });
      const file = resolve(TMP, "publish", `${v.id}.mp4`);
      try {
        await db.downloadFile(v.video_path!, file);
        const published: Record<string, unknown> = { ...(v.published ?? {}) };

        const errors: string[] = [];
        // YouTube (si ya se subió en un intento anterior, no se repite)
        const yt = await ytFor(brand);
        const long = v.format === "largo";
        if (!published.youtube && yt) {
          try {
            const up = await uploadShort(yt, file, v.copy!, long);
            published.youtube = up;
            await say(brand.id, "publicador", `YouTube listo: ${up.url}`, v.id);
            try { await comment(yt, up.id, v.copy!.pinnedComment); } catch (e) {
              await say(brand.id, "publicador", `No pude comentar en YouTube: ${(e as Error).message.slice(0, 120)}`, v.id);
            }
          } catch (e) { errors.push(`YouTube: ${(e as Error).message.slice(0, 160)}`); }
        } else if (!yt) await say(brand.id, "publicador", "YouTube sin conectar (usa el botón Conectar YouTube del dashboard)", v.id);

        // Instagram Reels
        const ig = published.instagram as { id?: string } | undefined;
        const igAcc = long ? null : igFor(brand); // el tutorial largo es solo para YouTube
        if (long) published.instagram = { skipped: "tutorial largo" };
        else if (!ig?.id && igAcc) {
          try {
            const url = await db.signedUrl(v.video_path!);
            const cover = await db.signedUrl(v.video_path!.replace(/\.mp4$/, ".jpg")).catch(() => undefined);
            const r = await uploadReel(igAcc, url, v.copy!.instagram.caption, cover);
            published.instagram = r;
            await say(brand.id, "publicador", `Instagram listo: ${r.url || r.id}`, v.id);
            try { await commentReel(igAcc, r.id, v.copy!.pinnedComment); } catch { /* el comentario es opcional */ }
          } catch (e) { errors.push(`Instagram: ${(e as Error).message.slice(0, 160)}`); }
        } else if (!igAcc) {
          published.instagram = { pending: true, caption: v.copy!.instagram.caption };
          await say(brand.id, "publicador", "Instagram sin conectar (faltan credenciales)", v.id);
        }

        // TikTok: automático si la cuenta está conectada (API oficial); si no, queda el caption listo para subirlo a mano.
        // Nunca un video promo del broker (TikTok no permite promocionar plataformas de trading). Un fallo de TikTok no frena lo demás.
        const ttCaption = tiktokSafe(v.copy!.tiktok.caption);
        const tt = published.tiktok as { uploaded?: boolean } | undefined;
        const ttAcc = await tiktokFor(brand).catch(() => null);
        if (long) published.tiktok = { skipped: "tutorial largo" };
        else if (ttAcc && !tt?.uploaded && (v.brief as { viral?: string } | null)?.viral !== "promo") {
          try {
            const r = await uploadTiktok(ttAcc, file, ttCaption);
            published.tiktok = { ...r, caption: ttCaption };
            await say(brand.id, "publicador", r.mode === "direct" ? "TikTok listo (publicación directa)" : "TikTok: el video está en tu bandeja de TikTok, solo toca publicar", v.id);
          } catch (e) {
            published.tiktok = { manual: true, caption: ttCaption, error: (e as Error).message.slice(0, 200) };
            await say(brand.id, "publicador", `TikTok no se pudo subir solo (${(e as Error).message.slice(0, 120)}); queda para subirlo a mano`, v.id);
          }
        } else if (!tt?.uploaded) published.tiktok = { manual: true, caption: ttCaption };

        // Publicado solo si todo lo conectado salió bien; si algo falló se reintenta (sin repetir lo ya subido)
        const any = Boolean(published.youtube) || Boolean((published.instagram as { id?: string })?.id);
        await db.updateVideo(v.id, { status: any && !errors.length ? "published" : "approved", published });
        if (errors.length) throw new Error(errors.join(" | "));
      } catch (e) {
        await db.updateVideo(v.id, { status: "approved" }); // se reintenta en la próxima corrida
        throw e;
      }
    }, v.id);
  }
}
