-- =============================================================================
-- « Mes produits » : produits achetés régulièrement, avec leur prix TTC unitaire habituel
-- =============================================================================
-- Préparés à la main dans Achats → Mes produits, ou appris automatiquement à chaque achat
-- (le prix enregistré suit le dernier achat). Un produit qu'on n'achète plus est retiré
-- (active = false), jamais supprimé. La liste déroulante « Produit habituel » s'en sert.

create table public.purchase_products (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (length(trim(name)) between 1 and 120),
  unit_price_cents integer not null check (unit_price_cents > 0),
  stock_item_id    uuid references public.stock_items (id),
  supplier         text check (supplier is null or length(supplier) <= 80),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Un seul produit par nom (casse et espaces ignorés).
create unique index purchase_products_name_uq on public.purchase_products (lower(trim(name)));

create trigger purchase_products_updated_at before update on public.purchase_products
  for each row execute function private.set_updated_at();

alter table public.purchase_products enable row level security;
revoke all on public.purchase_products from anon;

create policy "purchase_products_select_admin" on public.purchase_products
  for select to authenticated using ((select private.is_admin()));
create policy "purchase_products_insert_admin" on public.purchase_products
  for insert to authenticated with check ((select private.is_admin()));
create policy "purchase_products_update_admin" on public.purchase_products
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- Pré-remplissage avec les produits déjà achetés : dernier achat non annulé de chaque nom,
-- prix unitaire = total ÷ quantité arrondi au centime (même règle que unitPriceFromTotal).
insert into public.purchase_products (name, unit_price_cents, stock_item_id, supplier)
select distinct on (lower(trim(p.product_name)))
  trim(p.product_name), greatest(1, round(p.total_ttc_cents::numeric / p.quantity)::integer), p.stock_item_id, p.supplier
from public.purchases p
where p.cancelled_at is null
order by lower(trim(p.product_name)), p.purchase_date desc, p.created_at desc;
