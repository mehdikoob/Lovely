-- Décision du gérant (16/10/2026) : un achat annulé ne doit laisser aucune trace.
-- L'achat se supprime réellement (plus d'annulation conservée) ; le gérant seul peut le faire.
drop trigger purchases_no_delete on public.purchases;
drop function private.guard_purchases();

create policy "purchases_delete_admin" on public.purchases
  for delete to authenticated using ((select private.is_admin()));
