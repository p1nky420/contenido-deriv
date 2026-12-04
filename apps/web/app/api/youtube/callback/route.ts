import { NextRequest, NextResponse } from "next/server";
import { saveConnection } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Paso 2: Google vuelve aquí; guardamos el permiso del canal de forma privada (bucket de Supabase). */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const [brand, nonce] = (p.get("state") ?? "").split(".");
  const back = (msg: string) => NextResponse.redirect(new URL(`/?brand=${encodeURIComponent(brand ?? "")}&yt=${encodeURIComponent(msg)}`, req.nextUrl.origin));
  if (p.get("error")) return back(`cancelado: ${p.get("error")}`);
  if (!brand || !nonce || req.cookies.get("yt_oauth")?.value !== nonce) return back("sesión vencida, vuelve a intentar");

  const tok = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: p.get("code") ?? "",
      client_id: process.env.YOUTUBE_CLIENT_ID ?? "",
      client_secret: process.env.YOUTUBE_CLIENT_SECRET ?? "",
      redirect_uri: `${req.nextUrl.origin}/api/youtube/callback`,
      grant_type: "authorization_code",
    }),
  }).then((r) => r.json());
  if (!tok.refresh_token) return back(`Google no dio permiso permanente (${tok.error ?? "sin refresh_token"})`);

  const ch = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", {
    headers: { Authorization: `Bearer ${tok.access_token}` },
  }).then((r) => r.json()).catch(() => ({}));
  const channel = ch.items?.[0]?.snippet?.title ?? "";
  if (!channel) return back("esa cuenta de Google no tiene canal de YouTube");

  await saveConnection(brand, "youtube", { refresh_token: tok.refresh_token, channel_title: channel, connected_at: new Date().toISOString() });
  const res = back(`ok: ${channel}`);
  res.cookies.delete({ name: "yt_oauth", path: "/api/youtube" });
  return res;
}
