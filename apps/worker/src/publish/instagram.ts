import { env } from "../env.js";

/** Instagram Reels vía la Graph API oficial (cuenta profesional conectada a una página de Facebook). */
export const instagramReady = () => Boolean(env.igUserId && env.igToken);

const G = () => `https://graph.facebook.com/${env.graphVersion}`;

async function graph(path: string, params: Record<string, string>, method: "GET" | "POST" = "POST") {
  const qs = new URLSearchParams({ ...params, access_token: env.igToken });
  const url = method === "GET" ? `${G()}/${path}?${qs}` : `${G()}/${path}`;
  const r = await fetch(url, method === "GET" ? {} : { method, body: qs, signal: AbortSignal.timeout(60_000) });
  const j = (await r.json()) as Record<string, any>;
  if (!r.ok || j.error) throw new Error(`Instagram ${r.status}: ${j.error?.message ?? JSON.stringify(j).slice(0, 200)}`);
  return j;
}

/** Sube un Reel desde una URL pública temporal y lo publica. Devuelve id y link. */
export async function uploadReel(videoUrl: string, caption: string) {
  const c = await graph(`${env.igUserId}/media`, { media_type: "REELS", video_url: videoUrl, caption, share_to_feed: "true" });
  // Instagram procesa el video: esperar hasta FINISHED (máx ~10 min)
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 10_000));
    const st = await graph(c.id, { fields: "status_code,status" }, "GET");
    if (st.status_code === "FINISHED") break;
    if (st.status_code === "ERROR" || st.status_code === "EXPIRED") throw new Error(`Instagram no pudo procesar el video: ${st.status ?? st.status_code}`);
    if (i === 59) throw new Error("Instagram tardó demasiado procesando el video");
  }
  const pub = await graph(`${env.igUserId}/media_publish`, { creation_id: c.id });
  const info = await graph(pub.id, { fields: "permalink" }, "GET").catch(() => ({ permalink: "" }));
  return { id: pub.id as string, url: (info.permalink as string) || "" };
}

/** Comentario fijo (CTA) debajo del Reel. */
export async function commentReel(mediaId: string, text: string) {
  await graph(`${mediaId}/comments`, { message: text });
}
