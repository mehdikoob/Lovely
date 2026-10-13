-- =============================================================================
-- 6. Row Level Security : activée sur TOUTES les tables, aucun accès anonyme
-- =============================================================================
-- V1 : un seul utilisateur, le gérant (role = admin). Les comptes "employee"
-- n'ont aucun accès (rôle réservé pour une évolution future).

-- Aucun droit pour le rôle anonyme -----------------------------------------------------
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables    from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;

-- Tables à accès complet pour le gérant ----------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'settings', 'devices',
    'vat_rates', 'categories', 'products', 'product_channel_prices', 'product_variants',
    'category_supplements', 'formulas', 'formula_items', 'offers',
    'payment_methods', 'platforms', 'sales_days', 'orders', 'order_lines',
    'payments', 'platform_payouts'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "admin_all" on public.%I for all to authenticated '
      'using ((select private.is_admin())) with check ((select private.is_admin()))', t);
  end loop;
end;
$$;

-- Profils : chacun lit le sien ; seul le gérant modifie. Création par trigger uniquement.
alter table public.profiles enable row level security;

create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

create policy "profiles_update_admin" on public.profiles
  for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Historique des prix : lecture seule (écrit par trigger).
alter table public.price_history enable row level security;

create policy "price_history_select_admin" on public.price_history
  for select to authenticated using ((select private.is_admin()));

-- Ajustements : lecture + ajout (jamais de modification ni suppression).
alter table public.adjustments enable row level security;

create policy "adjustments_select_admin" on public.adjustments
  for select to authenticated using ((select private.is_admin()));

create policy "adjustments_insert_admin" on public.adjustments
  for insert to authenticated with check ((select private.is_admin()));

-- Journal d'audit : lecture seule (écrit par trigger).
alter table public.audit_log enable row level security;

create policy "audit_log_select_admin" on public.audit_log
  for select to authenticated using ((select private.is_admin()));

-- Paramètres : la ligne unique ne peut pas être supprimée.
create trigger settings_no_delete before delete on public.settings
  for each row execute function private.forbid_change();
