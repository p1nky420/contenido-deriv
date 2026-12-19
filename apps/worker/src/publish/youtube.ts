import { readFileSync, statSync } from "node:fs";
import { env } from "../env.js";
import { db } from "../db.js";
import type { Brand, Copy } from "../types.js";

/**
 * Cada marca sube a SU canal. El refresh token lo guarda el dashboard al tocar "Conectar YouTube"
 * (bucket privado: connections/<marca>/youtube.json). Client ID/secret vienen de los secrets.
 */
export type YT = { refresh: string; channel?: string };
export async function ytFor(brand: Brand): Promise<YT | null> {
  if (!env.ytClientId || !env.ytClientSecret) return null;
  const c = await db.readConnection(brand.id, "youtube").catch(() => null);
  return c?.refresh_token ? { refresh: c.refresh_token, channel: c.channel_title } : null;
}

async function accessToken(yt: YT) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.ytClientId, client_secret: env.ytClientSecret,
      refresh_token: yt.refresh, grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`YouTube OAuth ${res.status}: ${await res.text()}`);
  return (await res.json()).access_token as string;
}

/** Sube un Short a YouTube (subida resumable). Devuelve el id del video. */
export async function uploadShort(yt: YT, file: string, copy: Copy, long = false): Promise<{ id: string; url: string }> {
  const token = await accessToken(yt);
  const title = long ? copy.youtube.title.replace(/\s*#shorts/gi, "").slice(0, 100)
    : copy.youtube.title.includes("#shorts") ? copy.youtube.title : `${copy.youtube.title} #shorts`.slice(0, 100);
  const meta = {
    snippet: { title, description: copy.youtube.description, tags: copy.youtube.tags, categoryId: "27" /* Educación */ },
    status: { privacyStatus: process.env.YOUTUBE_PRIVACY ?? "public", selfDeclaredMadeForKids: false },
  };
  const size = statSync(file).size;
  const init = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": String(size),
    },
    body: JSON.stringify(meta),
  });
  if (!init.ok) throw new Error(`YouTube init ${init.status}: ${await init.text()}`);
  const location = init.headers.get("location");
  if (!location) throw new Error("YouTube no devolvió URL de subida");
  const up = await fetch(location, { method: "PUT", headers: { "Content-Type": "video/mp4" }, body: readFileSync(file) });
  if (!up.ok) throw new Error(`YouTube upload ${up.status}: ${await up.text()}`);
  const id = (await up.json()).id as string;
  return { id, url: long ? `https://youtube.com/watch?v=${id}` : `https://youtube.com/shorts/${id}` };
}

/** Publica un comentario en el video (la API no permite fijarlo: eso se hace a mano o queda sin fijar). */
export async function comment(yt: YT, videoId: string, text: string) {
  const token = await accessToken(yt);
  const res = await fetch("https://www.googleapis.com/youtube/v3/commentThreads?part=snippet", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ snippet: { videoId, topLevelComment: { snippet: { textOriginal: text } } } }),
  });
  if (!res.ok) throw new Error(`YouTube comment ${res.status}: ${await res.text()}`);
}

/** Estadísticas de varios videos (para el Analista). */
export async function stats(yt: YT, ids: string[]) {
  if (!ids.length) return {} as Record<string, { views: number; likes: number; comments: number }>;
  const token = await accessToken(yt);
  const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${ids.join(",")}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`YouTube stats ${res.status}: ${await res.text()}`);
  const out: Record<string, { views: number; likes: number; comments: number }> = {};
  for (const it of (await res.json()).items ?? []) {
    out[it.id] = { views: +it.statistics.viewCount || 0, likes: +it.statistics.likeCount || 0, comments: +it.statistics.commentCount || 0 };
  }
  return out;
}

/** Verifica la conexión sin subir nada. */
export async function verifyYoutube(brand: Brand): Promise<string> {
  if (!env.ytClientId || !env.ytClientSecret) return `${brand.name}: YouTube sin conectar (faltan YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET en GitHub Secrets)`;
  const yt = await ytFor(brand);
  if (!yt) return `${brand.name}: YouTube sin conectar (toca "Conectar YouTube" en el dashboard)`;
  const token = await accessToken(yt);
  const r = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`YouTube ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const ch = (await r.json()).items?.[0]?.snippet?.title ?? "?";
  return `${brand.name}: YouTube OK → canal "${ch}"`;
}

/** Borra un video del canal (solo cuando Mateo lo pide). */
export async function deleteVideo(yt: YT, videoId: string) {
  const token = await accessToken(yt);
  const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?id=${encodeURIComponent(videoId)}`, {
    method: "DELETE", headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok && res.status !== 404) throw new Error(`YouTube delete ${res.status}: ${await res.text()}`);
}

type YTComment = { id: string; text: string; author: string; authorChannelId?: string };
/** Comentarios principales recientes de un video, con la marca de si el canal ya respondió. */
export async function recentComments(yt: YT, videoId: string): Promise<(YTComment & { answered: boolean; owner: string })[]> {
  const token = await accessToken(yt);
  const url = `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet,replies&videoId=${encodeURIComponent(videoId)}&maxResults=50&order=time&textFormat=plainText`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 404) return []; // video borrado
  if (res.status === 403 && /commentsDisabled/.test(await res.clone().text())) return [];
  if (!res.ok) throw new Error(`YouTube comments ${res.status}: ${await res.text()}`);
  const json = await res.json();
  return (json.items ?? []).map((t: any) => {
    const owner = t.snippet.channelId as string;
    const top = t.snippet.topLevelComment;
    const replies: any[] = t.replies?.comments ?? [];
    return {
      id: top.id, owner,
      text: top.snippet.textDisplay ?? top.snippet.textOriginal ?? "",
      author: top.snippet.authorDisplayName ?? "",
      authorChannelId: top.snippet.authorChannelId?.value,
      answered: replies.some((r) => r.snippet?.authorChannelId?.value === owner),
    };
  });
}

/** Responde a un comentario (hilo) como el canal. */
export async function replyComment(yt: YT, parentId: string, text: string) {
  const token = await accessToken(yt);
  const res = await fetch("https://www.googleapis.com/youtube/v3/comments?part=snippet", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ snippet: { parentId, textOriginal: text } }),
  });
  if (!res.ok) throw new Error(`YouTube reply ${res.status}: ${await res.text()}`);
}


export type NicheShort = { id: string; url: string; title: string; channel: string; channelId: string; views: number; likes: number; comments: number; subs: number; published: string };
/** Busca Shorts recientes del nicho (en español) y los devuelve con vistas y suscriptores del canal. */
export async function searchNiche(yt: YT, queries: string[], days = 30): Promise<NicheShort[]> {
  const token = await accessToken(yt);
  const H = { Authorization: `Bearer ${token}` };
  const after = new Date(Date.now() - days * 864e5).toISOString();
  const ids = new Set<string>();
  for (const q of queries) {
    const u = `https://www.googleapis.com/youtube/v3/search?part=id&type=video&videoDuration=short&order=viewCount&maxResults=25&relevanceLanguage=es&publishedAfter=${after}&q=${encodeURIComponent(q)}`;
    const r = await fetch(u, { headers: H });
    if (!r.ok) { console.log(`  YouTube búsqueda "${q}": ${r.status}`); continue; }
    for (const it of (await r.json()).items ?? []) if (it.id?.videoId) ids.add(it.id.videoId);
  }
  const all = [...ids];
  const out: NicheShort[] = [];
  for (let i = 0; i < all.length; i += 50) {
    const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${all.slice(i, i + 50).join(",")}`, { headers: H });
    if (!r.ok) continue;
    for (const v of (await r.json()).items ?? []) out.push({
      id: v.id, url: `https://www.youtube.com/shorts/${v.id}`, title: v.snippet.title, channel: v.snippet.channelTitle, channelId: v.snippet.channelId,
      views: Number(v.statistics.viewCount ?? 0), likes: Number(v.statistics.likeCount ?? 0), comments: Number(v.statistics.commentCount ?? 0),
      subs: 0, published: v.snippet.publishedAt,
    });
  }
  const chans = [...new Set(out.map((v) => v.channelId))];
  const subs: Record<string, number> = {};
  for (let i = 0; i < chans.length; i += 50) {
    const r = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${chans.slice(i, i + 50).join(",")}`, { headers: H });
    if (!r.ok) continue;
    for (const c of (await r.json()).items ?? []) subs[c.id] = Number(c.statistics.subscriberCount ?? 0);
  }
  return out.map((v) => ({ ...v, subs: subs[v.channelId] ?? 0 }));
}

export type Retention = { views: number; engagedViews?: number; avgPct: number; avgSec: number };
/**
 * Retención de cada video (YouTube Analytics): % promedio visto, segundos promedio y vistas "enganchadas".
 * Necesita el permiso yt-analytics.readonly (se da al tocar de nuevo "Conectar YouTube" en el dashboard).
 * Devuelve null si el canal todavía no dio ese permiso.
 */
export async function retention(yt: YT, ids: string[]): Promise<Record<string, Retention> | null> {
  if (!ids.length) return {};
  const token = await accessToken(yt);
  const end = new Date().toISOString().slice(0, 10);
  const start = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  const out: Record<string, Retention> = {};
  for (const metrics of ["views,engagedViews,averageViewPercentage,averageViewDuration", "views,averageViewPercentage,averageViewDuration"]) {
    const u = `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel==MINE&startDate=${start}&endDate=${end}&metrics=${metrics}&dimensions=video&filters=video==${ids.slice(0, 200).join(",")}`;
    const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` } });
    if (r.status === 401 || r.status === 403) return null;
    if (r.status === 400 && metrics.includes("engagedViews")) continue; // métrica no disponible: se pide sin ella
    if (!r.ok) throw new Error(`YouTube Analytics ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const j = await r.json();
    const cols: string[] = (j.columnHeaders ?? []).map((c: { name: string }) => c.name);
    for (const row of j.rows ?? []) {
      const get = (n: string) => Number(row[cols.indexOf(n)] ?? 0);
      out[String(row[cols.indexOf("video")])] = { views: get("views"), engagedViews: cols.includes("engagedViews") ? get("engagedViews") : undefined, avgPct: get("averageViewPercentage"), avgSec: get("averageViewDuration") };
    }
    return out;
  }
  return out;
}
