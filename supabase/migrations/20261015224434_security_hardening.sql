-- Défense en profondeur : les fonctions techniques du schéma private ne sont exécutables par
-- personne côté client (les triggers n'en ont pas besoin). Seule private.is_admin() reste
-- accessible aux comptes connectés : les politiques RLS et les RPC l'appellent.
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin() to authenticated;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;
