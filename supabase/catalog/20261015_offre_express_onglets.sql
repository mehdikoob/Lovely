-- Script de données appliqué une fois en production (gérant, 15/10/2026). Ne supprime rien.
-- 1. Catégorie « Offre » avec les formules du midi Express 5 €, 6 € et 8 € (1 canette chacune).
-- 2. Onglets de la saisie sur 3 lignes, dans l'ordre demandé :
--    CROUSTY | BURGERS | SALADES | BOX | P'TIT BOU
--    BUCKET SOLO | BUCKET DUO | BUCKET FAMILY | BUCKET PERSO
--    DESSERTS | BOISSONS | FRITES | OFFRE
-- Idempotent : relançable sans doublon.

-- Catégorie Offre (mêmes taux de TVA par mode que les burgers ; inactifs en franchise).
insert into public.categories (name, sort_order, picker_row, vat_dine_in_id, vat_takeaway_id, vat_delivery_id)
select 'Offre', 130, 3, b.vat_dine_in_id, b.vat_takeaway_id, b.vat_delivery_id
from public.categories b
where b.name = 'Burgers'
  and not exists (select 1 from public.categories where name = 'Offre');

-- Formules Express (formules du midi).
insert into public.products (category_id, name, kind, price_cents, sort_order)
select c.id, e.name, 'item', e.price_cents, e.sort_order
from (values ('Express 5 €', 500, 1), ('Express 6 €', 600, 2), ('Express 8 €', 800, 3)) as e (name, price_cents, sort_order)
join public.categories c on c.name = 'Offre'
where not exists (select 1 from public.products p where p.name = e.name);

-- Sortie de stock : 1 Express vendu = -1 canette.
insert into public.stock_rules (stock_item_id, product_id, applies_to, units)
select i.id, p.id, 'all', 1
from public.stock_items i
join public.products p on p.name in ('Express 5 €', 'Express 6 €', 'Express 8 €')
where i.name = 'Canettes'
on conflict do nothing;

-- Ordre et ligne des onglets.
update public.categories c
set picker_row = o.picker_row, sort_order = o.sort_order
from (values
  ('Crousty', 1, 10), ('Burgers', 1, 20), ('Salades', 1, 30), ('Box', 1, 40), ('P''tit Bou', 1, 50),
  ('Bucket Solo', 2, 60), ('Bucket Duo', 2, 70), ('Bucket Family', 2, 80), ('Bucket Perso', 2, 90),
  ('Desserts', 3, 100), ('Boissons', 3, 110), ('Frites', 3, 120), ('Offre', 3, 130), ('Suppléments', 3, 140)
) as o (name, picker_row, sort_order)
where c.name = o.name;
