-- =============================================================================
-- Décisions du gérant (15/10/2026) :
--   1. Plus de journal d'audit : enregistrement arrêté et historique supprimé.
--   2. Commandes, lignes et paiements toujours modifiables, quel que soit le statut de la
--      journée (validée ou verrouillée = simples repères). Réouverture possible en un clic,
--      sans motif, y compris pour une journée verrouillée.
-- L'historique des prix (price_history) est conservé : il sert au catalogue, pas à l'audit.
-- =============================================================================

-- 1. Journal d'audit -------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select t.tgname, c.relname
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_proc p on p.oid = t.tgfoid
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'audit_row' and not t.tgisinternal
  loop
    execute format('drop trigger %I on public.%I', r.tgname, r.relname);
  end loop;
end;
$$;

-- 2. Saisie toujours modifiable -------------------------------------------------------------
-- Les gardes des commandes, lignes et paiements restent (cohérence supplément / paiement),
-- mais le statut de la journée ne bloque plus rien.
create or replace function private.assert_day_editable(p_day_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  return;
end;
$$;

-- Cycle des journées : draft → validated → locked reste un repère ; réouverture via reopen_day()
-- depuis « validée » ou « verrouillée ». Les comptages d'une journée validée ou verrouillée restent
-- figés tant qu'elle n'est pas rouverte. Une journée peut être ajoutée dans un mois verrouillé.
create or replace function private.sales_day_lifecycle()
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

  -- UPDATE d'une journée validée ou verrouillée : seul le statut change (réouverture ou verrouillage).
  if old.status in ('validated', 'locked') then
    if (to_jsonb(new) - v_meta) is distinct from (to_jsonb(old) - v_meta) then
      raise exception 'Journée du % % : rouvrir la journée pour modifier les comptages',
        old.service_date, case old.status when 'locked' then 'verrouillée' else 'validée' end;
    end if;

    if new.status = 'draft' then
      if coalesce(current_setting('app.reopening', true), '') <> 'on' then
        raise exception 'Réouverture uniquement via reopen_day()';
      end if;
      new.validated_at := null; new.validated_by := null;
      new.locked_at := null;    new.locked_by := null;
    elsif new.status = 'locked' and old.status = 'validated' then
      if coalesce(current_setting('app.locking_month', true), '') <> 'on' then
        raise exception 'Verrouillage uniquement par mois entier via lock_month()';
      end if;
      new.locked_at := now(); new.locked_by := auth.uid();
    elsif new.status = 'validated' and old.status = 'locked' then
      raise exception 'Une journée verrouillée se rouvre via reopen_day()';
    else
      new.validated_at := old.validated_at; new.validated_by := old.validated_by;
      new.locked_at := old.locked_at;       new.locked_by := old.locked_by;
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

-- Ajustements : toujours en ajout seul, désormais possibles aussi sur une journée verrouillée.
create or replace function private.guard_adjustments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' then
    raise exception 'Un ajustement ne peut être ni modifié ni supprimé : créer un ajustement inverse';
  end if;
  new.author_id := auth.uid();
  return new;
end;
$$;

-- Réouverture : motif facultatif (plus de journal), depuis « validée » ou « verrouillée ».
create or replace function public.reopen_day(p_day_id uuid, p_reason text default null)
returns public.sales_days
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_day public.sales_days;
begin
  if not private.is_admin() then
    raise exception 'Action réservée au gérant' using errcode = '42501';
  end if;

  perform set_config('app.reopening', 'on', true);
  update public.sales_days set status = 'draft'
  where id = p_day_id and status in ('validated', 'locked')
  returning * into v_day;
  perform set_config('app.reopening', '', true);

  if v_day.id is null then
    raise exception 'Journée introuvable ou déjà en brouillon';
  end if;
  return v_day;
end;
$$;

create or replace function public.lock_month(p_year integer, p_month integer)
returns integer
language plpgsql
security invoker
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
  return v_count;
end;
$$;

revoke all on function public.reopen_day(uuid, text) from public, anon;
grant execute on function public.reopen_day(uuid, text) to authenticated;

-- Suppression du journal (historique compris) et de ses fonctions.
drop function private.log_action(text, text, text, text);
drop function private.audit_row();
drop table public.audit_log;
