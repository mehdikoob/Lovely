-- =============================================================================
-- Clôture de l'exercice : verrou réel jusqu'à une date choisie, réouverture confirmée
-- =============================================================================
-- Un exercice clôturé fige tout ce qui est daté jusqu'à sa date de fin : journées (comptages
-- compris), commandes, lignes, paiements, ajustements, achats, mouvements de stock et charges
-- ayant des échéances dans la période. Seul le dernier exercice clôturé peut être rouvert.

create table public.fiscal_years (
  id           uuid primary key default gen_random_uuid(),
  start_date   date not null,
  end_date     date not null,
  closed_at    timestamptz not null default now(),
  closed_by    uuid,
  reopened_at  timestamptz,
  reopened_by  uuid,
  constraint fiscal_years_dates check (end_date >= start_date)
);
create index fiscal_years_end_idx on public.fiscal_years (end_date) where reopened_at is null;

alter table public.fiscal_years enable row level security;
create policy "fiscal_years_select_admin" on public.fiscal_years
  for select to authenticated using ((select private.is_admin()));
-- Aucune écriture directe : uniquement via close_fiscal_year() / reopen_fiscal_year().
revoke all on public.fiscal_years from anon;
revoke insert, update, delete on public.fiscal_years from authenticated;

-- Dernier jour clôturé (null si aucun exercice clôturé).
create function private.closed_through() returns date
language sql stable security definer set search_path = '' as $$
  select max(end_date) from public.fiscal_years where reopened_at is null
$$;

create function private.assert_date_open(p_date date) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_closed date := private.closed_through();
begin
  if p_date is not null and v_closed is not null and p_date <= v_closed then
    raise exception 'Exercice clôturé jusqu''au % : rouvrir l''exercice pour modifier', to_char(v_closed, 'DD/MM/YYYY')
      using errcode = 'P0001';
  end if;
end;
$$;

-- Les gardes existantes des commandes, lignes et paiements passent toutes par ici.
create or replace function private.assert_day_editable(p_day_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_day_id is null then
    return;
  end if;
  perform private.assert_date_open((select service_date from public.sales_days where id = p_day_id));
end;
$$;

-- Journées : création, comptages, validation, suppression.
create function private.guard_sales_days_fiscal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then perform private.assert_date_open(old.service_date); end if;
  if tg_op <> 'DELETE' then perform private.assert_date_open(new.service_date); end if;
  return coalesce(new, old);
end;
$$;
create trigger sales_days_fiscal_guard before insert or update or delete on public.sales_days
  for each row execute function private.guard_sales_days_fiscal();

-- Ajustements (ajout seul) : plus d'ajout dans un exercice clôturé.
create or replace function private.guard_adjustments()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then
    raise exception 'Un ajustement ne peut être ni modifié ni supprimé : créer un ajustement inverse';
  end if;
  perform private.assert_day_editable(new.sales_day_id);
  new.author_id := auth.uid();
  return new;
end;
$$;

-- Achats.
create function private.guard_purchases_fiscal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then perform private.assert_date_open(old.purchase_date); end if;
  if tg_op <> 'DELETE' then perform private.assert_date_open(new.purchase_date); end if;
  return coalesce(new, old);
end;
$$;
create trigger purchases_fiscal_guard before insert or update or delete on public.purchases
  for each row execute function private.guard_purchases_fiscal();

-- Mouvements de stock (ajout seul).
create function private.guard_stock_movements_fiscal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_date_open(new.movement_date);
  return new;
end;
$$;
create trigger stock_movements_fiscal_guard before insert on public.stock_movements
  for each row execute function private.guard_stock_movements_fiscal();

-- Charges : une charge qui a des échéances dans l'exercice clôturé ne change plus, sauf pour
-- fixer (ou retirer) sa date de fin après la clôture, ou modifier sa note.
create function private.guard_charges_fiscal() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_closed date := private.closed_through();
  v_free constant text[] := array['end_date', 'note', 'sort_order', 'updated_at'];
begin
  if v_closed is null then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    perform private.assert_date_open(new.start_date);
    return new;
  end if;
  if old.start_date > v_closed then
    if tg_op = 'UPDATE' then perform private.assert_date_open(new.start_date); end if;
    return coalesce(new, old);
  end if;
  -- Charge commencée dans l'exercice clôturé
  if tg_op = 'DELETE'
     or (to_jsonb(new) - v_free) is distinct from (to_jsonb(old) - v_free)
     or (new.end_date is not null and new.end_date <= v_closed)
     or (old.end_date is not null and old.end_date <= v_closed and new.end_date is distinct from old.end_date) then
    raise exception 'Charge « % » : elle compte dans l''exercice clôturé jusqu''au %. Seule sa date de fin (après la clôture) peut changer',
      old.label, to_char(v_closed, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger charges_fiscal_guard before insert or update or delete on public.charges
  for each row execute function private.guard_charges_fiscal();

revoke execute on function private.closed_through(), private.assert_date_open(date), private.guard_sales_days_fiscal(),
  private.guard_purchases_fiscal(), private.guard_stock_movements_fiscal(), private.guard_charges_fiscal()
  from public, anon, authenticated;

-- RPC : clôturer l'exercice jusqu'à p_end (inclus). Le début suit la clôture précédente ;
-- pour le tout premier exercice, il est choisi (p_start).
create function public.close_fiscal_year(p_end date, p_start date default null)
returns public.fiscal_years
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_prev  date;
  v_start date;
  v_today date := (now() at time zone 'Europe/Paris')::date;
  v_row   public.fiscal_years;
begin
  if not private.is_admin() then
    raise exception 'Action réservée au gérant';
  end if;
  perform pg_advisory_xact_lock(hashtext('o81.fiscal_years'));
  if p_end is null then
    raise exception 'Date de clôture manquante';
  end if;
  if p_end >= v_today then
    raise exception 'La date de clôture doit être passée (au plus tard hier)';
  end if;

  v_prev := private.closed_through();
  if v_prev is not null then
    if p_end <= v_prev then
      raise exception 'Exercice déjà clôturé jusqu''au %', to_char(v_prev, 'DD/MM/YYYY');
    end if;
    v_start := v_prev + 1;
  else
    if p_start is null then
      raise exception 'Date de début du premier exercice manquante';
    end if;
    v_start := p_start;
  end if;
  if v_start > p_end then
    raise exception 'La date de début doit précéder la date de clôture';
  end if;

  insert into public.fiscal_years (start_date, end_date, closed_by)
  values (v_start, p_end, auth.uid())
  returning * into v_row;
  return v_row;
end;
$$;

-- RPC : rouvrir le dernier exercice clôturé (les précédents restent clôturés).
create function public.reopen_fiscal_year(p_id uuid)
returns public.fiscal_years
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row public.fiscal_years;
begin
  if not private.is_admin() then
    raise exception 'Action réservée au gérant';
  end if;
  perform pg_advisory_xact_lock(hashtext('o81.fiscal_years'));
  select * into v_row from public.fiscal_years where id = p_id and reopened_at is null;
  if not found then
    raise exception 'Exercice introuvable ou déjà rouvert';
  end if;
  if v_row.end_date <> private.closed_through() then
    raise exception 'Seul le dernier exercice clôturé peut être rouvert';
  end if;
  update public.fiscal_years set reopened_at = now(), reopened_by = auth.uid()
  where id = p_id
  returning * into v_row;
  return v_row;
end;
$$;

revoke execute on function public.close_fiscal_year(date, date), public.reopen_fiscal_year(uuid) from public, anon;
grant execute on function public.close_fiscal_year(date, date), public.reopen_fiscal_year(uuid) to authenticated;
