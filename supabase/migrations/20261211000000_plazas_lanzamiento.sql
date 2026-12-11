-- MetaNutrición · plazas libres de la oferta de lanzamiento (29,90 €).
-- La app lo consulta con la clave pública para enseñar «quedan X plazas» sin que nadie lo actualice a mano.
-- Solo devuelve un número: no expone emails ni ninguna otra fila de la tabla accesos.
-- Cuenta todos los pagos de 29,90 € (también los devueltos), igual que el límite de 20 del enlace de pago de Stripe.
-- Cómo usarlo: Supabase > SQL Editor > pega este archivo > Run.

create or replace function public.plazas_lanzamiento()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select greatest(0, 20 - count(*))::int from public.accesos where importe_cent = 2990
$$;

revoke all on function public.plazas_lanzamiento() from public;
grant execute on function public.plazas_lanzamiento() to anon, authenticated;
