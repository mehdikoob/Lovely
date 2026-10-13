-- =============================================================================
-- 8. RPC en SECURITY INVOKER (recommandation du linter Supabase)
-- =============================================================================
-- reopen_day() et lock_month() s'exécutent désormais avec les droits de
-- l'appelant : la RLS s'applique. Seule l'écriture dans le journal d'audit
-- passe par une fonction privée à droits élevés, non exposée par l'API.

create function private.log_action(p_action text, p_table text, p_row_id text, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Action réservée au gérant' using errcode = '42501';
  end if;
  insert into public.audit_log (action, table_name, row_id, reason)
  values (p_action, p_table, p_row_id, p_reason);
end;
$$;

revoke all on function private.log_action(text, text, text, text) from public, anon;
grant execute on function private.log_action(text, text, text, text) to authenticated;

create or replace function public.reopen_day(p_day_id uuid, p_reason text)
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

  perform private.log_action('reopen_day', 'sales_days', p_day_id::text, p_reason);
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

  perform private.log_action('lock_month', 'sales_days', to_char(v_start, 'YYYY-MM'),
                             format('%s journée(s) verrouillée(s)', v_count));
  return v_count;
end;
$$;
