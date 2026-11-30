import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { env } from "./env.js";

const API = "https://generativelanguage.googleapis.com/v1beta/models";

type Part = { text?: string; inlineData?: { mimeType: string; data: string } };

async function call(model: string, body: unknown): Promise<any> {
  if (!env.geminiKey) throw new Error("Falta GEMINI_API_KEY (o usa MOCK_LLM=1)");
  // Reintentos con espera: el plan gratis limita pedidos por minuto
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.geminiKey },
      body: JSON.stringify(body),
    });
    if (res.ok) return res.json();
    const text = await res.text();
    if ((res.status === 429 || res.status >= 500) && attempt < 5) {
      const wait = Math.min(60, 10 * 2 ** attempt);
      console.warn(`  Gemini ${res.status}, reintento en ${wait}s`);
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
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
  const parts: Part[] = [{ text: opts.prompt }, ...(opts.images ?? []).map((i) => ({ inlineData: i }))];
  const body: any = {
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: [{ role: "user", parts }],
    generationConfig: { temperature: opts.temperature ?? 0.8 },
  };
  if (opts.search) body.tools = [{ google_search: {} }];
  else body.generationConfig.responseMimeType = "application/json";

  for (let tries = 0; ; tries++) {
    const out = await call(env.geminiModel, body);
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
  const out = await call(env.geminiTtsModel, {
    contents: [{ parts: [{ text: style + text }] }],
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
