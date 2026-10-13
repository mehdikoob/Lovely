-- =============================================================================
-- 2. Utilisateurs, paramètres, appareils, journal d'audit
-- =============================================================================

-- Profils ---------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  role         public.user_role not null default 'employee',
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Contrôle de rôle utilisé par toutes les politiques RLS.
create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.active
  );
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- Création automatique du profil : le premier compte devient gérant (admin),
-- les suivants sont "employee" et n'ont aucun accès en V1.
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1), ''),
    case when exists (select 1 from public.profiles where role = 'admin')
         then 'employee'::public.user_role
         else 'admin'::public.user_role end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Garde-fou : impossible de retirer le dernier gérant actif.
create function private.keep_one_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'admin' and old.active
     and (tg_op = 'DELETE' or new.role <> 'admin' or not new.active)
     and not exists (
       select 1 from public.profiles
       where role = 'admin' and active and id <> old.id
     ) then
    raise exception 'Impossible de retirer le dernier gérant actif';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger profiles_keep_one_admin
  before update or delete on public.profiles
  for each row execute function private.keep_one_admin();

-- Paramètres (une seule ligne) ------------------------------------------------
create table public.settings (
  id                          boolean primary key default true check (id),
  vat_regime                  public.vat_regime not null default 'franchise',
  discrepancy_threshold_cents integer not null default 500 check (discrepancy_threshold_cents >= 0),
  default_cash_float_cents    integer not null default 0 check (default_cash_float_cents >= 0),
  cash_count_includes_float   boolean not null default true,
  timezone                    text not null default 'Europe/Paris',
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);

insert into public.settings default values;

-- Appareils autorisés (préparation V2 tablette) --------------------------------
create table public.devices (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  profile_id   uuid references public.profiles (id) on delete set null,
  last_seen_at timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index devices_profile_idx on public.devices (profile_id);

-- Journal d'audit (ajout seul) -------------------------------------------------
create table public.audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor_id   uuid default auth.uid(),
  action     text not null,
  table_name text not null,
  row_id     text,
  before     jsonb,
  after      jsonb,
  reason     text
);

create index audit_log_row_idx on public.audit_log (table_name, row_id);
create index audit_log_at_idx  on public.audit_log (at desc);

-- Trigger générique : qui, quoi, quand, avant/après.
create function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after  jsonb;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_before := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_after  := to_jsonb(new); end if;

  -- Ignore les mises à jour sans changement réel.
  if tg_op = 'UPDATE' and (v_before - 'updated_at') = (v_after - 'updated_at') then
    return null;
  end if;

  insert into public.audit_log (action, table_name, row_id, before, after)
  values (lower(tg_op), tg_table_name, coalesce(v_after, v_before) ->> 'id', v_before, v_after);
  return null;
end;
$$;

-- Interdit toute modification / suppression (tables en ajout seul).
create function private.forbid_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Table % en ajout seul : modification et suppression interdites', tg_table_name;
end;
$$;

create trigger audit_log_append_only
  before update or delete on public.audit_log
  for each row execute function private.forbid_change();

-- Triggers communs --------------------------------------------------------------
create trigger profiles_updated_at before update on public.profiles for each row execute function private.set_updated_at();
create trigger settings_updated_at before update on public.settings for each row execute function private.set_updated_at();
create trigger devices_updated_at  before update on public.devices  for each row execute function private.set_updated_at();

create trigger profiles_audit after insert or update or delete on public.profiles for each row execute function private.audit_row();
create trigger settings_audit after insert or update or delete on public.settings for each row execute function private.audit_row();
create trigger devices_audit  after insert or update or delete on public.devices  for each row execute function private.audit_row();
