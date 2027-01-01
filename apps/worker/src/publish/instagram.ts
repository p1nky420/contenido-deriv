import { env } from "../env.js";

/** Instagram Reels vía la Graph API oficial (cuenta profesional conectada a una página de Facebook). */
import type { Brand } from "../types.js";

/** Cada marca publica en SU cuenta: brands/*.json → "instagram": {"userId": "...", "tokenEnv": "INSTAGRAM_TOKEN_X"} */
type IG = { userId: string; token: string };
export function igFor(brand: Brand): IG | null {
  const cfg = (brand as Brand & { instagram?: { userId?: string; tokenEnv?: string } }).instagram;
  const userId = cfg?.userId ?? "";
  const token = (cfg?.tokenEnv && process.env[cfg.tokenEnv]) || env.igToken;
  return userId && token ? { userId, token } : null;
}
export const instagramReady = (brand: Brand) => Boolean(igFor(brand));

const G = () => `https://graph.facebook.com/${env.graphVersion}`;

async function graph(ig: IG, path: string, params: Record<string, string>, method: "GET" | "POST" = "POST") {
  const qs = new URLSearchParams({ ...params, access_token: ig.token });
  const url = method === "GET" ? `${G()}/${path}?${qs}` : `${G()}/${path}`;
  const r = await fetch(url, method === "GET" ? {} : { method, body: qs, signal: AbortSignal.timeout(60_000) });
  const j = (await r.json()) as Record<string, any>;
  if (!r.ok || j.error) throw new Error(`Instagram ${r.status}: ${j.error?.message ?? JSON.stringify(j).slice(0, 200)}`);
  return j;
}

/** Sube un Reel desde una URL pública temporal y lo publica. Devuelve id y link. */
export async function uploadReel(ig: IG, videoUrl: string, caption: string, coverUrl?: string) {
  const c = await graph(ig, `${ig.userId}/media`, { media_type: "REELS", video_url: videoUrl, caption, share_to_feed: "true", ...(coverUrl ? { cover_url: coverUrl } : { thumb_offset: "600" }) });
  // Instagram procesa el video: esperar hasta FINISHED (máx ~10 min)
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 10_000));
    const st = await graph(ig, c.id, { fields: "status_code,status" }, "GET");
    if (st.status_code === "FINISHED") break;
    if (st.status_code === "ERROR" || st.status_code === "EXPIRED") throw new Error(`Instagram no pudo procesar el video: ${st.status ?? st.status_code}`);
    if (i === 59) throw new Error("Instagram tardó demasiado procesando el video");
  }
  const pub = await graph(ig, `${ig.userId}/media_publish`, { creation_id: c.id });
  const info = await graph(ig, pub.id, { fields: "permalink" }, "GET").catch(() => ({ permalink: "" }));
  return { id: pub.id as string, url: (info.permalink as string) || "" };
}

/** Comentario fijo (CTA) debajo del Reel. */
export async function commentReel(ig: IG, mediaId: string, text: string) {
  await graph(ig, `${mediaId}/comments`, { message: text });
}

/** Verifica la conexión sin publicar nada: lee la cuenta y la vigencia del token. */
export async function verifyInstagram(brand: Brand): Promise<string> {
  const ig = igFor(brand);
  if (!ig) return `${brand.name}: Instagram sin conectar (falta userId o token)`;
  const acc = await graph(ig, ig.userId, { fields: "username,name" }, "GET");
  return `${brand.name}: Instagram OK → @${acc.username} (${acc.name})`;
}

/** Solo lectura: ¿Meta sigue mandando los comentarios al webhook del DM? Permisos, suscripción de la página y comentarios recientes. */
export async function checkDm(brand: Brand): Promise<string[]> {
  const ig = igFor(brand);
  if (!ig) return ["Instagram sin conectar"];
  const out: string[] = [];
  const pageId = (brand as Brand & { instagram?: { pageId?: string } }).instagram?.pageId;
  const perms = await fetch(`${G()}/me/permissions?access_token=${encodeURIComponent(ig.token)}`).then((r) => r.json()).catch(() => ({}));
  out.push(`permisos: ${(perms.data ?? []).filter((p: { status: string }) => p.status === "granted").map((p: { permission: string }) => p.permission).join(", ") || perms.error?.message || "?"}`);
  if (pageId) {
    const page = await fetch(`${G()}/${pageId}?fields=name,access_token&access_token=${encodeURIComponent(ig.token)}`).then((r) => r.json()).catch(() => ({}));
    if (page.access_token) {
      const subs = await fetch(`${G()}/${pageId}/subscribed_apps?access_token=${encodeURIComponent(page.access_token)}`).then((r) => r.json()).catch(() => ({}));
      out.push(`página ${page.name}: apps suscritas ${JSON.stringify((subs.data ?? []).map((a: { name: string; subscribed_fields: string[] }) => `${a.name}:${a.subscribed_fields}`)) || subs.error?.message}`);
    } else out.push(`página: ${page.error?.message ?? "sin token de página"}`);
  } else out.push("sin pageId en la marca");
  const media = await fetch(`${G()}/${ig.userId}/media?fields=id,timestamp,caption,comments.limit(20){text,timestamp,from}&limit=12&access_token=${encodeURIComponent(ig.token)}`).then((r) => r.json()).catch(() => ({}));
  if (media.error) out.push(`media: ${media.error.message}`);
  for (const m of media.data ?? []) {
    const cs = (m.comments?.data ?? []).filter((c: { from?: { id?: string } }) => String(c.from?.id ?? "") !== ig.userId);
    const cta = /comenta\s+demo/i.test(m.caption ?? "") ? "caption pide DEMO" : "caption SIN DEMO";
    out.push(`reel ${String(m.timestamp).slice(0, 16)} · ${cta} · ${cs.length} comentarios de otros${cs.length ? ": " + cs.map((c: { text: string; timestamp: string }) => `"${String(c.text).slice(0, 40)}" ${String(c.timestamp).slice(5, 16)}`).join(" | ") : ""}`);
  }
  return out;
}

export type NicheReel = { id: string; url: string; account: string; followers: number; caption: string; likes: number; comments: number; mediaUrl?: string; published: string };
/** Reels recientes de otras cuentas de empresa/creador (Business Discovery). Las que no se pueden consultar se saltan. */
export async function reelsOf(ig: IG, usernames: string[]): Promise<{ reels: NicheReel[]; skipped: string[] }> {
  const reels: NicheReel[] = [];
  const skipped: string[] = [];
  for (const u of usernames) {
    const fields = `business_discovery.username(${u}){username,followers_count,media.limit(40){id,caption,like_count,comments_count,media_type,media_product_type,permalink,timestamp,media_url}}`;
    const r = await fetch(`${G()}/${ig.userId}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(ig.token)}`);
    const j = await r.json().catch(() => ({}));
    const bd = j.business_discovery;
    if (!r.ok || !bd) { skipped.push(`${u} (${j.error?.message?.slice(0, 60) ?? r.status})`); continue; }
    for (const m of bd.media?.data ?? []) {
      if (m.media_type !== "VIDEO") continue;
      reels.push({ id: m.id, url: m.permalink, account: bd.username, followers: bd.followers_count ?? 0, caption: m.caption ?? "",
        likes: m.like_count ?? 0, comments: m.comments_count ?? 0, mediaUrl: m.media_url, published: m.timestamp });
    }
  }
  return { reels, skipped };
}

/** Métricas de un Reel propio: likes y comentarios siempre; vistas, guardados y compartidos si el token tiene permiso de estadísticas. */
export async function reelStats(ig: IG, mediaId: string) {
  const base = await fetch(`${G()}/${mediaId}?fields=like_count,comments_count&access_token=${encodeURIComponent(ig.token)}`).then((r) => r.json()).catch(() => ({}));
  const ins = await fetch(`${G()}/${mediaId}/insights?metric=views,saved,shares&access_token=${encodeURIComponent(ig.token)}`).then((r) => r.json()).catch(() => ({}));
  const m: Record<string, number> = {};
  for (const d of ins.data ?? []) m[d.name] = d.values?.[0]?.value ?? d.total_value?.value ?? 0;
  // Retención: segundos promedio que miran el Reel (va aparte: si Meta no da esta métrica, no tumba las demás)
  const w = await fetch(`${G()}/${mediaId}/insights?metric=ig_reels_avg_watch_time&access_token=${encodeURIComponent(ig.token)}`).then((r) => r.json()).catch(() => ({}));
  const avgMs = w.data?.[0]?.values?.[0]?.value ?? w.data?.[0]?.total_value?.value;
  return { likes: base.like_count ?? 0, comments: base.comments_count ?? 0, views: m.views, saved: m.saved, shares: m.shares, avgWatchS: typeof avgMs === "number" ? Math.round(avgMs / 100) / 10 : undefined, insightsError: ins.error?.message as string | undefined };
}
