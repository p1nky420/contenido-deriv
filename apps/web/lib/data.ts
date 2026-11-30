import "server-only";
import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type Agent = { role: string; status: string; task: string; progress: number; updated_at?: string };
export type VideoRow = {
  id: string; slot: string; format: string; status: string; attempts: number; feedback?: string | null;
  script?: { title: string; scenes: { voice: string }[] } | null;
  copy?: { youtube: { title: string; description: string }; tiktok: { caption: string } } | null;
  qa?: { score: number; issues: string[]; pass: boolean } | null;
  compliance?: { pass: boolean; violations: string[] } | null;
  published?: { youtube?: { url: string } } | null;
  video_path?: string | null;
};
export type LogRow = { agent: string; message: string; created_at: string };
export type State = { brand: { id: string; name: string; timezone: string }; brands: { id: string; name: string }[]; agents: Agent[]; videos: VideoRow[]; logs: LogRow[] };

const ROLES = ["director", "investigador", "guionista", "copywriter", "editor", "qa", "cumplimiento", "publicador", "analista"];
const LOCAL = process.env.DRY_RUN === "1";
const LOCAL_DB = join(process.cwd(), "../../.tmp/db.json");

const sb = () => {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Configura SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (o DRY_RUN=1 para modo local)");
  return createClient(url, key, { auth: { persistSession: false } });
};

function window() {
  const now = Date.now();
  return { since: new Date(now - 36 * 3600e3).toISOString(), until: new Date(now + 60 * 3600e3).toISOString() };
}

export async function getState(brandId?: string): Promise<State> {
  const { since, until } = window();
  if (LOCAL) {
    const d = existsSync(LOCAL_DB) ? JSON.parse(readFileSync(LOCAL_DB, "utf8")) : { brands: {}, agents: {}, videos: [], logs: [] };
    const brands = Object.values(d.brands) as any[];
    const b = brands.find((x) => x.id === brandId) ?? brands[0] ?? { id: "demo", name: "Sin marcas", timezone: "UTC" };
    return {
      brand: { id: b.id, name: b.name, timezone: b.timezone },
      brands: brands.map((x) => ({ id: x.id, name: x.name })),
      agents: ROLES.map((r) => ({ role: r, status: "libre", task: "", progress: 0, ...(d.agents[`${b.id}:${r}`] ?? {}) })),
      videos: d.videos.filter((v: any) => v.brand_id === b.id).sort((a: any, z: any) => a.slot.localeCompare(z.slot)),
      logs: d.logs.filter((l: any) => l.brandId === b.id).slice(-40).reverse()
        .map((l: any) => ({ agent: l.agent, message: l.message, created_at: l.at })),
    };
  }
  const c = sb();
  const { data: brandsData, error } = await c.from("brands").select("id,name,config");
  if (error) throw new Error(error.message);
  const b = brandsData.find((x) => x.id === brandId) ?? brandsData[0];
  if (!b) throw new Error("No hay marcas: corre 'npm run seed -w apps/worker'");
  const [agents, videos, logs] = await Promise.all([
    c.from("agents").select("role,status,task,progress,updated_at").eq("brand_id", b.id),
    c.from("videos").select("id,slot,format,status,attempts,feedback,script,copy,qa,compliance,published,video_path")
      .eq("brand_id", b.id).gte("slot", since).lte("slot", until).order("slot"),
    c.from("logs").select("agent,message,created_at").eq("brand_id", b.id).order("created_at", { ascending: false }).limit(40),
  ]);
  return {
    brand: { id: b.id, name: b.name, timezone: b.config.timezone },
    brands: brandsData.map((x) => ({ id: x.id, name: x.name })),
    agents: ROLES.map((r) => ({ role: r, status: "libre", task: "", progress: 0, ...(agents.data?.find((a) => a.role === r) ?? {}) })),
    videos: (videos.data ?? []) as VideoRow[],
    logs: (logs.data ?? []) as LogRow[],
  };
}

/** Aprobar o devolver un video. Solo desde la bandeja (estado awaiting_approval o failed). */
export async function decide(id: string, action: "approve" | "reject", feedback?: string) {
  const status = action === "approve" ? "approved" : "rejected";
  const fb = action === "reject" ? (feedback || "Mejorar el video").slice(0, 1000) : null;
  if (LOCAL) {
    const d = JSON.parse(readFileSync(LOCAL_DB, "utf8"));
    const v = d.videos.find((x: any) => x.id === id);
    if (!v || !["awaiting_approval", "failed"].includes(v.status)) throw new Error("Este video no está esperando aprobación");
    Object.assign(v, { status, feedback: fb });
    d.logs.push({ brandId: v.brand_id, agent: "director", message: action === "approve" ? "Aprobado por ti" : `Devuelto por ti: ${fb}`, videoId: id, at: new Date().toISOString() });
    writeFileSync(LOCAL_DB, JSON.stringify(d, null, 2));
    return;
  }
  const c = sb();
  const { data: v } = await c.from("videos").select("brand_id,status").eq("id", id).single();
  if (!v || !["awaiting_approval", "failed"].includes(v.status)) throw new Error("Este video no está esperando aprobación");
  await c.from("videos").update({ status, feedback: fb, updated_at: new Date().toISOString() }).eq("id", id);
  await c.from("logs").insert({ brand_id: v.brand_id, video_id: id, agent: "director", message: action === "approve" ? "Aprobado por ti" : `Devuelto por ti: ${fb}` });
}

/** URL temporal para ver el video (Supabase) o ruta local en modo prueba. */
export async function mediaUrl(id: string): Promise<{ url?: string; localFile?: string }> {
  if (LOCAL) {
    const d = JSON.parse(readFileSync(LOCAL_DB, "utf8"));
    const v = d.videos.find((x: any) => x.id === id);
    return { localFile: v?.video_path ? join(process.cwd(), "../../.tmp/storage", v.video_path) : undefined };
  }
  const c = sb();
  const { data: v } = await c.from("videos").select("video_path").eq("id", id).single();
  if (!v?.video_path) return {};
  const { data } = await c.storage.from("videos").createSignedUrl(v.video_path, 3600);
  return { url: data?.signedUrl };
}
