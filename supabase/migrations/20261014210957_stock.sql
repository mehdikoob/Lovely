-- =============================================================================
-- Suivi de stock volontairement limité : pains burger, canettes, bouteilles, emballages
-- =============================================================================
-- Stock = dernier inventaire + achats - sorties automatiques ± ajustements (depuis l'inventaire).
-- Les sorties automatiques se déduisent des ventes via des règles de correspondance
-- (catégorie ou produit, en menu / seul / toujours, × unités). Le calcul est fait par
-- src/domain/stock.ts ; la base ne fournit que des sommes (v_stock_sales).

create type public.stock_rule_scope as enum ('all', 'menu', 'single');
create type public.stock_movement_kind as enum ('inventory', 'adjustment');

create table public.stock_items (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (length(trim(name)) between 1 and 60),
  unit_label  text not null default 'unité' check (length(trim(unit_label)) between 1 and 30),
  sort_order  integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Règles de sortie : une vente de la catégorie (ou du produit) retire `units` × quantité.
-- Une règle produit l'emporte sur la règle de sa catégorie pour le même article de stock.
create table public.stock_rules (
  id             uuid primary key default gen_random_uuid(),
  stock_item_id  uuid not null references public.stock_items (id),
  category_id    uuid references public.categories (id),
  product_id     uuid references public.products (id),
  applies_to     public.stock_rule_scope not null default 'all',
  units          integer not null check (units between 1 and 100),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check ((category_id is null) <> (product_id is null))
);

create unique index stock_rules_category_uq on public.stock_rules (stock_item_id, category_id, applies_to) where category_id is not null;
create unique index stock_rules_product_uq  on public.stock_rules (stock_item_id, product_id, applies_to) where product_id is not null;

-- Inventaires (comptage physique, point de départ du calcul) et ajustements (± avec motif).
-- Ajout seul : on corrige par un nouvel inventaire ou un ajustement inverse.
create table public.stock_movements (
  id             uuid primary key default gen_random_uuid(),
  stock_item_id  uuid not null references public.stock_items (id),
  movement_date  date not null,
  kind           public.stock_movement_kind not null,
  quantity       integer not null,
  reason         text check (reason is null or length(reason) <= 200),
  created_by     uuid default auth.uid() references public.profiles (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (kind <> 'inventory' or quantity >= 0),
  check (kind <> 'adjustment' or (quantity <> 0 and length(trim(coalesce(reason, ''))) >= 3))
);

create index stock_movements_item_idx on public.stock_movements (stock_item_id, movement_date);

-- Un achat peut alimenter un article de stock (quantité du lot = unités entrées).
alter table public.purchases add column stock_item_id uuid references public.stock_items (id);
create index purchases_stock_item_idx on public.purchases (stock_item_id, purchase_date) where stock_item_id is not null;

create function private.guard_stock_movements()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Un mouvement de stock ne peut être ni modifié ni supprimé : saisir un ajustement inverse ou un nouvel inventaire';
end;
$$;

create trigger stock_movements_append_only before update or delete on public.stock_movements
  for each row execute function private.guard_stock_movements();

do $$
declare
  t text;
begin
  foreach t in array array['stock_items', 'stock_rules', 'stock_movements'] loop
    execute format('create trigger %1$s_updated_at before update on public.%1$I for each row execute function private.set_updated_at()', t);
    execute format('create trigger %1$s_audit after insert or update or delete on public.%1$I for each row execute function private.audit_row()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end;
$$;

create policy "admin_all" on public.stock_items for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin_all" on public.stock_rules for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "stock_movements_select_admin" on public.stock_movements
  for select to authenticated using ((select private.is_admin()));
create policy "stock_movements_insert_admin" on public.stock_movements
  for insert to authenticated with check ((select private.is_admin()));

-- Quantités vendues par jour, produit, catégorie, menu ou non, type de ligne.
-- Lignes principales seulement (les suppléments n'emportent pas de stock), commandes non annulées.
create view public.v_stock_sales with (security_invoker = true) as
select
  d.service_date,
  l.product_id,
  p.category_id,
  l.is_menu,
  l.line_type,
  sum(l.quantity)::bigint as quantity
from public.order_lines l
join public.orders o        on o.id = l.order_id
join public.sales_days d    on d.id = o.sales_day_id
left join public.products p on p.id = l.product_id
where o.status <> 'cancelled'
  and l.parent_line_id is null
  and l.product_id is not null
group by d.service_date, l.product_id, p.category_id, l.is_menu, l.line_type;

revoke all on public.v_stock_sales from anon;

-- Articles suivis et règles de départ (canettes et bouteilles, d'après le gérant, 14/10/2026).
insert into public.stock_items (name, unit_label, sort_order) values
  ('Pains burger', 'pain', 10),
  ('Canettes', 'canette', 20),
  ('Bouteilles', 'bouteille', 30),
  ('Emballages', 'emballage', 40);

insert into public.stock_rules (stock_item_id, category_id, applies_to, units)
select i.id, c.id, r.applies_to::public.stock_rule_scope, r.units
from (values
  ('Canettes',   'Burgers',       'menu', 1),
  ('Canettes',   'Crousty',       'menu', 1),
  ('Canettes',   'Salades',       'menu', 1),
  ('Canettes',   'Bucket Solo',   'all',  1),
  ('Canettes',   'Bucket Duo',    'all',  2),
  ('Bouteilles', 'Bucket Family', 'all',  1)
) as r (item, category, applies_to, units)
join public.stock_items i on i.name = r.item
join public.categories c  on c.name = r.category;

insert into public.stock_rules (stock_item_id, product_id, applies_to, units)
select i.id, p.id, 'all', 1
from (values ('Canettes', 'Canette'), ('Bouteilles', 'Bouteille')) as r (item, product)
join public.stock_items i on i.name = r.item
join public.products p    on p.name = r.product and p.kind = 'item'
join public.categories c  on c.id = p.category_id and c.name = 'Boissons';
