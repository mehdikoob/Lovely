-- =============================================================================
-- 1. Fondations : schéma privé, types énumérés, fonctions utilitaires
-- =============================================================================
-- Le schéma "private" n'est pas exposé par l'API : il contient les fonctions
-- techniques (triggers, contrôles de rôle).

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Types énumérés -------------------------------------------------------------
create type public.user_role         as enum ('admin', 'employee');
create type public.vat_regime        as enum ('franchise', 'assujetti');
create type public.product_kind      as enum ('item', 'formula', 'supplement');
create type public.formula_item_type as enum ('bouchee', 'frites', 'boisson', 'sauce', 'autre');
create type public.sales_channel     as enum ('direct', 'uber_eats', 'deliveroo', 'other');
create type public.service_mode      as enum ('dine_in', 'takeaway', 'delivery');
create type public.order_source      as enum ('manual', 'tablet', 'import');
create type public.order_status      as enum ('in_progress', 'served', 'cancelled');
create type public.entry_mode        as enum ('order', 'batch');
create type public.line_type         as enum ('sale', 'free', 'promo', 'cancellation', 'discount');
create type public.day_status        as enum ('draft', 'validated', 'locked');
create type public.payment_kind      as enum ('cash', 'card', 'meal_voucher', 'platform', 'other');
create type public.payout_status     as enum ('pending', 'received', 'discrepancy');
create type public.adjustment_kind   as enum ('sale', 'payment');

-- updated_at automatique -----------------------------------------------------
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
