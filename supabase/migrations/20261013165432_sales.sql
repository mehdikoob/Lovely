-- =============================================================================
-- 4. Ventes : moyens de paiement, plateformes, journées, commandes, lignes,
--    paiements, versements plateformes, ajustements
-- =============================================================================

create table public.payment_methods (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  kind       public.payment_kind not null,
  is_default boolean not null default false,
  active     boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Un seul moyen de paiement par défaut.
create unique index payment_methods_single_default on public.payment_methods (is_default) where is_default;

create table public.platforms (
  id                uuid primary key default gen_random_uuid(),
  name              text not null unique,
  channel           public.sales_channel not null unique check (channel <> 'direct'),
  payment_method_id uuid references public.payment_methods (id),
  commission_bp     integer not null default 0 check (commission_bp between 0 and 10000),
  payout_delay_days integer not null default 0 check (payout_delay_days >= 0),
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index platforms_payment_method_idx on public.platforms (payment_method_id);

-- Journée de service (= date calendaire) + données de clôture.
create table public.sales_days (
  id                     uuid primary key default gen_random_uuid(),
  service_date           date not null unique,
  status                 public.day_status not null default 'draft',
  cash_float_start_cents integer check (cash_float_start_cents >= 0),
  cash_float_end_cents   integer check (cash_float_end_cents >= 0),
  cash_counted_cents     integer check (cash_counted_cents >= 0),
  card_terminal_cents    integer check (card_terminal_cents >= 0),
  meal_voucher_cents     integer check (meal_voucher_cents >= 0),
  z_ticket_cents         integer check (z_ticket_cents >= 0),
  closing_comment        text,
  validated_at           timestamptz,
  validated_by           uuid references public.profiles (id),
  locked_at              timestamptz,
  locked_by              uuid references public.profiles (id),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create index sales_days_status_idx on public.sales_days (status, service_date);

-- Commandes : une seule table pour toutes les sources (manuel, tablette, import).
create table public.orders (
  id           uuid primary key default gen_random_uuid(),
  sales_day_id uuid not null references public.sales_days (id),
  entry_mode   public.entry_mode not null default 'order',
  service_mode public.service_mode not null default 'takeaway',
  channel      public.sales_channel not null default 'direct',
  source       public.order_source not null default 'manual',
  status       public.order_status not null default 'served',
  ordered_at   timestamptz,
  note         text,
  device_id    uuid references public.devices (id),
  created_by   uuid default auth.uid() references public.profiles (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index orders_day_idx    on public.orders (sales_day_id);
create index orders_device_idx on public.orders (device_id);

-- Lignes : instantané du catalogue + totaux calculés par src/domain.
create table public.order_lines (
  id                    uuid primary key default gen_random_uuid(),
  order_id              uuid not null references public.orders (id) on delete cascade,
  parent_line_id        uuid references public.order_lines (id) on delete cascade,
  line_type             public.line_type not null default 'sale',
  product_id            uuid references public.products (id),
  variant_id            uuid references public.product_variants (id),
  offer_id              uuid references public.offers (id),
  quantity              integer not null default 1 check (quantity > 0),
  is_menu               boolean not null default false,
  -- Instantané au moment de la vente
  product_name          text not null,
  variant_name          text,
  unit_price_cents      integer not null default 0 check (unit_price_cents >= 0),
  menu_supplement_cents integer not null default 0 check (menu_supplement_cents >= 0),
  vat_rate_bp           integer not null default 0 check (vat_rate_bp between 0 and 10000),
  -- Totaux (calculés une seule fois par le module domaine)
  total_ttc_cents       integer not null,
  total_ht_cents        integer not null,
  total_vat_cents       integer not null,
  catalog_value_cents   integer not null default 0 check (catalog_value_cents >= 0),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (total_ht_cents + total_vat_cents = total_ttc_cents),
  check (
    (line_type in ('sale', 'promo')        and total_ttc_cents >= 0) or
    (line_type in ('free', 'cancellation') and total_ttc_cents = 0)  or
    (line_type = 'discount'                and total_ttc_cents <= 0)
  ),
  check (line_type <> 'promo' or offer_id is not null)
);

create index order_lines_order_idx   on public.order_lines (order_id);
create index order_lines_parent_idx  on public.order_lines (parent_line_id);
create index order_lines_product_idx on public.order_lines (product_id);
create index order_lines_variant_idx on public.order_lines (variant_id);
create index order_lines_offer_idx   on public.order_lines (offer_id);

-- Paiements : par commande (order_id) ou répartition globale de la journée (order_id null).
create table public.payments (
  id                uuid primary key default gen_random_uuid(),
  sales_day_id      uuid not null references public.sales_days (id),
  order_id          uuid references public.orders (id) on delete cascade,
  payment_method_id uuid not null references public.payment_methods (id),
  amount_cents      integer not null check (amount_cents <> 0),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index payments_day_idx    on public.payments (sales_day_id);
create index payments_order_idx  on public.payments (order_id);
create index payments_method_idx on public.payments (payment_method_id);

-- Versements des plateformes de livraison.
create table public.platform_payouts (
  id             uuid primary key default gen_random_uuid(),
  platform_id    uuid not null references public.platforms (id),
  period_start   date not null,
  period_end     date not null,
  expected_cents integer not null check (expected_cents >= 0),
  received_cents integer check (received_cents >= 0),
  received_on    date,
  status         public.payout_status not null default 'pending',
  note           text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (period_end >= period_start)
);

create index platform_payouts_platform_idx on public.platform_payouts (platform_id, period_start);

-- Ajustements : seule façon de corriger une journée validée (ajout seul).
create table public.adjustments (
  id                uuid primary key default gen_random_uuid(),
  sales_day_id      uuid not null references public.sales_days (id),
  kind              public.adjustment_kind not null,
  amount_cents      integer not null check (amount_cents <> 0),  -- TTC, signé
  -- Ventilation calculée par src/domain (ajustements de vente uniquement)
  vat_rate_bp       integer not null default 0 check (vat_rate_bp between 0 and 10000),
  amount_ht_cents   integer,
  amount_vat_cents  integer,
  payment_method_id uuid references public.payment_methods (id),
  reason            text not null check (length(trim(reason)) >= 3),
  author_id         uuid default auth.uid() references public.profiles (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (kind <> 'payment' or payment_method_id is not null),
  check (kind <> 'sale' or (amount_ht_cents is not null and amount_vat_cents is not null
                            and amount_ht_cents + amount_vat_cents = amount_cents))
);

create index adjustments_day_idx    on public.adjustments (sales_day_id);
create index adjustments_method_idx on public.adjustments (payment_method_id);

-- Triggers communs ------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'payment_methods', 'platforms', 'sales_days', 'orders', 'order_lines',
    'payments', 'platform_payouts', 'adjustments'
  ] loop
    execute format(
      'create trigger %1$s_updated_at before update on public.%1$I for each row execute function private.set_updated_at()', t);
  end loop;

  -- Audit des actions sensibles (les brouillons de commandes ne sont pas audités).
  foreach t in array array['payment_methods', 'platforms', 'sales_days', 'platform_payouts', 'adjustments'] loop
    execute format(
      'create trigger %1$s_audit after insert or update or delete on public.%1$I for each row execute function private.audit_row()', t);
  end loop;
end;
$$;
