import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

/**
 * Suscribe la página de Facebook de una marca a la app, para que Meta envíe los
 * comentarios de Instagram al webhook. Protegido por el login del dashboard.
 * Uso: /api/instagram/subscribe?brand=matfx
 */
export async function GET(req: NextRequest) {
  const brandId = req.nextUrl.searchParams.get("brand") ?? "matfx";
  const v = process.env.GRAPH_API_VERSION || "v23.0";
  const G = `https://graph.facebook.com/${v}`;
  const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data: b } = await sb.from("brands").select("config").eq("id", brandId).single();
  const ig = b?.config?.instagram;
  if (!ig?.pageId) return NextResponse.json({ ok: false, error: `La marca ${brandId} no tiene pageId` }, { status: 400 });
  const token = process.env[ig.tokenEnv ?? ""] ?? "";
  if (!token) return NextResponse.json({ ok: false, error: `Falta ${ig.tokenEnv} en Vercel` }, { status: 400 });

  const page = await fetch(`${G}/${ig.pageId}?fields=name,access_token&access_token=${encodeURIComponent(token)}`).then((r) => r.json());
  if (!page.access_token) return NextResponse.json({ ok: false, paso: "token de página", error: page.error?.message ?? "sin token de página" });

  const sub = await fetch(`${G}/${ig.pageId}/subscribed_apps?subscribed_fields=feed&access_token=${encodeURIComponent(page.access_token)}`, { method: "POST" }).then((r) => r.json());
  const now = await fetch(`${G}/${ig.pageId}/subscribed_apps?access_token=${encodeURIComponent(page.access_token)}`).then((r) => r.json());
  const perms = await fetch(`${G}/me/permissions?access_token=${encodeURIComponent(token)}`).then((r) => r.json());
  return NextResponse.json({
    ok: !!sub.success,
    pagina: page.name,
    suscripcion: sub.error?.message ?? sub,
    apps_suscritas: (now.data ?? []).map((a: any) => ({ app: a.name, campos: a.subscribed_fields })),
    permisos_token: (perms.data ?? []).filter((p: any) => p.status === "granted").map((p: any) => p.permission),
  });
}
