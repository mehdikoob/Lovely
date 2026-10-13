-- =============================================================================
-- 9. Enregistrement atomique et idempotent d'une commande (saisie + file hors ligne)
-- =============================================================================
-- Une seule requête, une seule transaction : la journée est créée si besoin,
-- la commande est créée ou remplacée (mêmes UUID → renvoi sans doublon),
-- ses lignes et paiements sont réécrits. Les montants arrivent déjà calculés
-- par src/domain ; les contraintes de la base vérifient leur cohérence.
-- SECURITY INVOKER : RLS et triggers de verrouillage s'appliquent normalement.

create function public.save_order(
  p_service_date date,
  p_order        jsonb,
  p_lines        jsonb,
  p_payments     jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_day_id   uuid;
  v_order_id uuid := (p_order ->> 'id')::uuid;
begin
  if not private.is_admin() then
    raise exception 'Action réservée au gérant' using errcode = '42501';
  end if;

  -- Journée de service (créée au premier enregistrement)
  select id into v_day_id from public.sales_days where service_date = p_service_date;
  if v_day_id is null then
    insert into public.sales_days (service_date) values (p_service_date)
    on conflict (service_date) do nothing;
    select id into v_day_id from public.sales_days where service_date = p_service_date;
  end if;

  -- Commande (création ou remplacement)
  insert into public.orders (id, sales_day_id, entry_mode, service_mode, channel, source, status, ordered_at, note)
  values (
    v_order_id,
    v_day_id,
    (p_order ->> 'entry_mode')::public.entry_mode,
    (p_order ->> 'service_mode')::public.service_mode,
    (p_order ->> 'channel')::public.sales_channel,
    coalesce(p_order ->> 'source', 'manual')::public.order_source,
    (p_order ->> 'status')::public.order_status,
    (p_order ->> 'ordered_at')::timestamptz,
    nullif(trim(p_order ->> 'note'), '')
  )
  on conflict (id) do update set
    sales_day_id = excluded.sales_day_id,
    entry_mode   = excluded.entry_mode,
    service_mode = excluded.service_mode,
    channel      = excluded.channel,
    status       = excluded.status,
    ordered_at   = excluded.ordered_at,
    note         = excluded.note;

  -- Réécriture des lignes et paiements
  delete from public.payments    where order_id = v_order_id;
  delete from public.order_lines where order_id = v_order_id and parent_line_id is not null;
  delete from public.order_lines where order_id = v_order_id;

  -- Lignes principales puis suppléments (un supplément référence sa ligne principale)
  insert into public.order_lines (
    id, order_id, parent_line_id, line_type, product_id, variant_id, offer_id, quantity, is_menu,
    product_name, variant_name, unit_price_cents, menu_supplement_cents, vat_rate_bp,
    total_ttc_cents, total_ht_cents, total_vat_cents, catalog_value_cents
  )
  select
    l.id, v_order_id, l.parent_line_id, l.line_type, l.product_id, l.variant_id, l.offer_id, l.quantity, l.is_menu,
    l.product_name, l.variant_name, l.unit_price_cents, l.menu_supplement_cents, l.vat_rate_bp,
    l.total_ttc_cents, l.total_ht_cents, l.total_vat_cents, l.catalog_value_cents
  from jsonb_to_recordset(p_lines) as l(
    id uuid, parent_line_id uuid, line_type public.line_type, product_id uuid, variant_id uuid, offer_id uuid,
    quantity integer, is_menu boolean, product_name text, variant_name text, unit_price_cents integer,
    menu_supplement_cents integer, vat_rate_bp integer, total_ttc_cents integer, total_ht_cents integer,
    total_vat_cents integer, catalog_value_cents integer
  )
  where l.parent_line_id is null;

  insert into public.order_lines (
    id, order_id, parent_line_id, line_type, product_id, variant_id, offer_id, quantity, is_menu,
    product_name, variant_name, unit_price_cents, menu_supplement_cents, vat_rate_bp,
    total_ttc_cents, total_ht_cents, total_vat_cents, catalog_value_cents
  )
  select
    l.id, v_order_id, l.parent_line_id, l.line_type, l.product_id, l.variant_id, l.offer_id, l.quantity, l.is_menu,
    l.product_name, l.variant_name, l.unit_price_cents, l.menu_supplement_cents, l.vat_rate_bp,
    l.total_ttc_cents, l.total_ht_cents, l.total_vat_cents, l.catalog_value_cents
  from jsonb_to_recordset(p_lines) as l(
    id uuid, parent_line_id uuid, line_type public.line_type, product_id uuid, variant_id uuid, offer_id uuid,
    quantity integer, is_menu boolean, product_name text, variant_name text, unit_price_cents integer,
    menu_supplement_cents integer, vat_rate_bp integer, total_ttc_cents integer, total_ht_cents integer,
    total_vat_cents integer, catalog_value_cents integer
  )
  where l.parent_line_id is not null;

  insert into public.payments (id, sales_day_id, order_id, payment_method_id, amount_cents)
  select p.id, v_day_id, v_order_id, p.payment_method_id, p.amount_cents
  from jsonb_to_recordset(p_payments) as p(id uuid, payment_method_id uuid, amount_cents integer);

  return v_day_id;
end;
$$;

revoke all on function public.save_order(date, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_order(date, jsonb, jsonb, jsonb) to authenticated;
