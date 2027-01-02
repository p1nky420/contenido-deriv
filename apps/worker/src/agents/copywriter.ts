import { askJSON } from "../llm.js";
import { work } from "../office.js";
import { humanizeDeep } from "../hooks.js";
import type { Brand, Copy, Research, Script } from "../types.js";

/** Copywriter: títulos, descripciones y hashtags por red. Los avisos legales se agregan siempre por código. */
export async function writeCopy(brand: Brand, script: Script, r: Research, videoId: string): Promise<Copy> {
  return work(brand.id, "copywriter", `Copy para: ${script.title}`, async () => {
    const voice = script.scenes.map((s) => s.voice).join(" ");
    const { data: raw } = await askJSON<{ ytTitle: string; hook: string; hashtags: string[]; tiktok: string; pinned: string; summary: string }>({
      system: `Eres el Copywriter de ${brand.name}. Escribes títulos y textos que generan clics sin engañar ni prometer ganancias.
Reglas:\n${brand.compliance.rules.map((x) => "- " + x).join("\n")}`,
      prompt: `Guion del Short: "${voice}"
Tema: ${r.topic}
Devuelve SOLO JSON:
{"ytTitle":"título YouTube, máx 70 caracteres, palabra clave al inicio, en palabras simples (sin jerga como IPDA, CHoCH, BOS, FVG, OTE, order block; sin 'Parte N')","hook":"2 líneas de descripción con la palabra clave","hashtags":["5 hashtags del tema (nunca #ICT ni #InnerCircleTrader)"],"tiktok":"caption corto con gancho, máx 150 caracteres, solo educativo: sin nombrar brokers ni plataformas, sin links y sin pedir comentarios a cambio de algo","pinned":"comentario fijado corto con una pregunta sobre el tema y que diga que el link del broker que recomendamos está en la descripción (no pidas comentar una palabra a cambio del link)","summary":"resumen del video para mandar por DM a quien lo pida: 3 a 5 puntos clave en texto plano, cada uno empieza con '• ' y es una frase clara que se entiende sola (qué es, cómo se ve, el ejemplo, el error común, qué hacer). Máx 550 caracteres, sin hashtags ni links"}`,
      mock: {
        ytTitle: "Volatility 75 explicado: el índice que nunca duerme 📉",
        hook: "Qué es Volatility 75, por qué se mueve tan fuerte y cómo practicarlo sin arriesgar dinero.",
        hashtags: ["#volatility75", "#indicessinteticos", "#gestionderiesgo", "#deriv"],
        tiktok: "Este índice nunca duerme y se mueve al 75% 😳 ¿Lo conocías?",
        pinned: "¿Ya conocías V75? El link del broker que recomiendo está en la descripción 👆",
        summary: "• Volatility 75 es un índice sintético que abre todos los días.\n• Simula una volatilidad alta: se mueve fuerte y rápido.\n• Entrar sin stop loss es la forma más rápida de vaciar la cuenta.\n• Arriesga máximo 1 a 2% por operación y practica primero en demo.",
      },
    });
    const data = humanizeDeep(raw);
    const tags = Array.from(new Set([...data.hashtags, ...brand.copy.baseHashtags])).slice(0, 8);
    const legal = [brand.copy.affiliateDisclosure, brand.copy.riskWarning].filter(Boolean).join(" ");
    // Un link por red (bit.ly distintos) para saber de qué red vienen los clics y registros
    const ytLink = brand.cta.links?.youtube || brand.cta.link;
    const igLink = brand.cta.links?.instagram || brand.cta.link;
    const link = ytLink ? `👉 ${brand.cta.linkLabel}: ${ytLink}` : `👉 ${brand.cta.linkLabel}`;
    // YouTube no tiene DMs: el link del broker recomendado va siempre en la descripción
    const broker = (brand as Brand & { links?: Record<string, string> }).links?.broker;
    const brokerLine = broker && broker !== brand.cta.link && broker !== ytLink ? `\n👉 El broker que recomiendo: ${broker}` : "";
    return {
      youtube: {
        title: data.ytTitle.slice(0, 95),
        description: `${data.hook}\n${link}${brokerLine}\n\n${legal}\n\n${tags.join(" ")}`,
        tags: tags.map((t) => t.replace(/^#/, "")),
      },
      // TikTok no permite promocionar brokers ni plataformas de trading: caption solo educativo, sin Deriv ni links
      // TikTok no nombra brokers: aviso de riesgo genérico (el de Deriv lleva su nombre)
      tiktok: { caption: tiktokSafe(`${data.tiktok} Contenido educativo, no es asesoría financiera. El trading implica alto riesgo de pérdida. ${tags.join(" ")}`).slice(0, 2200) },
      instagram: { caption: `${data.hook}\n\nComenta ${brand.cta.keyword} ${igLink ? "y te mando por DM el broker que recomiendo" : "y te mando el resumen por DM"} 👇\n\n${legal}\n\n${tags.join(" ")}` },
      pinnedComment: data.pinned,
      summary: (data.summary ?? "").slice(0, 600),
    };
  }, videoId);
}

/** Quita del texto de TikTok cualquier mención de brokers, plataformas o links. */
export function tiktokSafe(text: string) {
  return text
    .replace(/https?:\/\/\S+|\bbit\.ly\/\S+/gi, "")
    .replace(/#?\b(deriv|mt5|metatrader|broker|exness|weltrade)\w*/gi, "")
    .replace(/[^\S\n]{2,}/g, " ")
    .trim();
}
