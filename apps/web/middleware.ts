import { NextRequest, NextResponse } from "next/server";

/** Protege todo el dashboard con usuario y clave (DASHBOARD_USER / DASHBOARD_PASSWORD). */
export function middleware(req: NextRequest) {
  const user = process.env.DASHBOARD_USER, pass = process.env.DASHBOARD_PASSWORD;
  if (!user || !pass) {
    if (process.env.NODE_ENV === "production") return new NextResponse("Configura DASHBOARD_USER y DASHBOARD_PASSWORD", { status: 500 });
    return NextResponse.next(); // en local sin clave
  }
  const auth = req.headers.get("authorization") ?? "";
  const [scheme, encoded] = auth.split(" ");
  if (scheme === "Basic" && encoded) {
    const [u, ...rest] = atob(encoded).split(":");
    if (u === user && rest.join(":") === pass) return NextResponse.next();
  }
  return new NextResponse("Acceso restringido", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Fabrica"' } });
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|demo|legal|recursos|api/instagram/webhook).*)"] };
