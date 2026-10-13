-- =============================================================================
-- 10. Répartition globale des paiements d'une journée (saisie par lot)
-- =============================================================================
-- Remplace en une transaction les paiements « journée » (order_id null).
-- Les paiements rattachés aux commandes ne sont pas touchés.
-- SECURITY INVOKER : RLS et verrouillage des journées s'appliquent.

create function public.set_day_payments(p_service_date date, p_payments jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_day_id uuid;
begin
  if not private.is_admin() then
    raise exception 'Action réservée au gérant' using errcode = '42501';
  end if;

  select id into v_day_id from public.sales_days where service_date = p_service_date;
  if v_day_id is null then
    insert into public.sales_days (service_date) values (p_service_date)
    on conflict (service_date) do nothing;
    select id into v_day_id from public.sales_days where service_date = p_service_date;
  end if;

  delete from public.payments where sales_day_id = v_day_id and order_id is null;

  insert into public.payments (id, sales_day_id, order_id, payment_method_id, amount_cents)
  select p.id, v_day_id, null, p.payment_method_id, p.amount_cents
  from jsonb_to_recordset(p_payments) as p(id uuid, payment_method_id uuid, amount_cents integer)
  where p.amount_cents <> 0;

  return v_day_id;
end;
$$;

revoke all on function public.set_day_payments(date, jsonb) from public, anon;
grant execute on function public.set_day_payments(date, jsonb) to authenticated;
