import "server-only";
import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type Agent = { role: string; status: string; task: string; progress: number; updated_at?: string };
export type VideoRow = {
  id: string; slot: string; format: string; status: string; attempts: number; feedback?: string | null;
  script?: { title: string; scenes: { voice: string }[] } | null;
  copy?: { youtube: { title: string; description: string }; tiktok: { caption: string }; instagram?: { caption: string }; pinnedComment?: string } | null;
  qa?: { score: number; issues: string[]; pass: boolean } | null;
  compliance?: { pass: boolean; violations: string[] } | null;
  published?: { youtube?: { url: string }; instagram?: { url?: string; id?: string }; tiktok?: { uploaded?: boolean; manual?: boolean } } | null;
  video_path?: string | null;
};
export type LogRow = { agent: string; message: string; created_at: string };
export type Find = { source: "youtube" | "instagram"; url: string; title: string; account: string; views?: number; likes: number; comments: number; outlier: number;
  breakdown?: { gancho_voz: string; gancho_pantalla: string; primera_imagen: string; duracion_s: number; cortes_por_10s: number; estructura: string[]; cierre: string; tono: string; por_que_funciona: string; idea_para_nosotros: string } };
export type Playbook = { semana: string; patrones: string[]; ganchos_modelo: string[]; aperturas: string[]; duracion_ideal: string; temas_calientes: string[]; evitar: string[]; hallazgos: Find[] };
export type Formats = { fecha: string; weights: Record<string, number>; resumen: { format: string; videos: number; promedio: number }[]; aviso?: string };
const PAUSED = new Set((process.env.PAUSED_BRANDS ?? "mgwebstudio").split(",").map((x) => x.trim()).filter(Boolean));

export type State = { playbook?: Playbook | null; formats?: Formats | null; brand: { id: string; name: string; timezone: string; youtube?: string | null; tiktok?: string | null; instagram?: string | null; accent?: string; slots?: { time: string; format: string }[] }; brands: { id: string; name: string }[]; agents: Agent[]; videos: VideoRow[]; logs: LogRow[] };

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
  return { since: new Date(now - 7 * 864e5).toISOString(), until: new Date(now + 7 * 864e5).toISOString() };
}

const DEMO = !LOCAL && !process.env.SUPABASE_URL;

/** Datos de ejemplo mientras no conectes Supabase. */
function demoState(): State {
  const at = (h: number) => new Date(Date.now() + h * 3600e3).toISOString();
  const agents: Agent[] = [
    ["director", "trabajando", "Armando la parrilla de mañana", 70], ["investigador", "trabajando", "Buscando noticias del día sobre índices sintéticos", 45],
    ["guionista", "trabajando", "Escribiendo: La regla del 1%", 55], ["copywriter", "libre", "Copy de hoy terminado", 100],
    ["editor", "trabajando", "Renderizando: Volatility 75 explicado", 82], ["qa", "revisando", "Puntuando el render v2", 30],
    ["cumplimiento", "esperando", "Espera el render para revisar avisos", 0], ["publicador", "libre", "07:00 publicado", 33],
    ["analista", "revisando", "Midiendo la retención del video de las 07:00", 60],
  ].map(([role, status, task, progress]) => ({ role: role as string, status: status as string, task: `(demo) ${task}`, progress: progress as number }));
  const v = (id: string, h: number, format: string, status: string, title: string, score?: number): VideoRow => ({
    id, slot: at(h), format, status, attempts: 1, script: { title, scenes: [] },
    copy: { youtube: { title, description: "MODO DEMO: conecta Supabase para ver tus videos reales." }, tiktok: { caption: "" } },
    qa: score ? { score, issues: [], pass: true } : null, compliance: score ? { pass: true, violations: [] } : null,
  });
  return {
    brand: { id: "matfx", name: "MatFx (demo)", timezone: "America/Guayaquil" },
    brands: [{ id: "matfx", name: "MatFx (demo)" }],
    agents,
    videos: [
      v("00000000-0000-0000-0000-000000000001", -6, "noticia", "published", "Volatility 75: qué es y por qué se mueve así", 9.0),
      v("00000000-0000-0000-0000-000000000002", 4, "educativo", "editing", "La regla del 1%: cómo sobrevive tu cuenta"),
      v("00000000-0000-0000-0000-000000000003", 8, "herramienta", "awaiting_approval", "3 errores que revientan tu cuenta demo", 9.1),
      v("00000000-0000-0000-0000-000000000004", 20, "noticia", "research", "El índice que más se movió esta semana"),
    ],
    logs: [
      { agent: "editor", message: "(demo) Render v2 al 82%", created_at: at(-0.1) },
      { agent: "cumplimiento", message: "(demo) 20:00 cumple las reglas, enviado a tu bandeja", created_at: at(-0.4) },
      { agent: "qa", message: "(demo) 20:00 aprobado con 9.1/10", created_at: at(-0.5) },
      { agent: "publicador", message: "(demo) Publicado en YouTube, TikTok e IG", created_at: at(-6) },
    ],
  };
}

export async function getState(brandId?: string): Promise<State> {
  if (DEMO) return demoState();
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
  const { data: allBrands, error } = await c.from("brands").select("id,name,config");
  if (error) throw new Error(error.message);
  // Marcas en pausa (MG Web Studio hasta conectar sus redes) no se muestran
  const brandsData = allBrands.filter((x) => !x.config?.paused && !PAUSED.has(x.id));
  const b = brandsData.find((x) => x.id === brandId) ?? brandsData.find((x) => !x.id.endsWith("-prueba")) ?? brandsData[0];
  if (!b) throw new Error("Supabase conectado, pero aún no hay marcas. Corre en GitHub: Actions → Producir videos (agentes) → Run workflow");
  const [agents, videos, logs] = await Promise.all([
    c.from("agents").select("role,status,task,progress,updated_at").eq("brand_id", b.id),
    c.from("videos").select("id,slot,format,status,attempts,feedback,script,copy,qa,compliance,published,video_path")
      .eq("brand_id", b.id).gte("slot", since).lte("slot", until).order("slot"),
    c.from("logs").select("agent,message,created_at").eq("brand_id", b.id).order("created_at", { ascending: false }).limit(60),
  ]);
  const yt = await readConnection(b.id, "youtube");
  const tt = await readConnection(b.id, "tiktok");
  const playbook = await readJSON<Playbook>(`insights/${b.id}/explorador.json`);
  const formats = await readJSON<Formats>(`insights/${b.id}/formatos.json`);
  return {
    playbook,
    formats,
    brand: { id: b.id, name: b.name, timezone: b.config.timezone, youtube: yt ? (yt.channel_title ?? "conectado") : null, tiktok: tt ? "conectado" : null, instagram: b.config.instagram?.handle ?? null,
      accent: b.config.visual?.accent ?? b.config.visual?.green ?? undefined, slots: (b.config.slots ?? []).map((x: any) => ({ time: x.time, format: x.format })) },
    brands: brandsData.map((x) => ({ id: x.id, name: x.name })),
    agents: ROLES.map((r) => ({ role: r, status: "libre", task: "", progress: 0, ...(agents.data?.find((a) => a.role === r) ?? {}) })),
    videos: (videos.data ?? []) as VideoRow[],
    logs: (logs.data ?? []) as LogRow[],
  };
}

/** Aprobar o devolver un video. Solo desde la bandeja (estado awaiting_approval o failed). */
export async function decide(id: string, action: "approve" | "reject", feedback?: string) {
  if (DEMO) throw new Error("Modo demo: conecta Supabase para aprobar videos reales");
  const status = action === "approve" ? "approved" : "rejected";
  const fb = action === "reject" ? (feedback || "Mejorar el video").slice(0, 1000) : null;
  if (LOCAL) {
    const d = JSON.parse(readFileSync(LOCAL_DB, "utf8"));
    const v = d.videos.find((x: any) => x.id === id);
    if (!v || !["awaiting_approval", "failed"].includes(v.status)) throw new Error("Este video no está esperando aprobación");
    if (action === "approve" && !v.video_path) throw new Error("Este horario no tiene video: falló antes de renderizarse.");
    Object.assign(v, { status, feedback: fb });
    d.logs.push({ brandId: v.brand_id, agent: "director", message: action === "approve" ? "Aprobado por ti" : `Devuelto por ti: ${fb}`, videoId: id, at: new Date().toISOString() });
    writeFileSync(LOCAL_DB, JSON.stringify(d, null, 2));
    return;
  }
  const c = sb();
  const { data: v } = await c.from("videos").select("brand_id,status,video_path").eq("id", id).single();
  if (!v || !["awaiting_approval", "failed"].includes(v.status)) throw new Error("Este video no está esperando aprobación");
  if (action === "approve" && !v.video_path) throw new Error("Este horario no tiene video: falló antes de renderizarse. Se reintenta solo en la próxima corrida.");
  await c.from("videos").update({ status, feedback: fb, updated_at: new Date().toISOString() }).eq("id", id);
  await c.from("logs").insert({ brand_id: v.brand_id, video_id: id, agent: "director", message: action === "approve" ? "Aprobado por ti" : `Devuelto por ti: ${fb}` });
}

/** URL temporal para ver el video (Supabase) o ruta local en modo prueba. */
export async function mediaUrl(id: string): Promise<{ url?: string; localFile?: string }> {
  if (DEMO) return {};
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

/* ---------- Conexiones (YouTube): se guardan en el bucket privado, nunca se mandan al navegador ---------- */
export async function readConnection(brandId: string, provider: string): Promise<Record<string, string> | null> {
  if (DEMO || LOCAL) return null;
  const { data, error } = await sb().storage.from("videos").download(`connections/${brandId}/${provider}.json`);
  if (error || !data) return null;
  return JSON.parse(await data.text());
}

export async function saveConnection(brandId: string, provider: string, value: Record<string, string>) {
  const body = new Blob([JSON.stringify(value)], { type: "application/json" });
  const { error } = await sb().storage.from("videos").upload(`connections/${brandId}/${provider}.json`, body, { upsert: true, contentType: "application/json" });
  if (error) throw new Error(error.message);
}

export async function brandExists(brandId: string) {
  if (DEMO || LOCAL) return false;
  const { data } = await sb().from("brands").select("id").eq("id", brandId).maybeSingle();
  return Boolean(data);
}

/* ---------- Links cortos (/demo): redirige al link de afiliado y registra el clic ---------- */
export async function goLink(slug: string, videoId?: string | null): Promise<string | null> {
  if (DEMO || LOCAL) return null;
  const { data } = await sb().from("brands").select("id, config");
  const b = (data ?? []).find((x) => x.config?.links?.[slug]);
  if (!b) return null;
  await sb().from("logs").insert({ brand_id: b.id, agent: "analista", message: `Clic en el link /${slug}`, video_id: videoId || null }).then(() => null, () => null);
  return b.config.links[slug] as string;
}

async function readJSON<T>(path: string): Promise<T | null> {
  try {
    const { data, error } = await sb().storage.from("videos").download(path);
    if (error || !data) return null;
    return JSON.parse(await data.text()) as T;
  } catch { return null; }
}
