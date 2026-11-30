import { NextRequest, NextResponse } from "next/server";
import { decide } from "@/lib/data";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  if (body.action !== "approve" && body.action !== "reject") return NextResponse.json({ error: "Acción inválida" }, { status: 400 });
  try {
    await decide(id, body.action, typeof body.feedback === "string" ? body.feedback : undefined);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 409 });
  }
}
