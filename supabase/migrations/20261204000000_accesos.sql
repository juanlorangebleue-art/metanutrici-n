-- MetaNutrición · acceso automático después de pagar.
-- Una fila por pago de Stripe. Solo datos de contrato: email, nombre, plan y fechas. Nunca datos de salud:
-- el diagnóstico se queda en el móvil de cada cliente.
-- Cómo usarlo: Supabase > SQL Editor > pega este archivo entero > Run.

create table if not exists public.accesos (
  id              uuid primary key default gen_random_uuid(),
  codigo          text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 8), -- va dentro del acceso firmado; sirve para anularlo
  email           text not null check (email = lower(email)),
  nombre          text,
  plan            text not null,
  estado          text not null default 'activo' check (estado in ('activo', 'reembolsado', 'disputa', 'anulado')),
  inicio          date not null,
  expira          date not null,
  importe_cent    integer,
  moneda          text,
  origen          text,          -- canal (ig, gym, wa...) que llega en client_reference_id
  stripe_session  text not null unique,
  stripe_pago     text,          -- payment_intent, para cerrar el acceso si hay devolución
  creado          timestamptz not null default now(),
  ultimo_acceso   timestamptz,
  notas           text
);
create index if not exists accesos_email_idx on public.accesos (email);
create index if not exists accesos_pago_idx on public.accesos (stripe_pago);

-- Seguridad: nadie entra desde la app ni con la clave pública. Solo las dos funciones del servidor (clave de servicio).
alter table public.accesos enable row level security;
revoke all on table public.accesos from anon, authenticated;
grant select, insert, update, delete on table public.accesos to service_role; -- las funciones del servidor

comment on table public.accesos is 'Pagos de Stripe que dan acceso al área privada de MetaNutrición. Para anular un acceso a mano, cambia estado a anulado. Borra las filas de clientes que lo pidan (RGPD); las facturas siguen en Stripe.';
