-- Script de données appliqué une fois en production (affiche « BOXS » du gérant, 15/10/2026). Ne supprime rien.
-- Un bouton par box (saisie en un appui) au lieu de deux produits « Petite faim / Grosse faim » à variantes,
-- qui sont désactivés. Ordre de l'affiche. Idempotent.

insert into public.products (category_id, name, kind, price_cents, sort_order)
select c.id, b.name, 'item', b.price_cents, b.sort_order
from (values
  ('Box Crispy x2', 290, 1),       ('Box Crispy x4', 500, 2),
  ('Box Spicy x3', 500, 3),
  ('Box Nuggets x3', 290, 4),      ('Box Nuggets x6', 500, 5),
  ('Box Camemberts x3', 290, 6),   ('Box Camemberts x6', 500, 7),
  ('Box Mozzasticks x3', 290, 8),  ('Box Mozzasticks x6', 500, 9),
  ('Box Chèvres x2', 290, 10),     ('Box Chèvres x4', 500, 11),
  ('Box Wingos x2', 290, 12),      ('Box Wingos x4', 500, 13),
  ('Box Chili Cheese x3', 290, 14), ('Box Chili Cheese x6', 500, 15)
) as b (name, price_cents, sort_order)
join public.categories c on c.name = 'Box'
where not exists (select 1 from public.products p where p.name = b.name);

update public.products set active = false, sort_order = 90 + sort_order
where name in ('Box Petite faim', 'Box Grosse faim') and active;
