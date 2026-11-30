import { db } from "./db.js";
import type { Role } from "./types.js";

/**
 * Envuelve el trabajo de un agente: lo pone "trabajando" en la oficina,
 * registra en el feed y lo libera al terminar (o lo marca en error).
 */
export async function work<T>(
  brandId: string,
  role: Role,
  task: string,
  fn: (progress: (p: number, task?: string) => Promise<void>) => Promise<T>,
  videoId?: string,
): Promise<T> {
  await db.setAgent(brandId, role, { status: "trabajando", task, progress: 5 });
  await db.log(brandId, role, task, videoId);
  const progress = async (p: number, t?: string) => {
    await db.setAgent(brandId, role, { progress: Math.round(p), ...(t ? { task: t } : {}) });
  };
  try {
    const out = await fn(progress);
    await db.setAgent(brandId, role, { status: "libre", progress: 100 });
    return out;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db.setAgent(brandId, role, { status: "error", task: `Error: ${msg.slice(0, 160)}` });
    await db.log(brandId, role, `Error: ${msg.slice(0, 300)}`, videoId);
    throw e;
  }
}

export const say = (brandId: string, role: Role, msg: string, videoId?: string) => db.log(brandId, role, msg, videoId);
export const wait = (brandId: string, role: Role, task: string) => db.setAgent(brandId, role, { status: "esperando", task, progress: 0 });
