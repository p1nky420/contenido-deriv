import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync, statSync, renameSync } from "node:fs";
import { resolve } from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { env, TMP } from "./env.js";
import { tts } from "./llm.js";
import { generateImage } from "./images.js";
import type { Brand, Scene } from "./types.js";

const FPS = 30;

function seconds(wav: string) {
  return Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav]).toString().trim());
}

/** Silencios del audio (punto medio de cada pausa, en segundos). */
function silences(wav: string): number[] {
  let log = "";
  try {
    log = execFileSync("ffmpeg", ["-v", "info", "-i", wav, "-af", "silencedetect=noise=-32dB:d=0.12", "-f", "null", "-"], { stdio: ["ignore", "pipe", "pipe"] }).toString();
  } catch (e: any) { log = String(e.stderr ?? ""); }
  const out: number[] = [];
  let start: number | null = null;
  for (const line of log.split("\n")) {
    const a = line.match(/silence_start: ([\d.]+)/);
    const b = line.match(/silence_end: ([\d.]+)/);
    if (a) start = Number(a[1]);
    if (b && start !== null) { out.push((start + Number(b[1])) / 2); start = null; }
  }
  return out;
}

/**
 * Genera la voz de TODO el guion en una sola llamada (ahorra cuota) y la corta en escenas
 * usando las pausas reales entre frases. Devuelve las escenas con sus duraciones en frames.
 */
/** Voz de cada personaje en las historias con diálogo (Edge, gratis). El mentor usa la voz de la marca. */
function speakerVoice(brand: Brand, speaker: string) {
  if (/mam|madre|novia|amiga|hermana/i.test(speaker)) return "es-MX-DaliaNeural";
  if (/mentor|pap|maestr|coach|narrador/i.test(speaker)) return brand.voice.tts.voice;
  return "es-EC-LuisNeural"; // novato, hijo, amigo
}

function edgeSay(voice: string, rate: string, text: string, out: string) {
  const mp3 = out + ".mp3";
  for (let i = 0; ; i++) {
    try {
      execFileSync("edge-tts", ["--voice", voice, `--rate=${rate}`, "--text", text, "--write-media", mp3], { stdio: "pipe", timeout: 120_000 });
      break;
    } catch (e: any) {
      if (i >= 2) throw new Error(`Edge TTS falló: ${String(e.stderr ?? e.message).slice(0, 200)}`);
      execFileSync("sleep", ["8"]);
    }
  }
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", mp3, "-ar", "44100", "-ac", "1", out]);
}

/** Historia con diálogo: cada escena con la voz de su personaje; duraciones exactas por escena. */
function dialogueOver(brand: Brand, scenes: Scene[], workDir: string) {
  const gap = 0.25;
  const parts: string[] = [];
  const timed: Scene[] = scenes.map((sc, i) => {
    const wav = resolve(workDir, `s${i}.wav`);
    edgeSay(speakerVoice(brand, String(sc.speaker ?? "mentor")), brand.voice.tts.rate ?? "+0%", sc.voice.trim(), wav);
    const padded = resolve(workDir, `p${i}.wav`);
    execFileSync("ffmpeg", ["-y", "-v", "error", "-i", wav, "-af", `apad=pad_dur=${gap}`, "-ar", "44100", "-ac", "1", padded]);
    parts.push(padded);
    const sec = seconds(padded);
    const frames = Math.round(sec * FPS) + (i === scenes.length - 1 ? Math.round(0.6 * FPS) : 0);
    return { ...sc, speechFrames: Math.round((sec - gap) * FPS), frames };
  });
  const list = resolve(workDir, "list.txt");
  writeFileSync(list, parts.map((p) => `file '${p}'`).join("\n"));
  const full = resolve(workDir, "full.wav");
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", full]);
  const voice = resolve(workDir, "voice.wav");
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", full, "-af", "apad=pad_dur=0.6,loudnorm=I=-14:TP=-1.5", "-ar", "44100", "-ac", "1", voice]);
  return { scenes: timed, voice };
}

export async function voiceOver(brand: Brand, scenes: Scene[], workDir: string, onScene?: (i: number) => Promise<void>) {
  mkdirSync(workDir, { recursive: true });
  if (brand.voice.tts.engine === "edge" && !env.mockLlm && scenes.some((sc) => sc.speaker)) {
    const r = dialogueOver(brand, scenes, workDir);
    await onScene?.(scenes.length - 1);
    return r;
  }
  const full = resolve(workDir, "full.wav");
  // En modo simulado la voz es silencio, salvo con Edge (gratis y sin cuota): así se prueba la voz real
  if (brand.voice.tts.engine === "silent" || (env.mockLlm && brand.voice.tts.engine !== "edge")) {
    const est = scenes.reduce((a, sc) => a + Math.max(2, sc.voice.split(/\s+/).length * 0.38) + 0.4, 0);
    execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", est.toFixed(2), full]);
  } else if (brand.voice.tts.engine === "edge") {
    // Voz gratis de Microsoft (edge-tts). Solo lee el guion, sin instrucciones.
    const mp3 = full + ".mp3";
    const script = scenes.map((sc) => sc.voice.trim()).join("\n\n");
    for (let i = 0; ; i++) {
      try {
        execFileSync("edge-tts", ["--voice", brand.voice.tts.voice, `--rate=${brand.voice.tts.rate ?? "+0%"}`, "--text", script, "--write-media", mp3], { stdio: "pipe", timeout: 120_000 });
        break;
      } catch (e: any) {
        if (i >= 2) throw new Error(`Edge TTS falló: ${String(e.stderr ?? e.message).slice(0, 200)}`);
        await new Promise((r) => setTimeout(r, 10_000));
      }
    }
    execFileSync("ffmpeg", ["-y", "-v", "error", "-i", mp3, "-ar", "44100", "-ac", "1", full]);
  } else {
    // Párrafos separados para que la voz haga una pausa clara entre escenas
    const script = scenes.map((sc) => sc.voice.trim()).join("\n\n");
    await tts(script, brand.voice.tts.style, brand.voice.tts.voice, full);
    // Control: si el audio dura mucho más de lo que se tarda en decir el guion, la voz leyó la instrucción
    // de estilo. En ese caso se repite sin instrucción.
    const words = script.split(/\s+/).length;
    const expected = words / 2.4; // ~2.4 palabras por segundo
    if (brand.voice.tts.style && seconds(full) > expected * 1.3 + 3) {
      console.warn(`  La voz duró ${seconds(full).toFixed(0)} s para ${words} palabras (esperado ~${expected.toFixed(0)} s): repito sin instrucción de estilo`);
      await tts(script, "", brand.voice.tts.voice, full);
    }
  }
  await onScene?.(scenes.length - 1);
  const total = seconds(full);

  // Dónde "debería" terminar cada escena según su largo, ajustado a la pausa real más cercana
  const weights = scenes.map((sc) => sc.voice.length + 8);
  const sum = weights.reduce((a, b) => a + b, 0);
  const pauses = silences(full);
  const cuts: number[] = [];
  let acc = 0;
  for (let i = 0; i < scenes.length - 1; i++) {
    acc += weights[i];
    const expected = (acc / sum) * total;
    const prev = cuts[i - 1] ?? 0;
    const near = pauses.filter((p) => p > prev + 0.6 && Math.abs(p - expected) < 3.5)
      .sort((a, b) => Math.abs(a - expected) - Math.abs(b - expected))[0];
    cuts.push(near ?? expected);
  }
  const bounds = [0, ...cuts, total];

  // El audio queda continuo (sin cortes ni silencios insertados): solo cambian los visuales en cada corte.
  const timed: Scene[] = scenes.map((sc, i) => {
    const sec = Math.max(0.5, bounds[i + 1] - bounds[i]);
    const frames = Math.round(sec * FPS) + (i === scenes.length - 1 ? Math.round(0.6 * FPS) : 0);
    return { ...sc, speechFrames: Math.round(sec * FPS), frames };
  });
  const voice = resolve(workDir, "voice.wav");
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", full, "-af", "apad=pad_dur=0.6,loudnorm=I=-14:TP=-1.5", "-ar", "44100", "-ac", "1", voice]);
  return { scenes: timed, voice };
}

/** Renderiza el Short con Remotion. Devuelve la ruta del mp4. */
export async function renderShort(brand: Brand, videoId: string, scenes: Scene[], onProgress?: (p: number) => Promise<void>, layout = "clasico") {
  const workDir = resolve(TMP, "render", videoId);
  const publicDir = resolve(workDir, "public");
  rmSync(workDir, { recursive: true, force: true });
  mkdirSync(publicDir, { recursive: true });

  // Escenas "photo": una imagen gratis por escena (persona real + escena cinematográfica, con movimiento lento).
  // Si ningún proveedor gratis responde, la escena pasa a ser de texto para que el video igual salga.
  const seed0 = [...videoId].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 11) % 100000;
  const withImages: Scene[] = [];
  for (const [i, sc] of scenes.entries()) {
    if (sc.type !== "photo") { withImages.push(sc); continue; }
    // Estilo editorial: sin fotos, todo es animación (gráfico que se dibuja)
    if ((brand.visual as { style?: string })?.style === "editorial") { withImages.push({ ...sc, type: "chart" }); continue; }
    const name = `img${i}.jpg`;
    const got = await generateImage(String(sc.prompt ?? sc.title ?? "a young latino trader looking at a candlestick chart on his phone at night"), resolve(publicDir, name), seed0 + i);
    if (got) { console.log(`  Imagen ${i + 1} lista (${got})`); withImages.push({ ...sc, image: name }); }
    // Sin imagen: mejor un gráfico de velas en movimiento que texto sobre fondo vacío
    else withImages.push({ ...sc, type: "candles", label: sc.label ?? "V75", showStop: false });
  }
  scenes = withImages;

  const { scenes: timed, voice } = await voiceOver(brand, scenes, resolve(workDir, "audio"), async (i) => {
    await onProgress?.(5 + (35 * (i + 1)) / scenes.length);
  });
  execFileSync("cp", [voice, resolve(publicDir, "voice.wav")]);

  const serveUrl = await bundle({
    entryPoint: resolve(import.meta.dirname, "../remotion/index.ts"),
    publicDir,
    outDir: resolve(workDir, "bundle"),
  });
  const inputProps = { scenes: timed, audio: "voice.wav", brand: { ...brand.visual, ...paletteFor(brand, videoId), layout: scenes.some((sc) => sc.speaker) ? "dialogo" : layout } };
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
  // Supabase gratis acepta archivos de hasta 50 MB: si el video pasa de 45 MB (los tutoriales largos), se recomprime a ese tamaño
  const totalSec = timed.reduce((a, s) => a + (s.frames as number), 0) / FPS;
  const LIMIT = 45 * 1024 * 1024;
  if (statSync(out).size > LIMIT && totalSec > 0) {
    const kbps = Math.max(400, Math.floor((LIMIT * 8 * 0.92) / totalSec / 1000) - 96);
    const small = resolve(workDir, `${videoId}.small.mp4`);
    console.log(`  Video de ${(statSync(out).size / 1048576).toFixed(0)} MB: lo recomprimo a ~${kbps} kbps para que quepa`);
    execFileSync("ffmpeg", ["-y", "-v", "error", "-i", out, "-c:v", "libx264", "-preset", "medium", "-b:v", `${kbps}k`, "-maxrate", `${Math.floor(kbps * 1.3)}k`, "-bufsize", `${kbps * 2}k`, "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", small]);
    renameSync(small, out);
  }
  // Portada aparte (imagen): el video ya no pierde el primer segundo y medio con texto quieto
  let cover: string | null = null;
  try {
    const cc = await selectComposition({ serveUrl, id: "Cover", inputProps, browserExecutable });
    cover = resolve(workDir, `${videoId}.jpg`);
    await renderStill({ composition: cc, serveUrl, output: cover, inputProps, browserExecutable, imageFormat: "jpeg", jpegQuality: 90 });
  } catch (e) { console.warn("  Portada no generada:", (e as Error).message.slice(0, 120)); cover = null; }
  return { file: out, cover, seconds: timed.reduce((a, s) => a + (s.frames as number), 0) / FPS };
}


/** Cada video con su color (fondo + acento), rotando, para que el perfil no se vea como el mismo video repetido. */
function paletteFor(brand: Brand, videoId: string) {
  if (["studio", "editorial"].includes(String((brand.visual as { style?: string })?.style))) return {};
  // Solo cambian fondo y acento de portada: verde/rojo siguen significando sube/baja en los gráficos
  const P = [
    { bg: "#05070A", card: "#0C1210", grid: "rgba(0,230,118,0.06)", border: "rgba(0,230,118,0.25)", poster: "#00E676" },
    { bg: "#0A0F24", card: "#16204A", grid: "rgba(255,210,63,0.07)", border: "rgba(255,210,63,0.3)", poster: "#FFD23F" },
    { bg: "#140608", card: "#2E0E14", grid: "rgba(255,59,78,0.08)", border: "rgba(255,59,78,0.3)", poster: "#FF3B4E" },
    { bg: "#06141A", card: "#0C2A35", grid: "rgba(46,230,214,0.07)", border: "rgba(46,230,214,0.3)", poster: "#2EE6D6" },
    { bg: "#120A1E", card: "#26163F", grid: "rgba(185,140,255,0.08)", border: "rgba(185,140,255,0.3)", poster: "#B98CFF" },
  ];
  const h = [...videoId].reduce((a, c) => (a * 33 + c.charCodeAt(0)) >>> 0, 5381);
  return P[h % P.length];
}
