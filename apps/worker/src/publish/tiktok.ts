import { readFileSync, statSync } from "node:fs";
import { db } from "../db.js";
import type { Brand } from "../types.js";

/**
 * TikTok automático con la API oficial (Content Posting API, gratis).
 * El permiso de la cuenta lo guarda el dashboard al tocar "Conectar TikTok" (connections/<marca>/tiktok.json).
 * Modo (variable TIKTOK_MODE):
 * - "inbox" (por defecto): el video llega como borrador a la bandeja de TikTok y Mateo solo toca publicar.
 * - "direct": se publica solo. Hasta que TikTok apruebe la app (auditoría), sale en privado (solo lo ve Mateo).
 */
export type TT = { brand: string; refresh: string; openId?: string };

export async function tiktokFor(brand: Brand): Promise<TT | null> {
  if (!process.env.TIKTOK_CLIENT_KEY || !process.env.TIKTOK_CLIENT_SECRET) return null;
  const c = await db.readConnection(brand.id, "tiktok").catch(() => null);
  return c?.refresh_token ? { brand: brand.id, refresh: c.refresh_token, openId: c.open_id } : null;
}

async function accessToken(tt: TT) {
  const r = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_key: process.env.TIKTOK_CLIENT_KEY ?? "", client_secret: process.env.TIKTOK_CLIENT_SECRET ?? "",
      grant_type: "refresh_token", refresh_token: tt.refresh,
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`TikTok OAuth ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
  // TikTok puede rotar el refresh token: se guarda el nuevo para la próxima vez
  if (j.refresh_token && j.refresh_token !== tt.refresh) {
    const prev = (await db.readConnection(tt.brand, "tiktok").catch(() => null)) ?? {};
    await db.saveJSON(`connections/${tt.brand}/tiktok.json`, { ...prev, refresh_token: j.refresh_token, refreshed_at: new Date().toISOString() });
    tt.refresh = j.refresh_token;
  }
  return j.access_token as string;
}

async function api(token: string, path: string, body: unknown) {
  const r = await fetch(`https://open.tiktokapis.com${path}`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || (j.error?.code && j.error.code !== "ok")) throw new Error(`TikTok ${path} ${r.status}: ${JSON.stringify(j.error ?? j).slice(0, 220)}`);
  return j.data ?? {};
}

/** Sube el video. Devuelve el publish_id y en qué modo salió. */
export async function uploadTiktok(tt: TT, file: string, caption: string): Promise<{ publish_id: string; mode: string; uploaded: true; at: string }> {
  const token = await accessToken(tt);
  const size = statSync(file).size;
  const source_info = { source: "FILE_UPLOAD", video_size: size, chunk_size: size, total_chunk_count: 1 };
  const mode = process.env.TIKTOK_MODE === "direct" ? "direct" : "inbox";
  let data: { upload_url?: string; publish_id?: string };
  if (mode === "direct") {
    const info = await api(token, "/v2/post/publish/creator_info/query/", {});
    const options: string[] = info.privacy_level_options ?? ["SELF_ONLY"];
    const privacy = options.includes("PUBLIC_TO_EVERYONE") ? "PUBLIC_TO_EVERYONE" : options[0] ?? "SELF_ONLY";
    data = await api(token, "/v2/post/publish/video/init/", {
      post_info: { title: caption.slice(0, 2200), privacy_level: privacy, disable_duet: false, disable_comment: false, disable_stitch: false, video_cover_timestamp_ms: 1000 },
      source_info,
    });
  } else {
    data = await api(token, "/v2/post/publish/inbox/video/init/", { source_info });
  }
  if (!data.upload_url || !data.publish_id) throw new Error("TikTok no devolvió la URL de subida");
  const up = await fetch(data.upload_url, {
    method: "PUT",
    headers: { "Content-Type": "video/mp4", "Content-Length": String(size), "Content-Range": `bytes 0-${size - 1}/${size}` },
    body: readFileSync(file),
  });
  if (!up.ok) throw new Error(`TikTok subida ${up.status}: ${(await up.text()).slice(0, 200)}`);
  return { publish_id: data.publish_id, mode, uploaded: true, at: new Date().toISOString() };
}

export async function verifyTiktok(brand: Brand): Promise<string> {
  if (!process.env.TIKTOK_CLIENT_KEY || !process.env.TIKTOK_CLIENT_SECRET) return `${brand.name}: TikTok sin conectar (faltan TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET en GitHub Secrets)`;
  const tt = await tiktokFor(brand);
  if (!tt) return `${brand.name}: TikTok sin conectar (toca "Conectar TikTok" en el dashboard)`;
  await accessToken(tt);
  return `${brand.name}: TikTok OK (modo ${process.env.TIKTOK_MODE === "direct" ? "publicación directa" : "borrador en tu bandeja"})`;
}
