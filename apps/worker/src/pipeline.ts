import { db } from "./db.js";
import { say, wait } from "./office.js";
import { planDay } from "./agents/director.js";
import { research } from "./agents/investigador.js";
import { writeScript, fixScript } from "./agents/guionista.js";
import type { Script } from "./types.js";
import { writeCopy } from "./agents/copywriter.js";
import { withCta } from "./cta.js";
import { edit } from "./agents/editor.js";
import { review } from "./agents/qa.js";
import { check } from "./agents/cumplimiento.js";
import { reviewRepeat } from "./agents/repeticion.js";
import type { Brand, Video } from "./types.js";

/** Convierte "2026-12-01" + "07:00" en la zona de la marca a ISO UTC. */
export function slotToUtc(date: string, time: string, tz: string): string {
  const guess = new Date(`${date}T${time}:00Z`);
  const local = new Date(guess.toLocaleString("en-US", { timeZone: tz }));
  const utc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess.getTime() + (utc.getTime() - local.getTime())).toISOString();
}

/** Guion → copy → edición → QA → cumplimiento, con reintentos usando la retroalimentación. */
async function makeVideo(baseBrand: Brand, v: Video, initialFeedback?: string | null) {
  const brand = withCta(baseBrand, v.brief); // cierre de comunidad o de broker según el episodio
  let feedback = initialFeedback ?? null;
  // Tu comentario manda: se repite en CADA vuelta del Corrector para que nunca se pierda
  const owner = initialFeedback ? `OBLIGATORIO (pedido del dueño, aplícalo sí o sí): ${initialFeedback}` : "";
  if (owner) feedback = owner;
  let attempts = v.attempts ?? 0;
  // Guion que solo necesita correcciones puntuales (QA/Cumplimiento): se corrige en vez de reescribirse desde cero
  let toFix: Script | null = null;
  // El mejor intento hasta ahora: si se acaban las vueltas, te llega ese (con las notas), no un "fallido"
  let best: { script: Script; copy: unknown; path: string; qa: { score: number; issues: string[] }; comp: { pass: boolean; violations: string[] } } | null = null;
  const r = v.research!;
  while (true) {
    attempts++;
    await db.updateVideo(v.id, { status: "script", attempts, feedback });
    const script: Script = toFix && feedback
      ? await fixScript(brand, toFix, feedback, v.id).catch(() => writeScript(brand, v.brief!, r, v.id, feedback))
      : await writeScript(brand, v.brief!, r, v.id, feedback)
      .catch((e) => /vacío/.test((e as Error).message) ? writeScript(brand, v.brief!, r, v.id, feedback) : Promise.reject(e)); // a veces el modelo devuelve vacío: un reintento
    // Revisión de repetición antes de gastar tiempo en renderizar
    const repeat = await reviewRepeat(brand, v, script);
    if (repeat) {
      if (attempts >= brand.quality.maxAttempts + 1) {
        await db.updateVideo(v.id, { status: "failed", script, feedback: repeat });
        await say(brand.id, "director", `${script.title}: sigue repitiendo un video anterior. Queda para revisión manual.`, v.id);
        console.log(`::warning title=Repetido ${script.title}::${repeat.slice(0, 300)}`);
        return;
      }
      toFix = null;
      feedback = `REPETICIÓN: ${repeat} Cambia el ángulo, el gancho y el título por completo; no puede parecerse a ningún video anterior.`;
      await say(brand.id, "director", `Devuelto al Guionista: ${repeat}`, v.id);
      continue;
    }
    await db.updateVideo(v.id, { status: "copy", script });
    const copy = await writeCopy(brand, script, r, v.id);
    await db.updateVideo(v.id, { status: "editing", copy });
    const { path, file, seconds } = await edit(brand, v.id, script, v.slot);
    await db.updateVideo(v.id, { status: "qa", video_path: path });
    const qa = await review(brand, v.id, script, file, seconds);
    await db.updateVideo(v.id, { status: "compliance", qa });
    await say(brand.id, "qa", `${script.title}: ${qa.score.toFixed(1)}/10 ${qa.pass ? "aprobado" : "devuelto"}`, v.id);
    const comp = await check(brand, v.id, script, copy, qa.violations);
    await db.updateVideo(v.id, { compliance: comp });
    await say(brand.id, "cumplimiento", comp.pass ? `${script.title}: cumple todas las reglas` : `${script.title}: ${comp.violations.length} problema(s)`, v.id);

    if (qa.pass && comp.pass) {
      const status = brand.autoApprove ? "approved" : "awaiting_approval";
      await db.updateVideo(v.id, { status, feedback: null });
      await say(brand.id, "director", brand.autoApprove ? `${script.title}: aprobado automáticamente` : `${script.title}: enviado a tu bandeja`, v.id);
      return;
    }
    if (comp.pass && (!best || qa.score > best.qa.score)) best = { script, copy, path, qa, comp };
    // Si lo único que falla son las reglas de la marca, se corrige hasta 2 vueltas más (pedido de Mateo: que se corrija hasta que pase)
    const onlyRules = qa.pass && !comp.pass;
    const cap = brand.quality.maxAttempts + (initialFeedback ? 1 : 0) + (onlyRules && !best ? 2 : 0);
    if (attempts >= cap) {
      if (!best && qa.score >= 7 && !comp.pass) {
        // Sigue sin pasar las reglas tras el tope: queda esperando tu aprobación con la nota (nunca sale sola: el Publicador exige cumplimiento)
        const nota = `No pasó las reglas de la marca tras ${attempts} intentos (${qa.score.toFixed(1)}/10). Revisa: ${comp.violations.join("; ").slice(0, 400)}`;
        await db.updateVideo(v.id, { status: "awaiting_approval", script, copy: copy as never, video_path: path, qa: qa as never, compliance: comp as never, feedback: nota });
        await say(brand.id, "director", `${script.title}: enviado a tu bandeja para revisión manual; no pasó las reglas de la marca.`, v.id);
        console.log(`::warning title=Reglas ${script.title}::${comp.violations.join(" | ").slice(0, 400)}`);
        return;
      }
      // Se acabaron las vueltas: te llega el mejor intento que cumple las reglas, con lo que falta como nota, para que des el último toque
      if (best && best.qa.score >= 7) {
        const nota = `Casi listo (${best.qa.score.toFixed(1)}/10). Revisa: ${best.qa.issues.join("; ").slice(0, 400)}`;
        await db.updateVideo(v.id, { status: "awaiting_approval", script: best.script, copy: best.copy as never, video_path: best.path, qa: best.qa as never, compliance: best.comp as never, feedback: nota });
        await say(brand.id, "director", `${best.script.title}: enviado a tu bandeja con ${best.qa.score.toFixed(1)}/10. Te dejé anotado lo único que falta.`, v.id);
        return;
      }
      await db.updateVideo(v.id, { status: "failed" });
      await say(brand.id, "director", `${script.title}: no alcanzó el estándar tras ${attempts} intentos. Queda para revisión manual.`, v.id);
      console.log(`::warning title=Calidad ${script.title}::QA ${qa.score}/10. ${[...qa.issues, ...comp.violations].join(" | ").slice(0, 400)}`);
      return;
    }
    feedback = [
      ...(owner ? [owner] : []),
      ...(qa.pass ? [] : [`QA (${qa.score}/10): ${qa.issues.join("; ")}`, ...qa.fixes]),
      ...comp.violations.map((x) => `Cumplimiento: ${x}`),
    ].join("\n");
    toFix = script; // la siguiente vuelta corrige ESTE guion (no empieza de cero)
    await say(brand.id, "director", `Devuelto al Corrector con ${feedback.split("\n").length} corrección(es): ${feedback.split("\n")[0]}`, v.id);
  }
}

/** Produce los videos de un día (idempotente: salta horarios que ya tienen video). */
export async function produceDay(brandId: string, date: string): Promise<number> {
  let failures = 0;
  const brand = await db.getBrand(brandId);
  console.log(`▶ ${brand.name} · ${date}`);

  // 0) Videos atascados a medias por una corrida que se cayó (solo corre una producción a la vez,
  //    así que todo lo que esté "en proceso" al empezar quedó colgado): vuelven a la fila
  const WORKING = ["idea", "research", "script", "copy", "editing", "qa", "compliance"];
  const stuck = await db.listVideos(brandId, { statuses: WORKING, since: new Date().toISOString() });
  for (const v of stuck) {
    if (v.research) {
      await db.updateVideo(v.id, { status: "rejected", feedback: v.feedback ?? "Retomar el video que quedó a medias" });
      v.status = "rejected";
    } else {
      await db.updateVideo(v.id, { status: "failed", video_path: null });
    }
    await say(brandId, "director", `Retomo un video que quedó a medias (${v.status === "rejected" ? "se rehace" : "se reintenta"})`, v.id);
  }

  // 1) Primero, los que devolviste desde el dashboard (y los atascados con investigación)
  const rejected = await db.listVideos(brandId, { statuses: ["rejected"], since: new Date().toISOString() });
  for (const v of rejected) {
    const comentario = v.feedback ?? "mejorar";
    await say(brandId, "director", `Rehaciendo con tu comentario: ${comentario}`, v.id);
    try {
      await makeVideo(brand, v, `Comentario del dueño de la marca: ${comentario}`);
    } catch (e) {
      // Si falla, vuelve a "devuelto" con el mismo comentario: la próxima corrida lo reintenta
      await db.updateVideo(v.id, { status: "rejected", feedback: comentario });
      console.error(`  ✗ rehacer ${v.id}:`, (e as Error).message);
      console.log(`::error title=Rehacer video::${(e as Error).message.replace(/\s+/g, " ").slice(0, 400)}`);
      failures++;
    }
  }

  // 2) La parrilla del día
  const dayStart = slotToUtc(date, "00:00", brand.timezone);
  const dayEnd = slotToUtc(date, "23:59", brand.timezone);
  const all = await db.listVideos(brandId, { since: dayStart, until: dayEnd });
  // Los que fallaron sin llegar a tener video (cuota, error de red...) se reintentan
  const retry = all.filter((v) => v.status === "failed" && !v.video_path);
  const existing = all.filter((v) => !retry.includes(v));
  if (brand.slots.every((s) => {
    const slot = slotToUtc(date, s.time, brand.timezone);
    return existing.some((e) => e.slot === slot) || Date.parse(slot) < Date.now() + 45 * 60e3;
  })) {
    console.log("  La parrilla de ese día ya está completa");
    return failures;
  }
  const recent = await db.listVideos(brandId, { since: new Date(Date.now() - 90 * 864e5).toISOString() });
  let plan: Awaited<ReturnType<typeof planDay>>;
  try {
    plan = await planDay(brand, date, recent);
  } catch (e) {
    await say(brandId, "director", `No pude planificar con IA (${(e as Error).message.slice(0, 80)}). Uso la parrilla base de la marca.`);
    plan = brand.slots.map((s) => ({ slot: s.time, format: s.format, angle: s.description, why: "parrilla base" }));
  }

  for (const brief of plan) {
    const slot = slotToUtc(date, brief.slot, brand.timezone);
    if (existing.some((e) => e.slot === slot)) { console.log(`  ${brief.slot} ya existe, salto`); continue; }
    if (Date.parse(slot) < Date.now() + 45 * 60e3) { console.log(`  ${brief.slot} ya pasó o está muy cerca, salto`); continue; }
    const old = retry.find((r) => r.slot === slot);
    let v: Video;
    if (old) {
      await db.updateVideo(old.id, { status: "research", brief, format: brief.format, feedback: null, attempts: 0 });
      v = { ...old, status: "research", brief, format: brief.format, attempts: 0 };
      await say(brandId, "director", `Reintentando el horario ${brief.slot}`, v.id);
    } else {
      v = await db.createVideo({ brand_id: brandId, slot, format: brief.format, status: "research", brief });
    }
    try {
      v.research = await research(brand, brief, v.id);
      await db.updateVideo(v.id, { research: v.research });
      await makeVideo(brand, v);
    } catch (e) {
      await db.updateVideo(v.id, { status: "failed", feedback: (e as Error).message.slice(0, 500) });
      console.error(`  ✗ ${brief.slot}:`, (e as Error).message);
      // Aparece resumido en la página de la corrida en GitHub (sección Annotations)
      console.log(`::error title=Video ${date} ${brief.slot}::${(e as Error).message.replace(/\s+/g, " ").slice(0, 400)}`);
      failures++;
    }
  }
  for (const r of ["investigador", "guionista", "copywriter", "editor", "qa", "cumplimiento"] as const) {
    await wait(brandId, r, "Esperando la próxima parrilla");
  }
  await db.setAgent(brandId, "director", { status: failures ? "error" : "libre", task: failures ? `${failures} video(s) fallaron el ${date}` : `Parrilla del ${date} lista`, progress: 100 });
  return failures;
}
