import { writeFileSync } from "node:fs";
import { env } from "./env.js";

/**
 * Imágenes gratis para las escenas "photo" (personas y escenas cinematográficas).
 * Prueba en orden los proveedores que tengan clave; si ninguno tiene, intenta Pollinations sin clave.
 * - Cloudflare Workers AI (FLUX.1 schnell): cuota gratis diaria. Secrets CF_ACCOUNT_ID y CF_API_TOKEN.
 * - SiliconFlow (modelos chinos: Kolors, Qwen-Image): SILICONFLOW_API_KEY (y SILICONFLOW_IMAGE_MODEL opcional).
 * - Pollinations (FLUX): POLLINATIONS_TOKEN (gratis en enter.pollinations.ai); sin clave usa el acceso anónimo si sigue abierto.
 * Devuelve el nombre del proveedor que funcionó, o null si ninguno (la escena pasa a ser de texto).
 */
const STYLE = "vertical 9:16 cinematic photo, photorealistic, shallow depth of field, dramatic lighting, high detail, no text, no letters, no logos, no watermark";

function okImage(buf: Buffer) {
  // JPEG o PNG o WEBP de tamaño razonable
  const jpg = buf[0] === 0xff && buf[1] === 0xd8;
  const png = buf[0] === 0x89 && buf[1] === 0x50;
  const webp = buf.slice(8, 12).toString() === "WEBP";
  return buf.length > 15_000 && (jpg || png || webp);
}

async function cloudflare(prompt: string, seed: number): Promise<Buffer | null> {
  const acc = process.env.CF_ACCOUNT_ID, tok = process.env.CF_API_TOKEN;
  if (!acc || !tok) return null;
  const model = process.env.CF_IMAGE_MODEL || "@cf/black-forest-labs/flux-1-schnell";
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acc}/ai/run/${model}`, {
    method: "POST", headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, steps: 8, seed }), signal: AbortSignal.timeout(120_000),
  });
  if (!r.ok) throw new Error(`Cloudflare ${r.status}: ${(await r.text()).slice(0, 160)}`);
  const type = r.headers.get("content-type") ?? "";
  if (type.startsWith("image/")) return Buffer.from(await r.arrayBuffer());
  const j = await r.json();
  const b64 = j?.result?.image ?? j?.image;
  return b64 ? Buffer.from(b64, "base64") : null;
}

async function siliconflow(prompt: string, seed: number): Promise<Buffer | null> {
  const key = process.env.SILICONFLOW_API_KEY;
  if (!key) return null;
  const base = process.env.SILICONFLOW_BASE || "https://api.siliconflow.cn/v1";
  const model = process.env.SILICONFLOW_IMAGE_MODEL || "Kwai-Kolors/Kolors";
  const r = await fetch(`${base}/images/generations`, {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, prompt, image_size: "768x1024", batch_size: 1, seed, num_inference_steps: 20 }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!r.ok) throw new Error(`SiliconFlow ${r.status}: ${(await r.text()).slice(0, 160)}`);
  const url = (await r.json())?.images?.[0]?.url;
  if (!url) return null;
  return Buffer.from(await (await fetch(url, { signal: AbortSignal.timeout(60_000) })).arrayBuffer());
}

async function pollinations(prompt: string, seed: number): Promise<Buffer | null> {
  const tok = process.env.POLLINATIONS_TOKEN;
  const q = `width=1080&height=1920&seed=${seed}&nologo=true&model=${process.env.POLLINATIONS_MODEL || "flux"}`;
  const url = tok
    ? `https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?${q}`
    : `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${q}`;
  const r = await fetch(url, { headers: tok ? { Authorization: `Bearer ${tok}` } : {}, signal: AbortSignal.timeout(150_000) });
  if (!r.ok) throw new Error(`Pollinations ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

const PROVIDERS: [string, (p: string, s: number) => Promise<Buffer | null>][] = [
  ["Cloudflare FLUX", cloudflare], ["SiliconFlow", siliconflow], ["Pollinations", pollinations],
];
/** Proveedores que fallaron en esta corrida: no se insiste con ellos. */
const down = new Set<string>();

export async function generateImage(prompt: string, out: string, seed: number): Promise<string | null> {
  if (env.mockLlm) return null;
  const full = `${prompt.trim().replace(/\.$/, "")}. ${STYLE}`;
  for (const [name, fn] of PROVIDERS) {
    if (down.has(name)) continue;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const buf = await fn(full, seed + attempt);
        if (!buf) { down.add(name); break; } // sin clave: siguiente proveedor
        if (!okImage(buf)) throw new Error("no devolvió una imagen válida");
        writeFileSync(out, buf);
        return name;
      } catch (e) {
        console.warn(`  Imagen (${name}): ${(e as Error).message.slice(0, 140)}`);
        if (attempt === 1) down.add(name);
        else await new Promise((r) => setTimeout(r, 6_000));
      }
    }
  }
  return null;
}
