import { resolve } from "node:path";
import { db } from "../db.js";
import { TMP } from "../env.js";
import { say, work } from "../office.js";
import { comment, uploadShort, youtubeReady } from "../publish/youtube.js";
import type { Brand } from "../types.js";

/** Publicador: sube los videos aprobados cuya hora ya llegó. */
export async function publishDue(brand: Brand) {
  const due = await db.listVideos(brand.id, { statuses: ["approved"], until: new Date().toISOString() });
  if (!due.length) {
    await db.setAgent(brand.id, "publicador", { status: "libre", task: "Nada pendiente por publicar", progress: 0 });
    return;
  }
  for (const v of due) {
    await work(brand.id, "publicador", `Publicando: ${v.copy?.youtube.title ?? v.id}`, async () => {
      await db.updateVideo(v.id, { status: "publishing" });
      const file = resolve(TMP, "publish", `${v.id}.mp4`);
      try {
        await db.downloadFile(v.video_path!, file);
        const published: Record<string, unknown> = { ...(v.published ?? {}) };

        if (youtubeReady()) {
          const yt = await uploadShort(file, v.copy!);
          published.youtube = yt;
          await say(brand.id, "publicador", `YouTube listo: ${yt.url}`, v.id);
          try { await comment(yt.id, v.copy!.pinnedComment); } catch (e) {
            await say(brand.id, "publicador", `No pude comentar en YouTube: ${(e as Error).message.slice(0, 120)}`, v.id);
          }
        } else {
          await say(brand.id, "publicador", "YouTube sin conectar (faltan credenciales): no se subió", v.id);
        }
        // TikTok e Instagram: se conectan en la fase 2 (Metricool o APIs oficiales).
        published.tiktok = { pending: true, caption: v.copy!.tiktok.caption };
        published.instagram = { pending: true, caption: v.copy!.instagram.caption };

        await db.updateVideo(v.id, { status: published.youtube ? "published" : "approved", published });
      } catch (e) {
        await db.updateVideo(v.id, { status: "approved" }); // se reintenta en la próxima corrida
        throw e;
      }
    }, v.id);
  }
}
