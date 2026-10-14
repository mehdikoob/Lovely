-- =============================================================================
-- Achats de marchandises (saisie manuelle, suivi en TTC)
-- =============================================================================
-- Le prix unitaire n'est pas stocké : il se déduit toujours de total_ttc_cents / quantity
-- (calcul dans src/domain/purchases.ts). vat_rate_bp est prévu pour une évolution HT/TVA
-- ultérieure et reste vide en franchise.
-- Un achat ne se supprime jamais : on l'annule (cancelled_at), et tout est audité.

create table public.purchases (
  id              uuid primary key default gen_random_uuid(),
  purchase_date   date not null,
  product_name    text not null check (length(trim(product_name)) between 1 and 120),
  supplier        text check (supplier is null or length(supplier) <= 80),
  total_ttc_cents integer not null check (total_ttc_cents > 0),
  quantity        integer not null check (quantity > 0),
  vat_rate_bp     integer check (vat_rate_bp between 0 and 10000),
  note            text check (note is null or length(note) <= 300),
  cancelled_at    timestamptz,
  created_by      uuid default auth.uid() references public.profiles (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index purchases_date_idx on public.purchases (purchase_date);
create index purchases_product_idx on public.purchases (lower(product_name), purchase_date);

-- Aucune suppression, même en contournant la RLS.
create function private.guard_purchases()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Un achat ne peut pas être supprimé : l''annuler';
end;
$$;

create trigger purchases_no_delete before delete on public.purchases
  for each row execute function private.guard_purchases();
create trigger purchases_updated_at before update on public.purchases
  for each row execute function private.set_updated_at();
create trigger purchases_audit after insert or update or delete on public.purchases
  for each row execute function private.audit_row();

-- RLS : le gérant lit, ajoute et corrige ; aucune politique de suppression.
alter table public.purchases enable row level security;

create policy "purchases_select_admin" on public.purchases
  for select to authenticated using ((select private.is_admin()));
create policy "purchases_insert_admin" on public.purchases
  for insert to authenticated with check ((select private.is_admin()));
create policy "purchases_update_admin" on public.purchases
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

revoke all on public.purchases from anon;
