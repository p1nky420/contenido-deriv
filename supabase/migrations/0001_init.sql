-- Fábrica de Contenido IA — esquema inicial
-- Ejecutar en Supabase: SQL Editor > pegar > Run

create table if not exists brands (
  id text primary key,                 -- 'matfx'
  name text not null,
  config jsonb not null,               -- tono, reglas, colores, horarios, CTA (ver brands/*.json)
  insights jsonb not null default '[]',-- aprendizajes del Analista
  created_at timestamptz default now()
);

create table if not exists agents (
  brand_id text references brands(id) on delete cascade,
  role text not null,                  -- director, investigador, guionista, copywriter, editor, qa, cumplimiento, publicador, analista
  status text not null default 'libre',-- libre | trabajando | revisando | esperando | error
  task text not null default '',
  progress int not null default 0,
  updated_at timestamptz default now(),
  primary key (brand_id, role)
);

create table if not exists videos (
  id uuid primary key default gen_random_uuid(),
  brand_id text references brands(id) on delete cascade,
  slot timestamptz not null,           -- cuándo se publica
  format text not null,                -- noticia | educativo | herramienta
  status text not null default 'idea'
    check (status in ('idea','research','script','copy','editing','qa','compliance',
                      'awaiting_approval','approved','rejected','publishing','published','failed')),
  brief jsonb,                         -- plan del Director
  research jsonb,                      -- Investigador
  script jsonb,                        -- Guionista
  copy jsonb,                          -- Copywriter
  qa jsonb,                            -- Control de calidad
  compliance jsonb,                    -- Cumplimiento
  video_path text,                     -- ruta en Storage (bucket 'videos')
  attempts int not null default 0,
  feedback text,                       -- comentario tuyo o de QA al devolver
  published jsonb,                     -- ids/urls por plataforma
  stats jsonb,                         -- métricas del Analista
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists videos_brand_slot on videos (brand_id, slot);
create index if not exists videos_status on videos (status);

create table if not exists logs (
  id bigserial primary key,
  brand_id text references brands(id) on delete cascade,
  video_id uuid references videos(id) on delete set null,
  agent text not null,
  message text not null,
  created_at timestamptz default now()
);
create index if not exists logs_brand_time on logs (brand_id, created_at desc);

-- Seguridad: RLS activado y SIN políticas públicas.
-- Solo el servidor (service role) lee y escribe. El dashboard pasa por su propia API.
alter table brands enable row level security;
alter table agents enable row level security;
alter table videos enable row level security;
alter table logs enable row level security;

-- Bucket privado para los videos renderizados
insert into storage.buckets (id, name, public) values ('videos', 'videos', false)
on conflict (id) do nothing;
