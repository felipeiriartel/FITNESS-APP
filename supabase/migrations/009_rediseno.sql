-- Rediseño con dos temas: elección de diseño, horarios de comida, usos de frecuentes y cierre del día.
-- Todo es aditivo: columnas nuevas con valor por defecto o nulas y una tabla nueva.

-- Diseño elegido. Nulo = todavía no elige (la app muestra el selector una vez).
alter table public.profiles
  add column if not exists tema text check (tema in ('pasteleria', 'amarillo')),
  -- Hora en que empieza cada comida; con esto se elige sola la comida al registrar.
  add column if not exists horarios jsonb not null
    default '{"desayuno": "05:00", "almuerzo": "11:00", "once": "16:00", "cena": "20:00"}'::jsonb;

-- Cuántas veces se usó cada comida frecuente, para ordenarlas.
alter table public.favorite_meals
  add column if not exists usos integer not null default 0,
  add column if not exists usada_at timestamptz;

-- Días que la persona dio por terminados.
create table if not exists public.dias_cerrados (
  user_id    uuid not null references auth.users(id) on delete cascade,
  log_date   date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, log_date)
);
alter table public.dias_cerrados enable row level security;
drop policy if exists "dias_cerrados propios" on public.dias_cerrados;
create policy "dias_cerrados propios" on public.dias_cerrados
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
