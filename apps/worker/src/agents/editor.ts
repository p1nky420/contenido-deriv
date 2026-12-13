import { db } from "../db.js";
import { work } from "../office.js";
import { renderShort } from "../render.js";
import type { Brand, Script } from "../types.js";

/** Editor: voz + render del video + subida al almacenamiento. */
/** Diseño de pantalla: alterna clásico y pantalla completa entre horarios seguidos (8:00 y 20:00 caen en mitades distintas del día). */
function layoutFor(slot?: string) {
  if (!slot) return "clasico";
  return Math.floor(Date.parse(slot) / (12 * 3600e3)) % 2 ? "full" : "clasico";
}

export async function edit(brand: Brand, videoId: string, script: Script, slot?: string) {
  return work(brand.id, "editor", `Editando: ${script.title}`, async (progress) => {
    const { file, cover, seconds } = await renderShort(brand, videoId, script.scenes, (p) =>
      progress(p, p < 40 ? `Grabando la voz: ${script.title}` : `Renderizando: ${script.title}`), layoutFor(slot),
    );
    const path = `${brand.id}/${videoId}.mp4`;
    await db.uploadFile(path, file);
    if (cover) await db.uploadFile(path.replace(/\.mp4$/, ".jpg"), cover).catch(() => undefined);
    await progress(100, `Render listo (${seconds.toFixed(0)} s)`);
    return { file, path, seconds };
  }, videoId);
}
