import { NextRequest, NextResponse } from "next/server";
import { createReadStream, existsSync, statSync } from "node:fs";
import { Readable } from "node:stream";
import { mediaUrl } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Redirige a una URL firmada de Supabase (1 h) o sirve el archivo local en modo prueba. */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("No encontrado", { status: 404 });
  const m = await mediaUrl(id);
  if (m.url) return NextResponse.redirect(m.url);
  if (m.localFile && existsSync(m.localFile)) {
    const stream = Readable.toWeb(createReadStream(m.localFile)) as ReadableStream;
    return new NextResponse(stream, { headers: { "Content-Type": "video/mp4", "Content-Length": String(statSync(m.localFile).size) } });
  }
  return new NextResponse("Sin video", { status: 404 });
}
