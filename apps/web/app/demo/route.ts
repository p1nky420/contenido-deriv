import { NextRequest, NextResponse } from "next/server";
import { goLink } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Link corto y bonito: /demo → link de afiliado de la marca (brands/*.json → "links"). Cuenta cada clic. */
export async function GET(req: NextRequest) {
  const url = await goLink("demo", req.nextUrl.searchParams.get("v"));
  return url ? NextResponse.redirect(url, 307) : new NextResponse("Link no configurado", { status: 404 });
}
