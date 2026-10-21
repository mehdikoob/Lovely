-- Numérotation #MMNNNN : une commande supprimée alors qu'elle est la dernière du mois rend son numéro,
-- qui sera donné à la commande suivante (pas de trou après une saisie par erreur).
-- Une commande plus ancienne supprimée laisse un trou : les commandes déjà enregistrées ne sont
-- jamais renumérotées. Les identifiants internes (UUID) ne changent jamais.
create or replace function private.release_order_number()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_last integer;
begin
  if old.number_month is null or old.number_seq is null then
    return old;
  end if;
  -- Verrou sur le compteur du mois (même verrou que l'attribution d'un numéro).
  select last_value into v_last from private.order_counters where month = old.number_month for update;
  if v_last is not null and old.number_seq >= v_last then
    update private.order_counters
       set last_value = coalesce((select max(number_seq) from public.orders where number_month = old.number_month), 0)
     where month = old.number_month;
  end if;
  return old;
end;
$$;

revoke execute on function private.release_order_number() from public, anon, authenticated;

create trigger orders_release_number
after delete on public.orders
for each row execute function private.release_order_number();
