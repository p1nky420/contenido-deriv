"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { State, VideoRow } from "@/lib/data";

/* ---------- Vocabulario ---------- */
const ROLE: Record<string, string> = {
  director: "Director", investigador: "Investigador", guionista: "Guionista", copywriter: "Copywriter", editor: "Editor",
  qa: "Control de calidad", cumplimiento: "Cumplimiento", publicador: "Publicador", analista: "Analista",
};
const AGENT_STATE: Record<string, { label: string; tone: string }> = {
  trabajando: { label: "Trabajando", tone: "text-work" },
  revisando: { label: "Revisando", tone: "text-work" },
  esperando: { label: "En espera", tone: "text-faint" },
  error: { label: "Con error", tone: "text-air" },
  libre: { label: "Libre", tone: "text-faint" },
};
type Phase = "published" | "approved" | "waiting" | "working" | "retry" | "failed" | "empty";
const PHASE: Record<Phase, { label: string; tone: string; fill: string }> = {
  published: { label: "Publicado", tone: "text-ink", fill: "bg-ink text-white" },
  approved: { label: "Programado", tone: "text-ok", fill: "bg-ok/10 text-ok" },
  waiting: { label: "Espera tu OK", tone: "text-wait", fill: "bg-wait/15 text-[#8a5d00]" },
  working: { label: "En producción", tone: "text-work", fill: "bg-work/10 text-work" },
  retry: { label: "Rehaciendo", tone: "text-work", fill: "bg-work/10 text-work" },
  failed: { label: "Falló", tone: "text-air", fill: "bg-air/10 text-air" },
  empty: { label: "Sin video", tone: "text-faint", fill: "bg-well text-faint" },
};
function phaseOf(v?: VideoRow): Phase {
  if (!v) return "empty";
  if (v.status === "published") return "published";
  if (v.status === "approved" || v.status === "publishing") return "approved";
  if (v.status === "awaiting_approval") return "waiting";
  if (v.status === "rejected") return "retry";
  if (v.status === "failed") return "failed";
  return "working";
}
/** Convierte errores técnicos en algo legible. */
function friendly(msg?: string | null) {
  if (!msg) return "Falló sin detalle. Se reintenta en la próxima corrida.";
  if (/503|UNAVAILABLE|saturado|high demand/i.test(msg)) return "La IA estaba saturada en ese momento. Se reintenta sola.";
  if (/429|RESOURCE_EXHAUSTED|cuota/i.test(msg)) return "Se acabó la cuota diaria de la IA. Se reinicia mañana.";
  if (/403|PERMISSION|API key/i.test(msg)) return "La clave de la IA no tiene permiso. Revisa GEMINI_API_KEY en GitHub.";
  return msg.slice(0, 220);
}
const title = (v: VideoRow) => v.copy?.youtube.title ?? v.script?.title ?? (v as any).brief?.angle ?? "Planificando…";

type Tab = "aprobar" | "programacion" | "publicados" | "inspiracion";

export function Office() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [brand, setBrand] = useState<string | undefined>();
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [focus, setFocus] = useState<string | null>(null);

  // Marca recordada + vuelta de "Conectar YouTube" (?brand=…&yt=ok: canal)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    let b = q.get("brand");
    try { b = b ?? localStorage.getItem("fabrica.brand"); } catch { /* sin almacenamiento */ }
    if (b) setBrand(b);
    setReady(true);
    if (q.get("yt")) setNotice(q.get("yt")!.startsWith("ok") ? `YouTube conectado: ${q.get("yt")!.slice(4)}` : `YouTube: ${q.get("yt")}`);
    if (q.toString()) window.history.replaceState(null, "", "/");
  }, []);
  const pickBrand = (id: string) => {
    setBrand(id); setTab(null); setFocus(null);
    try { localStorage.setItem("fabrica.brand", id); } catch { /* sin almacenamiento */ }
  };

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/state${brand ? `?brand=${encodeURIComponent(brand)}` : ""}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Error");
      setState(json); setError(null);
    } catch (e) { setError((e as Error).message); }
  }, [brand]);
  useEffect(() => {
    if (!ready) return;
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load, ready]);

  const d = useMemo(() => state && derive(state), [state]);

  if (!state || !d) {
    return <main className="grid min-h-screen place-items-center p-8 text-sub">{error ? `No pude abrir la sala de control: ${error}` : "Abriendo la sala de control…"}</main>;
  }
  const current: Tab = tab ?? (d.toApprove.length ? "aprobar" : "programacion");
  const accent = state.brand.accent ?? "#0f9d58";
  const brands = state.brands.filter((b) => !b.id.endsWith("-prueba") || b.id === state.brand.id);

  return (
    <div style={{ ["--brand" as string]: accent }} className="min-h-screen pb-16">
      {/* ---------- Barra superior ---------- */}
      <header className="sticky top-0 z-20 border-b border-rule bg-fog/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="tally text-air tally-live" aria-hidden />
            <span className="cond text-[22px] font-extrabold uppercase">Fábrica</span>
          </div>
          <nav aria-label="Marca" className="flex rounded-full bg-card p-1 shadow-[inset_0_0_0_1px_var(--color-rule)]">
            {brands.map((b) => (
              <button key={b.id} onClick={() => pickBrand(b.id)} aria-pressed={b.id === state.brand.id}
                className={`min-h-9 rounded-full px-4 text-sm font-semibold transition-colors ${b.id === state.brand.id ? "bg-ink text-white" : "text-sub hover:text-ink"}`}>
                {b.name}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-sub">
            <Conn ok={!!state.brand.instagram} label="Instagram" detail={state.brand.instagram ?? "sin conectar"} />
            <a href={`/api/youtube/connect?brand=${encodeURIComponent(state.brand.id)}`} title={state.brand.youtube ? "Cambiar el canal conectado" : "Conectar YouTube"}>
              <Conn ok={!!state.brand.youtube} label="YouTube" detail={state.brand.youtube ?? "conectar"} />
            </a>
            <a href={`/api/tiktok/connect?brand=${encodeURIComponent(state.brand.id)}`} title="Conectar TikTok (subida automática)">
              <Conn ok={!!state.brand.tiktok} label="TikTok" detail={state.brand.tiktok ?? "conectar"} />
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-[1320px] flex-col gap-6 px-4 pt-5 sm:px-6">
        {notice && (
          <div role="status" className={`flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm ${notice.includes("conectado") ? "bg-ok/10 text-ok" : "bg-wait/15 text-[#8a5d00]"}`}>
            {notice}<button onClick={() => setNotice(null)} aria-label="Cerrar aviso" className="px-2">✕</button>
          </div>
        )}
        {error && <p className="rounded-xl bg-air/10 px-4 py-3 text-sm text-air">Sin conexión con el servidor: {error}. Reintentando…</p>}

        <div className="lg:hidden"><NextOnAir d={d} /></div>
        <Rundown state={state} d={d} onPick={(id, p) => { setFocus(id); setTab(p === "waiting" ? "aprobar" : p === "published" ? "publicados" : "programacion"); }} />

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section className="min-w-0">
            <div role="tablist" aria-label="Secciones" className="mb-4 flex gap-1 overflow-x-auto scrollbar-none">
              {([
                ["aprobar", "Por aprobar", d.toApprove.length],
                ["programacion", "Programación", d.upcoming.length],
                ["publicados", "Publicados", d.published.length],
                ["inspiracion", "Inspiración", state.playbook?.hallazgos.filter((h) => h.breakdown).length ?? 0],
              ] as [Tab, string, number][]).map(([k, label, n]) => (
                <button key={k} role="tab" aria-selected={current === k} onClick={() => setTab(k)}
                  className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-[15px] font-semibold ${current === k ? "bg-card text-ink shadow-[inset_0_0_0_1px_var(--color-rule)]" : "text-sub hover:text-ink"}`}>
                  {label}
                  <span className={`rounded-full px-2 py-0.5 text-xs ${k === "aprobar" && n ? "bg-wait text-ink" : "bg-well text-sub"}`}>{n}</span>
                </button>
              ))}
            </div>

            {current === "aprobar" && (
              <div className="flex flex-col gap-4">
                {d.toApprove.length ? d.toApprove.map((v) => <Approval key={v.id} v={v} d={d} highlight={focus === v.id} onDone={load} />)
                  : <Empty title="Nada por aprobar." body="Cuando un video pase calidad y cumplimiento aparece aquí, listo para darle el OK." />}
              </div>
            )}
            {current === "programacion" && <Schedule d={d} focus={focus} />}
            {current === "inspiracion" && <><FormatsBoard f={state.formats ?? null} /><Inspiration pb={state.playbook ?? null} /></>}
            {current === "publicados" && (
              <div className="flex flex-col gap-3">
                {d.published.length ? d.published.map((v) => <Published key={v.id} v={v} d={d} />)
                  : <Empty title="Todavía no hay videos publicados esta semana." body="Los que apruebes salen en su horario y aparecen aquí con sus enlaces." />}
              </div>
            )}
          </section>

          <aside className="flex flex-col gap-6">
            <div className="hidden lg:block"><NextOnAir d={d} /></div>
            <Agents state={state} d={d} />
            <Activity state={state} d={d} />
          </aside>
        </div>
      </main>
    </div>
  );
}

/* ---------- Datos derivados ---------- */
type D = ReturnType<typeof derive>;
function derive(s: State) {
  const tz = s.brand.timezone;
  const dayKey = (iso: string | Date) => new Date(iso).toLocaleDateString("en-CA", { timeZone: tz });
  const time = (iso: string) => new Date(iso).toLocaleTimeString("es-EC", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false });
  const dayName = (iso: string | Date) => new Date(iso).toLocaleDateString("es-EC", { timeZone: tz, weekday: "short", day: "numeric" });
  const now = Date.now();
  const todayKey = dayKey(new Date());

  // Un video por horario: si hay varios (reintentos), gana el más avanzado
  const rank: Record<Phase, number> = { published: 6, approved: 5, waiting: 4, working: 3, retry: 2, failed: 1, empty: 0 };
  const bySlot = new Map<string, VideoRow>();
  for (const v of s.videos) {
    const k = v.slot;
    const cur = bySlot.get(k);
    if (!cur || rank[phaseOf(v)] > rank[phaseOf(cur)]) bySlot.set(k, v);
  }
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now + i * 864e5);
    const key = dayKey(date);
    const vids = [...bySlot.values()].filter((v) => dayKey(v.slot) === key).sort((a, b) => a.slot.localeCompare(b.slot));
    return { key, label: i === 0 ? "Hoy" : i === 1 ? "Mañana" : dayName(date), date: dayName(date), vids };
  });
  // Solo lo que todavía tiene sentido publicar (horario de hoy en adelante, o de las últimas 12 h)
  // Solo lo que pasó calidad y reglas (pedido de Mateo, 20 dic): lo fallido o archivado no se muestra en la bandeja
  const toApprove = s.videos.filter((v) => v.status === "awaiting_approval" && v.video_path && !/^(DUPLICADO|ARCHIVADO)/.test(String(v.feedback ?? ""))
    && new Date(v.slot).getTime() > now - 12 * 3600e3)
    .sort((a, b) => a.slot.localeCompare(b.slot));
  const upcoming = [...bySlot.values()].filter((v) => new Date(v.slot).getTime() > now - 864e5 && v.status !== "published")
    .sort((a, b) => a.slot.localeCompare(b.slot));
  const published = s.videos.filter((v) => v.status === "published").sort((a, b) => b.slot.localeCompare(a.slot));
  const next = [...bySlot.values()].filter((v) => v.status !== "published" && new Date(v.slot).getTime() > now - 3 * 3600e3)
    .sort((a, b) => a.slot.localeCompare(b.slot))[0];
  const working = s.agents.filter((a) => a.status === "trabajando" || a.status === "revisando").length;
  return { tz, time, dayName, dayKey, todayKey, days, toApprove, upcoming, published, next, working, now };
}

/* ---------- Piezas ---------- */
function Conn({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <span className="flex items-center gap-1.5" title={`${label}: ${detail}`}>
      <span className={`tally !h-2 !w-2 ${ok ? "text-ok" : "text-wait"}`} aria-hidden />
      <span className="font-semibold text-ink">{label}</span>
      <span className="hidden xl:inline">{detail}</span>
    </span>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-rule px-6 py-10 text-center">
      <p className="font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-sub">{body}</p>
    </div>
  );
}

/** Parrilla de la semana: el elemento principal de la sala de control. */
function Rundown({ state, d, onPick }: { state: State; d: D; onPick: (id: string, p: Phase) => void }) {
  return (
    <section aria-labelledby="parrilla" className="rounded-2xl bg-card p-4 shadow-[inset_0_0_0_1px_var(--color-rule)] sm:p-5">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="parrilla" className="cond text-2xl font-extrabold">Parrilla de {state.brand.name}</h2>
        <p className="text-sm text-sub">
          {state.brand.slots?.length ? `Sale ${state.brand.slots.map((x) => `a las ${x.time}`).join(" y ")} si lo apruebas` : ""}
        </p>
      </div>
      <ol className="grid grid-flow-col auto-cols-[minmax(132px,1fr)] gap-2 overflow-x-auto scrollbar-none pb-1">
        {d.days.map((day) => {
          const isToday = day.key === d.todayKey;
          return (
            <li key={day.key} className={`flex min-h-[112px] flex-col gap-2 rounded-xl p-2.5 ${isToday ? "bg-ink text-white" : "bg-well"}`}>
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-bold">{day.label}</span>
                <span className={`text-xs ${isToday ? "text-white/60" : "text-faint"}`}>{day.label === day.date ? "" : day.date}</span>
              </div>
              {day.vids.length ? day.vids.map((v) => {
                const p = phaseOf(v);
                return (
                  <button key={v.id} onClick={() => onPick(v.id, p)}
                    className={`flex flex-1 flex-col gap-1 rounded-lg p-2 text-left transition-colors ${isToday ? "bg-white/10 hover:bg-white/15" : "bg-card hover:shadow-[inset_0_0_0_1px_var(--color-rule)]"}`}>
                    <span className="flex items-center gap-1.5">
                      <span className={`tally !h-2 !w-2 ${isToday && p === "published" ? "text-white" : PHASE[p].tone} ${p === "waiting" ? "tally-live" : ""}`} aria-hidden />
                      <span className="cond text-xl font-bold leading-none">{d.time(v.slot)}</span>
                    </span>
                    <span className={`line-clamp-2 text-[12.5px] leading-snug ${isToday ? "text-white/85" : "text-sub"}`}>{title(v)}</span>
                    <span className={`mt-auto text-[11.5px] font-semibold ${isToday ? "text-white/70" : PHASE[p].tone}`}>{PHASE[p].label}</span>
                  </button>
                );
              }) : <span className={`m-auto text-xs ${isToday ? "text-white/50" : "text-faint"}`}>Sin video</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function NextOnAir({ d }: { d: D }) {
  const v = d.next;
  if (!v) return null;
  const p = phaseOf(v);
  const mins = Math.round((new Date(v.slot).getTime() - d.now) / 60000);
  const when = mins <= 0 ? "sale en la próxima revisión" : mins < 60 ? `en ${mins} min` : mins < 24 * 60 ? `en ${Math.floor(mins / 60)} h ${mins % 60} min` : d.dayName(v.slot);
  const msg: Partial<Record<Phase, string>> = {
    waiting: "Necesita tu OK para salir.",
    approved: "Aprobado. Sale solo en su horario.",
    working: "Los agentes lo están terminando.",
    retry: "Se está rehaciendo con tus cambios.",
    failed: "No se pudo producir. Se reintenta solo.",
  };
  return (
    <section aria-labelledby="proximo" className="rounded-2xl bg-card p-4 shadow-[inset_0_0_0_1px_var(--color-rule)]">
      <h2 id="proximo" className="text-sm font-semibold text-sub">Próximo al aire</h2>
      <div className="mt-1 flex items-end gap-3">
        <span className="cond text-[56px] font-extrabold leading-[0.9]">{d.time(v.slot)}</span>
        <span className="pb-1 text-sm text-sub">{when}</span>
      </div>
      <p className="mt-2 font-semibold leading-snug">{title(v)}</p>
      <p className={`mt-2 flex items-center gap-2 text-sm font-semibold ${PHASE[p].tone}`}>
        <span className={`tally !h-2 !w-2 ${p === "waiting" ? "tally-live" : ""}`} aria-hidden />{msg[p] ?? PHASE[p].label}
      </p>
    </section>
  );
}

function Agents({ state, d }: { state: State; d: D }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section aria-labelledby="equipo" className="rounded-2xl bg-card p-4 shadow-[inset_0_0_0_1px_var(--color-rule)]">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 id="equipo" className="text-sm font-semibold text-sub">Equipo</h2>
        <span className="text-xs text-faint">{d.working ? `${d.working} trabajando ahora` : "Todos en pausa"}</span>
      </div>
      <ul className="flex flex-col">
        {state.agents.map((a) => {
          const st = AGENT_STATE[a.status] ?? AGENT_STATE.libre;
          const busy = a.status === "trabajando" || a.status === "revisando";
          const logs = state.logs.filter((l) => l.agent === a.role).slice(0, 5);
          return (
            <li key={a.role} className="border-t border-rule/70 first:border-t-0">
              <button onClick={() => setOpen(open === a.role ? null : a.role)} aria-expanded={open === a.role}
                className="flex w-full items-start gap-2.5 py-2.5 text-left">
                <span className={`tally mt-1.5 !h-2 !w-2 ${st.tone} ${busy ? "tally-live" : ""}`} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-[14px] font-semibold">{ROLE[a.role] ?? a.role}</span>
                    <span className={`shrink-0 text-xs ${st.tone}`}>{st.label}</span>
                  </span>
                  <span className="block truncate text-[13px] text-sub">{a.task || "Sin tareas"}</span>
                  {busy && a.progress > 0 && (
                    <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-well">
                      <span className="block h-1 rounded-full bg-work transition-all duration-700" style={{ width: `${a.progress}%` }} />
                    </span>
                  )}
                </span>
              </button>
              {open === a.role && (
                <ul className="mb-2 ml-[18px] flex flex-col gap-1 rounded-lg bg-well p-2.5 text-[12.5px] text-sub">
                  {logs.length ? logs.map((l, i) => <li key={i}><span className="text-faint">{d.time(l.created_at)}</span> {l.message}</li>)
                    : <li>Sin actividad reciente.</li>}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Activity({ state, d }: { state: State; d: D }) {
  const [all, setAll] = useState(false);
  const logs = state.logs.slice(0, all ? 60 : 10);
  return (
    <section aria-labelledby="actividad" className="rounded-2xl bg-card p-4 shadow-[inset_0_0_0_1px_var(--color-rule)]">
      <h2 id="actividad" className="mb-2 text-sm font-semibold text-sub">Actividad</h2>
      <ol className="flex flex-col gap-2 text-[13px] leading-snug">
        {logs.map((l, i) => (
          <li key={i} className="grid grid-cols-[42px_1fr] gap-2">
            <span className="text-faint">{d.time(l.created_at)}</span>
            <span><span className="font-semibold">{ROLE[l.agent] ?? l.agent}:</span> <span className="text-sub">{l.message}</span></span>
          </li>
        ))}
        {!state.logs.length && <li className="text-sub">Sin actividad todavía.</li>}
      </ol>
      {state.logs.length > 10 && (
        <button onClick={() => setAll(!all)} className="mt-3 text-sm font-semibold text-sub hover:text-ink">{all ? "Ver menos" : "Ver toda la actividad"}</button>
      )}
    </section>
  );
}

function Schedule({ d, focus }: { d: D; focus: string | null }) {
  const groups = d.days.map((day) => ({ ...day, vids: day.vids.filter((v) => v.status !== "published") })).filter((g) => g.vids.length);
  if (!groups.length) return <Empty title="No hay videos en producción." body="El Director arma la parrilla de mañana cada madrugada." />;
  return (
    <div className="flex flex-col gap-5">
      {groups.map((g) => (
        <div key={g.key}>
          <h3 className="mb-2 text-sm font-bold text-sub">{g.label}{g.label !== g.date ? `, ${g.date}` : ""}</h3>
          <ul className="flex flex-col gap-2">
            {g.vids.map((v) => {
              const p = phaseOf(v);
              return (
                <li key={v.id} className={`grid grid-cols-[64px_1fr] gap-3 rounded-xl bg-card p-3.5 shadow-[inset_0_0_0_1px_var(--color-rule)] ${focus === v.id ? "ring-2 ring-[var(--brand)]" : ""}`}>
                  <span className="cond text-2xl font-bold leading-none">{d.time(v.slot)}</span>
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug">{title(v)}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-sub">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${PHASE[p].fill}`}>{PHASE[p].label}</span>
                      <span>{v.format}</span>
                      {v.attempts > 1 && <span>intento {v.attempts}</span>}
                    </p>
                    {(p === "failed" || p === "retry") && v.feedback && <p className="mt-2 text-[13px] text-sub">{p === "failed" ? friendly(v.feedback) : `Cambios pedidos: ${v.feedback}`}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Approval({ v, d, highlight, onDone }: { v: VideoRow; d: D; highlight: boolean; onDone: () => void }) {
  const [mode, setMode] = useState<"idle" | "reject">("idle");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const failedQa = v.status === "failed";
  const late = new Date(v.slot).getTime() < d.now;

  const send = async (action: "approve" | "reject") => {
    setBusy(true); setErr(null);
    const res = await fetch(`/api/videos/${v.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, feedback: note }) });
    setBusy(false);
    if (!res.ok) { setErr((await res.json()).error ?? "No se pudo guardar. Intenta otra vez."); return; }
    setMode("idle"); setNote(""); onDone();
  };
  const issues = [...(v.qa?.issues ?? []).map((t) => ({ who: "Calidad", t })), ...(v.compliance?.violations ?? []).map((t) => ({ who: "Cumplimiento", t }))];
  const hook = v.script?.scenes?.[0]?.voice;

  return (
    <article className={`grid gap-4 rounded-2xl bg-card p-4 shadow-[inset_0_0_0_1px_var(--color-rule)] sm:grid-cols-[168px_1fr] sm:p-5 ${highlight ? "ring-2 ring-[var(--brand)]" : ""}`}>
      <video src={`/api/media/${v.id}`} controls playsInline preload="metadata"
        className="aspect-[9/16] w-full max-w-[220px] justify-self-center rounded-xl bg-ink object-cover sm:max-w-none" />
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-sub">
          <span className="cond text-2xl font-bold leading-none text-ink">{d.time(v.slot)}</span>
          <span>{d.dayName(v.slot)}</span>
          <span>{v.format}</span>
          {late && <span className="font-semibold text-wait">Horario pasado: sale en la próxima revisión</span>}
        </div>
        <h3 className="text-lg font-bold leading-snug">{title(v)}</h3>
        {hook && <p className="rounded-lg bg-well px-3 py-2 text-[14px] text-sub">Arranca con: <span className="text-ink">“{hook}”</span></p>}

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          {v.qa && <span><span className={`cond text-3xl font-extrabold ${v.qa.pass ? "text-ok" : "text-air"}`}>{Number(v.qa.score ?? 0).toFixed(1)}</span> <span className="text-sub">de 10 en calidad{v.attempts > 1 ? `, intento ${v.attempts}` : ""}</span></span>}
          {v.compliance && <span className={`font-semibold ${v.compliance.pass ? "text-ok" : "text-air"}`}>{v.compliance.pass ? "Cumple las reglas" : "No cumple las reglas"}</span>}
        </div>

        {!!issues.length && (
          <details className="rounded-lg bg-well px-3 py-2 text-[13.5px]">
            <summary className="cursor-pointer font-semibold">{issues.length} observación{issues.length > 1 ? "es" : ""} de los revisores</summary>
            <ul className="mt-2 flex flex-col gap-1.5 text-sub">{issues.map((x, i) => <li key={i}><span className="font-semibold text-ink">{x.who}:</span> {x.t}</li>)}</ul>
          </details>
        )}
        {v.copy && (
          <details className="rounded-lg bg-well px-3 py-2 text-[13.5px]">
            <summary className="cursor-pointer font-semibold">Texto de la publicación</summary>
            <p className="mt-2 whitespace-pre-line text-sub">{v.copy.instagram?.caption ?? v.copy.youtube.description}</p>
          </details>
        )}

        {mode === "idle" ? (
          <div className="mt-auto flex flex-wrap gap-2.5 pt-1">
            <button disabled={busy} onClick={() => send("approve")}
              className="min-h-12 flex-1 rounded-xl bg-ink px-5 text-[15px] font-bold text-white disabled:opacity-50">
              {busy ? "Guardando…" : failedQa ? "Aprobar de todos modos" : late ? "Aprobar y publicar" : `Aprobar para las ${d.time(v.slot)}`}
            </button>
            <button disabled={busy} onClick={() => setMode("reject")}
              className="min-h-12 rounded-xl px-5 text-[15px] font-semibold shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-well">Pedir cambios</button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <label htmlFor={`note-${v.id}`} className="text-sm font-semibold">¿Qué debe cambiar?</label>
            <textarea id={`note-${v.id}`} rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus
              placeholder="Ej.: el gancho es lento, que el dato entre en el primer segundo."
              className="resize-y rounded-xl bg-well p-3 text-[15px] shadow-[inset_0_0_0_1px_var(--color-rule)]" />
            <div className="flex gap-2.5">
              <button disabled={busy || !note.trim()} onClick={() => send("reject")} className="min-h-11 flex-1 rounded-xl bg-ink font-bold text-white disabled:opacity-40">Enviar cambios</button>
              <button onClick={() => setMode("idle")} className="min-h-11 rounded-xl px-4 font-semibold shadow-[inset_0_0_0_1px_var(--color-rule)]">Cancelar</button>
            </div>
          </div>
        )}
        {err && <p className="text-sm text-air">{err}</p>}
      </div>
    </article>
  );
}

function Published({ v, d }: { v: VideoRow; d: D }) {
  const yt = v.published?.youtube?.url;
  const ig = v.published?.instagram?.url;
  const tt = v.published?.tiktok?.uploaded;
  const [copied, setCopied] = useState(false);
  const caption = v.copy?.tiktok.caption ?? "";
  return (
    <article className="grid grid-cols-[64px_1fr] gap-3 rounded-xl bg-card p-3.5 shadow-[inset_0_0_0_1px_var(--color-rule)]">
      <div className="flex flex-col">
        <span className="cond text-2xl font-bold leading-none">{d.time(v.slot)}</span>
        <span className="mt-1 text-xs text-faint">{d.dayName(v.slot)}</span>
      </div>
      <div className="min-w-0">
        <p className="font-semibold leading-snug">{title(v)}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]">
          <NetLink href={ig} label="Instagram" />
          <NetLink href={yt} label="YouTube" />
          <span className={`rounded-full px-2.5 py-1 font-semibold ${tt ? "bg-ink text-white" : "bg-wait/15 text-[#8a5d00]"}`}>{tt ? "TikTok subido" : "TikTok pendiente"}</span>
          {!tt && (
            <>
              <a href={`/api/media/${v.id}`} download className="rounded-full px-2.5 py-1 font-semibold shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-well">Descargar video</a>
              <button onClick={async () => { await navigator.clipboard.writeText(caption); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
                className="rounded-full px-2.5 py-1 font-semibold shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-well">{copied ? "Texto copiado" : "Copiar texto"}</button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
function NetLink({ href, label }: { href?: string; label: string }) {
  if (!href) return <span className="rounded-full bg-well px-2.5 py-1 text-faint">{label}: no subido</span>;
  return <a href={href} target="_blank" rel="noreferrer" className="rounded-full bg-ink px-2.5 py-1 font-semibold text-white hover:opacity-85">Ver en {label}</a>;
}

/** Lo que encontró el Explorador: patrones de la semana y los videos top del nicho, desarmados. */
function Inspiration({ pb }: { pb: State["playbook"] }) {
  if (!pb) return <Empty title="Todavía no hay exploración." body="El Explorador revisa el nicho cada domingo en la noche y deja aquí lo que mejor funciona." />;
  const fmt = (n?: number) => (n ?? 0) >= 1e6 ? `${((n ?? 0) / 1e6).toFixed(1)} M` : (n ?? 0) >= 1e3 ? `${Math.round((n ?? 0) / 1e3)} mil` : String(n ?? 0);
  const seen = pb.hallazgos.filter((h) => h.breakdown);
  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-2xl bg-card p-4 shadow-[inset_0_0_0_1px_var(--color-rule)] sm:p-5">
        <h3 className="cond text-2xl font-extrabold">Lo que funciona en el nicho</h3>
        <p className="mt-1 text-sm text-sub">Semana del {pb.semana}. El Director y el Guionista ya usan esto: se copia la estructura, no el contenido.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <List title="Patrones" items={pb.patrones} />
          <List title="Moldes de gancho" items={pb.ganchos_modelo} />
          <List title="Cómo abrir el primer segundo" items={pb.aperturas} />
          <List title="Temas que están pegando" items={pb.temas_calientes} />
          <List title="Evitar" items={pb.evitar} tone="text-air" />
          <div><p className="text-sm font-bold">Duración ideal</p><p className="mt-1 text-[14px] text-sub">{pb.duracion_ideal}</p></div>
        </div>
      </section>
      <h3 className="text-sm font-bold text-sub">Videos top que analizó ({seen.length})</h3>
      {seen.map((h, i) => (
        <details key={i} className="rounded-xl bg-card p-3.5 shadow-[inset_0_0_0_1px_var(--color-rule)]">
          <summary className="cursor-pointer list-none">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold leading-snug">{h.title || "(sin título)"}</span>
              <span className="text-xs font-semibold text-ok">{Number(h.outlier ?? 0).toFixed(1)}x su promedio</span>
            </div>
            <p className="mt-1 text-[13px] text-sub">{h.source === "youtube" ? "YouTube" : "Instagram"} · {h.account} · {h.views ? `${fmt(h.views)} vistas · ` : ""}{fmt(h.likes)} likes</p>
            <p className="mt-2 rounded-lg bg-well px-3 py-2 text-[14px]">Gancho: “{h.breakdown!.gancho_voz}”</p>
          </summary>
          <div className="mt-3 flex flex-col gap-2 text-[13.5px] text-sub">
            <p><span className="font-semibold text-ink">Primer segundo:</span> {h.breakdown!.primera_imagen}</p>
            <p><span className="font-semibold text-ink">Ritmo:</span> {h.breakdown!.duracion_s} s, unos {h.breakdown!.cortes_por_10s} cambios de imagen cada 10 s. Tono {h.breakdown!.tono}.</p>
            <ul className="flex flex-col gap-1">{h.breakdown!.estructura.map((e, j) => <li key={j}>{e}</li>)}</ul>
            <p><span className="font-semibold text-ink">Cierre:</span> {h.breakdown!.cierre}</p>
            <p><span className="font-semibold text-ink">Por qué funciona:</span> {h.breakdown!.por_que_funciona}</p>
            <p><span className="font-semibold text-ink">Cómo adaptarlo:</span> {h.breakdown!.idea_para_nosotros}</p>
            <a href={h.url} target="_blank" rel="noreferrer" className="mt-1 self-start rounded-full bg-ink px-3 py-1.5 font-semibold text-white">Ver el video</a>
          </div>
        </details>
      ))}
    </div>
  );
}
function List({ title, items, tone }: { title: string; items: string[]; tone?: string }) {
  return (
    <div>
      <p className="text-sm font-bold">{title}</p>
      <ul className={`mt-1 flex list-disc flex-col gap-1 pl-4 text-[14px] ${tone ?? "text-sub"}`}>{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </div>
  );
}

const FORMAT_NAMES: Record<string, string> = { clase: "Clase rápida", batalla: "Batalla", historia: "Historia en chat", dialogo: "Historia con diálogo", dilema: "Dilema A o B", reto: "Reto con cifra chica", remix: "Remix de un viral", promo: "Promo del broker" };
/** Qué formato viral rinde más (lo calcula el Analista y ajusta cuánto sale cada uno). */
function FormatsBoard({ f }: { f: State["formats"] }) {
  const max = Math.max(1, ...(f?.resumen ?? []).map((r) => r.promedio));
  return (
    <section className="mb-5 rounded-2xl bg-card p-4 shadow-[inset_0_0_0_1px_var(--color-rule)] sm:p-5">
      <h3 className="cond text-2xl font-extrabold">Formatos que rotan</h3>
      <p className="mt-1 text-sm text-sub">{f ? `Medido el ${f.fecha} con los videos de las últimas 2 semanas. El que más rinde sale más seguido.` : "Cada video sale en uno de estos 6 formatos. Cuando haya datos, aquí verás cuál rinde más."}</p>
      <ul className="mt-4 flex flex-col gap-2.5">
        {Object.keys(FORMAT_NAMES).map((k) => {
          const r = f?.resumen.find((x) => x.format === k);
          return (
            <li key={k} className="grid grid-cols-[150px_1fr_auto] items-center gap-3 text-[14px]">
              <span className="font-semibold">{FORMAT_NAMES[k]}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-well"><span className="block h-full rounded-full bg-[var(--brand)]" style={{ width: `${r ? Math.max(6, (r.promedio / max) * 100) : 0}%` }} /></span>
              <span className="text-xs text-sub">{r ? `${r.promedio} pts · ${r.videos} videos` : "sin datos"}</span>
            </li>
          );
        })}
      </ul>
      {f?.aviso && <p className="mt-3 text-xs text-sub">{f.aviso}</p>}
    </section>
  );
}
