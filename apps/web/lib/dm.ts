import { createClient } from "@supabase/supabase-js";

/**
 * DM automático: si alguien comenta una palabra clave (DEMO, ICT…) en un Reel de la marca,
 * se le envía un mensaje privado (Private Replies de Instagram: 1 mensaje, dentro de 7 días)
 * y se responde el comentario en público. Reglas por marca en brands/*.json → "dm".
 */
const GRAPH = () => `https://graph.facebook.com/${process.env.GRAPH_API_VERSION || "v23.0"}`;
const db = () => createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

type Rule = { keyword: string; message: string; reply?: string; summary?: boolean };

/** Resumen del video comentado: el que escribió el Copywriter, o uno armado con las frases del guion. */
async function summaryFor(sb: ReturnType<typeof db>, brandId: string, mediaId: string) {
  if (!mediaId) return null;
  const { data } = await sb.from("videos").select("script, copy").eq("brand_id", brandId).eq("published->instagram->>id", mediaId).limit(1);
  const v = data?.[0];
  if (!v) return null;
  let points: string = v.copy?.summary ?? "";
  if (!points) {
    const scenes = (v.script?.scenes ?? []).filter((s: any, i: number, a: any[]) => i > 0 && i < a.length - 1 && s.voice);
    points = scenes.map((s: any) => `• ${String(s.voice).trim()}`).join("\n");
  }
  return points ? { title: String(v.script?.title ?? "este video"), points: points.slice(0, 650) } : null;
}

async function post(path: string, token: string, body: Record<string, unknown>) {
  const r = await fetch(`${GRAPH()}/${path}?access_token=${encodeURIComponent(token)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.message ?? `HTTP ${r.status}`);
  return j;
}

export async function handleInstagramComment(entryId: string, v: Record<string, any>) {
  let igUserId = entryId;
  const commentId = String(v.id ?? ""), text = String(v.text ?? ""), from = v.from ?? {};
  if (!commentId || !text) return; // ignora los comentarios de la propia cuenta

  const sb = db();
  const { data: brands } = await sb.from("brands").select("id, config");
  const brand = (brands ?? []).find((b) => b.config?.instagram?.userId === igUserId || (b.config?.instagram?.altIds ?? []).includes(igUserId));
  if (!brand) { console.log("dm: ninguna marca con id", igUserId); return; }
  const ig = brand.config.instagram;
  if ([ig.userId, ...(ig.altIds ?? [])].includes(String(from.id))) return; // ignora los comentarios de la propia cuenta
  igUserId = ig.userId;
  const rules: Rule[] = brand.config.dm ?? [];
  const t = ` ${norm(text)} `;
  const rule = rules.find((r) => new RegExp(`[^A-Z0-9]${norm(r.keyword)}[^A-Z0-9]`).test(t));
  if (!rule) { console.log("dm: sin palabra clave en", text); return; }

  // Una sola respuesta por comentario (Meta reenvía avisos a veces)
  const tag = `[c:${commentId}]`;
  const { data: dup } = await sb.from("logs").select("id").eq("brand_id", brand.id).like("message", `%${tag}%`).limit(1);
  if (dup?.length) return;

  const token = process.env[brand.config.instagram.tokenEnv ?? ""] ?? "";
  if (!token) throw new Error(`Falta ${brand.config.instagram.tokenEnv} en Vercel`);
  const who = from.username ? `@${from.username}` : "alguien";
  let text_ = rule.message;
  if (rule.summary) {
    const sum = await summaryFor(sb, brand.id, String(v.media?.id ?? "")).catch(() => null);
    if (sum) text_ = `¡Hola! 👋 Aquí tienes el resumen de "${sum.title}":\n\n${sum.points}\n\nPara practicar lo que viste, este es el broker que recomendamos (cuenta demo gratis):\n👉 ${brand.config.links?.broker ?? brand.config.cta?.link ?? ""}\n\nMañana sale la siguiente parte. Activa las notificaciones 🔔`;
  }
  try {
    try {
      await post(`${igUserId}/messages`, token, { recipient: { comment_id: commentId }, message: { text: text_ } });
    } catch {
      // Alternativa: algunas cuentas piden el token de la página para mensajes
      const page = brand.config.instagram.pageId;
      const pt = await fetch(`${GRAPH()}/${page}?fields=access_token&access_token=${encodeURIComponent(token)}`).then((r) => r.json());
      if (!pt.access_token) throw new Error(pt.error?.message ?? "sin token de página");
      await post(`${page}/messages`, pt.access_token, { recipient: { comment_id: commentId }, message: { text: text_ } });
    }
    if (rule.reply) await post(`${commentId}/replies`, token, { message: rule.reply }).catch(() => null);
    await sb.from("logs").insert({ brand_id: brand.id, agent: "publicador", message: `DM "${rule.keyword}" enviado a ${who} ${tag}` });
  } catch (e) {
    await sb.from("logs").insert({ brand_id: brand.id, agent: "publicador", message: `No pude enviar el DM "${rule.keyword}" a ${who}: ${(e as Error).message.slice(0, 120)} ${tag}` });
  }
}
