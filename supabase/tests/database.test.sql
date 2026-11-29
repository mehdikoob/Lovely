-- =============================================================================
-- Tests pgTAP de la base O'81 : RLS, cycle des journées, RPC, vues, achats, stock, charges
-- =============================================================================
-- Exécution :
--   - en local (Docker) : npx supabase test db
--   - sur le projet distant : coller ce fichier dans le SQL editor (tout est annulé par le ROLLBACK final)
-- Style xUnit : chaque fonction tests.test_* s'exécute dans son propre point de sauvegarde,
-- après tests.setup_fixtures(), puis est annulée. Aucune donnée ne subsiste.
-- Les données de test utilisent janvier 2020 pour ne jamais croiser de vraies journées.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

create schema tests;

-- Identités de test ---------------------------------------------------------------------------
create function tests.admin() returns uuid language sql immutable as $$ select '00000000-0000-4000-8000-0000000000a1'::uuid $$;
create function tests.employee() returns uuid language sql immutable as $$ select '00000000-0000-4000-8000-0000000000e1'::uuid $$;
create function tests.crispy() returns uuid language sql stable as $$
  select id from public.products where name = 'Crispy' and kind = 'item'
$$;
create function tests.cash() returns uuid language sql stable as $$
  select id from public.payment_methods where kind = 'cash' order by sort_order limit 1
$$;

-- Jeton d'un administrateur connecté avec double authentification (code TOTP validé à l'instant).
create function tests.claims(p_user uuid) returns text language sql stable as $$
  select json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2',
    'session_id', '00000000-0000-4000-8000-00000000c0de',
    'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text
$$;

-- Exécute une requête sous l'identité donnée (null = visiteur anonyme).
-- Renvoie 'OK' ou le message d'erreur ; le rôle est toujours rétabli.
create function tests.try_as(p_user uuid, p_sql text) returns text language plpgsql as $$
declare
  v_result text;
begin
  if p_user is null then
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'set local role anon';
  else
    perform set_config('request.jwt.claims', tests.claims(p_user), true);
    execute 'set local role authenticated';
  end if;
  begin
    execute p_sql;
    v_result := 'OK';
  exception when others then
    v_result := sqlerrm;
  end;
  execute 'reset role';
  return v_result;
end;
$$;

-- Nombre de lignes renvoyées (SELECT) ou modifiées (UPDATE/DELETE) sous une identité.
create function tests.rows_as(p_user uuid, p_sql text) returns bigint language plpgsql as $$
declare
  v_count bigint;
begin
  perform set_config('request.jwt.claims', tests.claims(p_user), true);
  execute 'set local role authenticated';
  if p_sql ~* '^\s*select' then
    execute format('select count(*) from (%s) q', p_sql) into v_count;
  else
    execute p_sql;
    get diagnostics v_count = row_count;
  end if;
  execute 'reset role';
  return v_count;
end;
$$;

-- Ligne de commande au format attendu par save_order (totaux déjà calculés).
create function tests.line(p_id uuid, p_parent uuid, p_name text, p_ttc integer, p_type text default 'sale')
returns jsonb language sql as $$
  select jsonb_build_object(
    'id', p_id, 'parent_line_id', p_parent, 'line_type', p_type, 'product_id', null, 'variant_id', null,
    'offer_id', null, 'quantity', 1, 'is_menu', false, 'product_name', p_name, 'variant_name', null,
    'unit_price_cents', abs(p_ttc), 'menu_supplement_cents', 0, 'vat_rate_bp', 0,
    'total_ttc_cents', p_ttc, 'total_ht_cents', p_ttc, 'total_vat_cents', 0,
    'catalog_value_cents', case when p_type = 'discount' then 0 else abs(p_ttc) end)
$$;

create function tests.order_json(p_id uuid, p_status text default 'served', p_mode text default 'order')
returns jsonb language sql as $$
  select jsonb_build_object('id', p_id, 'entry_mode', p_mode, 'service_mode', 'takeaway',
                            'channel', 'direct', 'status', p_status, 'note', '')
$$;

-- Enregistre une commande simple (6,50 € en espèces) comme le gérant de test.
create function tests.simple_order(p_date date, p_order uuid) returns text language sql as $$
  select tests.try_as(tests.admin(), format(
    'select public.save_order(%L::date, %L::jsonb, %L::jsonb, %L::jsonb)',
    p_date,
    tests.order_json(p_order),
    jsonb_build_array(tests.line(gen_random_uuid(), null, 'Crispy', 650)),
    jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'payment_method_id', tests.cash(), 'amount_cents', 650))
  ))
$$;

create function tests.day_id(p_date date) returns uuid language sql stable as $$
  select id from public.sales_days where service_date = p_date
$$;

-- Comptes de test : un gérant (promu admin) et un employé (sans accès).
create function tests.setup_fixtures() returns setof text language plpgsql as $$
begin
  insert into auth.users (id, email, aud, role) values
    (tests.admin(),    'test-admin@lovelyfood81.test',    'authenticated', 'authenticated'),
    (tests.employee(), 'test-employee@lovelyfood81.test', 'authenticated', 'authenticated');
  update public.profiles set role = 'admin' where id = tests.admin();
  update public.profiles set role = 'employee' where id = tests.employee();
  return;
end;
$$;

-- =============================================================================
-- 1. Sécurité : RLS et droits
-- =============================================================================

create function tests.test_01_rls_enabled_everywhere() returns setof text language plpgsql as $$
begin
  return next is(
    (select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity), 0,
    'RLS activée sur toutes les tables du schéma public');
  return next is(
    (select count(*)::int from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'), 0,
    'aucun droit pour le rôle anonyme sur les tables et vues');
  return next is(
    (select count(*)::int from pg_views v join pg_class c on c.relname = v.viewname and c.relnamespace = 'public'::regnamespace
      where v.schemaname = 'public' and not coalesce('security_invoker=true' = any(c.reloptions), false)), 0,
    'toutes les vues appliquent la RLS de l''appelant (security_invoker)');
end;
$$;

create function tests.test_02_anon_has_no_access() returns setof text language plpgsql as $$
declare
  t text;
begin
  foreach t in array array['products', 'categories', 'orders', 'order_lines', 'payments', 'sales_days',
                           'adjustments', 'settings', 'profiles', 'v_day_summary'] loop
    return next matches(tests.try_as(null, format('select * from public.%I', t)), 'permission denied',
      format('anonyme : lecture de %s refusée', t));
  end loop;
  return next matches(
    tests.try_as(null, $q$select public.save_order('2020-01-15', '{}', '[]', '[]')$q$), 'permission denied',
    'anonyme : save_order refusé');
end;
$$;

create function tests.test_03_employee_has_no_access() returns setof text language plpgsql as $$
begin
  return next is(tests.rows_as(tests.employee(), 'select * from public.products'), 0::bigint,
    'employé : ne voit aucun produit');
  return next is(tests.rows_as(tests.employee(), 'update public.products set price_cents = 1'), 0::bigint,
    'employé : ne peut pas modifier le catalogue');
  return next is(tests.rows_as(tests.employee(), 'select * from public.profiles'), 1::bigint,
    'employé : ne voit que son propre profil');
  return next matches(
    tests.try_as(tests.employee(), $q$insert into public.sales_days (service_date) values ('2020-01-15')$q$),
    'row-level security', 'employé : ne peut pas créer de journée');
  return next matches(tests.try_as(tests.employee(), 'select public.lock_month(2020, 1)'), 'réservée au gérant',
    'employé : lock_month refusé');
  return next matches(
    tests.try_as(tests.employee(), format('select public.reopen_day(%L, %L)', gen_random_uuid(), 'motif')),
    'réservée au gérant', 'employé : reopen_day refusé');
  return next matches(
    tests.try_as(tests.employee(), $q$select public.save_order('2020-01-15', '{}', '[]', '[]')$q$),
    'réservée au gérant', 'employé : save_order refusé');
  return next matches(
    tests.try_as(tests.employee(), $q$select public.set_day_payments('2020-01-15', '[]')$q$),
    'réservée au gérant', 'employé : set_day_payments refusé');
end;
$$;

create function tests.test_04_admin_access_and_profiles() returns setof text language plpgsql as $$
begin
  return next ok(tests.rows_as(tests.admin(), 'select * from public.products') > 0, 'gérant : voit le catalogue');
  return next matches(
    tests.try_as(tests.admin(), format('insert into public.price_history (product_id, price_cents) values (%L, 1)', tests.crispy())),
    'row-level security', 'gérant : l''historique des prix ne s''écrit que par trigger');

  -- Nouveau compte : employé tant qu'un gérant existe
  insert into auth.users (id, email, aud, role)
  values ('00000000-0000-4000-8000-0000000000b2', 'nouveau@lovelyfood81.test', 'authenticated', 'authenticated');
  return next is((select role::text from public.profiles where id = '00000000-0000-4000-8000-0000000000b2'), 'employee',
    'un nouveau compte devient employé (sans accès) quand un gérant existe');

  -- Impossible de retirer le dernier gérant actif
  update public.profiles set role = 'employee' where role = 'admin' and id <> tests.admin();
  return next throws_ok(
    format('update public.profiles set role = %L where id = %L', 'employee', tests.admin()),
    'P0001', 'Impossible de retirer le dernier gérant actif',
    'le dernier gérant actif ne peut pas être rétrogradé');
end;
$$;

create function tests.test_04b_user_deletion_keeps_one_admin() returns setof text language plpgsql as $$
declare
  v_other constant uuid := '00000000-0000-4000-8000-0000000000a2';
begin
  -- Seul administrateur actif : ni suppression, ni désactivation
  update public.profiles set role = 'employee' where role = 'admin' and id <> tests.admin();
  return next throws_ok(format('delete from auth.users where id = %L', tests.admin()),
    'P0001', 'Impossible de retirer le dernier gérant actif', 'le dernier administrateur ne peut pas être supprimé');
  return next throws_ok(format('update public.profiles set active = false where id = %L', tests.admin()),
    'P0001', 'Impossible de retirer le dernier gérant actif', 'le dernier administrateur ne peut pas être désactivé');

  -- Un second administrateur saisit une commande, puis son compte est supprimé : la commande reste
  insert into auth.users (id, email, aud, role) values (v_other, 'second@o81.test', 'authenticated', 'authenticated');
  update public.profiles set role = 'admin' where id = v_other;
  return next is(tests.try_as(v_other, format(
    'select public.save_order(%L::date, %L::jsonb, %L::jsonb, %L::jsonb)',
    '2020-01-20', tests.order_json(gen_random_uuid()),
    jsonb_build_array(tests.line(gen_random_uuid(), null, 'Crispy', 650)),
    jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'payment_method_id', tests.cash(), 'amount_cents', 650)))),
    'OK', 'le second administrateur enregistre une commande');
  return next is((select count(*)::int from public.orders where created_by = v_other), 1, 'le second administrateur a saisi une commande');
  return next lives_ok(format('delete from auth.users where id = %L', v_other), 'un administrateur qui a saisi des données peut être supprimé');
  return next is((select count(*)::int from public.orders where created_by = v_other), 1, 'ses commandes sont conservées');
  return next is((select count(*)::int from public.profiles where role = 'admin' and active), 1, 'il reste un administrateur actif');
end;
$$;

-- Double authentification : jeton sur mesure (aal, date du code TOTP, session).
create function tests.mfa_claims(p_user uuid, p_aal text, p_totp_age interval, p_session uuid) returns text
language sql stable as $$
  select json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal, 'session_id', p_session,
    'amr', case when p_totp_age is null
      then json_build_array(json_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint))
      else json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now() - p_totp_age)::bigint))
    end)::text
$$;

-- Évalue une expression SQL sous un jeton donné ; renvoie sa valeur texte ou le message d'erreur.
create function tests.eval_claims(p_claims text, p_expr text) returns text language plpgsql as $$
declare
  v_result text;
begin
  perform set_config('request.jwt.claims', p_claims, true);
  execute 'set local role authenticated';
  begin
    execute 'select (' || p_expr || ')::text' into v_result;
  exception when others then
    v_result := sqlerrm;
  end;
  execute 'reset role';
  return v_result;
end;
$$;

create function tests.test_04c_mfa_and_trusted_devices() returns setof text language plpgsql as $$
declare
  v_s1 constant uuid := '00000000-0000-4000-8000-0000000005a1';
  v_s2 constant uuid := '00000000-0000-4000-8000-0000000005a2';
  v_s3 constant uuid := '00000000-0000-4000-8000-0000000005a3';
  v_token text;
begin
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), tests.admin(), 'test', 'totp', 'verified', now() - interval '1 hour', now());

  -- Mot de passe seul : aucune donnée, profil lisible
  return next is(tests.eval_claims(tests.mfa_claims(tests.admin(), 'aal1', null, v_s1),
    '(select count(*) from public.products)'), '0', 'mot de passe seul : aucune donnée visible');
  return next is(tests.eval_claims(tests.mfa_claims(tests.admin(), 'aal1', null, v_s1),
    '(select count(*) from public.profiles where id = auth.uid())'), '1', 'mot de passe seul : son propre profil reste lisible');
  return next is(tests.eval_claims(tests.mfa_claims(tests.admin(), 'aal1', null, v_s1), 'public.mfa_satisfied()'),
    'false', 'mot de passe seul : double authentification non satisfaite');
  return next is(tests.eval_claims(tests.mfa_claims(tests.admin(), 'aal1', null, v_s1), 'public.trust_device(''x'')'),
    'Code de double authentification requis', 'mot de passe seul : impossible de déclarer un appareil de confiance');

  -- Code TOTP : accès, mais plus au-delà de 30 jours
  return next ok(tests.eval_claims(tests.mfa_claims(tests.admin(), 'aal2', interval '1 minute', v_s1),
    '(select count(*) from public.products)')::int > 0, 'code validé : catalogue visible');
  return next is(tests.eval_claims(tests.mfa_claims(tests.admin(), 'aal2', interval '31 days', v_s1),
    '(select count(*) from public.products)'), '0', 'code validé il y a plus de 30 jours : accès coupé');

  -- Appareil de confiance : nouvelle session sans code
  v_token := tests.eval_claims(tests.mfa_claims(tests.admin(), 'aal2', interval '1 minute', v_s1), 'public.trust_device(''Tablette'')');
  return next is(length(v_token), 64, 'appareil de confiance : jeton aléatoire de 32 octets');
  return next is((select count(*)::int from private.trusted_devices where token_hash = v_token), 0, 'le jeton n''est pas stocké en clair');
  return next is(tests.eval_claims(tests.mfa_claims(tests.admin(), 'aal1', null, v_s2),
    format('public.resume_trusted_device(%L)', 'mauvais-jeton')), 'false', 'mauvais jeton refusé');
  return next is(tests.eval_claims(tests.mfa_claims(tests.admin(), 'aal1', null, v_s2),
    format('public.resume_trusted_device(%L)', v_token)), 'true', 'bon jeton : session rattachée à l''appareil');
  return next ok(tests.eval_claims(tests.mfa_claims(tests.admin(), 'aal1', null, v_s2),
    '(select count(*) from public.products)')::int > 0, 'appareil de confiance : accès sans code');
  return next is(tests.eval_claims(tests.mfa_claims(tests.admin(), 'aal1', null, v_s2), 'public.trust_device(''x'')'),
    'Code de double authentification requis', 'un appareil de confiance ne se prolonge pas lui-même');
  return next is(tests.eval_claims(tests.mfa_claims(tests.employee(), 'aal1', null, v_s3),
    format('public.resume_trusted_device(%L)', v_token)), 'false', 'le jeton d''un autre compte est refusé');

  -- Au-delà de 30 jours : code redemandé
  update private.trusted_devices set expires_at = now() - interval '1 second' where user_id = tests.admin();
  return next is(tests.eval_claims(tests.mfa_claims(tests.admin(), 'aal1', null, v_s2),
    '(select count(*) from public.products)'), '0', 'appareil expiré : accès coupé');
  update private.trusted_devices set expires_at = now() + interval '1 day' where user_id = tests.admin();

  -- Réinitialisation de la double authentification : anciens appareils caducs
  update auth.mfa_factors set created_at = now() + interval '1 second' where user_id = tests.admin();
  return next is(tests.eval_claims(tests.mfa_claims(tests.admin(), 'aal1', null, v_s2),
    '(select count(*) from public.products)'), '0', 'nouveau facteur : les anciens appareils ne suffisent plus');
  update auth.mfa_factors set created_at = now() - interval '1 hour' where user_id = tests.admin();

  -- Oublier ses appareils
  return next is(tests.eval_claims(tests.mfa_claims(tests.admin(), 'aal1', null, v_s2), 'public.forget_trusted_devices()'),
    '1', 'oublier ses appareils de confiance');
  return next is(tests.eval_claims(tests.mfa_claims(tests.admin(), 'aal1', null, v_s2),
    '(select count(*) from public.products)'), '0', 'appareils oubliés : code redemandé');

  -- Visiteur anonyme
  return next is(tests.try_as(null, 'select public.mfa_satisfied()'), 'permission denied for function mfa_satisfied',
    'visiteur anonyme : RPC interdite');
end;
$$;

-- =============================================================================
-- 2. Cycle de vie des journées
-- =============================================================================

create function tests.test_05_validated_day_keeps_orders_editable() returns setof text language plpgsql as $$
declare
  v_order uuid := gen_random_uuid();
  v_day uuid;
begin
  return next is(tests.simple_order('2020-01-15', v_order), 'OK', 'saisie d''une commande sur une journée en brouillon');
  v_day := tests.day_id('2020-01-15');

  return next is(
    tests.try_as(tests.admin(), format(
      'update public.sales_days set status = %L, cash_counted_cents = 650 where id = %L', 'validated', v_day)),
    'OK', 'validation de la journée');
  return next ok((select validated_at is not null and validated_by = tests.admin() from public.sales_days where id = v_day),
    'validated_at et validated_by renseignés par la base');

  -- Décision du gérant (15/10/2026) : les commandes restent modifiables après validation.
  return next is(tests.simple_order('2020-01-15', gen_random_uuid()), 'OK', 'journée validée : ajout de commande possible');
  return next is(tests.simple_order('2020-01-15', v_order), 'OK', 'journée validée : modification de commande possible');
  return next is(
    tests.try_as(tests.admin(), format('update public.order_lines set quantity = 2 where order_id = %L', v_order)),
    'OK', 'journée validée : modification de ligne possible');
  return next is(tests.try_as(tests.admin(), format('delete from public.orders where id = %L', v_order)),
    'OK', 'journée validée : suppression de commande possible');

  return next matches(
    tests.try_as(tests.admin(), format('update public.sales_days set cash_counted_cents = 1 where id = %L', v_day)),
    'rouvrir la journée', 'journée validée : comptages figés tant qu''elle n''est pas rouverte');
  return next matches(
    tests.try_as(tests.admin(), format('update public.sales_days set status = %L where id = %L', 'draft', v_day)),
    'reopen_day', 'journée validée : retour en brouillon direct refusé');
  return next matches(
    tests.try_as(tests.admin(), format('update public.sales_days set status = %L where id = %L', 'locked', v_day)),
    'lock_month', 'journée validée : verrouillage direct refusé');
  return next matches(tests.try_as(tests.admin(), format('delete from public.sales_days where id = %L', v_day)),
    'suppression interdite', 'journée validée : suppression refusée');
end;
$$;

create function tests.test_06_draft_rules() returns setof text language plpgsql as $$
begin
  return next matches(
    tests.try_as(tests.admin(), $q$insert into public.sales_days (service_date, status) values ('2020-01-16', 'validated')$q$),
    'toujours créée au statut brouillon', 'une journée naît toujours en brouillon');
  return next is(
    tests.try_as(tests.admin(), $q$insert into public.sales_days (service_date) values ('2020-01-16')$q$), 'OK',
    'création d''une journée en brouillon');
  return next matches(
    tests.try_as(tests.admin(), $q$update public.sales_days set status = 'locked' where service_date = '2020-01-16'$q$),
    'validée avant d''être verrouillée', 'brouillon → verrouillée refusé');
  return next is(
    tests.try_as(tests.admin(), $q$delete from public.sales_days where service_date = '2020-01-16'$q$), 'OK',
    'une journée vide en brouillon peut être supprimée');
end;
$$;

create function tests.test_07_reopen_day() returns setof text language plpgsql as $$
declare
  v_day uuid;
begin
  perform tests.simple_order('2020-01-15', gen_random_uuid());
  v_day := tests.day_id('2020-01-15');
  perform tests.try_as(tests.admin(), format('update public.sales_days set status = %L where id = %L', 'validated', v_day));

  return next is(tests.try_as(tests.admin(), format('select public.reopen_day(%L)', v_day)),
    'OK', 'réouverture en un clic, sans motif');
  return next is((select status::text from public.sales_days where id = v_day), 'draft', 'la journée repasse en brouillon');
  return next ok((select validated_at is null from public.sales_days where id = v_day), 'validated_at effacé');
  return next is(
    tests.try_as(tests.admin(), format('update public.sales_days set cash_counted_cents = 700 where id = %L', v_day)),
    'OK', 'comptages de nouveau modifiables');
  return next matches(tests.try_as(tests.admin(), format('select public.reopen_day(%L)', v_day)),
    'déjà en brouillon', 'une journée en brouillon ne se rouvre pas');
end;
$$;

create function tests.test_08_lock_month() returns setof text language plpgsql as $$
declare
  v_day uuid;
begin
  return next matches(
    tests.try_as(tests.admin(), format('select public.lock_month(%s, %s)',
      extract(year from now() at time zone 'Europe/Paris'), extract(month from now() at time zone 'Europe/Paris'))),
    'n''est pas terminé', 'le mois en cours ne peut pas être verrouillé');

  perform tests.simple_order('2020-01-15', gen_random_uuid());
  v_day := tests.day_id('2020-01-15');
  return next matches(tests.try_as(tests.admin(), 'select public.lock_month(2020, 1)'), 'encore en brouillon',
    'verrouillage refusé tant qu''une journée du mois est en brouillon');

  perform tests.try_as(tests.admin(), format('update public.sales_days set status = %L where id = %L', 'validated', v_day));
  return next is(tests.try_as(tests.admin(), 'select public.lock_month(2020, 1)'), 'OK', 'verrouillage du mois terminé');
  return next is((select status::text from public.sales_days where id = v_day), 'locked', 'la journée est verrouillée');

  -- Verrouillage = repère « mois clôturé » : la saisie reste modifiable.
  return next is(tests.simple_order('2020-01-15', gen_random_uuid()), 'OK', 'journée verrouillée : commandes toujours modifiables');
  return next is(
    tests.try_as(tests.admin(), format(
      'insert into public.adjustments (sales_day_id, kind, amount_cents, amount_ht_cents, amount_vat_cents, reason) values (%L, %L, 100, 100, 0, %L)',
      v_day, 'sale', 'Test')),
    'OK', 'journée verrouillée : ajustement possible');
  return next is(
    tests.try_as(tests.admin(), $q$insert into public.sales_days (service_date) values ('2020-01-20')$q$),
    'OK', 'mois verrouillé : une nouvelle journée peut être ajoutée');
  return next matches(
    tests.try_as(tests.admin(), format('update public.sales_days set closing_comment = %L where id = %L', 'x', v_day)),
    'rouvrir la journée', 'journée verrouillée : comptages figés tant qu''elle n''est pas rouverte');
  return next is(tests.try_as(tests.admin(), format('select public.reopen_day(%L)', v_day)), 'OK',
    'une journée verrouillée peut être rouverte');
  return next ok((select status = 'draft' and locked_at is null from public.sales_days where id = v_day),
    'elle repasse en brouillon');
end;
$$;

-- =============================================================================
-- 3. Ajustements
-- =============================================================================

create function tests.test_09_adjustments_append_only() returns setof text language plpgsql as $$
declare
  v_day uuid;
  v_adj uuid := gen_random_uuid();
begin
  perform tests.simple_order('2020-01-15', gen_random_uuid());
  v_day := tests.day_id('2020-01-15');
  perform tests.try_as(tests.admin(), format('update public.sales_days set status = %L where id = %L', 'validated', v_day));

  return next is(
    tests.try_as(tests.admin(), format(
      'insert into public.adjustments (id, sales_day_id, kind, amount_cents, amount_ht_cents, amount_vat_cents, reason, author_id) values (%L, %L, %L, -200, -200, 0, %L, %L)',
      v_adj, v_day, 'sale', 'Erreur de saisie', tests.employee())),
    'OK', 'ajustement de CA sur une journée validée');
  return next is((select author_id from public.adjustments where id = v_adj), tests.admin(),
    'l''auteur est imposé par la base (pas de signature au nom d''un autre)');
  -- Double protection : aucune politique RLS de modification, et un trigger qui refuse même le propriétaire.
  return next is(tests.rows_as(tests.admin(), format('update public.adjustments set amount_cents = -100 where id = %L', v_adj)),
    0::bigint, 'gérant : un ajustement ne peut pas être modifié (RLS)');
  return next is(tests.rows_as(tests.admin(), format('delete from public.adjustments where id = %L', v_adj)),
    0::bigint, 'gérant : un ajustement ne peut pas être supprimé (RLS)');
  return next throws_ok(format('update public.adjustments set amount_cents = -100 where id = %L', v_adj), 'P0001',
    'Un ajustement ne peut être ni modifié ni supprimé : créer un ajustement inverse',
    'même en contournant la RLS, la modification est refusée (trigger)');
  return next throws_ok(format('delete from public.adjustments where id = %L', v_adj), 'P0001',
    'Un ajustement ne peut être ni modifié ni supprimé : créer un ajustement inverse',
    'même en contournant la RLS, la suppression est refusée (trigger)');
  return next matches(
    tests.try_as(tests.admin(), format(
      'insert into public.adjustments (sales_day_id, kind, amount_cents, amount_ht_cents, amount_vat_cents, reason) values (%L, %L, -200, -150, 0, %L)',
      v_day, 'sale', 'Incohérent')),
    'check constraint', 'ajustement de CA : HT + TVA doit égaler le montant');
  return next matches(
    tests.try_as(tests.admin(), format(
      'insert into public.adjustments (sales_day_id, kind, amount_cents, reason) values (%L, %L, 500, %L)',
      v_day, 'payment', 'Sans moyen')),
    'check constraint', 'ajustement de paiement : moyen de paiement obligatoire');
  return next is((select sale_adjustments_cents::int from public.v_day_summary where sales_day_id = v_day), -200,
    'la synthèse du jour intègre l''ajustement');
end;
$$;

-- =============================================================================
-- 4. RPC save_order et set_day_payments
-- =============================================================================

create function tests.test_10_save_order() returns setof text language plpgsql as $$
declare
  v_order uuid := gen_random_uuid();
  v_main uuid := gen_random_uuid();
  v_supp uuid := gen_random_uuid();
  v_lines jsonb;
  v_pay jsonb;
  v_day uuid;
begin
  -- Supplément placé AVANT sa ligne principale dans le JSON : la fonction gère l'ordre.
  v_lines := jsonb_build_array(tests.line(v_supp, v_main, 'Cheddar', 50), tests.line(v_main, null, 'Crispy', 950));
  v_pay := jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'payment_method_id', tests.cash(), 'amount_cents', 1000));

  return next is(
    tests.try_as(tests.admin(), format('select public.save_order(%L, %L, %L, %L)', '2020-01-15', tests.order_json(v_order), v_lines, v_pay)),
    'OK', 'save_order crée la journée et la commande');
  v_day := tests.day_id('2020-01-15');
  return next is((select count(*)::int from public.order_lines where order_id = v_order), 2, 'lignes enregistrées');
  return next is((select revenue_ttc_cents::int from public.v_day_summary where sales_day_id = v_day), 1000, 'CA du jour');

  perform tests.try_as(tests.admin(), format('select public.save_order(%L, %L, %L, %L)', '2020-01-15', tests.order_json(v_order), v_lines, v_pay));
  return next is((select count(*)::int from public.orders where sales_day_id = v_day), 1, 'renvoi identique : pas de doublon');
  return next is((select count(*)::int from public.payments where order_id = v_order), 1, 'renvoi identique : paiements remplacés');

  perform tests.try_as(tests.admin(), format('select public.save_order(%L, %L, %L, %L)',
    '2020-01-15', tests.order_json(v_order, 'cancelled'), v_lines, '[]'));
  return next is((select revenue_ttc_cents::int from public.v_day_summary where sales_day_id = v_day), 0,
    'commande annulée : exclue du CA');
  return next is((select cancelled_value_cents::int from public.v_day_summary where sales_day_id = v_day), 1000,
    'commande annulée : valeur conservée');

  return next matches(
    tests.try_as(tests.admin(), format('select public.save_order(%L, %L, %L, %L)', '2020-01-15', tests.order_json(gen_random_uuid()),
      jsonb_build_array(tests.line(gen_random_uuid(), null, 'X', 100) || '{"total_ht_cents": 90}'), '[]')),
    'check constraint', 'total incohérent (HT + TVA ≠ TTC) refusé');
  return next matches(
    tests.try_as(tests.admin(), format('select public.save_order(%L, %L, %L, %L)', '2020-01-15', tests.order_json(gen_random_uuid()),
      jsonb_build_array(tests.line(gen_random_uuid(), null, 'Offert', 650, 'free') || '{"total_ttc_cents": 650, "total_ht_cents": 650}'), '[]')),
    'check constraint', 'ligne offerte avec du CA refusée');
  return next matches(
    tests.try_as(tests.admin(), format('select public.save_order(%L, %L, %L, %L)', '2020-01-15', tests.order_json(gen_random_uuid()),
      jsonb_build_array(tests.line(gen_random_uuid(), v_main, 'Cheddar', 50)), '[]')),
    'ligne principale de la même commande', 'supplément rattaché à une autre commande refusé');
end;
$$;

create function tests.test_11_set_day_payments() returns setof text language plpgsql as $$
declare
  v_day uuid;
  v_card uuid := (select id from public.payment_methods where kind = 'card' order by sort_order limit 1);
begin
  perform tests.simple_order('2020-01-15', gen_random_uuid());
  v_day := tests.day_id('2020-01-15');

  return next is(
    tests.try_as(tests.admin(), format('select public.set_day_payments(%L, %L)', '2020-01-15', jsonb_build_array(
      jsonb_build_object('id', gen_random_uuid(), 'payment_method_id', tests.cash(), 'amount_cents', 3000),
      jsonb_build_object('id', gen_random_uuid(), 'payment_method_id', v_card, 'amount_cents', 0)))),
    'OK', 'répartition des paiements de la journée');
  return next is((select count(*)::int from public.payments where sales_day_id = v_day and order_id is null), 1,
    'montant nul ignoré');

  perform tests.try_as(tests.admin(), format('select public.set_day_payments(%L, %L)', '2020-01-15', jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'payment_method_id', v_card, 'amount_cents', 4500))));
  return next is((select sum(amount_cents)::int from public.payments where sales_day_id = v_day and order_id is null), 4500,
    'la répartition est remplacée, pas ajoutée');
  return next is((select count(*)::int from public.payments where sales_day_id = v_day and order_id is not null), 1,
    'les paiements des commandes ne sont pas touchés');

  perform tests.try_as(tests.admin(), format('update public.sales_days set status = %L where id = %L', 'validated', v_day));
  return next is(
    tests.try_as(tests.admin(), format('select public.set_day_payments(%L, %L)', '2020-01-15', '[]')),
    'OK', 'journée validée : répartition toujours modifiable');
end;
$$;

-- =============================================================================
-- 5. Historique des prix, vues
-- =============================================================================

create function tests.test_12_price_history() returns setof text language plpgsql as $$
declare
  v_before int := (select count(*) from public.price_history where product_id = tests.crispy());
begin
  perform tests.try_as(tests.admin(), format('update public.products set price_cents = price_cents + 50 where id = %L', tests.crispy()));
  return next is((select count(*)::int from public.price_history where product_id = tests.crispy()), v_before + 1,
    'un changement de prix crée une entrée d''historique');
  return next hasnt_table('public', 'audit_log', 'plus de journal d''audit (décision du gérant)');
  return next throws_ok('delete from public.settings', 'P0001', null, 'la ligne de paramètres ne peut pas être supprimée');
end;
$$;

create function tests.test_13_views() returns setof text language plpgsql as $$
declare
  v_day uuid;
begin
  perform tests.simple_order('2020-01-15', gen_random_uuid());
  perform tests.simple_order('2020-01-15', gen_random_uuid());
  perform tests.try_as(tests.admin(), format('select public.save_order(%L, %L, %L, %L)', '2020-01-15',
    tests.order_json(gen_random_uuid(), 'served', 'batch'), jsonb_build_array(tests.line(gen_random_uuid(), null, 'Lot', 2000)), '[]'));
  v_day := tests.day_id('2020-01-15');

  return next is((select order_count::int from public.v_day_summary where sales_day_id = v_day), 2,
    'v_day_summary : les lots ne comptent pas comme commandes');
  return next is((select revenue_ttc_cents::int from public.v_day_summary where sales_day_id = v_day), 3300,
    'v_day_summary : CA = commandes + lots');
  return next is((select total_cents::int from public.v_day_payments where sales_day_id = v_day), 1300,
    'v_day_payments : encaissements par moyen');
  return next is(
    (select sum(revenue_ttc_cents)::int from public.v_order_sales where sales_day_id = v_day and entry_mode = 'order'), 1300,
    'v_order_sales : CA des commandes seules (panier moyen)');
  return next is(tests.rows_as(tests.employee(), format('select * from public.v_day_summary where sales_day_id = %L', v_day)), 0::bigint,
    'les vues respectent la RLS (employé : aucune ligne)');
end;
$$;

-- =============================================================================
-- 6. Achats de marchandises
-- =============================================================================

create function tests.test_14_purchases() returns setof text language plpgsql as $$
declare
  v_id uuid := gen_random_uuid();
begin
  return next is(
    tests.try_as(tests.admin(), format(
      'insert into public.purchases (id, purchase_date, product_name, total_ttc_cents, quantity) values (%L, %L, %L, 1560, 24)',
      v_id, '2020-01-15', 'Pack Coca')),
    'OK', 'gérant : enregistre un achat');
  return next is((select created_by from public.purchases where id = v_id), tests.admin(),
    'l''auteur de l''achat est enregistré');
  return next is(tests.rows_as(tests.admin(), format('update public.purchases set quantity = 12 where id = %L', v_id)),
    1::bigint, 'gérant : corrige un achat');
  return next is(tests.rows_as(tests.employee(), format('delete from public.purchases where id = %L', v_id)),
    0::bigint, 'employé : ne peut pas supprimer un achat');
  return next is(tests.rows_as(tests.admin(), format('delete from public.purchases where id = %L', v_id)),
    1::bigint, 'gérant : supprime un achat (aucune trace conservée)');
  return next ok(not exists (select 1 from public.purchases where id = v_id), 'l''achat supprimé n''existe plus');
  return next matches(
    tests.try_as(tests.admin(), $q$insert into public.purchases (purchase_date, product_name, total_ttc_cents, quantity) values ('2020-01-15', 'Pain', 199, 0)$q$),
    'check constraint', 'quantité nulle refusée');
  return next matches(
    tests.try_as(tests.admin(), $q$insert into public.purchases (purchase_date, product_name, total_ttc_cents, quantity) values ('2020-01-15', 'Pain', 0, 6)$q$),
    'check constraint', 'prix nul refusé');
  return next is(tests.rows_as(tests.employee(), 'select * from public.purchases'), 0::bigint,
    'employé : ne voit aucun achat');
  return next matches(tests.try_as(null, 'select * from public.purchases'), 'permission denied',
    'anonyme : lecture des achats refusée');
end;
$$;

-- =============================================================================
-- 7. Stock (pains burger, canettes, bouteilles, emballages)
-- =============================================================================

create function tests.test_15_stock() returns setof text language plpgsql as $$
declare
  v_item uuid;
  v_mv uuid := gen_random_uuid();
  v_line uuid := gen_random_uuid();
begin
  select id into v_item from public.stock_items where name = 'Canettes';

  -- 2 Crispy en menu, avec un supplément enfant : seule la ligne principale compte.
  perform tests.try_as(tests.admin(), format('select public.save_order(%L::date, %L::jsonb, %L::jsonb, %L::jsonb)',
    '2020-01-15', tests.order_json(gen_random_uuid()),
    jsonb_build_array(
      tests.line(v_line, null, 'Crispy', 1900) || jsonb_build_object('product_id', tests.crispy(), 'is_menu', true, 'quantity', 2),
      tests.line(gen_random_uuid(), v_line, 'Cheddar', 50) || jsonb_build_object('product_id', tests.crispy())),
    jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'payment_method_id', tests.cash(), 'amount_cents', 1950))));
  return next is(
    (select sum(quantity)::int from public.v_stock_sales where service_date = '2020-01-15' and product_id = tests.crispy()), 2,
    'v_stock_sales : quantités des lignes principales seulement (suppléments exclus)');
  return next is(
    (select bool_and(is_menu) from public.v_stock_sales where service_date = '2020-01-15' and product_id = tests.crispy()), true,
    'v_stock_sales : distingue les ventes en menu');

  return next is(
    tests.try_as(tests.admin(), format(
      'insert into public.stock_movements (id, stock_item_id, movement_date, kind, quantity) values (%L, %L, %L, %L, 48)',
      v_mv, v_item, '2020-01-15', 'inventory')),
    'OK', 'gérant : saisit un inventaire');
  return next is(tests.rows_as(tests.admin(), format('update public.stock_movements set quantity = 1 where id = %L', v_mv)),
    0::bigint, 'gérant : un inventaire ne se modifie pas (RLS)');
  return next is(tests.rows_as(tests.admin(), format('delete from public.stock_movements where id = %L', v_mv)),
    0::bigint, 'gérant : un inventaire ne se supprime pas (RLS)');
  return next throws_ok(format('delete from public.stock_movements where id = %L', v_mv), 'P0001', null,
    'même en contournant la RLS, la suppression est refusée (trigger)');
  return next matches(
    tests.try_as(tests.admin(), format(
      'insert into public.stock_movements (stock_item_id, movement_date, kind, quantity) values (%L, %L, %L, -2)',
      v_item, '2020-01-15', 'adjustment')),
    'check constraint', 'un ajustement exige un motif');
  return next matches(
    tests.try_as(tests.admin(), format(
      'insert into public.stock_movements (stock_item_id, movement_date, kind, quantity) values (%L, %L, %L, -1)',
      v_item, '2020-01-15', 'inventory')),
    'check constraint', 'un inventaire ne peut pas être négatif');
  return next matches(
    tests.try_as(tests.admin(), format(
      'insert into public.stock_rules (stock_item_id, category_id, product_id, units) values (%L, (select category_id from public.products where id = %L), %L, 1)',
      v_item, tests.crispy(), tests.crispy())),
    'check constraint', 'une règle vise une catégorie OU un produit');
  return next is(tests.rows_as(tests.employee(), 'select * from public.stock_items'), 0::bigint,
    'employé : ne voit pas le stock');
  return next matches(tests.try_as(null, 'select * from public.v_stock_sales'), 'permission denied',
    'anonyme : ventes pour le stock refusées');
end;
$$;

-- =============================================================================
-- 8. Charges générales
-- =============================================================================

create function tests.test_16_charges() returns setof text language plpgsql as $$
declare
  v_id uuid := gen_random_uuid();
begin
  return next is(
    tests.try_as(tests.admin(), format(
      'insert into public.charges (id, label, category, amount_cents, periodicity, start_date) values (%L, %L, %L, 150000, %L, %L)',
      v_id, 'Loyer test', 'Local', 'monthly', '2020-01-01')),
    'OK', 'gérant : crée une charge mensuelle');
  return next is(tests.rows_as(tests.admin(), format('update public.charges set amount_cents = 160000, end_date = %L where id = %L', '2020-06-30', v_id)),
    1::bigint, 'gérant : modifie une charge');
  return next matches(
    tests.try_as(tests.admin(), $q$insert into public.charges (label, category, amount_cents, start_date) values ('X', 'Autre', 0, '2020-01-01')$q$),
    'check constraint', 'montant nul refusé');
  return next matches(
    tests.try_as(tests.admin(), $q$insert into public.charges (label, category, amount_cents, start_date, end_date) values ('X', 'Autre', 100, '2020-02-01', '2020-01-01')$q$),
    'check constraint', 'date de fin antérieure au départ refusée');
  return next is(
    tests.try_as(tests.admin(), $q$insert into public.charges (label, category, start_date) values ('À renseigner', 'Autre', '2020-01-01')$q$),
    'OK', 'une ligne sans montant (à renseigner) est acceptée');
  return next is(tests.rows_as(tests.employee(), 'select * from public.charges'), 0::bigint, 'employé : ne voit aucune charge');
  return next matches(tests.try_as(null, 'select * from public.charges'), 'permission denied', 'anonyme : charges refusées');
  return next is(tests.rows_as(tests.admin(), format('delete from public.charges where id = %L', v_id)),
    1::bigint, 'gérant : supprime une charge');
end;
$$;

-- =============================================================================
-- 9. Numéros de commande mensuels (MM + compteur sur 4 chiffres)
-- =============================================================================

create function tests.test_17_order_numbers() returns setof text language plpgsql as $$
declare
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_c uuid := gen_random_uuid();
  v_batch uuid := gen_random_uuid();
begin
  perform tests.simple_order('2020-01-15', v_a);
  perform tests.simple_order('2020-01-16', v_b);
  return next is((select order_number from public.orders where id = v_a), '010001', '1re commande de janvier : 010001');
  return next is((select order_number from public.orders where id = v_b), '010002', 'le compteur continue sur le mois, toutes journées confondues');

  perform tests.simple_order('2020-01-15', v_a); -- renvoi / modification de la même commande
  return next is((select order_number from public.orders where id = v_a), '010001', 'une modification garde son numéro');
  perform tests.try_as(tests.admin(), format('update public.orders set order_number = %L where id = %L', '999999', v_a));
  return next is((select order_number from public.orders where id = v_a), '010001', 'le numéro ne peut pas être réécrit');

  -- La dernière commande du mois supprimée rend son numéro (saisie par erreur : pas de trou)
  perform tests.try_as(tests.admin(), format('delete from public.orders where id = %L', v_b));
  perform tests.simple_order('2020-01-17', v_c);
  return next is((select order_number from public.orders where id = v_c), '010002',
    'la dernière commande supprimée rend son numéro à la suivante');
  -- Une commande plus ancienne supprimée laisse un trou : les autres ne sont jamais renumérotées
  perform tests.try_as(tests.admin(), format('delete from public.orders where id = %L', v_a));
  return next is((select order_number from public.orders where id = v_c), '010002', 'les commandes suivantes gardent leur numéro');
  perform tests.simple_order('2020-01-18', v_b);
  return next is((select order_number from public.orders where id = v_b), '010003',
    'une commande ancienne supprimée ne libère pas de numéro');

  perform tests.simple_order('2020-02-03', gen_random_uuid());
  return next is((select order_number from public.orders o join public.sales_days d on d.id = o.sales_day_id where d.service_date = '2020-02-03'),
    '020001', 'nouveau mois : le compteur repart à 0001');

  perform tests.try_as(tests.admin(), format('select public.save_order(%L, %L, %L, %L)', '2020-01-15',
    tests.order_json(v_batch, 'served', 'batch'), jsonb_build_array(tests.line(gen_random_uuid(), null, 'Lot', 2000)), '[]'));
  return next ok((select order_number is null from public.orders where id = v_batch), 'une saisie par lot n''a pas de numéro');

  return next is(private.format_order_number('2026-10-01', 42), '100042', 'octobre, commande n°42 : 100042');
  return next is(private.format_order_number('2026-12-01', 350), '120350', 'décembre, commande n°350 : 120350');
  return next is(private.format_order_number('2026-10-01', 10000), '1010000', 'au-delà de 9 999, le compteur s''allonge');
end;
$$;

-- =============================================================================
-- 10. « Mes produits » (produits achetés régulièrement)
-- =============================================================================

create function tests.test_18_purchase_products() returns setof text language plpgsql as $$
declare
  v_id uuid := gen_random_uuid();
begin
  return next is(
    tests.try_as(tests.admin(), format(
      'insert into public.purchase_products (id, name, unit_price_cents) values (%L, %L, 50)', v_id, 'Pains burger test')),
    'OK', 'gérant : ajoute un produit habituel');
  return next matches(
    tests.try_as(tests.admin(), $q$insert into public.purchase_products (name, unit_price_cents) values (' PAINS burger test ', 60)$q$),
    'duplicate key', 'un seul produit par nom (casse et espaces ignorés)');
  return next matches(
    tests.try_as(tests.admin(), $q$insert into public.purchase_products (name, unit_price_cents) values ('Gratuit', 0)$q$),
    'check constraint', 'prix nul refusé');
  return next is(tests.rows_as(tests.admin(), format('update public.purchase_products set unit_price_cents = 55, active = false where id = %L', v_id)),
    1::bigint, 'gérant : modifie le prix et retire le produit');
  return next is(tests.rows_as(tests.admin(), format('delete from public.purchase_products where id = %L', v_id)),
    0::bigint, 'gérant : un produit se retire, il ne se supprime pas (RLS)');
  return next is(tests.rows_as(tests.employee(), 'select * from public.purchase_products'), 0::bigint, 'employé : ne voit aucun produit');
  return next matches(tests.try_as(null, 'select * from public.purchase_products'), 'permission denied', 'anonyme : refusé');
end;
$$;

-- =============================================================================
-- Clôture de l'exercice
-- =============================================================================

create function tests.test_30_fiscal_year_closing() returns setof text language plpgsql as $$
declare
  v_order  uuid := gen_random_uuid();
  v_charge uuid := gen_random_uuid();
  v_first  uuid;
  v_second uuid;
begin
  delete from public.fiscal_years; -- indépendant des vrais exercices (tout est annulé à la fin)
  return next is(tests.simple_order('2020-01-10', v_order), 'OK', 'commande saisie avant la clôture');
  insert into public.purchases (purchase_date, product_name, total_ttc_cents, quantity) values ('2020-01-12', 'Pains', 900, 1);
  insert into public.charges (id, label, category, amount_cents, periodicity, start_date)
  values (v_charge, 'Loyer test', 'Loyer', 150000, 'monthly', '2020-01-05');

  return next matches(tests.try_as(tests.employee(), $q$select public.close_fiscal_year('2020-01-31', '2020-01-01')$q$),
    'réservée au gérant', 'employé : clôture refusée');
  return next matches(tests.try_as(tests.admin(), $q$select public.close_fiscal_year('2020-01-31')$q$),
    'début du premier exercice', 'premier exercice : date de début obligatoire');
  return next matches(tests.try_as(tests.admin(), format('select public.close_fiscal_year(%L, %L)', current_date, '2020-01-01')),
    'au plus tard hier', 'clôture impossible à une date non passée');
  return next is(tests.try_as(tests.admin(), $q$select public.close_fiscal_year('2020-01-31', '2020-01-01')$q$),
    'OK', 'clôture au 31/01/2020');
  select id into v_first from public.fiscal_years where end_date = '2020-01-31';
  return next matches(tests.try_as(tests.admin(), $q$insert into public.fiscal_years (start_date, end_date) values ('2020-02-01', '2020-02-02')$q$),
    'permission denied', 'aucune écriture directe dans les exercices');

  -- Tout est figé jusqu'au 31/01
  return next matches(tests.simple_order('2020-01-15', gen_random_uuid()), 'Exercice clôturé', 'plus de nouvelle commande');
  return next matches(tests.try_as(tests.admin(), format('delete from public.orders where id = %L', v_order)),
    'Exercice clôturé', 'commande non supprimable');
  return next matches(tests.try_as(tests.admin(), format('update public.order_lines set quantity = quantity where order_id = %L', v_order)),
    'Exercice clôturé', 'ligne non modifiable');
  return next matches(tests.try_as(tests.admin(), $q$update public.sales_days set closing_comment = 'x' where service_date = '2020-01-10'$q$),
    'Exercice clôturé', 'comptages de la journée figés');
  return next matches(tests.try_as(tests.admin(), $q$update public.purchases set total_ttc_cents = 1 where purchase_date = '2020-01-12'$q$),
    'Exercice clôturé', 'achat non modifiable');
  return next matches(tests.try_as(tests.admin(), $q$insert into public.purchases (purchase_date, product_name, total_ttc_cents, quantity) values ('2020-01-20', 'Pains', 900, 1)$q$),
    'Exercice clôturé', 'pas de nouvel achat daté dans l''exercice');
  return next is(tests.try_as(tests.admin(), $q$insert into public.purchases (purchase_date, product_name, total_ttc_cents, quantity) values ('2020-02-03', 'Pains', 900, 1)$q$),
    'OK', 'achat après la clôture : possible');
  return next matches(tests.try_as(tests.admin(), format('update public.charges set amount_cents = 1 where id = %L', v_charge)),
    'Seule sa date de fin', 'montant d''une charge de l''exercice figé');
  return next matches(tests.try_as(tests.admin(), format('update public.charges set end_date = %L where id = %L', '2020-01-20', v_charge)),
    'Seule sa date de fin', 'fin de charge dans l''exercice refusée');
  return next is(tests.try_as(tests.admin(), format('update public.charges set end_date = %L where id = %L', '2020-03-31', v_charge)),
    'OK', 'fin de charge après la clôture : possible');
  return next matches(tests.try_as(tests.admin(), format('delete from public.charges where id = %L', v_charge)),
    'Seule sa date de fin', 'charge de l''exercice non supprimable');
  return next is(tests.simple_order('2020-02-05', gen_random_uuid()), 'OK', 'commande après la clôture : possible');

  -- Exercice suivant : commence le lendemain
  return next matches(tests.try_as(tests.admin(), $q$select public.close_fiscal_year('2020-01-20')$q$),
    'déjà clôturé', 'clôture antérieure refusée');
  return next is(tests.try_as(tests.admin(), $q$select public.close_fiscal_year('2020-02-29', '2019-01-01')$q$),
    'OK', 'second exercice');
  select id into v_second from public.fiscal_years where end_date = '2020-02-29';
  return next is((select start_date from public.fiscal_years where id = v_second), '2020-02-01'::date,
    'le second exercice commence le lendemain de la clôture précédente');

  -- Réouverture : seulement le dernier
  return next matches(tests.try_as(tests.admin(), format('select public.reopen_fiscal_year(%L)', v_first)),
    'Seul le dernier', 'un exercice ancien ne se rouvre pas avant le suivant');
  return next matches(tests.try_as(tests.employee(), format('select public.reopen_fiscal_year(%L)', v_second)),
    'réservée au gérant', 'employé : réouverture refusée');
  return next is(tests.try_as(tests.admin(), format('select public.reopen_fiscal_year(%L)', v_second)), 'OK', 'réouverture du dernier');
  return next is(tests.simple_order('2020-02-10', gen_random_uuid()), 'OK', 'février rouvert : commande possible');
  return next matches(tests.simple_order('2020-01-16', gen_random_uuid()), 'Exercice clôturé', 'janvier toujours clôturé');
  return next is(tests.try_as(tests.admin(), format('select public.reopen_fiscal_year(%L)', v_first)), 'OK', 'réouverture de janvier');
  return next is(tests.simple_order('2020-01-16', gen_random_uuid()), 'OK', 'janvier rouvert : commande possible');
end;
$$;

-- =============================================================================
-- Factures et avoirs
-- =============================================================================

create function tests.test_31_invoices() returns setof text language plpgsql as $$
declare
  v_order uuid := gen_random_uuid();
  v_inv   public.invoices;
  v_next  public.invoices;
begin
  update public.settings set business_name = '', legal_name = '', business_address = '', siret = '';
  return next is(tests.simple_order('2020-01-10', v_order), 'OK', 'commande à facturer');
  return next matches(tests.try_as(tests.admin(), format('select public.create_invoice(%L, %L)', v_order, 'Client')),
    'Renseigne ton entreprise', 'facture refusée sans identité de l''entreprise');
  update public.settings set business_name = 'O''81', legal_name = 'Test EI', business_address = '1 rue Test, 81000 Albi', siret = '12345678900011';

  return next matches(tests.try_as(tests.employee(), format('select public.create_invoice(%L, %L)', v_order, 'Client')),
    'réservée au gérant', 'employé : facture refusée');
  return next matches(tests.try_as(tests.admin(), format('select public.create_invoice(%L, %L)', v_order, '  ')),
    'Nom du client obligatoire', 'nom du client obligatoire');
  return next is(tests.try_as(tests.admin(), format('select public.create_invoice(%L, %L, %L)', v_order, 'Société Dupont', '2 rue X')),
    'OK', 'facture créée');
  select * into v_inv from public.invoices where order_id = v_order and kind = 'invoice';
  return next ok(v_inv.number ~ '^F-\d{4}-\d{4}$', 'numéro F-AAAA-NNNN');
  return next is(v_inv.total_cents, 650, 'total repris de la commande');
  return next is(jsonb_array_length(v_inv.lines), 1, 'lignes copiées');
  return next is(v_inv.payments -> 0 ->> 'amount_cents', '650', 'paiement copié');
  return next is(v_inv.seller ->> 'siret', '12345678900011', 'SIRET du vendeur figé dans la facture');
  return next is(v_inv.sale_date, '2020-01-10'::date, 'date de la vente');
  return next matches(tests.try_as(tests.admin(), format('select public.create_invoice(%L, %L)', v_order, 'Autre')),
    'déjà facturée', 'une seule facture par commande');

  -- Immuable
  return next matches(tests.try_as(tests.admin(), format('update public.invoices set customer_name = %L where id = %L', 'X', v_inv.id)),
    'permission denied', 'aucune écriture directe');
  return next throws_ok(format('update public.invoices set customer_name = %L where id = %L', 'X', v_inv.id),
    'P0001', 'Une facture ne se modifie pas : faire un avoir puis une nouvelle facture', 'facture non modifiable');
  return next throws_ok(format('delete from public.invoices where id = %L', v_inv.id),
    'P0001', 'Une facture ne se supprime pas : faire un avoir', 'facture non supprimable');

  -- Avoir
  return next is(tests.try_as(tests.admin(), format('select public.create_credit_note(%L)', v_inv.id)), 'OK', 'avoir créé');
  return next is((select total_cents from public.invoices where credit_of = v_inv.id), -650, 'avoir : montant négatif');
  return next ok((select number from public.invoices where credit_of = v_inv.id) ~ '^A-\d{4}-\d{4}$', 'avoir numéroté A-AAAA-NNNN');
  return next matches(tests.try_as(tests.admin(), format('select public.create_credit_note(%L)', v_inv.id)),
    'déjà annulée', 'un seul avoir par facture');
  return next is(tests.try_as(tests.admin(), format('select public.create_invoice(%L, %L)', v_order, 'Dupont SARL')),
    'OK', 'après l''avoir : nouvelle facture possible');
  select * into v_next from public.invoices where order_id = v_order and kind = 'invoice' and id <> v_inv.id;
  return next is(v_next.seq, v_inv.seq + 1, 'numéros consécutifs, sans trou');

  -- La commande supprimée, les factures restent
  return next is(tests.try_as(tests.admin(), format('delete from public.orders where id = %L', v_order)), 'OK', 'commande supprimée');
  return next is((select count(*)::int from public.invoices where order_number = v_inv.order_number and order_id is null), 3,
    'factures et avoir conservés après suppression de la commande');
  return next matches(tests.try_as(null, 'select * from public.invoices'), 'permission denied', 'anonyme : aucune facture lisible');
end;
$$;

-- =============================================================================
-- Sauvegarde mensuelle
-- =============================================================================

create function tests.test_32_monthly_export_secret() returns setof text language plpgsql as $$
declare
  v_secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'monthly_export_secret');
begin
  return next ok(length(v_secret) = 64, 'secret aléatoire de 32 octets dans le coffre');
  return next ok(public.export_secret_ok(v_secret), 'bon secret accepté');
  return next ok(not public.export_secret_ok('mauvais'), 'mauvais secret refusé');
  return next ok(not public.export_secret_ok(''), 'secret vide refusé');
  return next matches(tests.try_as(tests.admin(), format('select public.export_secret_ok(%L)', v_secret)),
    'permission denied', 'gérant connecté : vérification du secret interdite (clé serveur seulement)');
  return next matches(tests.try_as(null, format('select public.export_secret_ok(%L)', v_secret)),
    'permission denied', 'anonyme : interdit');
  return next is((select schedule from cron.job where jobname = 'o81-monthly-export'), '0 6 5 * *',
    'envoi planifié le 5 de chaque mois');
end;
$$;

select * from runtests('tests'::name, '^test_');

rollback;
