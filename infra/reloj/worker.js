/**
 * Reloj confiable de la fábrica (Cloudflare Workers, gratis).
 * GitHub a veces se salta o atrasa horas los horarios programados; este Worker los dispara a la hora exacta.
 * - Cada hora al minuto 7: publica lo aprobado (publish.yml).
 * - 03:37, 05:13, 10:23 y 16:23 de Ecuador: produce el siguiente video (produce.yml). Si ya hay uno listo, termina en 1-2 minutos.
 * Necesita el secreto GITHUB_TOKEN: un token "fine-grained" de GitHub solo para el repo contenido-deriv con permiso Actions: Read and write.
 */
const REPO = "p1nky420/contenido-deriv";

async function dispatch(env, workflow) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json", "User-Agent": "fabrica-reloj", "X-GitHub-Api-Version": "2022-11-28" },
    body: JSON.stringify({ ref: "main" }),
  });
  if (!r.ok) throw new Error(`${workflow}: GitHub ${r.status} ${await r.text()}`);
}

export default {
  async scheduled(event, env) {
    // Los horarios de los cron de Cloudflare van en UTC (Ecuador = UTC-5)
    if (event.cron === "7 * * * *") await dispatch(env, "publish.yml");
    else await dispatch(env, "produce.yml");
  },
};
