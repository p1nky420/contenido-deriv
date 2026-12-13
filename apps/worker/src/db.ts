import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { env, TMP } from "./env.js";
import type { Brand, Role, Video } from "./types.js";

/** Capa de datos: Supabase en producción, archivo JSON local con DRY_RUN=1. */
export interface DB {
  upsertBrand(b: Brand): Promise<void>;
  getBrand(id: string): Promise<Brand>;
  setBrandInsights(id: string, insights: string[]): Promise<void>;
  setAgent(brandId: string, role: Role, patch: { status?: string; task?: string; progress?: number }): Promise<void>;
  log(brandId: string, agent: Role, message: string, videoId?: string): Promise<void>;
  createVideo(v: Omit<Video, "id" | "attempts">): Promise<Video>;
  updateVideo(id: string, patch: Partial<Video>): Promise<void>;
  listVideos(brandId: string, opts?: { statuses?: string[]; since?: string; until?: string; limit?: number }): Promise<Video[]>;
  uploadFile(path: string, localFile: string): Promise<void>;
  saveJSON(path: string, data: unknown): Promise<void>;
  readJSON<T>(path: string): Promise<T | null>;
  downloadFile(path: string, localFile: string): Promise<void>;
  signedUrl(path: string): Promise<string>;
  readConnection(brandId: string, provider: string): Promise<Record<string, string> | null>;
}

class SupabaseDB implements DB {
  sb: SupabaseClient;
  constructor() {
    if (!env.supabaseUrl || !env.supabaseKey) throw new Error("Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (o usa DRY_RUN=1)");
    this.sb = createClient(env.supabaseUrl, env.supabaseKey, { auth: { persistSession: false } });
  }
  private ok<T>(r: { data: T; error: unknown }) {
    if (r.error) throw new Error(`Supabase: ${JSON.stringify(r.error)}`);
    return r.data;
  }
  async upsertBrand(b: Brand) {
    this.ok(await this.sb.from("brands").upsert({ id: b.id, name: b.name, config: b }));
  }
  async getBrand(id: string) {
    const row = this.ok(await this.sb.from("brands").select("*").eq("id", id).single()) as any;
    return { ...row.config, insights: row.insights ?? [] } as Brand;
  }
  async setBrandInsights(id: string, insights: string[]) {
    this.ok(await this.sb.from("brands").update({ insights }).eq("id", id));
  }
  async setAgent(brandId: string, role: Role, patch: { status?: string; task?: string; progress?: number }) {
    this.ok(await this.sb.from("agents").upsert({ brand_id: brandId, role, ...patch, updated_at: new Date().toISOString() }));
  }
  async log(brandId: string, agent: Role, message: string, videoId?: string) {
    this.ok(await this.sb.from("logs").insert({ brand_id: brandId, agent, message, video_id: videoId ?? null }));
  }
  async createVideo(v: Omit<Video, "id" | "attempts">) {
    return this.ok(await this.sb.from("videos").insert(v).select("*").single()) as Video;
  }
  async updateVideo(id: string, patch: Partial<Video>) {
    this.ok(await this.sb.from("videos").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id));
  }
  async listVideos(brandId: string, o: { statuses?: string[]; since?: string; until?: string; limit?: number } = {}) {
    let q = this.sb.from("videos").select("*").eq("brand_id", brandId).order("slot", { ascending: true });
    if (o.statuses) q = q.in("status", o.statuses);
    if (o.since) q = q.gte("slot", o.since);
    if (o.until) q = q.lte("slot", o.until);
    if (o.limit) q = q.limit(o.limit);
    return this.ok(await q) as Video[];
  }
  async uploadFile(path: string, localFile: string) {
    const body = readFileSync(localFile);
    this.ok(await this.sb.storage.from("videos").upload(path, body, { contentType: path.endsWith(".jpg") ? "image/jpeg" : "video/mp4", upsert: true }));
  }
  async downloadFile(path: string, localFile: string) {
    const data = this.ok(await this.sb.storage.from("videos").download(path)) as Blob;
    mkdirSync(dirname(localFile), { recursive: true });
    writeFileSync(localFile, Buffer.from(await data.arrayBuffer()));
  }
  /** Conexiones guardadas por el dashboard (p. ej. YouTube) en el bucket privado: connections/<marca>/<proveedor>.json */
  async readJSON<T>(path: string): Promise<T | null> {
    const { data, error } = await this.sb.storage.from("videos").download(path);
    if (error || !data) return null;
    return JSON.parse(await data.text()) as T;
  }
  async saveJSON(path: string, data: unknown) {
    const body = new Blob([JSON.stringify(data)], { type: "application/json" });
    this.ok(await this.sb.storage.from("videos").upload(path, body, { contentType: "application/json", upsert: true }));
  }
  async readConnection(brandId: string, provider: string) {
    const { data, error } = await this.sb.storage.from("videos").download(`connections/${brandId}/${provider}.json`);
    if (error || !data) return null;
    return JSON.parse(await data.text()) as Record<string, string>;
  }
  /** URL temporal (1 h) para que Instagram descargue el video. */
  async signedUrl(path: string, seconds = 3600) {
    const r = this.ok(await this.sb.storage.from("videos").createSignedUrl(path, seconds)) as { signedUrl: string };
    return r.signedUrl;
  }
}

/** Base local para pruebas: .tmp/db.json y .tmp/storage/ */
class LocalDB implements DB {
  file = resolve(TMP, "db.json");
  data: { brands: Record<string, Brand>; agents: Record<string, unknown>; videos: Video[]; logs: unknown[] };
  constructor() {
    mkdirSync(TMP, { recursive: true });
    this.data = existsSync(this.file)
      ? JSON.parse(readFileSync(this.file, "utf8"))
      : { brands: {}, agents: {}, videos: [], logs: [] };
  }
  private save() { writeFileSync(this.file, JSON.stringify(this.data, null, 2)); }
  async upsertBrand(b: Brand) { this.data.brands[b.id] = { ...this.data.brands[b.id], ...b }; this.save(); }
  async getBrand(id: string) {
    const b = this.data.brands[id];
    if (!b) throw new Error(`Marca ${id} no existe: corre 'npm run seed -w apps/worker'`);
    return b;
  }
  async setBrandInsights(id: string, insights: string[]) { this.data.brands[id].insights = insights; this.save(); }
  async setAgent(brandId: string, role: Role, patch: object) {
    const k = `${brandId}:${role}`;
    this.data.agents[k] = { ...(this.data.agents[k] as object), ...patch };
    this.save();
  }
  async log(brandId: string, agent: Role, message: string, videoId?: string) {
    this.data.logs.push({ brandId, agent, message, videoId, at: new Date().toISOString() });
    this.save();
    console.log(`  [${agent}] ${message}`);
  }
  async createVideo(v: Omit<Video, "id" | "attempts">) {
    const row = { ...v, id: randomUUID(), attempts: 0 } as Video;
    this.data.videos.push(row); this.save();
    return row;
  }
  async updateVideo(id: string, patch: Partial<Video>) {
    const v = this.data.videos.find((x) => x.id === id);
    if (v) Object.assign(v, patch);
    this.save();
  }
  async listVideos(brandId: string, o: { statuses?: string[]; since?: string; until?: string; limit?: number } = {}) {
    return this.data.videos
      .filter((v) => v.brand_id === brandId)
      .filter((v) => !o.statuses || o.statuses.includes(v.status))
      .filter((v) => !o.since || v.slot >= o.since)
      .filter((v) => !o.until || v.slot <= o.until)
      .sort((a, b) => a.slot.localeCompare(b.slot))
      .slice(0, o.limit ?? 1e9);
  }
  async readJSON<T>(path: string): Promise<T | null> {
    const src = resolve(TMP, "storage", path);
    return existsSync(src) ? (JSON.parse(readFileSync(src, "utf8")) as T) : null;
  }
  async saveJSON(path: string, data: unknown) {
    const dest = resolve(TMP, "storage", path);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, JSON.stringify(data, null, 2));
  }
  async uploadFile(path: string, localFile: string) {
    const dest = resolve(TMP, "storage", path);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(localFile, dest);
  }
  async downloadFile(path: string, localFile: string) {
    mkdirSync(dirname(localFile), { recursive: true });
    copyFileSync(resolve(TMP, "storage", path), localFile);
  }
  async signedUrl(path: string) { return "file://" + resolve(TMP, "storage", path); }
  async readConnection(brandId: string, provider: string) {
    const f = resolve(TMP, "storage", "connections", brandId, `${provider}.json`);
    return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Record<string, string>) : null;
  }
}

export const db: DB = env.dryRun ? new LocalDB() : new SupabaseDB();
