-- =============================================================================
-- Catalogue initial LovelyFood81 (spec §6) + moyens de paiement et plateformes
-- =============================================================================
-- Idempotent : ne fait rien si le catalogue contient déjà des catégories.
-- Prix en centimes. Pas de TVA : franchise en base (art. 293 B du CGI).
-- Les sauces gratuites ne sont pas suivies (décision du 13/10/2026).

create function pg_temp.cat(p_name text, p_order integer)
returns uuid language sql as $$
  insert into public.categories (name, sort_order) values (p_name, p_order) returning id;
$$;

create function pg_temp.prod(
  p_cat uuid, p_name text, p_price integer, p_order integer,
  p_kind public.product_kind default 'item',
  p_menu integer default null, p_menu_label text default null
)
returns uuid language sql as $$
  insert into public.products (category_id, name, price_cents, sort_order, kind, menu_supplement_cents, menu_label)
  values (p_cat, p_name, p_price, p_order, p_kind, p_menu, p_menu_label)
  returning id;
$$;

create function pg_temp.variants(p_product uuid, p_names text[])
returns void language sql as $$
  insert into public.product_variants (product_id, name, sort_order)
  select p_product, n, o::integer from unnest(p_names) with ordinality as t(n, o);
$$;

-- Formule : produit "formula" + composition. p_items = [["label", qté, "type"], ...]
create function pg_temp.formula(
  p_cat uuid, p_name text, p_price integer, p_order integer, p_items jsonb
)
returns uuid language plpgsql as $$
declare
  v_product uuid;
  v_formula uuid;
  v_desc    text;
begin
  v_product := pg_temp.prod(p_cat, p_name, p_price, p_order, 'formula');

  select string_agg((i ->> 1) || ' ' || (i ->> 0), ' · ' order by o)
    into v_desc
    from jsonb_array_elements(p_items) with ordinality as t(i, o);

  insert into public.formulas (product_id, description)
  values (v_product, v_desc)
  returning id into v_formula;

  insert into public.formula_items (formula_id, label, quantity, item_type, sort_order)
  select v_formula, i ->> 0, (i ->> 1)::integer, (i ->> 2)::public.formula_item_type, o::integer
  from jsonb_array_elements(p_items) with ordinality as t(i, o);

  return v_product;
end;
$$;

-- Bucket : bouchées + éléments inclus selon la taille.
create function pg_temp.bucket(
  p_cat uuid, p_name text, p_price integer, p_order integer, p_bouchees jsonb, p_size text
)
returns uuid language plpgsql as $$
declare
  v_items    jsonb := '[]'::jsonb;
  v_included jsonb;
  b          jsonb;
begin
  for b in select * from jsonb_array_elements(p_bouchees) loop
    v_items := v_items || jsonb_build_array(jsonb_build_array(b ->> 0, (b ->> 1)::integer, 'bouchee'));
  end loop;

  v_included := case p_size
    when 'solo'   then '[["frite", 1, "frites"], ["boisson", 1, "boisson"], ["sauces", 3, "sauce"]]'
    when 'duo'    then '[["frites", 2, "frites"], ["boissons", 2, "boisson"], ["sauces", 6, "sauce"]]'
    when 'family' then '[["kg de frites", 1, "frites"], ["bouteille", 1, "boisson"], ["sauces", 8, "sauce"]]'
  end::jsonb;

  return pg_temp.formula(p_cat, p_name, p_price, p_order, v_items || v_included);
end;
$$;

do $$
declare
  c_burgers uuid;
  c         uuid;
  p         uuid;
  v_bouchees_perso text[] := array[
    'Crispy', 'Nuggets', 'Wings', 'Falafel', 'Camemberts', 'Mozzasticks', 'Bries', 'Chèvres', 'Chili cheese chèvre'
  ];
  v_cash uuid;
  v_uber uuid;
  v_deliveroo uuid;
begin
  if exists (select 1 from public.categories) then
    raise notice 'Catalogue déjà présent : seed ignoré';
    return;
  end if;

  -- BURGERS (option menu +3 € frites + boisson) ---------------------------------------
  c_burgers := pg_temp.cat('Burgers', 10);
  perform pg_temp.prod(c_burgers, 'Crispy',      650,  1, 'item', 300, 'Frites + boisson');
  perform pg_temp.prod(c_burgers, 'Spicy',       650,  2, 'item', 300, 'Frites + boisson');
  perform pg_temp.prod(c_burgers, 'Lovely',      700,  3, 'item', 300, 'Frites + boisson');
  perform pg_temp.prod(c_burgers, 'CBR',         700,  4, 'item', 300, 'Frites + boisson');
  perform pg_temp.prod(c_burgers, '2Chicken',    800,  5, 'item', 300, 'Frites + boisson');
  perform pg_temp.prod(c_burgers, '2 Fish',      800,  6, 'item', 300, 'Frites + boisson');
  perform pg_temp.prod(c_burgers, 'Cordon bleu', 650,  7, 'item', 300, 'Frites + boisson');
  perform pg_temp.prod(c_burgers, 'Chèvre',      700,  8, 'item', 300, 'Frites + boisson');
  perform pg_temp.prod(c_burgers, 'Falafel',     700,  9, 'item', 300, 'Frites + boisson');
  perform pg_temp.prod(c_burgers, 'Chicken',     550, 10, 'item', 300, 'Frites + boisson');
  perform pg_temp.prod(c_burgers, 'Fish',        550, 11, 'item', 300, 'Frites + boisson');
  perform pg_temp.prod(c_burgers, 'Veggie',      800, 12, 'item', 300, 'Frites + boisson');

  -- BOX AU CHOIX (choix = variante facultative) ----------------------------------------
  c := pg_temp.cat('Box', 20);
  p := pg_temp.prod(c, 'Box Petite faim', 290, 1);
  perform pg_temp.variants(p, array[
    'Crispy x2', 'Spicy x2', 'Wingos x2', 'Chèvres x2', 'Nuggets x3',
    'Camemberts x3', 'Mozzasticks x3', 'Bries x3', 'Chili cheese x3'
  ]);
  p := pg_temp.prod(c, 'Box Grosse faim', 500, 2);
  perform pg_temp.variants(p, array[
    'Crispy x4', 'Spicy x4', 'Wingos x4', 'Chèvres x4', 'Nuggets x6',
    'Camemberts x6', 'Mozzasticks x6', 'Bries x6', 'Chili cheese x6'
  ]);

  -- BUCKET SOLO 10 € (1 frite, 1 boisson, 3 sauces) -----------------------------------
  c := pg_temp.cat('Bucket Solo', 30);
  perform pg_temp.bucket(c, 'Solo Crispy',    1000, 1, '[["crispy", 7]]', 'solo');
  perform pg_temp.bucket(c, 'Solo Spicy',     1000, 2, '[["spicy", 6]]', 'solo');
  perform pg_temp.bucket(c, 'Solo Wingos',    1000, 3, '[["wingos", 7]]', 'solo');
  perform pg_temp.bucket(c, 'Solo Cheezy',    1000, 4, '[["camemberts", 2], ["mozzasticks", 2], ["bries", 2], ["chèvres", 2]]', 'solo');
  perform pg_temp.bucket(c, 'Solo Criswin',   1000, 5, '[["crispy", 4], ["wingos", 3]]', 'solo');
  perform pg_temp.bucket(c, 'Solo Krisskam',  1000, 6, '[["crispy", 3], ["camemberts", 4]]', 'solo');
  perform pg_temp.bucket(c, 'Solo Krissmozz', 1000, 7, '[["crispy", 3], ["mozzasticks", 4]]', 'solo');
  perform pg_temp.bucket(c, 'Solo Chicken',   1000, 8, '[["crispy", 2], ["nuggets", 3], ["wingos", 2]]', 'solo');

  -- BUCKET DUO 20 € (2 frites, 2 boissons, 6 sauces) -----------------------------------
  c := pg_temp.cat('Bucket Duo', 40);
  perform pg_temp.bucket(c, 'Duo Crispy',    2000, 1, '[["crispy", 14]]', 'duo');
  perform pg_temp.bucket(c, 'Duo Criswin',   2000, 2, '[["crispy", 7], ["wingos", 7]]', 'duo');
  perform pg_temp.bucket(c, 'Duo Cheezy',    2000, 3, '[["camemberts", 4], ["mozzasticks", 4], ["bries", 4], ["chèvres", 4]]', 'duo');
  perform pg_temp.bucket(c, 'Duo Krisskam',  2000, 4, '[["crispy", 7], ["camemberts", 7]]', 'duo');
  perform pg_temp.bucket(c, 'Duo Krissmozz', 2000, 5, '[["crispy", 7], ["mozzasticks", 7]]', 'duo');
  perform pg_temp.bucket(c, 'Duo Chicken',   2000, 6, '[["crispy", 5], ["nuggets", 5], ["wingos", 4]]', 'duo');

  -- BUCKET FAMILY 30 € (1 kg de frites, 1 bouteille, 8 sauces) -------------------------
  c := pg_temp.cat('Bucket Family', 50);
  perform pg_temp.bucket(c, 'Family Crispy',   3000, 1, '[["crispy", 21]]', 'family');
  perform pg_temp.bucket(c, 'Family Cheezy',   3000, 2, '[["camemberts", 7], ["mozzasticks", 6], ["bries", 6], ["chèvres", 6]]', 'family');
  perform pg_temp.bucket(c, 'Family Krisskam', 3000, 3, '[["crispy", 11], ["camemberts", 10]]', 'family');
  perform pg_temp.bucket(c, 'Family Lovely',   3000, 4, '[["crispy", 10], ["camemberts", 6], ["mozzasticks", 6]]', 'family');
  perform pg_temp.bucket(c, 'Family Chicken',  3000, 5, '[["crispy", 7], ["wingos", 7], ["nuggets", 8]]', 'family');
  perform pg_temp.bucket(c, 'Family Criswin',  3000, 6, '[["crispy", 11], ["wingos", 10]]', 'family');

  -- BUCKET PERSO (bouchées au choix = variante facultative) ----------------------------
  c := pg_temp.cat('Bucket Perso', 60);
  p := pg_temp.bucket(c, 'Perso Solo',   1090, 1, '[["bouchées au choix", 7]]', 'solo');
  perform pg_temp.variants(p, v_bouchees_perso);
  p := pg_temp.bucket(c, 'Perso Duo',    2190, 2, '[["bouchées au choix", 15]]', 'duo');
  perform pg_temp.variants(p, v_bouchees_perso);
  p := pg_temp.bucket(c, 'Perso Family', 3290, 3, '[["bouchées au choix", 22]]', 'family');
  perform pg_temp.variants(p, v_bouchees_perso);

  -- SALADES (Lovely : 13,00 € avec boisson → option +1,10 €) ----------------------------
  c := pg_temp.cat('Salades', 70);
  perform pg_temp.prod(c, 'Salade Crispy',   890, 1);
  perform pg_temp.prod(c, 'Salade Spicy',    890, 2);
  perform pg_temp.prod(c, 'Salade Chicken',  890, 3);
  perform pg_temp.prod(c, 'Salade Krisskam', 990, 4);
  perform pg_temp.prod(c, 'Salade Cheezy',   990, 5);
  perform pg_temp.prod(c, 'Salade Lovely',  1190, 6, 'item', 110, 'Avec boisson');

  -- FRITES ---------------------------------------------------------------------------------
  c := pg_temp.cat('Frites', 80);
  perform pg_temp.prod(c, 'Frites portion', 250, 1);
  perform pg_temp.prod(c, 'Frites 1 kg',    800, 2);

  -- BOISSONS -------------------------------------------------------------------------------
  c := pg_temp.cat('Boissons', 90);
  p := pg_temp.prod(c, 'Canette', 200, 1);
  perform pg_temp.variants(p, array[
    'Coca-Cola', 'Coca Cherry', 'Coca Zéro', 'Perrier', 'Oasis Tropical', 'Oasis Pomme Cassis',
    'Ice Tea', '7 Up', '7 Up Mojito', 'Fanta Orange', 'Fanta Dragon', 'Orangina'
  ]);
  p := pg_temp.prod(c, 'Bouteille', 350, 2);
  perform pg_temp.variants(p, array[
    'Pepsi', 'Coca Cherry', 'Coca Zéro', '7 Up', 'Ice Tea', 'Oasis', 'Fanta', 'Orangina'
  ]);
  perform pg_temp.prod(c, 'Eau 50 cl', 100, 3);

  -- DESSERTS -------------------------------------------------------------------------------
  c := pg_temp.cat('Desserts', 100);
  p := pg_temp.prod(c, 'Tiramisu speculoos', 380, 1);
  perform pg_temp.variants(p, array['Coulis chocolat', 'Coulis caramel', 'Coulis fruits rouges']);

  -- SUPPLÉMENTS (rattachés aux Burgers) ----------------------------------------------------
  c := pg_temp.cat('Suppléments', 110);
  p := pg_temp.prod(c, 'Cheddar', 50, 1, 'supplement');
  insert into public.category_supplements (category_id, product_id, sort_order) values (c_burgers, p, 1);
  p := pg_temp.prod(c, 'Rosty', 150, 2, 'supplement');
  insert into public.category_supplements (category_id, product_id, sort_order) values (c_burgers, p, 2);
  p := pg_temp.prod(c, 'Oignon frit', 50, 3, 'supplement');
  insert into public.category_supplements (category_id, product_id, sort_order) values (c_burgers, p, 3);

  -- OFFRE TEMPORAIRE (exemple, désactivée) ---------------------------------------------------
  insert into public.offers (name, description, condition, price_cents, starts_on, ends_on, active)
  values (
    'Bouchées +1 €',
    'Nuggets x2, Camembert x2 ou Mozza stick x2',
    'Pour tout menu acheté',
    100, date '2026-10-13', date '2026-12-31', false
  );

  -- MOYENS DE PAIEMENT ------------------------------------------------------------------------
  insert into public.payment_methods (name, kind, is_default, sort_order)
  values ('Espèces', 'cash', true, 1) returning id into v_cash;
  insert into public.payment_methods (name, kind, sort_order) values
    ('CB', 'card', 2),
    ('Tickets restaurant', 'meal_voucher', 3);
  insert into public.payment_methods (name, kind, sort_order)
  values ('Uber Eats', 'platform', 4) returning id into v_uber;
  insert into public.payment_methods (name, kind, sort_order)
  values ('Deliveroo', 'platform', 5) returning id into v_deliveroo;
  insert into public.payment_methods (name, kind, sort_order) values ('Autre', 'other', 6);

  -- PLATEFORMES (commission et délai à paramétrer par le gérant) -----------------------------
  insert into public.platforms (name, channel, payment_method_id, commission_bp, payout_delay_days) values
    ('Uber Eats', 'uber_eats', v_uber,      0, 0),
    ('Deliveroo', 'deliveroo', v_deliveroo, 0, 0);
end;
$$;
