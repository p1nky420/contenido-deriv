import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { env, TMP } from "./env.js";
import { tts } from "./llm.js";
import type { Brand, Scene } from "./types.js";

const FPS = 30;
const PAD = 0.35; // silencio al final de cada escena (s)

function seconds(wav: string) {
  return Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav]).toString().trim());
}

/** Genera la voz de cada escena y devuelve las escenas con sus duraciones en frames. */
export async function voiceOver(brand: Brand, scenes: Scene[], workDir: string, onScene?: (i: number) => Promise<void>) {
  mkdirSync(workDir, { recursive: true });
  const parts: string[] = [];
  const timed: Scene[] = [];
  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    const raw = resolve(workDir, `s${i}.wav`);
    if (env.mockLlm || brand.voice.tts.engine === "silent") {
      const est = Math.max(2, sc.voice.split(/\s+/).length * 0.38); // ~2.6 palabras/s
      execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", est.toFixed(2), raw]);
    } else {
      await tts(sc.voice, brand.voice.tts.style, brand.voice.tts.voice, raw);
    }
    const sec = seconds(raw);
    const frames = Math.round((sec + PAD) * FPS);
    const padded = resolve(workDir, `p${i}.wav`);
    execFileSync("ffmpeg", ["-y", "-v", "error", "-i", raw, "-af", `apad=whole_dur=${frames / FPS}`, "-ar", "44100", "-ac", "1", padded]);
    parts.push(padded);
    timed.push({ ...sc, speechFrames: Math.round(sec * FPS), frames });
    await onScene?.(i);
  }
  const list = resolve(workDir, "list.txt");
  writeFileSync(list, parts.map((p) => `file '${p}'`).join("\n"));
  const voice = resolve(workDir, "voice.wav");
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list, "-af", "loudnorm=I=-14:TP=-1.5", "-ar", "44100", voice]);
  return { scenes: timed, voice };
}

/** Renderiza el Short con Remotion. Devuelve la ruta del mp4. */
export async function renderShort(brand: Brand, videoId: string, scenes: Scene[], onProgress?: (p: number) => Promise<void>) {
  const workDir = resolve(TMP, "render", videoId);
  const publicDir = resolve(workDir, "public");
  rmSync(workDir, { recursive: true, force: true });
  mkdirSync(publicDir, { recursive: true });

  const { scenes: timed, voice } = await voiceOver(brand, scenes, resolve(workDir, "audio"), async (i) => {
    await onProgress?.(5 + (35 * (i + 1)) / scenes.length);
  });
  execFileSync("cp", [voice, resolve(publicDir, "voice.wav")]);

  const serveUrl = await bundle({
    entryPoint: resolve(import.meta.dirname, "../remotion/index.ts"),
    publicDir,
    outDir: resolve(workDir, "bundle"),
  });
  const inputProps = { scenes: timed, audio: "voice.wav", brand: brand.visual };
  const browserExecutable = process.env.REMOTION_CHROME || null;
  const composition = await selectComposition({ serveUrl, id: "Short", inputProps, browserExecutable });
  const out = resolve(workDir, `${videoId}.mp4`);
  let last = 0;
  await renderMedia({
    composition, serveUrl, codec: "h264", crf: 20, outputLocation: out, inputProps, browserExecutable,
    onProgress: ({ progress }) => {
      const p = 40 + progress * 58;
      if (p - last >= 10) { last = p; void onProgress?.(p); }
    },
  });
  return { file: out, seconds: timed.reduce((a, s) => a + (s.frames as number), 0) / FPS };
}
