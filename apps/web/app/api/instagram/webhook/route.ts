import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { handleInstagramComment } from "@/lib/dm";

export const dynamic = "force-dynamic";

/** Meta verifica el webhook una vez con un GET (hub.challenge). */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const ok = p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === process.env.IG_WEBHOOK_VERIFY_TOKEN && !!process.env.IG_WEBHOOK_VERIFY_TOKEN;
  return ok ? new NextResponse(p.get("hub.challenge") ?? "") : new NextResponse("forbidden", { status: 403 });
}

/** Cada comentario nuevo en Instagram llega aquí. Solo se aceptan avisos firmados por Meta. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  console.log("ig-webhook POST", raw.slice(0, 500));
  const secret = process.env.META_APP_SECRET;
  const sig = req.headers.get("x-hub-signature-256") ?? "";
  if (!secret) return new NextResponse("missing META_APP_SECRET", { status: 500 });
  const expected = "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    console.error("ig-webhook firma inválida (revisa META_APP_SECRET)");
    return new NextResponse("bad signature", { status: 401 });
  }
  const body = JSON.parse(raw) as { object?: string; entry?: { id: string; changes?: { field: string; value: Record<string, any> }[] }[] };
  if (body.object === "instagram") {
    for (const e of body.entry ?? []) {
      for (const c of e.changes ?? []) {
        if (c.field === "comments") await handleInstagramComment(e.id, c.value).catch((err) => console.error("dm", err));
      }
    }
  }
  return NextResponse.json({ ok: true });
}
