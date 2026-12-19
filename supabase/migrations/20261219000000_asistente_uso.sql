-- MetaNutrición · contador de uso del asistente IA.
-- Solo cuenta cuántos mensajes y revisiones pide cada acceso al día, para poner un límite y controlar el coste.
-- No guarda preguntas, respuestas ni ningún dato de salud: las conversaciones se quedan en el móvil de cada cliente.
-- Cómo usarlo: Supabase > SQL Editor > pega este archivo > Run.

create table if not exists public.asistente_uso (
  codigo      text not null,          -- el código del acceso firmado (el mismo que accesos.codigo)
  dia         date not null,
  mensajes    integer not null default 0,
  revisiones  integer not null default 0,
  primary key (codigo, dia)
);

alter table public.asistente_uso enable row level security;
revoke all on table public.asistente_uso from anon, authenticated;
grant select, insert, update, delete on table public.asistente_uso to service_role;

-- Suma uno y devuelve el total del día, o -1 si ya se había llegado al máximo (entonces no suma).
create or replace function public.asistente_contar(p_codigo text, p_tipo text, p_max integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  hoy date := (now() at time zone 'Europe/Madrid')::date;
  n integer;
begin
  if p_tipo not in ('chat', 'revision') then raise exception 'tipo no válido'; end if;
  insert into public.asistente_uso (codigo, dia) values (p_codigo, hoy) on conflict do nothing;
  if p_tipo = 'chat' then
    update public.asistente_uso set mensajes = mensajes + 1 where codigo = p_codigo and dia = hoy and mensajes < p_max returning mensajes into n;
  else
    update public.asistente_uso set revisiones = revisiones + 1 where codigo = p_codigo and dia = hoy and revisiones < p_max returning revisiones into n;
  end if;
  return coalesce(n, -1);
end;
$$;

revoke all on function public.asistente_contar(text, text, integer) from public, anon, authenticated;
grant execute on function public.asistente_contar(text, text, integer) to service_role;

-- Limpieza: los contadores de más de 90 días no sirven para nada. Se borran a mano o con un cron:
--   delete from public.asistente_uso where dia < current_date - 90;
comment on table public.asistente_uso is 'Contador diario de mensajes y revisiones del asistente IA por acceso. Sin contenido de las conversaciones.';
