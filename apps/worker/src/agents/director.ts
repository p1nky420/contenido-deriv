import { askJSON } from "../llm.js";
import { remixSource } from "../formats.js";
import { work } from "../office.js";
import type { Brand, Brief, Video } from "../types.js";

/** Director: arma la parrilla del día — un tema y ángulo por horario, sin repetir lo reciente. */
export async function planDay(brand: Brand, date: string, recent: Video[]): Promise<Brief[]> {
  if (brand.series?.episodes.length) return planSeries(brand, date, recent);
  return work(brand.id, "director", `Armando la parrilla del ${date}`, async () => {
    const recentTitles = recent
      .map((v) => `- [${v.slot.slice(0, 10)}] ${v.script?.title ?? v.brief?.angle ?? ""}${v.script?.scenes?.[0]?.voice ? ` — gancho: "${v.script.scenes[0].voice.slice(0, 100)}"` : ""}`)
      .join("\n") || "(ninguno)";
    const { data } = await askJSON<{ plan: Brief[] }>({
      system: `Eres el Director de contenido de la marca ${brand.name}. Nicho: ${brand.niche} Audiencia: ${brand.audience}${(brand as typeof brand & { goal?: string }).goal ? `\nOBJETIVO DE NEGOCIO: ${(brand as typeof brand & { goal?: string }).goal}` : ""}
Decides qué se publica cada día. Buscas variedad, temas con demanda real y ángulos con gancho fuerte.
Reglas de la marca que nunca se rompen:\n${brand.compliance.rules.map((r) => "- " + r).join("\n")}`,
      prompt: `Fecha: ${date}. Horarios del día:
${brand.slots.map((s) => `- ${s.time} · formato "${s.format}": ${s.description}`).join("\n")}

Videos recientes (NO repetir tema ni gancho):
${recentTitles}

Aprendizajes del Analista:
${(brand.insights ?? []).map((i) => "- " + i).join("\n") || "(aún no hay datos)"}

Devuelve JSON: {"plan":[{"slot":"HH:MM","format":"...","angle":"tema y ángulo concreto en una frase","why":"por qué hoy"}]} con un elemento por horario.`,
      mock: {
        plan: brand.slots.map((s, i) => ({
          slot: s.time,
          format: s.format,
          angle: ["Qué es Volatility 75 y por qué se mueve así", "La regla del 1%: cómo sobrevive tu cuenta", "Deriv Bot: el bloque que evita que tu bot se quede sin saldo"][i % 3],
          why: "Ejemplo (modo prueba)",
        })),
      },
    });
    return brand.slots.map((s) => data.plan.find((p) => p.slot === s.time) ?? { slot: s.time, format: s.format, angle: s.description, why: "" });
  });
}

/**
 * Serie por episodios: cada horario toma el siguiente episodio del temario (en orden).
 * 1 de cada N episodios cierra recomendando el broker; el resto invita a seguir la serie.
 */
async function planSeries(brand: Brand, date: string, recent: Video[]): Promise<Brief[]> {
  const s = brand.series!;
  return work(brand.id, "director", `Serie "${s.name}": parrilla del ${date}`, async () => {
    // Solo cuentan los episodios de ESTA serie: al cambiar de serie, la numeración arranca en 1
    // (los videos antiguos sin "series" pertenecían a "Trading institucional desde cero").
    const serieOf = (v: Video) => v.brief?.series ?? "Trading institucional desde cero";
    const done = recent
      .filter((v) => v.status !== "failed" && typeof v.brief?.episode === "number" && serieOf(v) === s.name)
      // seq es el número corrido; los viejos sin seq usan su número de episodio (así una repetición del 1 no reinicia la cuenta)
      .map((v) => v.brief!.seq ?? v.brief!.episode!);
    let next = (done.length ? Math.max(...done) : 0) + 1;
    const every = brand.ctas?.brokerEvery ?? 0;
    // Horarios de ese día que ya tienen episodio: no consumen un número nuevo (evita saltarse episodios)
    const tzTime = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: brand.timezone, hour: "2-digit", minute: "2-digit", hour12: false });
    const sameDay = recent.filter((v) => v.status !== "failed" && new Date(v.slot).toLocaleDateString("en-CA", { timeZone: brand.timezone }) === date);
    // 2 de cada 3 videos copian la fórmula de un viral del nicho (gancho, orden y duración); el tercero sigue la serie.
    // Se mira el formato de los últimos videos (por horario) para mantener la proporción.
    const order = recent.filter((v) => v.status !== "failed" && v.brief).sort((a, b) => b.slot.localeCompare(a.slot));
    const lastKinds = order.slice(0, 2).map((v) => (v.brief as Brief).viral === "remix");
    const usedRemix = recent.map((v) => (v.brief as Brief | null)?.remixOf ?? "").filter(Boolean);
    const hasViral = Boolean(await remixSource(brand, usedRemix).catch(() => null));
    return brand.slots.map((slot) => {
      // Solo se respeta un video ya planeado si es de la serie actual (no reciclar episodios de la serie vieja)
      const had = sameDay.find((v) => tzTime(v.slot) === slot.time && serieOf(v) === s.name);
      if (had?.brief) return had.brief as Brief;
      // Un horario que ya pasó (o está a menos de 45 min) no consume episodio: así no se salta ninguno
      const nowLocal = new Date(Date.now() + 45 * 60e3);
      const todayLocal = nowLocal.toLocaleDateString("en-CA", { timeZone: brand.timezone });
      const hhmm = nowLocal.toLocaleTimeString("en-GB", { timeZone: brand.timezone, hour: "2-digit", minute: "2-digit", hour12: false });
      if (date < todayLocal || (date === todayLocal && slot.time <= hhmm)) {
        return { slot: slot.time, format: slot.format, series: s.name, angle: "Horario ya pasado", why: "No se produce" } as Brief;
      }
      // Pedido de Mateo (20 dic): la serie sale completa y en orden, así que ya no se intercalan remixes entre episodios
      const remixTurn = process.env.REMIX_EN_SERIE === "1" && hasViral && lastKinds.slice(0, 2).filter(Boolean).length < 2;
      lastKinds.unshift(remixTurn);
      if (remixTurn) {
        return {
          slot: slot.time, format: slot.format, series: s.name, viral: "remix", ctaKind: "broker",
          angle: "Tu versión de un video que se hizo viral esta semana en el nicho de trading: mismo tema, misma estructura, mismo tipo de gancho y misma duración, con palabras propias y para principiantes.",
          why: "2 de cada 3 videos copian la fórmula de un viral del momento",
        } as Brief;
      }
      const n = ((next - 1) % s.episodes.length) + 1;
      const ep = s.episodes[n - 1];
      next++;
      return {
        slot: slot.time,
        format: slot.format,
        episode: n,
        seq: next - 1,
        series: s.name,
        ctaKind: every && n % every === 0 ? "broker" : "community",
        angle: `${s.name}, parte ${n}: ${ep.title}. ${ep.brief}`,
        why: `Siguiente episodio de la serie (${n}/${s.episodes.length})`,
      } as Brief;
    });
  });
}
