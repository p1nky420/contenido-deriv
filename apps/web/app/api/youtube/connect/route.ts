import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { brandExists } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Paso 1: manda a Google para elegir el canal de YouTube de la marca. */
export async function GET(req: NextRequest) {
  const brand = req.nextUrl.searchParams.get("brand") ?? "";
  const clientId = process.env.YOUTUBE_CLIENT_ID;
  if (!clientId || !process.env.YOUTUBE_CLIENT_SECRET) {
    return new NextResponse("Falta YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET en las variables de Vercel.", { status: 500 });
  }
  if (!(await brandExists(brand))) return new NextResponse("Marca no encontrada", { status: 404 });
  const nonce = randomBytes(16).toString("hex");
  const redirect = `${req.nextUrl.origin}/api/youtube/callback`;
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirect,
    response_type: "code",
    access_type: "offline",
    prompt: "consent select_account",
    include_granted_scopes: "true",
    // yt-analytics.readonly: para que el Analista vea la retención (cuánto del video miran y cuántos deslizan)
    scope: "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.force-ssl https://www.googleapis.com/auth/yt-analytics.readonly",
    state: `${brand}.${nonce}`,
  }).toString();
  const res = NextResponse.redirect(url);
  res.cookies.set("yt_oauth", nonce, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/youtube" });
  return res;
}
