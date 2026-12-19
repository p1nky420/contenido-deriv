import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { brandExists } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Paso 1: manda a TikTok para dar permiso de subir videos a la cuenta de la marca. */
export async function GET(req: NextRequest) {
  const brand = req.nextUrl.searchParams.get("brand") ?? "";
  const key = process.env.TIKTOK_CLIENT_KEY;
  if (!key || !process.env.TIKTOK_CLIENT_SECRET) {
    return new NextResponse("Falta TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET en las variables de Vercel.", { status: 500 });
  }
  if (!(await brandExists(brand))) return new NextResponse("Marca no encontrada", { status: 404 });
  const nonce = randomBytes(16).toString("hex");
  const url = new URL("https://www.tiktok.com/v2/auth/authorize/");
  url.search = new URLSearchParams({
    client_key: key,
    response_type: "code",
    scope: "user.info.basic,video.upload,video.publish",
    redirect_uri: `${req.nextUrl.origin}/api/tiktok/callback`,
    state: `${brand}.${nonce}`,
  }).toString();
  const res = NextResponse.redirect(url);
  res.cookies.set("tt_oauth", nonce, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/tiktok" });
  return res;
}
