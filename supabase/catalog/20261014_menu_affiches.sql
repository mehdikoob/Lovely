-- =============================================================================
-- Mise à jour du catalogue d'après les affiches de la boutique (14/10/2026)
-- =============================================================================
-- Script de DONNÉES, appliqué une seule fois sur la production (validé par le gérant).
-- Ne supprime rien : renomme, ajoute, désactive. Historique des prix et audit
-- sont alimentés automatiquement par les triggers.
-- Hors périmètre : Sandwichs (indisponibles depuis plusieurs mois), Box (inchangées).

begin;

create function pg_temp.cat_id(p_name text) returns uuid language sql as $$
  select id from public.categories where name = p_name
$$;

create function pg_temp.prod_id(p_cat text, p_name text) returns uuid language sql as $$
  select p.id from public.products p join public.categories c on c.id = p.category_id
  where c.name = p_cat and p.name = p_name
$$;

create function pg_temp.add_item(p_cat text, p_name text, p_price integer, p_order integer,
                                 p_menu integer default null, p_label text default null)
returns uuid language sql as $$
  insert into public.products (category_id, name, price_cents, sort_order, menu_supplement_cents, menu_label)
  values (pg_temp.cat_id(p_cat), p_name, p_price, p_order, p_menu, p_label)
  returning id
$$;

-- Composition d'une formule : éléments remplacés, description régénérée.
create function pg_temp.set_formula(p_product uuid, p_items jsonb) returns void language plpgsql as $$
declare
  v_formula uuid;
begin
  select id into v_formula from public.formulas where product_id = p_product;
  if v_formula is null then
    insert into public.formulas (product_id) values (p_product) returning id into v_formula;
  end if;
  delete from public.formula_items where formula_id = v_formula;
  insert into public.formula_items (formula_id, label, quantity, item_type, sort_order)
  select v_formula, i ->> 0, (i ->> 1)::integer, (i ->> 2)::public.formula_item_type, o::integer
  from jsonb_array_elements(p_items) with ordinality as t(i, o);
  update public.formulas
  set description = (select string_agg((i ->> 1) || ' ' || (i ->> 0), ' · ' order by o)
                     from jsonb_array_elements(p_items) with ordinality as t(i, o))
  where id = v_formula;
end;
$$;

-- Bucket : crée ou met à jour (ordre, composition, inclus selon la taille).
create function pg_temp.bucket(p_cat text, p_name text, p_price integer, p_order integer,
                               p_bouchees jsonb, p_size text)
returns uuid language plpgsql as $$
declare
  v_id uuid := pg_temp.prod_id(p_cat, p_name);
  v_items jsonb := '[]'::jsonb;
  b jsonb;
  v_included jsonb;
begin
  if v_id is null then
    insert into public.products (category_id, name, kind, price_cents, sort_order)
    values (pg_temp.cat_id(p_cat), p_name, 'formula', p_price, p_order)
    returning id into v_id;
  else
    update public.products set sort_order = p_order, active = true where id = v_id;
  end if;
  for b in select * from jsonb_array_elements(p_bouchees) loop
    v_items := v_items || jsonb_build_array(jsonb_build_array(b ->> 0, (b ->> 1)::integer, 'bouchee'));
  end loop;
  v_included := case p_size
    when 'solo' then '[["frite", 1, "frites"], ["boisson", 1, "boisson"], ["sauces", 3, "sauce"]]'
    when 'duo'  then '[["frites", 2, "frites"], ["boissons", 2, "boisson"], ["sauces", 6, "sauce"]]'
    else             '[["kg de frites", 1, "frites"], ["bouteille", 1, "boisson"], ["sauces", 8, "sauce"]]'
  end::jsonb;
  perform pg_temp.set_formula(v_id, v_items || v_included);
  return v_id;
end;
$$;

-- BURGERS -------------------------------------------------------------------------------------
update public.products set name = '2 Veggie'  where id = pg_temp.prod_id('Burgers', 'Veggie');
update public.products set name = '2 Chicken' where id = pg_temp.prod_id('Burgers', '2Chicken');
select pg_temp.add_item('Burgers', 'Crispy Chèvre', 890, 10, 300, 'Frites + boisson');
select pg_temp.add_item('Burgers', 'Spicy Chèvre',  890, 11, 300, 'Frites + boisson');
select pg_temp.add_item('Burgers', 'Veggie',        600, 15, 300, 'Frites + boisson');
update public.products p set sort_order = v.o
from (values ('Crispy', 1), ('Spicy', 2), ('Lovely', 3), ('Chèvre', 4), ('CBR', 5), ('2 Chicken', 6),
             ('2 Fish', 7), ('2 Veggie', 8), ('Cordon bleu', 9), ('Crispy Chèvre', 10), ('Spicy Chèvre', 11),
             ('Falafel', 12), ('Chicken', 13), ('Fish', 14), ('Veggie', 15)) as v(n, o)
where p.category_id = pg_temp.cat_id('Burgers') and p.name = v.n;

-- CROUSTY (bols de riz basmati, option « avec boisson » +1,10 €) ----------------------------------
insert into public.categories (name, sort_order) values ('Crousty', 15);
select pg_temp.add_item('Crousty', 'Crousty Crispy',   890, 1, 110, 'Avec boisson');
select pg_temp.add_item('Crousty', 'Crousty Spicy',    990, 2, 110, 'Avec boisson');
select pg_temp.add_item('Crousty', 'Crousty Lovely',  1190, 3, 110, 'Avec boisson');
select pg_temp.add_item('Crousty', 'Crousty Falafel',  990, 4, 110, 'Avec boisson');
select pg_temp.add_item('Crousty', 'Crousty Cheesy',  1090, 5, 110, 'Avec boisson');
select pg_temp.add_item('Crousty', 'Crousty Crazy',   1090, 6, 110, 'Avec boisson');

-- SALADES (toutes avec l'option « avec boisson » +1,10 €) ------------------------------------------
update public.products set price_cents = 1090 where id = pg_temp.prod_id('Salades', 'Salade Cheezy');
update public.products set menu_supplement_cents = 110, menu_label = 'Avec boisson'
where category_id = pg_temp.cat_id('Salades');
select pg_temp.add_item('Salades', 'Salade CBR',           1190, 4, 110, 'Avec boisson');
select pg_temp.add_item('Salades', 'Salade Veggie',        1090, 5, 110, 'Avec boisson');
select pg_temp.add_item('Salades', 'Salade Crispy Chèvre', 1090, 6, 110, 'Avec boisson');
select pg_temp.add_item('Salades', 'Salade Spicy Chèvre',  1090, 7, 110, 'Avec boisson');
select pg_temp.add_item('Salades', 'Salade Falafel',        890, 8, 110, 'Avec boisson');
select pg_temp.add_item('Salades', 'Salade Krissmozz',      990, 11, 110, 'Avec boisson');
select pg_temp.add_item('Salades', 'Salade Nuggets',        890, 13, 110, 'Avec boisson');
update public.products p set sort_order = v.o
from (values ('Salade Crispy', 1), ('Salade Spicy', 2), ('Salade Lovely', 3), ('Salade CBR', 4),
             ('Salade Veggie', 5), ('Salade Crispy Chèvre', 6), ('Salade Spicy Chèvre', 7), ('Salade Falafel', 8),
             ('Salade Chicken', 9), ('Salade Krisskam', 10), ('Salade Krissmozz', 11), ('Salade Cheezy', 12),
             ('Salade Nuggets', 13)) as v(n, o)
where p.category_id = pg_temp.cat_id('Salades') and p.name = v.n;

-- BUCKETS : « Criswin » devient « Krisswin » ; Solo Spicy retiré de la carte -----------------------
update public.products set name = 'Solo Krisswin'   where id = pg_temp.prod_id('Bucket Solo', 'Solo Criswin');
update public.products set name = 'Duo Krisswin'    where id = pg_temp.prod_id('Bucket Duo', 'Duo Criswin');
update public.products set name = 'Family Krisswin' where id = pg_temp.prod_id('Bucket Family', 'Family Criswin');
update public.products set active = false, sort_order = 99 where id = pg_temp.prod_id('Bucket Solo', 'Solo Spicy');

select pg_temp.bucket('Bucket Solo', 'Solo Crispy',    1000,  1, '[["crispy", 7]]', 'solo');
select pg_temp.bucket('Bucket Solo', 'Solo Lovely',    1000,  2, '[["crispy", 3], ["camemberts", 2], ["mozzasticks", 2]]', 'solo');
select pg_temp.bucket('Bucket Solo', 'Solo Wingos',    1000,  3, '[["wingos", 7]]', 'solo');
select pg_temp.bucket('Bucket Solo', 'Solo Nuggets',   1000,  4, '[["nuggets", 8]]', 'solo');
select pg_temp.bucket('Bucket Solo', 'Solo Chicken',   1000,  5, '[["crispy", 2], ["wingos", 2], ["nuggets", 3]]', 'solo');
select pg_temp.bucket('Bucket Solo', 'Solo Krisswin',  1000,  6, '[["crispy", 3], ["wingos", 4]]', 'solo');
select pg_temp.bucket('Bucket Solo', 'Solo Krisskam',  1000,  7, '[["crispy", 3], ["camemberts", 4]]', 'solo');
select pg_temp.bucket('Bucket Solo', 'Solo Krissmozz', 1000,  8, '[["crispy", 3], ["mozzasticks", 4]]', 'solo');
select pg_temp.bucket('Bucket Solo', 'Solo Cheezy',    1000,  9, '[["camemberts", 2], ["mozzasticks", 2], ["bries", 2], ["chèvres", 2]]', 'solo');
select pg_temp.bucket('Bucket Solo', 'Solo Falafel',   1000, 10, '[["falafel", 8]]', 'solo');

select pg_temp.bucket('Bucket Duo', 'Duo Crispy',    2000,  1, '[["crispy", 14]]', 'duo');
select pg_temp.bucket('Bucket Duo', 'Duo Lovely',    2000,  2, '[["crispy", 6], ["camemberts", 4], ["mozzasticks", 4]]', 'duo');
select pg_temp.bucket('Bucket Duo', 'Duo Wingos',    2000,  3, '[["wingos", 14]]', 'duo');
select pg_temp.bucket('Bucket Duo', 'Duo Nuggets',   2000,  4, '[["nuggets", 16]]', 'duo');
select pg_temp.bucket('Bucket Duo', 'Duo Chicken',   2000,  5, '[["crispy", 5], ["wingos", 4], ["nuggets", 5]]', 'duo');
select pg_temp.bucket('Bucket Duo', 'Duo Krisswin',  2000,  6, '[["crispy", 7], ["wingos", 7]]', 'duo');
select pg_temp.bucket('Bucket Duo', 'Duo Krisskam',  2000,  7, '[["crispy", 7], ["camemberts", 7]]', 'duo');
select pg_temp.bucket('Bucket Duo', 'Duo Krissmozz', 2000,  8, '[["crispy", 7], ["mozzasticks", 7]]', 'duo');
select pg_temp.bucket('Bucket Duo', 'Duo Cheezy',    2000,  9, '[["camemberts", 4], ["mozzasticks", 4], ["bries", 4], ["chèvres", 4]]', 'duo');
select pg_temp.bucket('Bucket Duo', 'Duo Falafel',   2000, 10, '[["falafel", 16]]', 'duo');

select pg_temp.bucket('Bucket Family', 'Family Crispy',    3000,  1, '[["crispy", 21]]', 'family');
select pg_temp.bucket('Bucket Family', 'Family Lovely',    3000,  2, '[["crispy", 10], ["camemberts", 6], ["mozzasticks", 6]]', 'family');
select pg_temp.bucket('Bucket Family', 'Family Wingos',    3000,  3, '[["wingos", 21]]', 'family');
select pg_temp.bucket('Bucket Family', 'Family Nuggets',   3000,  4, '[["nuggets", 25]]', 'family');
select pg_temp.bucket('Bucket Family', 'Family Chicken',   3000,  5, '[["crispy", 8], ["wingos", 7], ["nuggets", 7]]', 'family');
select pg_temp.bucket('Bucket Family', 'Family Krisswin',  3000,  6, '[["crispy", 11], ["wingos", 10]]', 'family');
select pg_temp.bucket('Bucket Family', 'Family Krisskam',  3000,  7, '[["crispy", 11], ["camemberts", 10]]', 'family');
select pg_temp.bucket('Bucket Family', 'Family Krissmozz', 3000,  8, '[["crispy", 11], ["mozzasticks", 10]]', 'family');
select pg_temp.bucket('Bucket Family', 'Family Cheezy',    3000,  9, '[["camemberts", 7], ["mozzasticks", 6], ["bries", 6], ["chèvres", 6]]', 'family');
select pg_temp.bucket('Bucket Family', 'Family Falafel',   3000, 10, '[["falafel", 25]]', 'family');

-- BUCKET PERSO : noms des bouchées alignés sur l'affiche ------------------------------------------
update public.product_variants v set name = 'Wingos'
where v.name = 'Wings' and v.product_id in (select id from public.products where category_id = pg_temp.cat_id('Bucket Perso'));
update public.product_variants v set name = 'Chili cheese'
where v.name = 'Chili cheese chèvre' and v.product_id in (select id from public.products where category_id = pg_temp.cat_id('Bucket Perso'));

-- MENU P'TIT BOU (6 €) ----------------------------------------------------------------------------
insert into public.categories (name, sort_order) values ('P''tit Bou', 65);
do $$
declare
  v_id uuid;
begin
  insert into public.products (category_id, name, kind, price_cents, sort_order)
  values (pg_temp.cat_id('P''tit Bou'), 'Menu P''tit Bou', 'formula', 600, 1)
  returning id into v_id;
  insert into public.product_variants (product_id, name, sort_order) values
    (v_id, 'Camemberts x3', 1), (v_id, 'Mozzasticks x3', 2), (v_id, 'Nuggets x4', 3);
  perform pg_temp.set_formula(v_id, '[["frite", 1, "frites"], ["boisson", 1, "boisson"], ["compote", 1, "autre"],
    ["cadeau", 1, "autre"], ["gourmandise", 1, "autre"], ["sauces", 2, "sauce"]]');
end;
$$;

-- BOISSONS ------------------------------------------------------------------------------------------
select pg_temp.add_item('Boissons', 'Fruit Shoot', 100, 4);
select pg_temp.add_item('Boissons', 'Capri Sun',   100, 5);

commit;
