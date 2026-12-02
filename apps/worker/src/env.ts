import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

// Carga .env de la raíz del repo si existe (en GitHub Actions vienen como secrets)
const envFile = resolve(import.meta.dirname, "../../../.env");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

export const env = {
  supabaseUrl: process.env.SUPABASE_URL ?? "",
  supabaseKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  geminiKey: process.env.GEMINI_API_KEY ?? "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.8-flash",
  geminiTtsModel: process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts",
  groqKey: process.env.GROQ_API_KEY ?? "",
  groqModel: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
  groqSearchModel: process.env.GROQ_SEARCH_MODEL || "groq/compound",
  mockLlm: process.env.MOCK_LLM === "1",
  dryRun: process.env.DRY_RUN === "1",
  ytClientId: process.env.YOUTUBE_CLIENT_ID ?? "",
  ytClientSecret: process.env.YOUTUBE_CLIENT_SECRET ?? "",
  ytRefreshToken: process.env.YOUTUBE_REFRESH_TOKEN ?? "",
  igUserId: process.env.INSTAGRAM_USER_ID ?? "",
  igToken: process.env.INSTAGRAM_ACCESS_TOKEN ?? "",
  graphVersion: process.env.GRAPH_API_VERSION || "v23.0",
};

export const ROOT = resolve(import.meta.dirname, "../../..");
export const TMP = resolve(ROOT, ".tmp");
