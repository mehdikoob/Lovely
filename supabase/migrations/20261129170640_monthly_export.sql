-- =============================================================================
-- Sauvegarde mensuelle : export Excel des commandes du mois précédent, envoyé par e-mail le 5
-- =============================================================================
-- pg_cron appelle la fonction serveur `monthly-export` le 5 de chaque mois. L'appel porte un
-- secret aléatoire gardé dans le coffre (Vault) ; la fonction le vérifie par export_secret_ok(),
-- exécutable uniquement avec la clé serveur (service_role). Aucune clé n'est écrite en clair ici.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Adresse qui reçoit la sauvegarde (vide = aucun envoi).
alter table public.settings add column backup_email text not null default '';

-- Secret partagé entre la tâche planifiée et la fonction serveur.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'monthly_export_secret',
                           'Appel planifié de la fonction monthly-export');

create function public.export_secret_ok(p_secret text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_secret, '') <> '' and exists (
    select 1 from vault.decrypted_secrets
    where name = 'monthly_export_secret' and decrypted_secret = p_secret
  )
$$;
revoke execute on function public.export_secret_ok(text) from public, anon, authenticated;
grant execute on function public.export_secret_ok(text) to service_role;

-- Le 5 de chaque mois à 6 h UTC (7 h ou 8 h à Paris) : commandes du mois précédent.
select cron.schedule(
  'o81-monthly-export',
  '0 6 5 * *',
  $job$
  select net.http_post(
    url := 'https://fvpuoyckiozzhraoqpgd.supabase.co/functions/v1/monthly-export',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-export-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'monthly_export_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $job$
);
