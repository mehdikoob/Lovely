# CLAUDE.md — O'81 (ex-LovelyFood81)

Outil de suivi des ventes et de rapprochement de trésorerie pour un fast-food (auto-entreprise, un seul utilisateur : le gérant).
Le restaurant s'appelle **O'81** depuis le 14/10/2026 (anciennement LovelyFood81). Projet Vercel renommé `o81`, ancienne adresse lovelyfood81.vercel.app retirée. Restent inchangés : le dépôt et les bases IndexedDB `lovelyfood81*` (les renommer ferait perdre les saisies en attente).
**Ce n'est pas une caisse enregistreuse** : pas d'encaissement en temps réel. Ne jamais le présenter ou le nommer comme tel.

Références : `Spec.md` (spec d'origine), `PLAN.md` (décisions validées, schéma, phases). En cas de conflit, PLAN.md prime.

## Stack
- React 19 + Vite 8 + TypeScript 5.9 (strict, `noUncheckedIndexedAccess`)
- Tailwind CSS v4 : tokens DA dans `src/styles/theme.css` (bloc `@theme` = config Tailwind)
- React Router 7 (mode data, `createBrowserRouter`), TanStack Query 5, Zod 4
- Supabase (Postgres 17, Auth, RLS) — projet `fvpuoyckiozzhraoqpgd`, région eu-west-3
- Vitest 4 (logique métier), pgTAP via `supabase test db` (RLS/triggers)
- Hébergement : Vercel (SPA, `vercel.json`)

## Commandes
```bash
npm run dev          # serveur de dev http://localhost:5173
npm run build        # typecheck + build de prod
npm run typecheck
npm test             # Vitest (src/**/*.test.ts)
npm run test:coverage  # couverture de la logique métier (src/domain, éditeur, file d'attente, lib)
npm run test:db      # tests pgTAP de la base (nécessite Docker + stack locale Supabase)
npm run db:types     # régénère src/types/database.ts depuis Supabase
npx supabase migration new <nom>   # nouvelle migration SQL
```

## Architecture et conventions
- `src/domain/` : **toute** la logique métier (prix, formules, TVA, totaux, écarts, CSV). TypeScript pur, sans React ni Supabase, testé unitairement. Ne jamais dupliquer un calcul dans un composant ou en SQL.
- `src/services/` : **seul** endroit qui importe `supabase`. Les composants passent par des hooks (`features/*/use*.ts`) qui appellent les services.
- `src/features/<domaine>/` : écrans et hooks d'un domaine fonctionnel.
- `src/components/ui/` : composants visuels génériques (Button, Card, Amount, Badge, BrushStroke, Logo).
- Alias d'import `@/` → `src/`.
- Montants : **entiers en centimes** (`Cents`), suffixe `_cents` en base. Taux : entiers en points de base, suffixe `_bp` (10 % = 1000). Jamais de float pour de l'argent ; formatage via `formatEuros`, saisie via `parseEuros`.
- Les totaux d'une ligne de commande sont calculés une fois par `src/domain`, puis stockés ; les vues SQL ne font que des sommes.
- Régime fiscal : franchise en base de TVA (art. 293 B du CGI). Taux à 0 %, HT = TTC. Le moteur TVA reste présent mais inactif (`settings.vat_regime`).
- Journée de service = date calendaire (Europe/Paris).
- UUID générés côté client (`crypto.randomUUID()`).
- Textes de l'interface en français.

## Plateformes de livraison : retirées
Le gérant n'utilise ni Uber Eats ni Deliveroo (décision du 14/10/2026) : page Plateformes, versements, commissions, prix par plateforme, paiement imposé par la plateforme et export des versements sont retirés de l'application. En base, les tables `platforms`, `platform_payouts`, `product_channel_prices` et les moyens de paiement de type `platform` restent (désactivés, vides) mais ne sont plus lus ; les valeurs d'énumération (`uber_eats`, `deliveroo`, `platform`) restent dans les types pour correspondre à la base. Ne pas réintroduire sans demande du gérant.

## Base de données (Supabase)
- Migrations dans `supabase/migrations/`, nommées `<version>_<nom>.sql` ; la version doit correspondre à celle enregistrée sur le projet distant (`list_migrations`). Ne jamais modifier une migration déjà appliquée : en créer une nouvelle.
- `supabase/seed.sql` : catalogue initial, idempotent (ignoré si des catégories existent). Mises à jour de catalogue appliquées en production ensuite : `supabase/catalog/*.sql` (scripts de données datés, à exécuter une seule fois). Catalogue actuel = seed + `20261014_menu_affiches.sql` + `20261015_offre_express_onglets.sql` (catégorie Offre : Express 5 €, 6 €, 8 € ; ordre des onglets) + `20261015_affiches_offres_desserts_box.sql` (Express 3 € et 4 €, desserts Tira / Tarte Daim, Box sans Bries et Spicy ×3 seulement, supplément Fromage, Salades 2 Chicken et Crazy) + `20261015_box_un_bouton_par_box.sql` (un bouton par box, ex. « Box Crispy x2 » ; anciens « Box Petite faim / Grosse faim » à variantes désactivés). Autre script de données : `20261021_renumerotation_commandes.sql`.
- `supabase/tests/database.test.sql` : tests pgTAP (RLS et droits, cycle des journées, réouverture, verrouillage mensuel, ajustements, `save_order`, `set_day_payments`, historique des prix, vues, achats, stock, charges). Style xUnit (`tests.test_*` + `runtests`), chaque test dans un point de sauvegarde, `ROLLBACK` final : exécutable sans risque sur le projet distant (SQL editor / MCP) ou en local (`npm run test:db`). Les fixtures utilisent janvier 2020. Tout changement de règle en base doit être accompagné d'un test ici.
- Fonctions techniques dans le schéma `private` (non exposé par l'API). RPC exposées : `save_order`, `set_day_payments`, `reopen_day(day_id)` (motif facultatif, ignoré) et `lock_month(year, month)`.
- Cycle d'une journée : `draft → validated → locked`, **simples repères** (décision du gérant, 15/10/2026). Commandes, lignes, paiements et lots restent **toujours modifiables**, quel que soit le statut (`private.assert_day_editable` ne bloque plus). Seuls les comptages de clôture d'une journée validée ou verrouillée sont figés jusqu'à sa réouverture en un clic (`reopen_day`, depuis « validée » ou « verrouillée »). Verrouillage par mois entier via `lock_month` (mois terminé, sans brouillon). Une journée peut être ajoutée dans un mois verrouillé. Les ajustements (ajout seul) restent possibles à tout moment.
- Le premier compte créé devient `admin`, les suivants `employee` (aucun accès) sauf s'ils sont invités depuis Paramètres → Utilisateurs (promus `admin`).
- Vues `v_day_summary`, `v_day_payments`, `v_vat_by_rate`, `v_product_sales`, `v_order_sales` : elles font uniquement des sommes (`security_invoker`).
- Tables `stock_items`, `stock_rules`, `stock_movements` : voir « Stock ». Table `charges` : voir « Charges ».
- Table `purchases` (achats) : lecture, ajout, correction et **suppression réelle** par le gérant (décision du 16/10/2026 : un achat annulé ne laisse aucune trace ; plus d'annulation conservée). La colonne `cancelled_at` n'est plus alimentée par l'interface.

## Authentification
- Supabase Auth, e-mail + mot de passe. Pas d'inscription dans l'app : le compte gérant se crée dans le tableau de bord Supabase, et les inscriptions y sont désactivées.
- `features/auth/AuthProvider` : session + profil (`useAuth()`). Gardes : `RequireManager` (session + `canUseApp(profile)`) et `PublicOnly`.
- Routes dans `src/app/routes.ts` : `/connexion`, `/mot-de-passe-oublie`, `/nouveau-mot-de-passe` (lien de réinitialisation reçu par e-mail).
- Messages d'erreur Auth traduits dans `features/auth/authErrors.ts`.
- E-mail d'invitation aux couleurs d'O'81 : `supabase/templates/invite.html` (variables Supabase `{{ .ConfirmationURL }}`, `{{ .Email }}`, `{{ .Data.display_name }}` ; logo servi depuis https://o81.vercel.app/logo-o81-dark.png). Déclaré dans `supabase/config.toml` pour le local ; en production, à recopier dans Supabase → Authentication → Emails → Invite user.
- Utilisateurs (`/parametres`, carte « Utilisateurs », 16/10/2026) : **rôle unique administrateur**. Liste, invitation par e-mail (lien vers `/nouveau-mot-de-passe` pour choisir le mot de passe), désactivation / réactivation (profil inactif + connexion bloquée), suppression définitive confirmée à l'écran, nom affiché. **Toujours au moins un administrateur actif** : jamais de désactivation ni de suppression de son propre compte (l'appelant, admin actif, reste donc toujours), et la base refuse de retirer le dernier (`private.keep_one_admin`, verrou contre les actions simultanées ; testé en pgTAP). Les colonnes auteur (`created_by`, `author_id`, `validated_by`, `locked_by`) ne sont plus des clés étrangères : supprimer un compte ne touche à aucune vente, achat, journée, stock ou charge. Passe par la fonction serveur Supabase `manage-users` (`supabase/functions/manage-users/index.ts`, `verify_jwt`, vérifie que l'appelant est admin actif, CORS limité à o81.vercel.app et localhost:5173) : seule elle utilise la clé service_role, fournie par l'environnement Supabase. Front : `services/users.service.ts`, `features/settings/UsersSettings.tsx`. Un compte créé hors invitation reste `employee` (aucun accès) tant qu'un admin ne le réactive pas.
- Double authentification obligatoire (14/11/2026) : code TOTP (Google / Microsoft Authenticator) pour tout administrateur. Vrai verrou en base : `private.is_admin()` exige `private.mfa_ok()` = code TOTP validé depuis moins de 30 jours (JWT `aal2` + `amr`) **ou** session rattachée à un appareil de confiance valide. Appareil de confiance (interrupteur coché par défaut après le code) : jeton aléatoire gardé dans le navigateur (`features/auth/trustedDevice.ts`, localStorage), empreinte SHA-256 en base (`private.trusted_devices`, sessions rattachées dans `private.trusted_sessions`), valable 30 jours, ne se prolonge pas sans nouveau code, caduc si le compte réinscrit un téléphone. RPC : `mfa_satisfied`, `trust_device`, `resume_trusted_device`, `forget_trusted_devices`. Front : `AuthProvider` calcule `mfa` (`ok` / `challenge` / `enroll` / `error`), `RequireManager` affiche `MfaPage` (QR code puis code) tant que ce n'est pas `ok` ; le changement de mot de passe demande le code si besoin. Paramètres → Utilisateurs : badge « à configurer », « Réinitialiser la double auth. » d'un autre compte (téléphone perdu, via `manage-users` action `reset_mfa`), « Oublier mes appareils de confiance ». `manage-users` vérifie aussi `mfa_satisfied`. Secours ultime : supprimer le facteur dans Supabase → Authentication → Users. Testé en pgTAP (`test_04c`).
- Sécurité (16/10/2026) : fonctions `private` non exécutables côté client (sauf `is_admin`), en-têtes HTTP dans `vercel.json` (CSP, anti-iframe, nosniff), cellules CSV neutralisées contre l'injection de formules. À régler dans le tableau de bord Supabase : inscriptions désactivées, protection des mots de passe divulgués.

## Catalogue (`/catalogue`)
- Règles pures dans `src/domain/catalog.ts` (ordre d'affichage, statut des offres) et schémas de formulaire dans `src/domain/schemas/catalog.ts`.
- Accès aux données : `src/services/catalog.service.ts`. Hooks React Query : `features/catalog/useCatalog.ts`. Toute mutation invalide la clé `['catalog']`.
- On ne supprime jamais un produit, une catégorie ou une variante déjà enregistrés : on les désactive. Les prix sont historisés automatiquement par la base.
- Pages chargées à la demande (`lazy` dans `src/app/router.tsx`).
- Après une mise en production, un onglet ouvert réclame les fichiers de l'ancienne version (« Failed to fetch dynamically imported module ») : `src/lib/staleBundle.ts` recharge la page une fois (au plus toutes les 30 s), via `errorElement: <RouteError />` sur les routes et l'événement `vite:preloadError` dans `main.tsx`. `vercel.json` ne réécrit plus `/assets/*` vers index.html (un fichier disparu répond 404).

## Saisie du jour (`/saisie`)
- Calculs : `src/domain/order.ts` (totaux par type de ligne, remise, paiements), `src/domain/vat.ts` (HT/TVA, taux par mode de vente), `src/domain/sync.ts` (file d'attente et fusion).
- État de l'éditeur : fonctions pures dans `features/entry/editor.ts`. Toute modification passe par une mise à jour fonctionnelle (`EditorUpdate`) pour qu'aucun appui rapide ne soit perdu.
- Écriture : TOUJOURS via la file `features/entry/outbox.ts` (IndexedDB) → RPC `save_order(date, order, lines, payments)`, atomique et idempotente (UUID client). Une erreur réseau garde l'opération ; un refus serveur la marque « refusée » (Réessayer / Abandonner).
- Brouillon de la commande en cours : `features/entry/editorDraft.ts` (IndexedDB, par journée).
- Nouvelle commande : pas de choix de canal (toujours `direct`) ; modes proposés « À emporter » (par défaut) et « Livraison » uniquement (`ENTRY_SERVICE_MODES`, plus de « Sur place »). Saisie par lot : canal `direct` seul, sans sélecteur. Prix boutique identique partout.
- Onglets des catégories sur 3 lignes fixes (colonne `categories.picker_row`, puis `sort_order`, via `pickerRows` dans `src/domain/catalog.ts`) : CROUSTY | BURGERS | SALADES | BOX | P'TIT BOU (passe à la ligne si l'écran est étroit) / BUCKET SOLO | BUCKET DUO | BUCKET FAMILY | BUCKET PERSO / DESSERTS | BOISSONS | FRITES | OFFRE. Les offres temporaires en cours s'affichent dans l'onglet de la catégorie `OFFERS_CATEGORY_NAME` (« Offre »). Une nouvelle catégorie va en ligne 3 par défaut.
- Numéro de commande : « #MMNNNN » (mois sur 2 chiffres + compteur mensuel sur 4 chiffres, ex. #100042), attribué une seule fois par la base à la création (trigger `private.assign_order_number`, compteur `private.order_counters` par mois de la journée de service), jamais modifié (`private.keep_order_number`). Suppression (21/10/2026) : la dernière commande du mois supprimée rend son numéro à la suivante (`private.release_order_number`, trigger `orders_release_number`) ; une commande plus ancienne supprimée laisse un trou, les autres ne sont jamais renumérotées ; l'UUID ne change jamais. Correction ponctuelle des numéros d'octobre 2026 : `supabase/catalog/20261021_renumerotation_commandes.sql` (#100012 → #100001, #100013 → #100002). Colonnes `orders.order_number` / `number_month` / `number_seq`. Pas de numéro pour les lots ; « #… » tant qu'une commande attend l'envoi (`formatOrderNumber`).
- Pas de choix Vente / Offert / Annulé sur les lignes (gérant, 16/10/2026) : toute ligne est une vente. Une seule remise à la fois, en pourcentage (gérant, 29/11/2026) : boutons « Fidélité 5 % », « 10 % » et « Autre % » (taux libre, 0 < % ≤ 100, 2 décimales max, `parsePercentInput`), composant `DiscountPicker` de `OrderEditor`. Ligne `discount` nommée d'après son taux (`percentDiscountName` : « Remise fidélité 5 % », « Remise 10 % », « Remise 7,5 % » ; taux relu par `percentDiscountBp`), recalculée après chaque modification (`refreshPercentDiscount`, alias `refreshLoyaltyDiscount`, dans `updateEditor`) ; `applyPercentDiscount` remplace la remise précédente. Les boutons disparaissent une fois la remise appliquée ; on la retire par « Retirer » sur sa ligne (ou automatiquement si la commande est vide). Pas de remise en euros. Les types `free` / `cancellation` restent en base et dans `src/domain` (anciennes données) ; une telle ligne affiche sa mention et un bouton « Remettre en vente ». Tuiles « Offerts » et « Annulations » retirées du tableau de bord et de la clôture, colonnes retirées de la synthèse journalière CSV.
- Pas de statut à la saisie : toute commande enregistrée est « servie » (`status = served`) ; une commande saisie par erreur se supprime. Le statut `cancelled` reste en base pour l'historique.
- Saisie par lot : une commande `entry_mode = batch` par canal et par journée, sans paiement (répartition à la clôture).
- Les lignes portent un instantané (nom, prix, supplément menu, taux) ; changer de mode de vente recalcule prix et taux des lignes produits.

## Clôture, journées, paramètres
- `/cloture?date=` : comptages, rapprochement en direct (`src/domain/reconciliation.ts` : théorique par moyen, écarts, seuil, conditions de validation), répartition des paiements des lots (RPC `set_day_payments`), validation, réouverture (`reopen_day`), ajustements (ajout seul, ventilation HT/TVA via `splitTtc`).
- `/journees?mois=` : vue mensuelle (statuts, CA, pire écart) et verrouillage du mois (`lock_month`, mois terminé et sans brouillon).
- `/parametres` : seuil d'écart, fond de caisse, moyens de paiement (défaut unique). « Chèques vacances » (type `other`, 15/10/2026) : non rapproché en clôture, affiché sous son nom.
- Plus de journal d'audit (décision du gérant, 15/10/2026) : table `audit_log`, triggers `*_audit` et page `/journal` supprimés, historique effacé. Ne pas les réintroduire sans demande. L'historique des prix (`price_history`) reste.
- La file `outbox.ts` n'envoie qu'un lot à la fois (`flushOutbox` renvoie l'envoi en cours) et refait des passes pour les commandes ajoutées pendant l'envoi.

## Achats (`/achats?annee=AAAA&mois=MM`)
- Nouvel achat en 3 touches (décision du 16/10/2026, `PurchaseDialog`) : 1. tuiles avec icône (`components/ui/StockIcon`) Pains burger / Canettes / Bouteilles / Emballages + « Autre achat » (non suivi en stock) ; 2. liste des produits de ce type issus de « Mes produits » (`stock_item_id`), avec prix unitaire, + « Nouvelle canette… » ; 3. quantité (compteur `components/ui/QuantitySpinner` : flèches ▲/▼ empilées, appui maintenu = défilement, saisie clavier possible) + prix à l'unité pré-rempli, ou total de la ligne du ticket (cases liées `linkedPriceText`, total `totalFromPrice`) ; stock fixé par la tuile. Seul le total est stocké (`total_ttc_cents`). Date (aujourd'hui par défaut), fournisseur et note repliés dans « Plus de détails ». Un achat existant s'ouvre directement à l'étape 3 (nom et stock modifiables). Pas de poids ni de volume.
- Prix unitaire = prix TTC du lot ÷ quantité : jamais saisi ni stocké, toujours calculé par `src/domain/purchases.ts` (dix-millièmes d'euro, affiché avec 2 à 4 décimales : 1,99 € ÷ 6 = 0,3317 €).
- « Mes produits » (table `purchase_products` : nom unique sans casse, prix TTC unitaire, stock, fournisseur, `active`) : onglet de la page Achats, lignes modifiables sur place, ajout, retrait/réactivation (jamais de suppression). La liste déroulante « Produit habituel » de « Nouvel achat » en est issue (`presetsFromProducts`) : la choisir pré-remplit nom, prix, stock et fournisseur, puis place le curseur sur la quantité. Chaque achat enregistré met à jour (ou crée, ou réactive) le produit de même nom avec son prix unitaire (`learnFromPurchase`, hook `useSavePurchase`). Pré-remplie le 15/10/2026 avec les produits déjà achetés.
- Vision annuelle : cumul de l'année en premier, montant du mois en cours en secondaire, 12 mois cliquables pour filtrer (`monthlyTotals`). Vues : liste des achats (recherche) et coût par article (dernier prix unitaire, moyenne pondérée, regroupement par nom sans casse ni accents).
- `vat_rate_bp` est prévu pour un suivi HT/TVA ultérieur ; vide pour l'instant. Export CSV « Achats de marchandises » dans `/exports`.
- Données : `services/purchases.service.ts`, hooks `features/purchases/usePurchases.ts` (clés `['purchases']`, `['purchase-products']`).
- Un achat peut être lié à un article de stock (`stock_item_id`) : sa quantité entre alors dans le stock, quelle que soit la marque (toutes les canettes dans Canettes, toutes les bouteilles dans Bouteilles). Article proposé automatiquement à la saisie (`suggestStockItem`) : dernier achat du même produit, sinon mot du nom (canette, bouteille, pain, emballage/barquette/sachet…).
- Rubrique Sandwichs : en réflexion côté gérant, ne rien construire de définitif sans ses informations.

## Charges (`/charges?p=jour|semaine|mois|annee|periode&d=&du=&au=`)
- Dépenses générales hors marchandises, séparées des Achats dans l'interface, réunies dans les calculs. Entrée de menu avec icône (`components/ui/ChargesIcon`).
- Table `charges` : libellé, catégorie (texte libre, suggestions `DEFAULT_CHARGE_CATEGORIES`), montant (vide = ligne à renseigner, non comptée), périodicité `once` / `monthly` / `yearly`, date de départ, date de fin facultative, commentaire. Création, modification et suppression par le gérant (suppression confirmée à l'écran).
- Échéances (`src/domain/charges.ts`) : ponctuelle à sa date ; mensuelle au même jour chaque mois (ramené au dernier jour des mois courts) ; annuelle au même jour chaque année ; jusqu'à `end_date`. Le loyer de 1 500 €/mois compte 1 500 € dans chaque mois concerné.
- Périodes arrêtées à aujourd'hui comme le tableau de bord (`resolveChargesPeriod`, année incluse).
- Résultat (`periodFinance` / `financialSummary`) : Dépenses totales = Achats + Charges ; Résultat = Ventes − (Achats + Charges) ; taux = Résultat ÷ Ventes × 100. Ventes = `revenueTtc` (même définition que le CA du tableau de bord). Affiché dans Charges et dans le Tableau de bord (`features/charges/FinanceSummary`).
- Lignes de départ (gérant, 14/10/2026) : Frais bancaires 1 à 4, Électricité / Énergie, Loyer, Téléphone, 4 assurances, Communication / Com — mensuelles, montant à renseigner, modifiables ligne par ligne (« + Ligne » par catégorie).
- Données : `services/charges.service.ts`, hooks `features/charges/useCharges.ts` (clés `['charges']`, `['finance', du, au]`).

## Stock (`/stock`)
- Volontairement limité à 4 articles (`stock_items`) : pains burger, canettes, bouteilles, emballages. Viande, frites, sauces et autres ingrédients ne sont PAS suivis.
- Stock estimé = dernier inventaire (sinon 0) + achats liés − sorties automatiques ± ajustements, en comptant tout ce qui est daté du jour de l'inventaire ou après (inventaire compté avant le service et avant de ranger les achats du jour). Calcul : `src/domain/stock.ts`.
- Sorties automatiques : règles `stock_rules` (catégorie OU produit ; `all` / `menu` / `single` ; × `units`). Une règle produit remplace celle de sa catégorie pour un même article. Ventes, offerts et offres promo sortent du stock ; les lignes d'annulation et les suppléments (lignes enfants) non ; commandes annulées exclues. Données : vue `v_stock_sales` (sommes seulement).
- Règles de départ (gérant, 14/10/2026) : canettes = menu Burgers, Crousty et Salades ×1, Bucket Solo ×1, Bucket Duo ×2, produit Canette ×1 ; bouteilles = Bucket Family ×1, produit Bouteille ×1. Complétées le 14/10/2026 (`supabase/catalog/20261014_regles_stock.sql`) : pains burger = 1 par burger (catégorie Burgers, seul ou en menu, doubles compris) ; Bucket Perso Solo ×1 canette, Perso Duo ×2 canettes, Perso Family ×1 bouteille. 15/10/2026 : Express 3 €, 4 €, 5 €, 6 € et 8 € (catégorie Offre, formules du midi) ×1 canette chacune. Menu Sandwich ×1 canette à ajouter quand la catégorie existera. Emballages : plus tard. Règles modifiables dans l'écran Stock.
- Écran : un seul tableau Produit / Théorique / Réel / Écart (`inventoryGap`). Théorique = stock de départ (inventaire précédent, sinon 0) + entrées − sorties ± ajustements, jusqu'au dernier inventaire (sinon jusqu'à aujourd'hui) ; Réel = dernier inventaire ; Écart = réel − théorique, calculé dès le premier inventaire (0 vert, négatif = manque en framboise, positif = surplus). Sans inventaire : théorique affiché, écart « inventaire à faire ». Détail (stock précédent → entrées → sorties → théorique, stock estimé aujourd'hui, ajustement, règles) seulement au clic sur la ligne. « Saisir l'inventaire » : tous les articles en une fois (vide = non compté).
- `stock_movements` : inventaires et ajustements (motif obligatoire), ajout seul (RLS + trigger `private.guard_stock_movements`).
- Données : `services/stock.service.ts`, hooks `features/stock/useStock.ts` (clé `['stock']`, invalidée aussi par les achats).

## Tableau de bord (`/`)
- Calculs : `src/domain/dashboard.ts` (périodes jour/semaine/mois/libre comparées « à date » à la période précédente, totaux, panier moyen hors lots, répartitions, classements, alertes). Bloc « Résultat » : Ventes, Achats, Charges, Dépenses totales, Résultat, Taux de résultat (`src/domain/charges.ts`).
- Données : `services/dashboard.service.ts` charge en une fois la période et sa comparaison depuis les vues (`v_day_summary`, `v_vat_by_rate`, `v_order_sales`, `v_day_payments`, `v_product_sales`).
- Période dans l'URL : `?p=jour|semaine|mois|periode&d=AAAA-MM-JJ&du=…&au=…`.
- Graphiques en HTML/CSS (`features/dashboard/charts.tsx`) : une seule série, barres `amount` (framboise), valeurs écrites en texte, info-bulle et vue tableau.
- Alerte « aucune saisie » seulement après la première journée jamais saisie.

## Exercices (`/exercices`)
- Clôture de l'exercice à une date choisie (décision du gérant, 14/11/2026) : **verrou réel** en base. Table `fiscal_years` (début, fin, clôturé le/par, rouvert le/par), écriture uniquement via les RPC `close_fiscal_year(p_end, p_start)` (fin au plus tard hier ; début = lendemain de la clôture précédente, choisi pour le premier exercice). Date de clôture proposée par défaut : **31/12** (gérant, 15/11/2026, `suggestedClosingDate`) ; tant qu'elle n'est pas passée, l'écran indique « clôture possible à partir du 01/01 » et `reopen_fiscal_year(id)` (seul le dernier exercice clôturé ; confirmation à l'écran).
- `private.closed_through()` = dernière fin non rouverte ; `private.assert_date_open(date)` refuse toute écriture datée jusque-là : journées (comptages compris), commandes, lignes, paiements (via `assert_day_editable`), ajustements, achats, mouvements de stock. Charges commencées dans l'exercice : seule la date de fin (après la clôture) et la note changent ; ni suppression ni nouveau montant. Testé en pgTAP (`test_30`).
- Bilan (`src/domain/fiscal.ts`, `features/fiscal/FiscalReportView`) : ventes (jours de service, commandes, encaissements par moyen), achats, charges par catégorie, dépenses, résultat, taux ; aperçu avant clôture, impression PDF (`window.print`, bandeau masqué par `print:hidden`) et CSV (mention art. 293 B en franchise).
- Données : `services/fiscal.service.ts`, hooks `features/fiscal/useFiscal.ts` (clé `['fiscal-years']` ; clôture et réouverture invalident tout le cache).

## Factures (`/factures`)
- Format **ticket de restaurant** (≈ 8 cm, décision du gérant 14/11/2026), pas de A4. Créée **depuis une commande** servie et synchronisée : bouton « Facture » dans la liste des commandes de `/saisie` (`features/invoices/InvoiceDialog`), nom du client obligatoire, adresse facultative (à remplir pour une entreprise).
- RPC `create_invoice(order_id, nom, adresse)` : instantané figé (vendeur, client, lignes avec suppléments, paiements, total, mention art. 293 B en franchise), numéro **F-AAAA-NNNN** continu par année sans trou (`private.invoice_counters`), une seule facture en cours par commande. Refus si l'entreprise n'est pas renseignée. `create_credit_note(invoice_id)` : avoir **A-AAAA-NNNN** (montants négatifs), un seul par facture ; ensuite une nouvelle facture peut être faite. Table `invoices` immuable (trigger `private.guard_invoices`) : ni modification ni suppression ; si la commande est supprimée, la facture reste (lien mis à null). Testé en pgTAP (`test_31`). En régime assujetti, il faudra ajouter la ventilation de TVA sur le ticket.
- Mentions de l'entreprise : colonnes `settings.business_name`, `legal_name`, `business_address`, `siret` (14 chiffres), `business_phone`, `invoice_footer` ; carte « Mon entreprise » de `/parametres`.
- Ticket : `features/invoices/InvoiceTicket` ; impression via `PrintTicketButton` (copie du ticket dans `.print-ticket-area` hors de l'application, `@page` 80 mm, styles dans `src/styles/index.css`). Règles d'affichage : `src/domain/invoice.ts`. PDF (29/11/2026) : bouton « PDF » (« Envoyer PDF » sur téléphone/tablette, via le partage du système : WhatsApp, e-mail, Fichiers ; sinon téléchargement) → fichier `F-AAAA-NNNN.pdf`, une page de 80 mm de large à la hauteur du contenu, texte vectoriel. Contenu bloc par bloc : `invoiceTicketBlocks` (domaine, testé) ; dessin : `src/lib/ticketPdf.ts` (jsPDF chargé à la demande, polices standard Windows-1252 via `pdfSafeText`). Données : `services/invoices.service.ts`, hooks `features/invoices/useInvoices.ts` (clés `['invoices']`, `['business-info']`).

## Sauvegarde mensuelle par e-mail (29/11/2026)
- Le **5 de chaque mois** (pg_cron `o81-monthly-export`, 6 h UTC), fichier **Excel** des commandes du **mois précédent** envoyé à `settings.backup_email` (o81officiel@gmail.com, choisi par le gérant), carte « Sauvegarde mensuelle » de `/parametres` (adresse + « Envoyer maintenant (mois dernier) »).
- Fonction serveur `supabase/functions/monthly-export` (`verify_jwt` désactivé : elle authentifie elle-même) : appel planifié avec l'en-tête `x-export-secret` (secret aléatoire du coffre Vault `monthly_export_secret`, vérifié par `public.export_secret_ok`, exécutable par service_role seulement) ou appel manuel d'un administrateur (session + `mfa_satisfied`). Classeur SheetJS (`npm:xlsx`), 3 feuilles : Commandes (une ligne par commande, détail, total, paiements par moyen, note), Produits (une ligne par ligne de commande, suppléments et remises), Journées (ventes et encaissements par jour, lots compris, ligne TOTAL). Contenu : `supabase/functions/_shared/monthlyExport.ts` (pur, testé par `src/domain/monthlyExport.test.ts`). Montants stockés uniquement, commandes annulées listées mais exclues des totaux.
- Envoi par **Brevo** (choix du 29/11/2026 : compte Brevo du développeur, pas du client ; API `v3/smtp/email`) : secrets de la fonction `BREVO_API_KEY` et `BACKUP_FROM` (adresse d'expéditeur validée dans Brevo). Repli possible sur Resend (`RESEND_API_KEY`, `BACKUP_FROM` facultatif ; sans domaine vérifié, Resend n'envoie qu'à l'adresse du compte). Testé en pgTAP (`test_32`).

## Exports CSV (`/exports?du=&au=`)
- Format : `src/domain/csv.ts` (séparateur `;`, montants « 6,50 » sans séparateur de milliers, dates JJ/MM/AAAA, CRLF, UTF-8 avec BOM).
- Contenu : `src/domain/exports.ts` (ventes détaillées, synthèse journalière avec écarts, TVA par taux + mention art. 293 B en franchise, paiements, ajustements, achats). Aucun recalcul de prix : uniquement les montants stockés.
- Données : `services/exports.service.ts`, lecture paginée par 1 000 lignes (limite de l'API).
- Correspondance données → exports et noms de fichiers : `features/exports/buildExports.ts`.
- Franchise de TVA (décision du gérant) : la TVA n'apparaît nulle part dans l'interface ni dans les exports. `franchiseVariant` retire les colonnes HT/TVA (ventes, synthèse, ajustements), la synthèse porte la mention art. 293 B en dernière ligne, l'export « TVA par taux » est masqué. Le moteur reste en base et réapparaît automatiquement si `settings.vat_regime = 'assujetti'`.

## Direction artistique
Variante « blanc & framboise » (maquette fournie par le gérant le 14/10/2026 ; remplace « crème & rouge » et le thème sombre de la spec §13).
Fond de page et bandeau `bg` #FFFFFF, cartes et éléments à faire ressortir `card` #F7F3EC (écru très clair, chaud sans tirer vers le jaune), bordures `border` #E6DFD3, actions et sélection `primary` #E01F5A avec texte `on-primary` blanc, états doux (puce menu, badge Brouillon) `primary-soft` #FDE8EE avec texte `on-primary-soft`, montants/KPI `amount` #C8195A, texte `text` #221A1E (quasi-noir, gris rosé très foncé, pour le contraste), secondaire `muted` #656969. Onglets de catégories en pilules (`rounded-full`), navigation active en framboise.
Titres en `font-display` (Oswald, majuscules : simple, rectangulaire, lisible, référence « MARDI 13 OCTOBRE »), texte en Inter. Produits (saisie, lots) : NOM en `font-display` majuscules, plus gros que le prix affiché juste en dessous ; utilitaire `tabular` pour les chiffres. Boutons tactiles hauteur min `min-h-touch` (3,5 rem). Logo O'81 noir sur fond transparent (`/logo-o81-dark.png`, source `assets/logo-o81-source.webp`) uniquement dans l'en-tête et sur l'écran de connexion. Pas d'animations superflues.
Ne jamais utiliser une couleur en dur : ajouter un token dans `theme.css`. Tout élément posé sur `bg-primary` utilise `text-on-primary`. Tout élément posé sur `bg-primary-soft` utilise `text-on-primary-soft`.

## Déploiement
- Dépôt GitHub privé `mehdikoob/Lovely`, branche `main`.
- Vercel : projet `o81` (ex-`lovelyfood81`, même identifiant ; espace « Mehdi Koob's projects », offre Hobby pour la phase de test ; passage en Pro avant un usage commercial réel). Production : https://o81.vercel.app, seule adresse publique (l'ancienne lovelyfood81.vercel.app a été retirée du projet le 14/10/2026 à la demande du gérant).
- En Hobby, les déploiements depuis Git sont bloqués (« commit author did not have contributing access ») et la CLI l'est aussi si elle envoie les métadonnées Git. Procédure de mise en production (après confirmation du gérant) : `git archive HEAD` dans un dossier temporaire sans `.git`, y copier `.vercel/` (lien du projet) et `.vercelignore`, puis `npx vercel@latest deploy --prod --yes` depuis ce dossier. Vérifier ensuite que le CSS servi contient la couleur `--color-primary` de `theme.css`. En Pro, chaque push sur `main` déploiera la production.
- Variables Vercel (Production et Preview) : `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` uniquement. Ne jamais ajouter l'intégration Supabase de Vercel (elle injecte la clé `service_role`).
- Supabase → Authentication → URL Configuration : Site URL = https://o81.vercel.app ; Redirect URLs = `https://o81.vercel.app/**`, `https://o81-*.vercel.app/**` (previews) et `http://localhost:5173/**`.
- Mise en production par Claude (15/11/2026) : jeton Vercel du gérant enregistré comme secret réseau de l'environnement cloud pour `api.vercel.com` (jamais dans le dépôt). Depuis un `git archive HEAD` dans un dossier temporaire avec `.vercel/project.json` (`projectId` prj_lFE3OeNCuyYFrZH5jm38IHTTATeU, `orgId` team_Lq3wvVVmxGxSOIAaENPt8zq0) : `npx vercel@latest deploy --prod --yes --token proxyinjected` (valeur factice remplacée par le proxy ; sans tiret). Toujours après confirmation du gérant.
- Connecteur Vercel de Claude : accès autorisé à l'espace « mehdi-koob-s-projects » le 14/11/2026 (`teamId` team_Lq3wvVVmxGxSOIAaENPt8zq0) pour lire projets et déploiements ; la mise en production reste faite par le gérant avec la CLI sur son PC.

## Sécurité et règles de travail
- Front : uniquement `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (clé publishable). **Jamais** la clé `service_role` dans le code, le dépôt ou Vercel.
- `.env.local` est ignoré par git ; `.env.example` sert de modèle.
- RLS activée sur toutes les tables ; schéma uniquement via migrations dans `supabase/migrations/`.
- Jamais de suppression de données, de création de projet payant ni de déploiement en production sans confirmation explicite du gérant.
- Travail phase par phase (PLAN.md) : résumé et validation à la fin de chaque phase.
