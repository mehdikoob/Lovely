-- =============================================================================
-- 3. Catalogue : TVA, catégories, produits, variantes, suppléments, formules,
--    prix par canal, historique des prix, offres
-- =============================================================================
-- Montants en centimes (integer), taux en points de base (10 % = 1000).
-- Un produit n'est jamais supprimé une fois vendu (FK restrict) : on le désactive.

create table public.vat_rates (
  id         uuid primary key default gen_random_uuid(),
  label      text not null,
  rate_bp    integer not null check (rate_bp between 0 and 10000),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id              uuid primary key default gen_random_uuid(),
  name            text not null unique,
  sort_order      integer not null default 0,
  active          boolean not null default true,
  vat_dine_in_id  uuid references public.vat_rates (id),
  vat_takeaway_id uuid references public.vat_rates (id),
  vat_delivery_id uuid references public.vat_rates (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.products (
  id                    uuid primary key default gen_random_uuid(),
  category_id           uuid not null references public.categories (id),
  name                  text not null,
  kind                  public.product_kind not null default 'item',
  price_cents           integer not null check (price_cents >= 0),
  menu_supplement_cents integer check (menu_supplement_cents >= 0),
  menu_label            text,
  active                boolean not null default true,
  sort_order            integer not null default 0,
  vat_dine_in_id        uuid references public.vat_rates (id),
  vat_takeaway_id       uuid references public.vat_rates (id),
  vat_delivery_id       uuid references public.vat_rates (id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (category_id, name)
);

create index products_category_idx on public.products (category_id);

-- Prix spécifique à un canal (facultatif ; par défaut : prix boutique).
create table public.product_channel_prices (
  id                    uuid primary key default gen_random_uuid(),
  product_id            uuid not null references public.products (id) on delete cascade,
  channel               public.sales_channel not null,
  price_cents           integer not null check (price_cents >= 0),
  menu_supplement_cents integer check (menu_supplement_cents >= 0),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (product_id, channel)
);

create table public.product_variants (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id),
  name       text not null,
  sort_order integer not null default 0,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, name)
);

-- Suppléments payants rattachés à une catégorie (produits de type "supplement").
create table public.category_supplements (
  id          uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (id) on delete cascade,
  product_id  uuid not null references public.products (id) on delete cascade,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (category_id, product_id)
);

create index category_supplements_product_idx on public.category_supplements (product_id);

-- Formules : composition descriptive d'un produit de type "formula".
create table public.formulas (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null unique references public.products (id) on delete cascade,
  description text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.formula_items (
  id         uuid primary key default gen_random_uuid(),
  formula_id uuid not null references public.formulas (id) on delete cascade,
  label      text not null,
  quantity   integer not null check (quantity > 0),
  item_type  public.formula_item_type not null default 'autre',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index formula_items_formula_idx on public.formula_items (formula_id);

-- Historique des prix (rempli par trigger, jamais modifié).
create table public.price_history (
  id                    uuid primary key default gen_random_uuid(),
  product_id            uuid not null references public.products (id) on delete cascade,
  channel               public.sales_channel,  -- null = prix boutique
  price_cents           integer not null,
  menu_supplement_cents integer,
  valid_from            timestamptz not null default now(),
  changed_by            uuid default auth.uid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index price_history_product_idx on public.price_history (product_id, valid_from desc);

-- Offres temporaires.
create table public.offers (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  description     text not null default '',
  condition       text not null default '',
  price_cents     integer not null check (price_cents >= 0),
  starts_on       date not null,
  ends_on         date not null,
  active          boolean not null default false,
  vat_dine_in_id  uuid references public.vat_rates (id),
  vat_takeaway_id uuid references public.vat_rates (id),
  vat_delivery_id uuid references public.vat_rates (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (ends_on >= starts_on)
);

-- Cohérence des types de produits ------------------------------------------------
create function private.check_product_kind()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expected public.product_kind := tg_argv[0]::public.product_kind;
begin
  if not exists (select 1 from public.products where id = new.product_id and kind = v_expected) then
    raise exception '% : le produit doit être de type "%"', tg_table_name, v_expected;
  end if;
  return new;
end;
$$;

create trigger category_supplements_kind before insert or update on public.category_supplements
  for each row execute function private.check_product_kind('supplement');
create trigger formulas_kind before insert or update on public.formulas
  for each row execute function private.check_product_kind('formula');

-- Historique des prix automatique -------------------------------------------------
create function private.track_product_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
     or new.price_cents is distinct from old.price_cents
     or new.menu_supplement_cents is distinct from old.menu_supplement_cents then
    insert into public.price_history (product_id, channel, price_cents, menu_supplement_cents)
    values (new.id, null, new.price_cents, new.menu_supplement_cents);
  end if;
  return null;
end;
$$;

create function private.track_channel_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
     or new.price_cents is distinct from old.price_cents
     or new.menu_supplement_cents is distinct from old.menu_supplement_cents then
    insert into public.price_history (product_id, channel, price_cents, menu_supplement_cents)
    values (new.product_id, new.channel, new.price_cents, new.menu_supplement_cents);
  end if;
  return null;
end;
$$;

create trigger products_price_history after insert or update on public.products
  for each row execute function private.track_product_price();
create trigger product_channel_prices_history after insert or update on public.product_channel_prices
  for each row execute function private.track_channel_price();

create trigger price_history_append_only before update or delete on public.price_history
  for each row when (pg_trigger_depth() = 0) execute function private.forbid_change();

-- Triggers communs (updated_at + audit) ------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'vat_rates', 'categories', 'products', 'product_channel_prices', 'product_variants',
    'category_supplements', 'formulas', 'formula_items', 'offers'
  ] loop
    execute format(
      'create trigger %1$s_updated_at before update on public.%1$I for each row execute function private.set_updated_at()', t);
    execute format(
      'create trigger %1$s_audit after insert or update or delete on public.%1$I for each row execute function private.audit_row()', t);
  end loop;
end;
$$;
