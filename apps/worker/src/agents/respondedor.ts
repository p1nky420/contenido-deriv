import { db } from "../db.js";
import { say } from "../office.js";
import { recentComments, replyComment, ytFor } from "../publish/youtube.js";
import type { Brand, Video } from "../types.js";

type Rule = { keyword: string; summary?: boolean };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

/** Texto de respuesta en YouTube: resumen si la palabra es de la serie; el link siempre "en la descripción" (YouTube esconde respuestas con links). */
function answerFor(rule: Rule, v: Video, brand: Brand) {
  if (rule.summary) {
    let points = v.copy?.summary ?? "";
    if (!points) {
      const sc = (v.script?.scenes ?? []).filter((s, i, a) => i > 0 && i < a.length - 1 && s.voice);
      points = sc.map((s) => `• ${s.voice!.trim()}`).join("\n");
    }
    return `¡Gracias por comentar! 🙌 Aquí va el resumen de "${v.script?.title ?? "este video"}":\n\n${points.slice(0, 700)}\n\nEl link del broker que recomendamos (cuenta demo gratis) está en la descripción 👆 Mañana sale la siguiente parte.`;
  }
  return `¡Hola! 👋 El link del broker que recomendamos para abrir tu cuenta demo gratis está en la descripción del video 👆 Practica en demo antes de arriesgar dinero real.`;
}

/** Respondedor: contesta en YouTube a quien comente una palabra clave (DEMO, ICT…) en los Shorts de las últimas 2 semanas. */
export async function answerYoutube(brand: Brand) {
  const rules: Rule[] = ((brand as Brand & { dm?: Rule[] }).dm ?? []);
  if (!rules.length) return;
  const yt = await ytFor(brand);
  if (!yt) return;
  const vids = await db.listVideos(brand.id, { statuses: ["published"], since: new Date(Date.now() - 14 * 864e5).toISOString() });
  let sent = 0;
  for (const v of vids) {
    const ytId = (v.published as { youtube?: { id?: string } } | null)?.youtube?.id;
    if (!ytId) continue;
    const comments = await recentComments(yt, ytId).catch((e) => { console.log(`YT comentarios ${ytId}: ${(e as Error).message}`); return []; });
    for (const c of comments) {
      if (c.answered || c.authorChannelId === c.owner) continue;
      const t = ` ${norm(c.text)} `;
      const rule = rules.find((r) => new RegExp(`[^A-Z0-9]${norm(r.keyword)}[^A-Z0-9]`).test(t));
      if (!rule) continue;
      try {
        await replyComment(yt, c.id, answerFor(rule, v, brand));
        sent++;
        await say(brand.id, "publicador", `YouTube: respondí "${rule.keyword}" a ${c.author || "alguien"} en "${v.script?.title ?? ytId}"`, v.id);
      } catch (e) {
        await say(brand.id, "publicador", `YouTube: no pude responder a ${c.author || "alguien"}: ${(e as Error).message.slice(0, 120)}`, v.id);
      }
      if (sent >= 30) return; // tope por corrida para cuidar la cuota de YouTube
    }
  }
}
