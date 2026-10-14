-- Règles de stock complémentaires (gérant, 14/10/2026) — script de données appliqué une fois en production.
-- Pains burger : 1 pain par burger vendu (seul ou en menu), y compris les doubles (2 Chicken, 2 Fish, 2 Veggie).
-- Buckets Perso : même logique de boissons que les buckets Solo / Duo / Family.
-- Emballages : règles à définir plus tard.

insert into public.stock_rules (stock_item_id, category_id, applies_to, units)
select i.id, c.id, 'all', 1
from public.stock_items i, public.categories c
where i.name = 'Pains burger' and c.name = 'Burgers'
on conflict do nothing;

insert into public.stock_rules (stock_item_id, product_id, applies_to, units)
select i.id, p.id, 'all', r.units
from (values ('Canettes', 'Perso Solo', 1), ('Canettes', 'Perso Duo', 2), ('Bouteilles', 'Perso Family', 1)) as r (item, product, units)
join public.stock_items i on i.name = r.item
join public.products p on p.name = r.product and p.kind = 'formula'
join public.categories c on c.id = p.category_id and c.name = 'Bucket Perso'
on conflict do nothing;
