import { NextRequest, NextResponse } from "next/server";
import { saveConnection } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Paso 2: TikTok vuelve aquí; guardamos el permiso de la cuenta de forma privada (bucket de Supabase). */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const [brand, nonce] = (p.get("state") ?? "").split(".");
  const back = (msg: string) => NextResponse.redirect(new URL(`/?brand=${encodeURIComponent(brand ?? "")}&tt=${encodeURIComponent(msg)}`, req.nextUrl.origin));
  if (p.get("error")) return back(`cancelado: ${p.get("error")}`);
  if (!brand || !nonce || req.cookies.get("tt_oauth")?.value !== nonce) return back("sesión vencida, vuelve a intentar");

  const tok = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_key: process.env.TIKTOK_CLIENT_KEY ?? "",
      client_secret: process.env.TIKTOK_CLIENT_SECRET ?? "",
      code: p.get("code") ?? "",
      grant_type: "authorization_code",
      redirect_uri: `${req.nextUrl.origin}/api/tiktok/callback`,
    }),
  }).then((r) => r.json()).catch(() => ({}));
  if (!tok.refresh_token) return back(`TikTok no dio permiso (${tok.error_description ?? tok.error ?? "sin refresh_token"})`);

  await saveConnection(brand, "tiktok", { refresh_token: tok.refresh_token, open_id: tok.open_id ?? "", scope: tok.scope ?? "", connected_at: new Date().toISOString() });
  const res = back("ok");
  res.cookies.delete({ name: "tt_oauth", path: "/api/tiktok" });
  return res;
}
