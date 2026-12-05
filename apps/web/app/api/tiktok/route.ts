import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

/**
 * Cola de TikTok (lo sube Claude desde el Chrome de Mateo, en TikTok Studio).
 *  GET /api/tiktok?brand=matfx            → videos ya publicados en IG/YT que faltan en TikTok (con URL temporal del mp4 y caption)
 *  GET /api/tiktok?done=<videoId>          → marca ese video como subido a TikTok
 * Protegido por el login del dashboard.
 */
export async function GET(req: NextRequest) {
  const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const p = req.nextUrl.searchParams;
  const done = p.get("done");
  if (done) {
    const { data: v } = await sb.from("videos").select("brand_id, published, script").eq("id", done).single();
    if (!v) return NextResponse.json({ ok: false, error: "no existe" }, { status: 404 });
    const published = { ...(v.published ?? {}), tiktok: { ...(v.published?.tiktok ?? {}), uploaded: true, at: new Date().toISOString() } };
    await sb.from("videos").update({ published }).eq("id", done);
    await sb.from("logs").insert({ brand_id: v.brand_id, video_id: done, agent: "publicador", message: `TikTok listo: ${v.script?.title ?? done}` });
    return NextResponse.json({ ok: true });
  }
  const brand = p.get("brand") ?? "matfx";
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const { data } = await sb.from("videos").select("id, slot, video_path, script, copy, published")
    .eq("brand_id", brand).eq("status", "published").gte("slot", since).order("slot", { ascending: true });
  const pending = [];
  for (const v of data ?? []) {
    if (v.published?.tiktok?.uploaded || !v.video_path) continue;
    const { data: s } = await sb.storage.from("videos").createSignedUrl(v.video_path, 3600);
    pending.push({ id: v.id, slot: v.slot, title: v.script?.title, caption: v.copy?.tiktok?.caption ?? v.published?.tiktok?.caption ?? "", video: s?.signedUrl });
  }
  return NextResponse.json({ brand, pending }, { headers: { "Cache-Control": "no-store" } });
}
