-- =============================================================================
-- Double authentification obligatoire (code TOTP) + appareils de confiance 30 jours
-- =============================================================================
-- Un administrateur n'accède aux données que si sa session :
--   a) a validé un code TOTP depuis moins de 30 jours (JWT aal2, méthode totp dans amr), ou
--   b) a été rattachée à un appareil de confiance encore valide (30 jours après le code).
-- Un appareil de confiance est un jeton aléatoire gardé par le navigateur ; la base n'en garde
-- que l'empreinte SHA-256. Réinitialiser la double authentification d'un compte (nouveau
-- facteur) rend caducs ses anciens appareils.

create table private.trusted_devices (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  token_hash  text not null unique,
  label       text not null default '',
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index trusted_devices_user_idx on private.trusted_devices (user_id);

create table private.trusted_sessions (
  session_id  uuid primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  device_id   uuid not null references private.trusted_devices (id) on delete cascade,
  expires_at  timestamptz not null
);
create index trusted_sessions_user_idx on private.trusted_sessions (user_id);

alter table private.trusted_devices enable row level security;
alter table private.trusted_sessions enable row level security;
revoke all on private.trusted_devices, private.trusted_sessions from public, anon, authenticated;

-- Durée de confiance (code TOTP ou appareil).
create function private.mfa_trust_window() returns interval
language sql immutable set search_path = '' as $$ select interval '30 days' $$;

-- Date de la dernière (ré)inscription d'un facteur vérifié : les appareils plus anciens sont caducs.
create function private.mfa_enrolled_at(p_user uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select max(f.created_at) from auth.mfa_factors f
  where f.user_id = p_user and f.status = 'verified'
$$;

-- La session courante a-t-elle passé la double authentification ?
create function private.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    (
      coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      and exists (
        select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
        where a ->> 'method' = 'totp'
          and (a ->> 'timestamp')::bigint > extract(epoch from now() - private.mfa_trust_window())
      )
    )
    or exists (
      select 1
      from private.trusted_sessions s
      join private.trusted_devices d on d.id = s.device_id
      where s.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
        and s.user_id = auth.uid()
        and s.expires_at > now()
        and d.expires_at > now()
        and d.created_at >= private.mfa_enrolled_at(auth.uid())
    )
  )
$$;

-- Contrôle de rôle de toutes les politiques RLS et RPC : désormais double authentification comprise.
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.active
  ) and private.mfa_ok();
$$;

revoke execute on function private.mfa_trust_window(), private.mfa_enrolled_at(uuid), private.mfa_ok()
  from public, anon, authenticated;
grant execute on function private.is_admin() to authenticated;

-- RPC : la session courante a-t-elle accès aux données ? (écran de connexion, fonction manage-users)
create function public.mfa_satisfied() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.mfa_ok()
$$;

-- RPC : juste après un code TOTP validé, faire confiance à cet appareil pendant 30 jours.
-- Renvoie le jeton à garder dans le navigateur (jamais stocké en clair en base).
create function public.trust_device(p_label text default '') returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_session uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_token   text;
  v_device  uuid;
  v_until   timestamptz := now() + private.mfa_trust_window();
begin
  if v_user is null or v_session is null then
    raise exception 'Session invalide';
  end if;
  -- Seul un code TOTP tout juste validé ouvre la confiance (un appareil de confiance ne se prolonge pas lui-même).
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' or not private.mfa_ok() then
    raise exception 'Code de double authentification requis';
  end if;

  delete from private.trusted_devices where user_id = v_user and expires_at <= now();

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.trusted_devices (user_id, token_hash, label, expires_at)
  values (v_user, encode(extensions.digest(v_token, 'sha256'), 'hex'), left(coalesce(p_label, ''), 80), v_until)
  returning id into v_device;

  insert into private.trusted_sessions (session_id, user_id, device_id, expires_at)
  values (v_session, v_user, v_device, v_until)
  on conflict (session_id) do update set device_id = excluded.device_id, expires_at = excluded.expires_at;

  return v_token;
end;
$$;

-- RPC : nouvelle connexion (mot de passe) depuis un appareil de confiance : rattache la session.
create function public.resume_trusted_device(p_token text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user    uuid := auth.uid();
  v_session uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_device  private.trusted_devices;
begin
  if v_user is null or v_session is null or coalesce(p_token, '') = '' then
    return false;
  end if;

  select * into v_device from private.trusted_devices d
  where d.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and d.user_id = v_user
    and d.expires_at > now()
    and d.created_at >= private.mfa_enrolled_at(v_user);
  if not found then
    return false;
  end if;

  delete from private.trusted_sessions where user_id = v_user and expires_at <= now();
  insert into private.trusted_sessions (session_id, user_id, device_id, expires_at)
  values (v_session, v_user, v_device.id, v_device.expires_at)
  on conflict (session_id) do update set device_id = excluded.device_id, expires_at = excluded.expires_at;
  return true;
end;
$$;

-- RPC : oublier tous ses appareils de confiance (appareil perdu ou volé). Le code sera redemandé partout.
create function public.forget_trusted_devices() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'Session invalide';
  end if;
  delete from private.trusted_devices where user_id = auth.uid();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.mfa_satisfied(), public.trust_device(text),
  public.resume_trusted_device(text), public.forget_trusted_devices() from public, anon;
grant execute on function public.mfa_satisfied(), public.trust_device(text),
  public.resume_trusted_device(text), public.forget_trusted_devices() to authenticated;
