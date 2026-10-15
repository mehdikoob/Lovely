-- guard_orders appelle private.assert_day_editable : comme les autres gardes, il s'exécute avec
-- les droits de son propriétaire (les fonctions private ne sont plus exécutables côté client).
alter function private.guard_orders() security definer;
