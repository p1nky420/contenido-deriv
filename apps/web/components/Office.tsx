"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { State, VideoRow } from "@/lib/data";

const ROLE: Record<string, { name: string; ini: string }> = {
  director: { name: "Director", ini: "DI" },
  investigador: { name: "Investigador", ini: "IN" },
  guionista: { name: "Guionista", ini: "GU" },
  copywriter: { name: "Copywriter", ini: "CO" },
  editor: { name: "Editor", ini: "ED" },
  qa: { name: "Control de calidad", ini: "QA" },
  cumplimiento: { name: "Cumplimiento", ini: "CU" },
  publicador: { name: "Publicador", ini: "PU" },
  analista: { name: "Analista", ini: "AN" },
};
const STATUS: Record<string, { label: string; color: string }> = {
  trabajando: { label: "Trabajando", color: "var(--color-go)" },
  revisando: { label: "Revisando", color: "var(--color-info)" },
  esperando: { label: "Esperando", color: "var(--color-warn)" },
  error: { label: "Con error", color: "var(--color-bad)" },
  libre: { label: "Libre", color: "#5b6a64" },
};
const COLUMNS: { name: string; statuses: string[] }[] = [
  { name: "Idea", statuses: ["idea", "research"] },
  { name: "Guion", statuses: ["script", "copy"] },
  { name: "Edición", statuses: ["editing"] },
  { name: "Control de calidad", statuses: ["qa", "compliance"] },
  { name: "Aprobación", statuses: ["awaiting_approval", "failed", "rejected"] },
  { name: "Publicado", statuses: ["approved", "publishing", "published"] },
];
/** Convierte errores técnicos en algo legible. */
function friendly(msg?: string | null) {
  if (!msg) return "Falló sin detalle.";
  if (/503|UNAVAILABLE|saturado|high demand/i.test(msg)) return "Gemini estaba saturado en ese momento (no es tu cuota). Se reintenta solo.";
  if (/429|RESOURCE_EXHAUSTED|cuota/i.test(msg)) return "Se acabó la cuota de Gemini (IA). Se reinicia cada día, o activa la facturación en AI Studio.";
  if (/403|PERMISSION|API key/i.test(msg)) return "La key de Gemini no tiene permiso. Revisa GEMINI_API_KEY en GitHub.";
  return msg.slice(0, 220);
}

const BADGE: Record<string, string> = {
  failed: "Falló", rejected: "Rehaciendo", approved: "Programado", publishing: "Subiendo", published: "Publicado",
};

export function Office() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [brand, setBrand] = useState<string | undefined>();
  const [notice, setNotice] = useState<string | null>(null);
  // Vuelta de "Conectar YouTube": ?brand=...&yt=ok: canal
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("brand")) setBrand(q.get("brand")!);
    if (q.get("yt")) setNotice(q.get("yt")!.startsWith("ok") ? `YouTube conectado: ${q.get("yt")!.slice(4)}` : `YouTube: ${q.get("yt")}`);
    if (q.toString()) window.history.replaceState(null, "", "/");
  }, []);
  const [selected, setSelected] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/state${brand ? `?brand=${encodeURIComponent(brand)}` : ""}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Error");
      setState(json);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [brand]);

  useEffect(() => {
    load();
    const t = setInterval(load, 4000); // la oficina se actualiza sola
    return () => clearInterval(t);
  }, [load]);

  if (!state) {
    return <main className="p-8 text-muted">{error ? `No pude cargar la oficina: ${error}` : "Abriendo la oficina…"}</main>;
  }

  const tz = state.brand.timezone;
  const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("es-EC", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false });
  const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("es-EC", { timeZone: tz, weekday: "short", day: "numeric" });
  const today = new Date().toLocaleDateString("es-EC", { timeZone: tz, weekday: "long", day: "numeric", month: "short" });
  const working = state.agents.filter((a) => a.status === "trabajando" || a.status === "revisando").length;
  const published = state.videos.filter((v) => v.status === "published").length;
  const pending = state.videos.filter((v) => (v.status === "awaiting_approval" || v.status === "failed") && v.video_path);
  const forTiktok = state.videos
    .filter((v) => ["approved", "publishing", "published"].includes(v.status) && v.video_path)
    .sort((a, b) => b.slot.localeCompare(a.slot)).slice(0, 3);
  const broken = state.videos.filter((v) => v.status === "failed" && !v.video_path
    && !state.videos.some((o) => o.id !== v.id && o.slot === v.slot && o.video_path));
  const sel = state.agents.find((a) => a.role === selected);

  return (
    <main className="mx-auto flex max-w-[1440px] flex-col gap-6 px-5 py-7 sm:px-8">
      {notice && (
        <div role="status" className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${notice.includes("conectado") ? "border-go text-go" : "border-warn text-warn"}`}>
          {notice}
          <button onClick={() => setNotice(null)} className="text-muted" aria-label="Cerrar aviso">✕</button>
        </div>
      )}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-go font-display text-lg font-bold text-ink">Fx</div>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">Fábrica de Contenido</h1>
            <p className="text-[13px] text-muted">{today} · {working} de 9 agentes trabajando</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="brand" className="text-[13px] text-muted">Marca</label>
          <select id="brand" value={state.brand.id} onChange={(e) => setBrand(e.target.value)}
            className="min-h-11 rounded-[10px] border border-line-2 bg-panel px-3 text-sm font-medium">
            {state.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <a href={`/api/youtube/connect?brand=${encodeURIComponent(state.brand.id)}`}
            title={state.brand.youtube ? "Cambiar el canal conectado" : "Conectar el canal de YouTube de esta marca"}
            className={`rounded-full border px-3.5 py-2.5 text-[13px] ${state.brand.youtube ? "border-line-2 bg-panel text-go" : "border-warn bg-panel text-warn"}`}>
            {state.brand.youtube ? `YouTube ✓ ${state.brand.youtube}` : "Conectar YouTube"}
          </a>
          <span className={`rounded-full border border-line-2 bg-panel px-3.5 py-2.5 text-[13px] ${state.brand.instagram ? "text-go" : "text-muted"}`}>
            {state.brand.instagram ? `Instagram ✓ ${state.brand.instagram}` : "Instagram sin conectar"}
          </span>
          <span className="rounded-full border border-line-2 bg-panel px-3.5 py-2.5 font-mono text-[13px]">{state.videos.length} en producción</span>
          <span className="rounded-full border border-line-2 bg-panel px-3.5 py-2.5 font-mono text-[13px] text-go">{published} publicados</span>
          <span className="rounded-full border border-line-2 bg-panel px-3.5 py-2.5 font-mono text-[13px] text-warn">{pending.length} por aprobar</span>
        </div>
      </header>
      {error && <p className="rounded-xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">Sin conexión: {error}. Reintentando…</p>}

      <div className="flex flex-wrap items-start gap-6">
        <section aria-labelledby="ofi" className="flex min-w-0 flex-[999_1_640px] flex-col gap-3.5">
          <div className="flex items-baseline justify-between">
            <h2 id="ofi" className="font-display text-lg font-bold">La oficina</h2>
            <span className="text-[13px] text-muted">Toca un escritorio para ver su trabajo</span>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3.5">
            {state.agents.map((a) => {
              const s = STATUS[a.status] ?? STATUS.libre;
              const r = ROLE[a.role] ?? { name: a.role, ini: a.role.slice(0, 2).toUpperCase() };
              return (
                <button key={a.role} onClick={() => setSelected(selected === a.role ? null : a.role)}
                  aria-pressed={selected === a.role}
                  className="flex min-h-[168px] flex-col gap-3 rounded-2xl border bg-panel p-4 text-left transition-colors"
                  style={{ borderColor: selected === a.role ? s.color : "var(--color-line)" }}>
                  <div className="flex items-center gap-3">
                    <div className={`flex h-11 w-11 items-center justify-center rounded-xl border-2 bg-panel-2 font-mono text-sm font-semibold ${a.status === "trabajando" ? "animate-pulse" : ""}`}
                      style={{ borderColor: s.color, color: s.color }}>{r.ini}</div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[15px] font-semibold">{r.name}</div>
                      <div className="flex items-center gap-1.5 text-xs text-muted">
                        <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.label}
                      </div>
                    </div>
                  </div>
                  <div className="flex-1 rounded-[10px] bg-panel-2 px-3 py-2.5 text-[13px] leading-snug text-soft">{a.task || "Sin tareas"}</div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-line">
                    <div className="h-1.5 rounded-full transition-all duration-700" style={{ width: `${a.status === "libre" ? 0 : a.progress}%`, background: s.color }} />
                  </div>
                </button>
              );
            })}
          </div>

          {sel && (
            <div className="flex flex-col gap-2 rounded-2xl border border-line-2 bg-panel px-4.5 py-4">
              <div className="font-display font-bold">{ROLE[sel.role]?.name} · historial reciente</div>
              {state.logs.filter((l) => l.agent === sel.role).slice(0, 8).map((l, i) => (
                <div key={i} className="font-mono text-[13px] text-soft"><span className="text-muted">{fmtTime(l.created_at)}</span>  {l.message}</div>
              ))}
              {!state.logs.some((l) => l.agent === sel.role) && <div className="text-[13px] text-muted">Todavía no registra actividad.</div>}
            </div>
          )}

          <h2 className="mt-2.5 font-display text-lg font-bold">Producción</h2>
          <div className="overflow-x-auto">
            <div className="grid min-w-[920px] grid-cols-6 gap-2.5">
              {COLUMNS.map((c) => {
                const items = state.videos.filter((v) => c.statuses.includes(v.status));
                return (
                  <div key={c.name} className="flex min-h-[150px] flex-col gap-2.5 rounded-[14px] border border-line bg-[#0b0f11] p-3">
                    <div className="text-xs font-semibold tracking-wider text-muted uppercase">{c.name} · {items.length}</div>
                    {items.map((v) => (
                      <div key={v.id} className="flex flex-col gap-1.5 rounded-[10px] border border-line-2 bg-panel p-2.5">
                        <div className="font-mono text-xs text-muted">{fmtDay(v.slot)} {fmtTime(v.slot)} · {v.format}</div>
                        <div className="text-[13px] leading-snug">{v.script?.title ?? (v as any).brief?.angle ?? "Planificando…"}</div>
                        {BADGE[v.status] && <div className={`font-mono text-[11px] ${v.status === "failed" ? "text-bad" : v.status === "rejected" ? "text-warn" : "text-go"}`}>{BADGE[v.status]}</div>}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <aside className="flex min-w-0 flex-[1_1_360px] flex-col gap-3.5">
          <h2 className="font-display text-lg font-bold">Bandeja de aprobación</h2>
          {pending.length ? pending.map((v) => <Approval key={v.id} v={v} fmt={(iso) => `${fmtDay(iso)} ${fmtTime(iso)}`} onDone={load} />)
            : <div className="rounded-2xl border border-line bg-panel p-5 text-sm text-muted">Nada por aprobar. Los agentes te avisan aquí cuando un video pase calidad y cumplimiento.</div>}

          {!!broken.length && (
            <div className="flex flex-col gap-2 rounded-2xl border border-bad/50 bg-bad/5 p-4">
              <div className="font-display font-bold text-bad">{broken.length} horario(s) sin video</div>
              {broken.map((v) => (
                <div key={v.id} className="text-[13px] text-soft">
                  <span className="font-mono text-muted">{fmtDay(v.slot)} {fmtTime(v.slot)} · {v.format}</span>
                  <p className="mt-1 break-words text-bad/90">{friendly(v.feedback)}</p>
                </div>
              ))}
              <p className="text-xs text-muted">Se reintentan solos en la próxima corrida (o lanza el workflow a mano en GitHub).</p>
            </div>
          )}

          <h2 className="mt-1.5 font-display text-lg font-bold">Listos para subir</h2>
          {forTiktok.length
            ? forTiktok.map((v) => <TiktokCard key={v.id} v={v} when={`${fmtDay(v.slot)} ${fmtTime(v.slot)}`} />)
            : <p className="rounded-2xl border border-dashed border-line-2 p-4 text-[13px] text-muted">
                Aquí aparecen los videos que apruebes, con el botón para descargarlos y el texto listo para TikTok, Instagram y YouTube.
              </p>}

          <h2 className="mt-1.5 font-display text-lg font-bold">Feed en vivo</h2>
          <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-[#0b0f11] px-4 py-3.5 font-mono text-xs leading-relaxed">
            {state.logs.slice(0, 14).map((l, i) => (
              <div key={i} className="flex gap-2.5">
                <span className="shrink-0 text-muted">{fmtTime(l.created_at)}</span>
                <span className="shrink-0 text-go">{ROLE[l.agent]?.name ?? l.agent}</span>
                <span className="text-soft">{l.message}</span>
              </div>
            ))}
            {!state.logs.length && <div className="text-muted">Sin actividad todavía.</div>}
          </div>
        </aside>
      </div>
    </main>
  );
}

function Approval({ v, fmt, onDone }: { v: VideoRow; fmt: (iso: string) => string; onDone: () => void }) {
  const [mode, setMode] = useState<"idle" | "reject">("idle");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const failed = v.status === "failed";

  const send = async (action: "approve" | "reject") => {
    setBusy(true); setErr(null);
    const res = await fetch(`/api/videos/${v.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, feedback: note }) });
    setBusy(false);
    if (!res.ok) { setErr((await res.json()).error ?? "Error"); return; }
    setMode("idle"); setNote(""); onDone();
  };
  const checks = useMemo(() => [
    ...(v.qa?.issues ?? []).map((t) => ({ ok: false, t: `Calidad: ${t}` })),
    ...(v.compliance?.violations ?? []).map((t) => ({ ok: false, t: `Cumplimiento: ${t}` })),
    ...(v.compliance?.pass ? [{ ok: true, t: "Cumplimiento: sin promesas de ganancia, avisos presentes" }] : []),
  ], [v]);

  return (
    <div className={`flex flex-col gap-3.5 rounded-[18px] border bg-panel p-4.5 ${failed ? "border-bad" : "border-warn"}`}>
      <div className="flex gap-3.5">
        <video src={`/api/media/${v.id}`} controls playsInline preload="metadata"
          className="h-[213px] w-[120px] shrink-0 rounded-xl border border-line-2 bg-black object-cover" />
        <div className="flex min-w-0 flex-col gap-2">
          <div className={`font-mono text-xs ${failed ? "text-bad" : "text-warn"}`}>{fmt(v.slot)} · {v.format}{failed ? " · no pasó calidad" : ""}</div>
          <div className="text-[15px] leading-snug font-semibold">{v.copy?.youtube.title ?? v.script?.title}</div>
          {v.qa && <div className="flex items-baseline gap-1.5"><span className={`font-display text-[32px] font-bold ${v.qa.pass ? "text-go" : "text-bad"}`}>{v.qa.score.toFixed(1)}</span><span className="text-[13px] text-muted">/10 calidad · intento {v.attempts}</span></div>}
        </div>
      </div>
      {!!checks.length && (
        <ul className="flex flex-col gap-2 text-[13px]">
          {checks.map((c, i) => <li key={i} className="flex gap-2.5"><span className={`min-w-7 font-mono font-semibold ${c.ok ? "text-go" : "text-warn"}`}>{c.ok ? "OK" : "!"}</span><span className="text-soft">{c.t}</span></li>)}
        </ul>
      )}
      {v.copy && (
        <details className="rounded-[10px] bg-panel-2 p-3 text-[13px] text-soft">
          <summary className="cursor-pointer text-xs text-muted">Copy · YouTube / TikTok / IG</summary>
          <p className="mt-2 whitespace-pre-line">{v.copy.youtube.description}</p>
        </details>
      )}
      {mode === "idle" ? (
        <div className="flex gap-2.5">
          <button disabled={busy} onClick={() => send("approve")} className="min-h-12 flex-1 rounded-xl bg-go text-[15px] font-semibold text-ink disabled:opacity-60">
            {failed ? "Aprobar igual" : `Aprobar y publicar ${fmt(v.slot).split(" ").pop()}`}
          </button>
          <button disabled={busy} onClick={() => setMode("reject")} className="min-h-12 rounded-xl border border-[#3a474d] px-4 text-[15px]">Devolver</button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <label htmlFor={`note-${v.id}`} className="text-[13px] text-muted">¿Qué debe cambiar? (lo recibe el Director)</label>
          <textarea id={`note-${v.id}`} rows={3} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="Ej: el gancho está lento, que entre el dato en el primer segundo."
            className="resize-y rounded-[10px] border border-[#3a474d] bg-panel-2 p-2.5 text-sm" />
          <div className="flex gap-2.5">
            <button disabled={busy || !note.trim()} onClick={() => send("reject")} className="min-h-11 flex-1 rounded-xl bg-warn font-semibold text-ink disabled:opacity-60">Enviar al Director</button>
            <button onClick={() => setMode("idle")} className="min-h-11 rounded-xl border border-[#3a474d] px-4">Cancelar</button>
          </div>
        </div>
      )}
      {err && <p className="text-[13px] text-bad">{err}</p>}
    </div>
  );
}

function TiktokCard({ v, when }: { v: VideoRow; when: string }) {
  const yt = v.published?.youtube?.url;
  const ig = v.published?.instagram?.url;
  const nets = [
    { key: "tt", name: "TikTok", text: v.copy?.tiktok.caption ?? "", done: false },
    { key: "ig", name: "Instagram", text: v.copy?.instagram?.caption ?? v.copy?.tiktok.caption ?? "", done: Boolean(ig) },
    { key: "yt", name: "YouTube", text: `${v.copy?.youtube.title ?? ""}\n\n${v.copy?.youtube.description ?? ""}`.trim(), done: Boolean(yt) },
  ];
  const [tab, setTab] = useState(nets.find((n) => !n.done)?.key ?? "tt");
  const [copied, setCopied] = useState(false);
  const cur = nets.find((n) => n.key === tab)!;
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-panel p-4 text-[13px]">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{v.copy?.youtube.title ?? v.script?.title}</span>
        <span className="shrink-0 font-mono text-muted">{when}</span>
      </div>
      <div className="flex gap-1.5">
        {nets.map((n) => (
          <button key={n.key} onClick={() => setTab(n.key)}
            className={`rounded-full px-3 py-1.5 ${tab === n.key ? "bg-fg text-ink font-semibold" : "border border-line-2"}`}>
            {n.name}{n.done ? " ✓" : ""}
          </button>
        ))}
      </div>
      <p className="whitespace-pre-line rounded-[10px] bg-panel-2 px-3 py-2.5 text-soft">{cur.text}</p>
      {v.copy?.pinnedComment ? <p className="text-muted">Comentario fijado: <span className="text-soft">{v.copy.pinnedComment}</span></p> : null}
      <div className="flex flex-wrap gap-2">
        <a href={`/api/media/${v.id}`} download className="rounded-full bg-go px-3.5 py-2 font-semibold text-black">Descargar video</a>
        <button onClick={async () => { await navigator.clipboard.writeText(cur.text); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
          className="rounded-full border border-line-2 px-3.5 py-2">{copied ? "Copiado ✓" : `Copiar texto de ${cur.name}`}</button>
        {yt && <a href={yt} target="_blank" rel="noreferrer" className="rounded-full border border-line-2 px-3.5 py-2">Ver en YouTube</a>}
        {ig && <a href={ig} target="_blank" rel="noreferrer" className="rounded-full border border-line-2 px-3.5 py-2">Ver en Instagram</a>}
      </div>
    </div>
  );
}
