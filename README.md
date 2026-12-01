# Fábrica de Contenido IA

9 agentes de IA que investigan, escriben, editan, revisan y publican **3 Shorts al día**, con un dashboard "oficina" donde los ves trabajar y apruebas cada video con un clic.

```
Director → Investigador → Guionista → Copywriter → Editor → Control de calidad → Cumplimiento → [TÚ apruebas] → Publicador
   ▲                                                                                                             │
   └──────────────────────────────────────────── Analista (métricas) ◄────────────────────────────────────────────┘
```

| Pieza | Dónde | Qué hace |
|---|---|---|
| `apps/web` | Vercel | Dashboard en Next.js 15: oficina, tablero, bandeja de aprobación, feed en vivo |
| `apps/worker` | GitHub Actions | Los 9 agentes (Gemini) + voz + render con Remotion + publicación |
| `supabase/` | Supabase | Base de datos (agentes, videos, logs) y almacenamiento de los videos |
| `brands/*.json` | repo | Una marca por archivo: tono, horarios, reglas, colores, CTA. **Agregar un cliente = agregar un JSON.** |

Cada agente vive en `apps/worker/src/agents/`. Las escenas de video están en `apps/worker/remotion/`.

---

## Puesta en marcha (una vez, ~30 min)

### 1. Supabase (gratis)
1. Crea un proyecto en [supabase.com](https://supabase.com).
2. SQL Editor → pega `supabase/migrations/0001_init.sql` → **Run**.
3. Settings → API: copia `Project URL` y la clave `service_role` (secreta).

### 2. Gemini (gratis)
Saca tu API key en [aistudio.google.com/apikey](https://aistudio.google.com/apikey).

### 3. Variables locales
```bash
cp .env.example .env      # rellena SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY
npm install
npm run seed -w apps/worker      # carga la marca MatFx y sus 9 agentes
```
En `brands/matfx.json` cambia `cta.link` por **tu link de afiliado de Deriv**.

### 4. Dashboard en Vercel
1. Importa el repo en Vercel → **Root Directory: `apps/web`**.
2. Variables: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DASHBOARD_USER`, `DASHBOARD_PASSWORD`.
3. Deploy. El dashboard pide usuario y clave.

> El plan Hobby de Vercel es para uso no comercial. Si lo usas con clientes, pasa a Pro.

### 5. GitHub Actions (los agentes en la nube)
Repo → Settings → Secrets and variables → Actions → agrega:
`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY` (+ los de YouTube del paso 6).

Horarios (en `.github/workflows/`):
- **produce.yml**: 03:30 Ecuador (después del reinicio de la cuota gratis de Gemini) rescata los fallidos de hoy y produce los 3 videos de **mañana**. A las 10:00 y 16:00 rehace lo que devolviste y reintenta lo fallido.
- **publish.yml**: justo después de las 07:00, 13:00 y 20:00 publica lo aprobado.
- **analyze.yml**: 00:00 mide resultados y deja aprendizajes al Director.

Para arrancar hoy: Actions → *Producir videos* → **Run workflow** con la fecha de hoy.

### 6. YouTube (publicación automática)
1. [Google Cloud Console](https://console.cloud.google.com) → nuevo proyecto → habilita **YouTube Data API v3**.
2. Pantalla de consentimiento OAuth (externa) → agrega tu correo como usuario de prueba.
3. Credenciales → ID de cliente OAuth tipo **Aplicación web**, con redirect `https://developers.google.com/oauthplayground`.
4. En [OAuth Playground](https://developers.google.com/oauthplayground) (⚙️ → usa tus credenciales) autoriza el scope `https://www.googleapis.com/auth/youtube.force-ssl` y copia el **refresh token**.
5. Guarda `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN` en los secrets.

> ⚠️ Google deja como **privados** los videos subidos desde proyectos de API no verificados. Para que salgan públicos hay que pasar la auditoría de la YouTube API (gratis, tarda). Mientras tanto, el Publicador los sube y tú los cambias a público desde YouTube Studio (o usa `YOUTUBE_PRIVACY=unlisted`).
> TikTok e Instagram quedan con el copy listo en el dashboard; su conexión automática es la fase 2.

---

## Probar sin gastar nada (modo prueba)
```bash
DRY_RUN=1 MOCK_LLM=1 npm run seed -w apps/worker
DRY_RUN=1 MOCK_LLM=1 npm run produce -- --date 2026-12-01   # render real, IA y base de datos simuladas
DRY_RUN=1 npm run dev                                         # dashboard en http://localhost:3000 leyendo .tmp/
```

## Costos
| Servicio | Plan | Para 3 videos/día |
|---|---|---|
| Gemini | gratis | ~150 llamadas/día, entra en el límite gratis (con reintentos automáticos) |
| GitHub Actions | 2000 min/mes gratis (repo privado) | ~600 min/mes |
| Supabase | gratis (1 GB storage) | ~10 MB por video → borra los publicados hace +2 meses |
| Vercel | Hobby / Pro | dashboard |

## Agregar un cliente
Copia `brands/matfx.json` como `brands/<cliente>.json`, cambia tono, horarios, colores, reglas y CTA, y corre `npm run seed -w apps/worker`. Aparece en el selector de marca del dashboard.
