-- =============================================================================
-- 5. Intégrité des journées (appliquée en base, pas seulement dans l'interface)
-- =============================================================================
-- Cycle de vie : draft → validated → locked
--   - validated → draft : uniquement via public.reopen_day() (motif obligatoire, audité)
--   - validated → locked : uniquement via public.lock_month() (mois entier)
--   - locked : plus aucune modification, ni réouverture, ni ajustement
-- Commandes, lignes et paiements ne sont modifiables que si la journée est en brouillon.

-- Contrôle : la journée doit être en brouillon -------------------------------------
create function private.assert_day_editable(p_day_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.day_status;
  v_date   date;
begin
  if p_day_id is null then
    return;
  end if;
  select status, service_date into v_status, v_date
  from public.sales_days where id = p_day_id;
  if v_status is not null and v_status <> 'draft' then
    raise exception 'Journée du % (%) : saisie non modifiable, corriger par un ajustement', v_date, v_status
      using errcode = 'P0001';
  end if;
end;
$$;

create function private.order_day(p_order_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select sales_day_id from public.orders where id = p_order_id;
$$;

-- Garde sur les commandes ------------------------------------------------------------
create function private.guard_orders()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' then perform private.assert_day_editable(old.sales_day_id); end if;
  if tg_op <> 'DELETE' then perform private.assert_day_editable(new.sales_day_id); end if;
  return coalesce(new, old);
end;
$$;

create trigger orders_guard_day before insert or update or delete on public.orders
  for each row execute function private.guard_orders();

-- Garde sur les lignes -------------------------------------------------------------------
create function private.guard_order_lines()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Lors d'une suppression en cascade, la commande n'existe déjà plus : order_day() renvoie null.
  if tg_op <> 'INSERT' then perform private.assert_day_editable(private.order_day(old.order_id)); end if;
  if tg_op <> 'DELETE' then
    perform private.assert_day_editable(private.order_day(new.order_id));
    if new.parent_line_id is not null and not exists (
      select 1 from public.order_lines
      where id = new.parent_line_id and order_id = new.order_id and parent_line_id is null
    ) then
      raise exception 'Un supplément doit être rattaché à une ligne principale de la même commande';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger order_lines_guard_day before insert or update or delete on public.order_lines
  for each row execute function private.guard_order_lines();

-- Garde sur les paiements -------------------------------------------------------------------
create function private.guard_payments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' then perform private.assert_day_editable(old.sales_day_id); end if;
  if tg_op <> 'DELETE' then
    perform private.assert_day_editable(new.sales_day_id);
    if new.order_id is not null and private.order_day(new.order_id) is distinct from new.sales_day_id then
      raise exception 'Le paiement et sa commande doivent appartenir à la même journée';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger payments_guard_day before insert or update or delete on public.payments
  for each row execute function private.guard_payments();

-- Cycle de vie des journées -------------------------------------------------------------------
create function private.sales_day_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta constant text[] := array[
    'status', 'updated_at', 'validated_at', 'validated_by', 'locked_at', 'locked_by'
  ];
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'Une journée est toujours créée au statut brouillon';
    end if;
    if exists (
      select 1 from public.sales_days
      where status = 'locked'
        and date_trunc('month', service_date) = date_trunc('month', new.service_date)
    ) then
      raise exception 'Le mois de % est verrouillé : impossible d''ajouter une journée', new.service_date;
    end if;
    new.validated_at := null; new.validated_by := null;
    new.locked_at := null;    new.locked_by := null;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'Journée du % (%) : suppression interdite', old.service_date, old.status;
    end if;
    return old;
  end if;

  -- UPDATE
  if old.status = 'locked' then
    raise exception 'Journée du % verrouillée : aucune modification possible', old.service_date;
  end if;

  if old.status = 'validated' then
    if (to_jsonb(new) - v_meta) is distinct from (to_jsonb(old) - v_meta) then
      raise exception 'Journée du % validée : corriger par une ligne d''ajustement', old.service_date;
    end if;

    if new.status = 'draft' then
      if coalesce(current_setting('app.reopen_reason', true), '') = '' then
        raise exception 'Réouverture uniquement via reopen_day() avec un motif';
      end if;
      new.validated_at := null; new.validated_by := null;
    elsif new.status = 'locked' then
      if coalesce(current_setting('app.locking_month', true), '') <> 'on' then
        raise exception 'Verrouillage uniquement par mois entier via lock_month()';
      end if;
      new.locked_at := now(); new.locked_by := auth.uid();
    else
      new.validated_at := old.validated_at; new.validated_by := old.validated_by;
    end if;
    return new;
  end if;

  -- old.status = 'draft'
  if new.status = 'locked' then
    raise exception 'Une journée doit être validée avant d''être verrouillée';
  end if;
  if new.status = 'validated' then
    new.validated_at := now(); new.validated_by := auth.uid();
  else
    new.validated_at := null; new.validated_by := null;
  end if;
  new.locked_at := null; new.locked_by := null;
  return new;
end;
$$;

create trigger sales_days_lifecycle before insert or update or delete on public.sales_days
  for each row execute function private.sales_day_lifecycle();

-- Ajustements : ajout seul, interdits sur une journée verrouillée ----------------------------
create function private.guard_adjustments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.day_status;
begin
  if tg_op <> 'INSERT' then
    raise exception 'Un ajustement ne peut être ni modifié ni supprimé : créer un ajustement inverse';
  end if;
  select status into v_status from public.sales_days where id = new.sales_day_id;
  if v_status = 'locked' then
    raise exception 'Journée verrouillée : ajustement impossible';
  end if;
  new.author_id := auth.uid();
  return new;
end;
$$;

create trigger adjustments_guard before insert or update or delete on public.adjustments
  for each row execute function private.guard_adjustments();

-- Réouverture d'une journée validée (motif obligatoire, audité) ------------------------------
create function public.reopen_day(p_day_id uuid, p_reason text)
returns public.sales_days
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day public.sales_days;
begin
  if not private.is_admin() then
    raise exception 'Action réservée au gérant' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Motif de réouverture obligatoire';
  end if;

  perform set_config('app.reopen_reason', p_reason, true);
  update public.sales_days set status = 'draft'
  where id = p_day_id and status = 'validated'
  returning * into v_day;
  perform set_config('app.reopen_reason', '', true);

  if v_day.id is null then
    raise exception 'Journée introuvable ou non validée';
  end if;

  insert into public.audit_log (action, table_name, row_id, reason)
  values ('reopen_day', 'sales_days', p_day_id::text, p_reason);
  return v_day;
end;
$$;

-- Verrouillage d'un mois entier (toutes les journées saisies doivent être validées) ---------
create function public.lock_month(p_year integer, p_month integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_start date := make_date(p_year, p_month, 1);
  v_end   date := (make_date(p_year, p_month, 1) + interval '1 month')::date;
  v_count integer;
begin
  if not private.is_admin() then
    raise exception 'Action réservée au gérant' using errcode = '42501';
  end if;
  if v_end > (now() at time zone 'Europe/Paris')::date then
    raise exception 'Le mois %-% n''est pas terminé', p_year, lpad(p_month::text, 2, '0');
  end if;
  if exists (
    select 1 from public.sales_days
    where service_date >= v_start and service_date < v_end and status = 'draft'
  ) then
    raise exception 'Des journées du mois sont encore en brouillon : les valider avant de verrouiller';
  end if;

  perform set_config('app.locking_month', 'on', true);
  update public.sales_days set status = 'locked'
  where service_date >= v_start and service_date < v_end and status = 'validated';
  get diagnostics v_count = row_count;
  perform set_config('app.locking_month', '', true);

  insert into public.audit_log (action, table_name, row_id, reason)
  values ('lock_month', 'sales_days', to_char(v_start, 'YYYY-MM'), format('%s journée(s) verrouillée(s)', v_count));
  return v_count;
end;
$$;

revoke all on function public.reopen_day(uuid, text)        from public, anon;
revoke all on function public.lock_month(integer, integer)  from public, anon;
grant execute on function public.reopen_day(uuid, text)       to authenticated;
grant execute on function public.lock_month(integer, integer) to authenticated;
