# Reloj de la fábrica en Cloudflare (gratis)

1. GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token. Repository access: solo `contenido-deriv`. Permissions → Actions: Read and write. Copia el token.
2. Cloudflare → Workers & Pages → Create → Worker → nombre `fabrica-reloj` → Deploy. Luego Edit code, pega `worker.js` y Deploy.
3. En el Worker: Settings → Variables and Secrets → Add → tipo Secret, nombre `GITHUB_TOKEN`, valor el token.
4. Settings → Triggers → Cron Triggers → agrega estos 5:
   - `7 * * * *` (publicar cada hora)
   - `37 8 * * *`, `13 10 * * *`, `23 15 * * *`, `23 21 * * *` (producir)
