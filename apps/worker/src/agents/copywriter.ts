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
{"ytTitle":"título YouTube, máx 70 caracteres, palabra clave al inicio","hook":"2 líneas de descripción con la palabra clave","hashtags":["5 hashtags del tema (nunca #ICT ni #InnerCircleTrader)"],"tiktok":"caption corto con gancho, máx 150 caracteres","pinned":"comentario fijado corto que invite a comentar DEMO para recibir el link de la cuenta demo gratis","summary":"resumen del video para mandar por DM a quien lo pida: 3 a 5 puntos clave en texto plano, cada uno empieza con '• ' y es una frase clara que se entiende sola (qué es, cómo se ve, el ejemplo, el error común, qué hacer). Máx 550 caracteres, sin hashtags ni links"}`,
      mock: {
        ytTitle: "Volatility 75 explicado: el índice que nunca duerme 📉",
        hook: "Qué es Volatility 75, por qué se mueve tan fuerte y cómo practicarlo sin arriesgar dinero.",
        hashtags: ["#volatility75", "#indicessinteticos", "#cuentademo", "#gestionderiesgo", "#deriv"],
        tiktok: "Este índice nunca duerme y se mueve al 75% 😳 ¿Lo conocías?",
        pinned: "¿Ya probaste V75 en demo? Comenta DEMO y te paso el link 👇",
        summary: "• Volatility 75 es un índice sintético que abre todos los días.\n• Simula una volatilidad alta: se mueve fuerte y rápido.\n• Entrar sin stop loss es la forma más rápida de vaciar la cuenta.\n• Arriesga máximo 1 a 2% por operación y practica primero en demo.",
      },
    });
    const data = humanizeDeep(raw);
    const tags = Array.from(new Set([...data.hashtags, ...brand.copy.baseHashtags])).slice(0, 8);
    const legal = [brand.copy.affiliateDisclosure, brand.copy.riskWarning].filter(Boolean).join(" ");
    const link = brand.cta.link ? `👉 ${brand.cta.linkLabel}: ${brand.cta.link}` : `👉 ${brand.cta.linkLabel}`;
    // YouTube no tiene DMs: el link del broker recomendado va siempre en la descripción
    const broker = (brand as Brand & { links?: Record<string, string> }).links?.broker;
    const brokerLine = broker && broker !== brand.cta.link ? `\n👉 Broker que recomendamos (cuenta demo gratis): ${broker}` : "";
    return {
      youtube: {
        title: data.ytTitle.slice(0, 95),
        description: `${data.hook}\n${link}${brokerLine}\n\n${legal}\n\n${tags.join(" ")}`,
        tags: tags.map((t) => t.replace(/^#/, "")),
      },
      tiktok: { caption: `${data.tiktok} Comenta ${brand.cta.keyword} 👇 ${legal} ${tags.join(" ")}`.slice(0, 2200) },
      instagram: { caption: `${data.hook}\n\nComenta ${brand.cta.keyword} ${brand.cta.link ? "y te envío el link por DM" : "y te mando el resumen por DM"} 👇\n\n${legal}\n\n${tags.join(" ")}` },
      pinnedComment: data.pinned,
      summary: (data.summary ?? "").slice(0, 600),
    };
  }, videoId);
}
