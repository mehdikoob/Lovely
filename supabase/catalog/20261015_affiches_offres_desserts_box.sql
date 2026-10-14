-- Script de données appliqué une fois en production (affiches du gérant, 15/10/2026). Ne supprime rien :
-- ce qui n'est plus à la carte est désactivé. Idempotent.

-- Offres : Express 3 € et 4 € (en plus de 5, 6 et 8 €), 1 canette chacun comme les autres Express.
insert into public.products (category_id, name, kind, price_cents, sort_order)
select c.id, e.name, 'item', e.price_cents, e.sort_order
from (values ('Express 3 €', 300, 1), ('Express 4 €', 400, 2)) as e (name, price_cents, sort_order)
join public.categories c on c.name = 'Offre'
where not exists (select 1 from public.products p where p.name = e.name);

insert into public.stock_rules (stock_item_id, product_id, applies_to, units)
select i.id, p.id, 'all', 1
from public.stock_items i
join public.products p on p.name in ('Express 3 €', 'Express 4 €')
where i.name = 'Canettes'
on conflict do nothing;

update public.products p set sort_order = o.sort_order
from (values ('Express 3 €', 1), ('Express 4 €', 2), ('Express 5 €', 3), ('Express 6 €', 4), ('Express 8 €', 5)) as o (name, sort_order)
where p.name = o.name;

-- Desserts : un bouton par dessert, prix de l'affiche ; l'ancien « Tiramisu speculoos » (3,80 €, coulis en variantes) est désactivé.
insert into public.products (category_id, name, kind, price_cents, sort_order)
select c.id, d.name, 'item', d.price_cents, d.sort_order
from (values ('Tira Caramel', 390, 1), ('Tira Chocolat', 390, 2), ('Tira Rouge', 390, 3), ('Tira Mm''s', 500, 4), ('Tarte Daim', 300, 5)) as d (name, price_cents, sort_order)
join public.categories c on c.name = 'Desserts'
where not exists (select 1 from public.products p where p.name = d.name);

update public.products set active = false, sort_order = 99 where name = 'Tiramisu speculoos';

-- Box : Spicy uniquement ×3 à 5 € ; plus de Bries.
update public.product_variants v set active = false
from public.products p
where v.product_id = p.id and p.name = 'Box Petite faim' and v.name in ('Spicy x2', 'Bries x3');

update public.product_variants v set name = 'Spicy x3'
from public.products p
where v.product_id = p.id and p.name = 'Box Grosse faim' and v.name = 'Spicy x4';

update public.product_variants v set active = false
from public.products p
where v.product_id = p.id and p.name = 'Box Grosse faim' and v.name = 'Bries x6';

-- À la carte : le supplément « Cheddar » s'appelle « Fromage » sur l'affiche.
update public.products set name = 'Fromage' where name = 'Cheddar' and kind = 'supplement';

-- Salades : 2 nouvelles (avec boisson +1,10 € : 13,00 € et 12,00 €).
insert into public.products (category_id, name, kind, price_cents, menu_supplement_cents, menu_label, sort_order)
select c.id, s.name, 'item', s.price_cents, 110, 'Avec boisson', s.sort_order
from (values ('Salade 2 Chicken', 1190, 14), ('Salade Crazy', 1090, 15)) as s (name, price_cents, sort_order)
join public.categories c on c.name = 'Salades'
where not exists (select 1 from public.products p where p.name = s.name);
