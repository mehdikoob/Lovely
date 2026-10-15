-- Suppression d'utilisateurs (Paramètres → Utilisateurs).
--
-- 1. Les colonnes « auteur » (created_by, author_id, validated_by, locked_by) ne sont plus des clés
--    étrangères : supprimer un compte ne touche jamais aux ventes, achats, journées, stock ou charges
--    (plusieurs de ces tables refusent toute modification). L'identifiant reste, sans nom associé.
alter table public.orders          drop constraint if exists orders_created_by_fkey;
alter table public.purchases       drop constraint if exists purchases_created_by_fkey;
alter table public.stock_movements drop constraint if exists stock_movements_created_by_fkey;
alter table public.charges         drop constraint if exists charges_created_by_fkey;
alter table public.adjustments     drop constraint if exists adjustments_author_id_fkey;
alter table public.sales_days      drop constraint if exists sales_days_validated_by_fkey;
alter table public.sales_days      drop constraint if exists sales_days_locked_by_fkey;

-- 2. Toujours au moins un administrateur actif : la règle couvre la suppression, la désactivation
--    et le changement de rôle. Un verrou rend la vérification sûre si deux administrateurs agissent
--    en même temps (ex. chacun désactive l'autre).
create or replace function private.keep_one_admin()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if old.role = 'admin' and old.active
     and (tg_op = 'DELETE' or new.role <> 'admin' or not new.active) then
    perform pg_advisory_xact_lock(hashtext('o81.keep_one_admin'));
    if not exists (
      select 1 from public.profiles
      where role = 'admin' and active and id <> old.id
    ) then
      raise exception 'Impossible de retirer le dernier gérant actif';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

revoke execute on function private.keep_one_admin() from public, anon, authenticated;
