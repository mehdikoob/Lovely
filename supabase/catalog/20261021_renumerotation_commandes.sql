-- Correction de la numérotation d'octobre 2026 (demande du gérant, 21/10/2026).
-- Les 11 commandes de test ont été supprimées avant ce script : il ne reste que les 2 vraies
-- commandes du 19/10/2026. Seuls leurs numéros affichés changent ; identifiant interne (UUID),
-- montants, lignes, paiements et sorties de stock restent identiques.
--   #100012 → #100001
--   #100013 → #100002
-- Le compteur d'octobre repart de 2 : la prochaine commande sera #100003.
-- À exécuter une seule fois.
begin;

-- Le numéro est normalement figé (trigger orders_keep_number) : suspendu le temps de ce script.
alter table public.orders disable trigger orders_keep_number;

update public.orders
   set number_seq = 1, order_number = private.format_order_number(number_month, 1)
 where number_month = '2026-10-01' and number_seq = 12;

update public.orders
   set number_seq = 2, order_number = private.format_order_number(number_month, 2)
 where number_month = '2026-10-01' and number_seq = 13;

alter table public.orders enable trigger orders_keep_number;

update private.order_counters set last_value = 2 where month = '2026-10-01';

commit;
