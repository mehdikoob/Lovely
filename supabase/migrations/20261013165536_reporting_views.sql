-- =============================================================================
-- 7. Vues de lecture (dashboard, clôture, exports)
-- =============================================================================
-- Ces vues ne font QUE des sommes de valeurs déjà calculées par src/domain :
-- aucune règle de prix, de TVA ou d'écart n'est dupliquée ici.
-- security_invoker = true : la RLS des tables sous-jacentes s'applique.
-- Les commandes au statut "cancelled" sont exclues du CA.

-- Synthèse par journée ------------------------------------------------------------------
create view public.v_day_summary with (security_invoker = true) as
select
  d.id           as sales_day_id,
  d.service_date,
  d.status,
  count(distinct o.id) filter (where o.status <> 'cancelled' and o.entry_mode = 'order')       as order_count,
  coalesce(sum(l.total_ttc_cents) filter (where o.status <> 'cancelled'), 0)::bigint           as revenue_ttc_cents,
  coalesce(sum(l.total_ht_cents)  filter (where o.status <> 'cancelled'), 0)::bigint           as revenue_ht_cents,
  coalesce(sum(l.total_vat_cents) filter (where o.status <> 'cancelled'), 0)::bigint           as vat_cents,
  coalesce(sum(l.catalog_value_cents) filter (where o.status <> 'cancelled' and l.line_type = 'free'), 0)::bigint
                                                                                               as free_value_cents,
  coalesce(sum(l.catalog_value_cents) filter (where o.status = 'cancelled' or l.line_type = 'cancellation'), 0)::bigint
                                                                                               as cancelled_value_cents,
  coalesce(-sum(l.total_ttc_cents) filter (where o.status <> 'cancelled' and l.line_type = 'discount'), 0)::bigint
                                                                                               as discount_cents,
  (select coalesce(sum(a.amount_cents), 0)::bigint
     from public.adjustments a
    where a.sales_day_id = d.id and a.kind = 'sale')                                           as sale_adjustments_cents
from public.sales_days d
left join public.orders o      on o.sales_day_id = d.id
left join public.order_lines l on l.order_id = o.id
group by d.id;

-- Paiements par journée et par moyen (saisies + ajustements de paiement) ------------------
create view public.v_day_payments with (security_invoker = true) as
select
  x.sales_day_id,
  d.service_date,
  x.payment_method_id,
  pm.name                                    as payment_method_name,
  pm.kind                                    as payment_method_kind,
  coalesce(sum(x.amount_cents) filter (where x.source = 'payment'), 0)::bigint    as paid_cents,
  coalesce(sum(x.amount_cents) filter (where x.source = 'adjustment'), 0)::bigint as adjustment_cents,
  sum(x.amount_cents)::bigint                as total_cents
from (
  select p.sales_day_id, p.payment_method_id, p.amount_cents, 'payment' as source
  from public.payments p
  left join public.orders o on o.id = p.order_id
  where o.id is null or o.status <> 'cancelled'
  union all
  select a.sales_day_id, a.payment_method_id, a.amount_cents, 'adjustment'
  from public.adjustments a
  where a.kind = 'payment'
) x
join public.sales_days d       on d.id = x.sales_day_id
join public.payment_methods pm on pm.id = x.payment_method_id
group by x.sales_day_id, d.service_date, x.payment_method_id, pm.name, pm.kind;

-- CA par taux de TVA et par journée --------------------------------------------------------
create view public.v_vat_by_rate with (security_invoker = true) as
select
  x.sales_day_id,
  d.service_date,
  x.vat_rate_bp,
  sum(x.ttc)::bigint as revenue_ttc_cents,
  sum(x.ht)::bigint  as revenue_ht_cents,
  sum(x.vat)::bigint as vat_cents
from (
  select o.sales_day_id, l.vat_rate_bp, l.total_ttc_cents as ttc, l.total_ht_cents as ht, l.total_vat_cents as vat
  from public.order_lines l
  join public.orders o on o.id = l.order_id
  where o.status <> 'cancelled'
  union all
  select a.sales_day_id, a.vat_rate_bp, a.amount_cents, a.amount_ht_cents, a.amount_vat_cents
  from public.adjustments a
  where a.kind = 'sale'
) x
join public.sales_days d on d.id = x.sales_day_id
group by x.sales_day_id, d.service_date, x.vat_rate_bp;

-- Ventes par produit et par journée -------------------------------------------------------
create view public.v_product_sales with (security_invoker = true) as
select
  o.sales_day_id,
  d.service_date,
  l.product_id,
  l.product_name,
  p.category_id,
  c.name                          as category_name,
  l.line_type,
  sum(l.quantity)::bigint         as quantity,
  sum(l.total_ttc_cents)::bigint  as revenue_ttc_cents,
  sum(l.catalog_value_cents)::bigint as catalog_value_cents
from public.order_lines l
join public.orders o          on o.id = l.order_id
join public.sales_days d      on d.id = o.sales_day_id
left join public.products p   on p.id = l.product_id
left join public.categories c on c.id = p.category_id
where o.status <> 'cancelled'
group by o.sales_day_id, d.service_date, l.product_id, l.product_name, p.category_id, c.name, l.line_type;

revoke all on public.v_day_summary, public.v_day_payments, public.v_vat_by_rate, public.v_product_sales from anon;
