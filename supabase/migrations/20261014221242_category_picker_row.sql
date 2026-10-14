-- Ligne d'affichage des onglets de catégories dans la saisie (1, 2 ou 3), puis sort_order dans la ligne.
alter table public.categories
  add column picker_row smallint not null default 3 check (picker_row between 1 and 3);

comment on column public.categories.picker_row is
  'Ligne des onglets de la saisie : 1 = produits phares, 2 = buckets, 3 = desserts, boissons, frites, offres.';
