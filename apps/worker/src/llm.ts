import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { env } from "./env.js";

const API = "https://generativelanguage.googleapis.com/v1beta/models";

/**
 * Elige el modelo: usa el configurado y, si Google lo retiró (404), busca el más nuevo disponible
 * para esta key. Así la fábrica no se rompe cuando Google cambia de versión.
 */
const resolved: Record<string, string> = {};
const candidates: Record<string, string[]> = {};
const exhausted = new Set<string>();

async function listModels(kind: "text" | "tts"): Promise<string[]> {
  if (candidates[kind]) return candidates[kind];
  const res = await fetch(`${API}?pageSize=200`, { headers: { "x-goog-api-key": env.geminiKey } });
  if (!res.ok) throw new Error(`No pude listar modelos de Gemini (${res.status}): ${(await res.text()).slice(0, 300)}`);
  const models: { name: string; supportedGenerationMethods?: string[] }[] = (await res.json()).models ?? [];
  const ver = (n: string) => Number((n.match(/gemini-(\d+(?:\.\d+)?)/) ?? [])[1] ?? 0);
  candidates[kind] = models
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter((n) => n.startsWith("gemini") && !/live|image|banana|embedding|exp|thinking|omni|decision|genie|transcribe|computer-use|robotics|customtools|audio|vision-only/.test(n))
    .filter((n) => (kind === "tts" ? n.includes("tts") : !n.includes("tts") && !n.includes("audio")))
    // el preferido primero (si la marca lo fija), luego los más nuevos; "lite" al final como respaldo
    .sort((a, b) => Number(a.includes("lite")) - Number(b.includes("lite")) || ver(b) - ver(a) || a.length - b.length);
  console.log(`  Modelos ${kind} disponibles: ${candidates[kind].join(", ") || "(ninguno)"}`);
  return candidates[kind];
}

/** Siguiente modelo disponible que no haya agotado su cuota hoy. */
async function pickModel(kind: "text" | "tts"): Promise<string> {
  const next = (await listModels(kind)).find((m) => !exhausted.has(m));
  if (!next) {
    throw new Error(kind === "tts"
      ? "Se acabó la cuota gratis de voz (TTS) de Gemini por hoy. Activa la facturación en aistudio.google.com o espera a mañana."
      : "Se acabó la cuota gratis de Gemini por hoy. Activa la facturación en aistudio.google.com o espera a mañana.");
  }
  resolved[kind] = next;
  console.log(`  Gemini: usando ${next} para ${kind === "tts" ? "voz" : "texto"}`);
  return next;
}

type Part = { text?: string; inlineData?: { mimeType: string; data: string }; fileData?: { fileUri: string; mimeType?: string } };

const lastCall: Record<string, number> = {};
const GAP = { text: Number(process.env.GEMINI_GAP_MS ?? 13000), tts: Number(process.env.GEMINI_TTS_GAP_MS ?? 21000) };

async function call(kind: "text" | "tts", body: unknown): Promise<any> {
  const since = Date.now() - (lastCall[kind] ?? 0);
  if (since < GAP[kind]) await new Promise((r) => setTimeout(r, GAP[kind] - since));
  lastCall[kind] = Date.now();
  if (!env.geminiKey) throw new Error("Falta GEMINI_API_KEY (o usa MOCK_LLM=1)");
  let model = resolved[kind] ?? (kind === "tts" ? env.geminiTtsModel : env.geminiModel);
  // Reintentos con espera: el plan gratis limita pedidos por minuto
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${API}/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": env.geminiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(150_000), // si Google no responde en 2.5 min, se corta y se reintenta
      });
    } catch (e) {
      // Falla de red o Google que no responde: se trata igual que un servidor saturado
      if (attempt < 2) {
        const wait = 20 * (attempt + 1);
        console.warn(`  Sin respuesta de Gemini (${(e as Error).message}), reintento en ${wait}s`);
        await new Promise((r) => setTimeout(r, wait * 1000));
        continue;
      }
      exhausted.add(model);
      try { model = await pickModel(kind); attempt = -1; continue; }
      catch { throw new Error(`Gemini no responde (red o saturación). Se reintenta en la próxima corrida.`); }
    }
    if (res.ok) return res.json();
    const text = await res.text();
    if (res.status === 400 && /JSON mode is not enabled|response_mime_type|responseMimeType/i.test(text) && (body as any).generationConfig?.responseMimeType) {
      // Este modelo no tiene modo JSON: se pide el JSON en el texto (extractJson lo encuentra igual)
      delete (body as any).generationConfig.responseMimeType;
      console.warn(`  ${model} no tiene modo JSON: lo pido en el texto`);
      continue;
    }
    if (res.status === 400 && /Developer instruction is not enabled|system_instruction|systemInstruction/i.test(text) && (body as any).systemInstruction) {
      // Este modelo no acepta instrucciones de sistema: van al inicio del mensaje
      const b = body as any;
      const sys = b.systemInstruction.parts.map((p: Part) => p.text).join("\n");
      delete b.systemInstruction;
      b.contents[0].parts[0].text = `INSTRUCCIONES DE TU ROL:\n${sys}\n\nTAREA:\n${b.contents[0].parts[0].text}`;
      console.warn(`  ${model} no acepta instrucciones de sistema: las paso en el mensaje`);
      continue;
    }
    if (res.status === 404) {
      // Modelo retirado o inexistente para esta key: pasa al siguiente disponible
      exhausted.add(model);
      model = await pickModel(kind);
      continue;
    }
    if (res.status === 429 && (body as any).tools) {
      // Con búsqueda en Google el límite puede ser de la búsqueda, no del modelo: no descartamos el modelo
      throw new Error(`SEARCH_LIMIT ${text.slice(0, 200)}`);
    }
    if (res.status === 429) {
      // Google dice cuánto esperar. Poco (límite por minuto): espera. Mucho (límite diario): cambia de modelo.
      const delay = Number((text.match(/"retryDelay":\s*"(\d+(?:\.\d+)?)s"/) ?? [])[1] ?? 0);
      const zero = /limit:\s*0\b/.test(text);
      const daily = zero || /per ?day|PerDay/i.test(text) || delay > 90 || attempt >= 3;
      if (!daily) {
        const wait = Math.max(delay, 15);
        console.warn(`  Gemini 429 (${model}), espero ${wait}s`);
        await new Promise((r) => setTimeout(r, wait * 1000));
        continue;
      }
      console.warn(zero ? `  ${model} no tiene cuota gratis, pruebo otro modelo` : `  Cuota del día agotada en ${model}, pruebo otro modelo`);
      exhausted.add(model);
      model = await pickModel(kind);
      attempt = -1;
      continue;
    }
    if (res.status >= 500) {
      // Google saturado (503) o falla temporal: 2 reintentos con espera y luego otro modelo
      if (attempt < 2) {
        const wait = 15 * (attempt + 1);
        console.warn(`  Gemini ${res.status} (${model}), reintento en ${wait}s`);
        await new Promise((r) => setTimeout(r, wait * 1000));
        continue;
      }
      console.warn(`  ${model} sigue saturado, pruebo otro modelo`);
      exhausted.add(model);
      try {
        model = await pickModel(kind);
        attempt = -1;
        continue;
      } catch {
        throw new Error(`Gemini saturado (${res.status}) en todos los modelos disponibles. Se reintenta en la próxima corrida.`);
      }
    }
    throw new Error(`Gemini ${res.status}: ${text.slice(0, 500)}`);
  }
}

function extractJson(text: string): any {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const start = raw.search(/[\[{]/);
  const end = Math.max(raw.lastIndexOf("}"), raw.lastIndexOf("]"));
  return JSON.parse(raw.slice(start, end + 1));
}

let groqSearchOff = false;
/** Si Groq dice "espera 10+ minutos" (cuota agotada), no se le vuelve a preguntar hasta entonces: se usa Gemini directo. */
let groqDownUntil = 0;

/** Groq (gratis, API compatible con OpenAI): texto y búsqueda web con groq/compound. */
async function groqJSON(system: string, prompt: string, search: boolean, temperature: number): Promise<string> {
  // Si el modelo de búsqueda ya no existe (groq/compound dio 404), se usa el de texto en Groq en vez de gastar cuota de Gemini
  const model = search && !groqSearchOff ? env.groqSearchModel : env.groqModel;
  if (Date.now() < groqDownUntil) throw new Error("Groq sin cuota por ahora");
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.groqKey}` },
        body: JSON.stringify({
          model, temperature,
          messages: [
            { role: "system", content: system + "\n\nResponde SOLO con JSON válido, sin texto adicional." },
            { role: "user", content: prompt },
          ],
        }),
        signal: AbortSignal.timeout(120_000),
      });
    } catch (e) {
      if (attempt < 2) { await new Promise((r) => setTimeout(r, 15_000)); continue; }
      throw new Error(`Groq sin respuesta: ${(e as Error).message}`);
    }
    if (res.ok) {
      const out = await res.json();
      return out.choices?.[0]?.message?.content ?? "";
    }
    const text = await res.text();
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      const wait = Number(res.headers.get("retry-after")) || 15 * (attempt + 1);
      if (wait > 60) {
        groqDownUntil = Date.now() + wait * 1000;
        console.warn(`  Groq sin cuota (${model}) por ${Math.round(wait / 60)} min: uso Gemini mientras tanto`);
        throw new Error(`Groq ${res.status}: cuota agotada`);
      }
      console.warn(`  Groq ${res.status} (${model}), reintento en ${wait}s`);
      await new Promise((r) => setTimeout(r, Math.min(wait, 90) * 1000));
      continue;
    }
    if ((res.status === 404 || res.status === 403) && model === env.groqSearchModel && model !== env.groqModel) {
      groqSearchOff = true;
      console.warn(`  Groq: el modelo de búsqueda ${model} no está disponible (${res.status}); sigo con ${env.groqModel} sin búsqueda`);
      return groqJSON(system, prompt, false, temperature);
    }
    throw new Error(`Groq ${res.status}: ${text.slice(0, 300)}`);
  }
}

/**
 * Pide JSON a Gemini. Con `search: true` usa Google Search (grounding) y devuelve las fuentes.
 * Con MOCK_LLM=1 devuelve `mock` sin llamar a nada.
 */
export async function askJSON<T>(opts: {
  system: string;
  prompt: string;
  search?: boolean;
  images?: { mimeType: string; data: string }[];
  mock: T;
  temperature?: number;
}): Promise<{ data: T; sources: { title: string; url: string }[] }> {
  if (env.mockLlm) return { data: structuredClone(opts.mock), sources: [] };

  // Texto sin imágenes: Groq si hay key (más cuota gratis). Si Groq falla, se sigue con Gemini.
  if (env.groqKey && !opts.images?.length) {
    try {
      for (let tries = 0; tries < 2; tries++) {
        const text = await groqJSON(opts.system, opts.prompt, Boolean(opts.search), opts.temperature ?? 0.8);
        try { return { data: extractJson(text) as T, sources: [] }; } catch { /* reintenta una vez */ }
      }
      throw new Error("Groq no devolvió JSON válido");
    } catch (e) {
      if (opts.search && /Groq 40[34]/.test((e as Error).message)) groqSearchOff = true; // el modelo de búsqueda no está disponible: no insistir
      console.warn(`  Groq falló (${(e as Error).message.slice(0, 120)}), uso Gemini`);
    }
  }
  const parts: Part[] = [{ text: opts.prompt }, ...(opts.images ?? []).map((i) => ({ inlineData: i }))];
  const body: any = {
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: [{ role: "user", parts }],
    generationConfig: { temperature: opts.temperature ?? 0.8 },
  };
  if (opts.search) body.tools = [{ google_search: {} }];
  else body.generationConfig.responseMimeType = "application/json";

  for (let tries = 0; ; tries++) {
    let out: any;
    try {
      out = await call("text", body);
    } catch (e) {
      // Si el plan no permite la búsqueda en Google, se sigue sin ella (y sin inventar datos)
      if (body.tools && /SEARCH_LIMIT|\b40[03]\b|google_search|grounding|tool/i.test((e as Error).message)) {
        console.warn("  Búsqueda en Google no disponible en este plan: sigo sin búsqueda");
        delete body.tools;
        body.generationConfig.responseMimeType = "application/json";
        body.contents[0].parts[0].text += "\n\nNo tienes acceso a internet ahora: usa solo conocimiento general estable y verificable. No incluyas cifras, fechas ni noticias recientes.";
        continue;
      }
      throw e;
    }
    const cand = out.candidates?.[0];
    const text = (cand?.content?.parts ?? []).map((p: Part) => p.text ?? "").join("");
    const sources = (cand?.groundingMetadata?.groundingChunks ?? [])
      .map((c: any) => ({ title: c.web?.title ?? "", url: c.web?.uri ?? "" }))
      .filter((s: { url: string }) => s.url);
    try {
      return { data: extractJson(text) as T, sources };
    } catch (e) {
      if (tries >= 2) throw new Error(`Respuesta no es JSON válido: ${text.slice(0, 300)}`);
    }
  }
}

/** Texto a voz con Gemini TTS → WAV 44.1 kHz mono. */
export async function tts(text: string, style: string, voice: string, outWav: string) {
  const out = await call("tts", {
    // Formato "Instrucción: texto". La instrucción va en una sola línea corta para que no se lea en voz alta.
    // Solo el guion. Cualquier instrucción de estilo se lee en voz alta en los modelos de voz gratis,
    // así que el estilo se controla eligiendo la voz (brands/*.json > voice.tts.voice), no con texto.
    contents: [{ role: "user", parts: [{ text }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  });
  const b64 = out.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!b64) throw new Error("Gemini TTS no devolvió audio");
  const raw = outWav + ".pcm";
  writeFileSync(raw, Buffer.from(b64, "base64"));
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", raw, "-ar", "44100", "-ac", "1", outWav]);
}


/**
 * Gemini MIRA un video (link público de YouTube o el archivo) y responde en JSON.
 * Lo usa el Explorador para desarmar los videos que mejor funcionan en el nicho.
 */
export async function watchVideoJSON<T>(video: { youtubeUrl?: string; bytes?: Buffer; mimeType?: string }, prompt: string, mock: T): Promise<T> {
  if (env.mockLlm) return structuredClone(mock);
  const media: Part = video.youtubeUrl
    ? { fileData: { fileUri: video.youtubeUrl } }
    : { inlineData: { mimeType: video.mimeType ?? "video/mp4", data: video.bytes!.toString("base64") } };
  const body: any = {
    contents: [{ role: "user", parts: [media, { text: prompt }] }],
    // Resolución baja: el análisis de estructura no necesita detalle fino y gasta ~4 veces menos
    generationConfig: { temperature: 0.3, responseMimeType: "application/json", mediaResolution: "MEDIA_RESOLUTION_LOW" },
  };
  const json = await call("text", body);
  const text = (json.candidates?.[0]?.content?.parts ?? []).map((p: Part) => p.text ?? "").join("");
  return extractJson(text) as T;
}
