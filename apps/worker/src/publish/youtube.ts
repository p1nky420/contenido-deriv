import { readFileSync, statSync } from "node:fs";
import { env } from "../env.js";
import type { Copy } from "../types.js";

export const youtubeReady = () => Boolean(env.ytClientId && env.ytClientSecret && env.ytRefreshToken);

async function accessToken() {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.ytClientId, client_secret: env.ytClientSecret,
      refresh_token: env.ytRefreshToken, grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`YouTube OAuth ${res.status}: ${await res.text()}`);
  return (await res.json()).access_token as string;
}

/** Sube un Short a YouTube (subida resumable). Devuelve el id del video. */
export async function uploadShort(file: string, copy: Copy): Promise<{ id: string; url: string }> {
  const token = await accessToken();
  const title = copy.youtube.title.includes("#shorts") ? copy.youtube.title : `${copy.youtube.title} #shorts`.slice(0, 100);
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
  return { id, url: `https://youtube.com/shorts/${id}` };
}

/** Publica un comentario en el video (la API no permite fijarlo: eso se hace a mano o queda sin fijar). */
export async function comment(videoId: string, text: string) {
  const token = await accessToken();
  const res = await fetch("https://www.googleapis.com/youtube/v3/commentThreads?part=snippet", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ snippet: { videoId, topLevelComment: { snippet: { textOriginal: text } } } }),
  });
  if (!res.ok) throw new Error(`YouTube comment ${res.status}: ${await res.text()}`);
}

/** Estadísticas de varios videos (para el Analista). */
export async function stats(ids: string[]) {
  if (!ids.length) return {} as Record<string, { views: number; likes: number; comments: number }>;
  const token = await accessToken();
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
