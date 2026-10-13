-- =============================================================================
-- 11. Vue : CA et nombre de commandes par journée, canal, mode de saisie et de vente
-- =============================================================================
-- Sert au dashboard (répartition par canal, panier moyen sur les seules commandes).
-- Uniquement des sommes ; commandes annulées exclues. security_invoker : RLS appliquée.

create view public.v_order_sales with (security_invoker = true) as
select
  o.sales_day_id,
  d.service_date,
  o.channel,
  o.entry_mode,
  o.service_mode,
  count(distinct o.id) filter (where o.status <> 'cancelled')                   as order_count,
  coalesce(sum(l.total_ttc_cents) filter (where o.status <> 'cancelled'), 0)::bigint as revenue_ttc_cents
from public.orders o
join public.sales_days d       on d.id = o.sales_day_id
left join public.order_lines l on l.order_id = o.id
group by o.sales_day_id, d.service_date, o.channel, o.entry_mode, o.service_mode;

revoke all on public.v_order_sales from anon;
