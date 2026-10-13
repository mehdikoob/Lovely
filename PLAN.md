# PLAN — Phase 0 : LovelyFood81 (v3, validé le 13/10/2026)

Ce document est le livrable de la phase 0 (section 16 de la spec). Il contient les décisions prises, le schéma de données, l'arborescence du projet et les choix techniques.

---

## 1. Décisions (réponses du 13/10/2026)

| # | Sujet | Décision |
|---|---|---|
| 1 | Paiement à la saisie | **Le plus flexible.** On peut renseigner le paiement **par commande** : moyen par défaut paramétrable, répartition sur plusieurs moyens possible, déduit du canal pour les plateformes. On peut aussi saisir **une répartition globale pour la journée** (utile en mode lot). Les deux peuvent se combiner. Le théorique de chaque moyen est la somme de tous les paiements saisis. Si une partie du CA n'est rattachée à aucun moyen de paiement, elle est affichée comme « non affecté ». |
| 2 | Écart espèces | **Le plus flexible.** Le fond de caisse de début et celui de fin sont facultatifs. Un paramètre indique si ton comptage de fin inclut le fond de caisse. Écart = espèces comptées (hors fond) − espèces théoriques. Le fond de fin d'une journée est proposé comme fond de début de la suivante. |
| 3 | Validée / Verrouillée | **Le plus flexible.** **Validée** : les commandes ne sont plus modifiables, les corrections se font par ajustement. Tu peux aussi **rouvrir** une journée validée : le motif est obligatoire et l'action est tracée dans le journal d'audit. **Verrouillée** (par mois entier, une fois le mois envoyé au comptable) : plus aucune modification ni réouverture n'est possible. |
| 4 | Sauces | Pas de suivi. Les variantes restent facultatives. |
| 5 | Types de lignes | Ma proposition est validée : vente, offert (0 € de CA, valeur conservée), offre promo, annulation (hors CA), remise. |
| 6 | Plateformes | Le CA est le prix payé par le client, la commission est suivie à part. Pour garder de la souplesse, un **prix spécifique par canal est possible, mais facultatif** (par défaut, c'est le prix boutique). |
| 7 | TVA | **Auto-entreprise en franchise en base de TVA** (art. 293 B du CGI). Voir la section 2. |
| 8 | Journée de service | Aucune commande après minuit, donc **journée de service = date calendaire**. Pas de réglage de bascule. |
| 9 | Utilisateurs | **Un seul utilisateur, le gérant.** Pas de rôle employé en V1, et inscription publique désactivée. |
| 10 | Logo | Fourni et enregistré dans `assets/logo-lovelyfood81-source.png`. |

### Écarts volontaires par rapport à la spec initiale
- **Section 2 (rôles)** : le rôle `employee` est retiré de l'interface et des tests. La colonne `role` est conservée dans `profiles` pour pouvoir le rajouter plus tard.
- **Section 9 (une journée validée n'est plus modifiable)** : la réouverture d'une journée validée est ajoutée, avec motif et trace dans le journal d'audit. Elle est impossible pour une journée verrouillée.
- **Section 10 (TVA)** : le moteur de TVA est conservé mais reste en sommeil (voir la section 2).

---

## 2. Régime fiscal : franchise en base de TVA

- Le paramètre `vat_regime` vaut `franchise` par défaut, et peut passer à `assujetti` si l'entreprise dépasse les seuils de la franchise.
- En franchise :
  - toutes les lignes sont enregistrées avec un taux de 0 %, donc **HT = TTC** ;
  - les écrans et le dashboard affichent un « CA » unique, sans HT ni TVA ;
  - les exports portent la mention « TVA non applicable, art. 293 B du CGI ».
- La structure de TVA (taux, affectation par catégorie et par mode de vente) reste en base, mais est cachée dans les paramètres. Si tu passes un jour à la TVA, il suffit de saisir les taux et de basculer le régime, sans modifier le code. Les journées déjà enregistrées gardent leur taux d'origine de 0 %, car chaque ligne garde le taux du moment de la vente.

### Mis en suspens (à reprendre plus tard, hors V1)
Ces deux ajouts ont été proposés puis mis de côté à la demande du gérant :
- **Dashboard** : le CA cumulé de l'année civile est comparé à deux seuils que tu saisis toi-même dans les paramètres : le plafond du régime micro et le seuil de franchise de TVA. Une alerte s'affiche quand tu approches de l'un d'eux. Aucun montant n'est codé en dur, puisque ces seuils changent selon les années.
- **Export** : une synthèse du CA par mois et par trimestre, pratique pour la déclaration URSSAF. Par défaut, chaque vente est comptée à sa date de vente. Un paramètre permet de compter les ventes plateformes à la date de leur versement. Ton comptable pourra te dire laquelle des deux méthodes utiliser.

---

## 3. Choix techniques

| Sujet | Choix |
|---|---|
| Front | React 18 + Vite + TypeScript strict |
| Style | Tailwind CSS v4 : les tokens de la DA sont centralisés dans `src/styles/theme.css` (bloc `@theme`, qui sert de config Tailwind en v4) |
| Typo | Oswald (titres) + Inter (texte et chiffres, avec `tabular-nums`), via `@fontsource` |
| Données serveur | TanStack Query au-dessus de la couche `services/` |
| Brouillon hors ligne | IndexedDB (`idb-keyval`) : le brouillon est écrit localement à chaque modification, puis synchronisé dès que le réseau répond |
| Validation | Zod, avec des schémas partagés entre les formulaires et les services |
| Dates | `date-fns` + `date-fns-tz` (Europe/Paris) |
| Tests | Vitest pour `src/domain` ; pgTAP (`supabase test db`) pour la RLS et les triggers |
| Logo | Version blanche sur fond transparent générée à partir du logo fourni, pour aller sur le fond noir |

**Principe contre la duplication de la logique :** les totaux de chaque ligne sont calculés une seule fois dans `src/domain`, puis enregistrés sur la ligne. La base se contente de les additionner dans des vues SQL.

**Environnement :** Node 24, npm 11, git 2.54 et Supabase CLI 2.120 sont installés. GitHub CLI (`gh`) n'est pas installé.

---

## 4. Schéma de données

Conventions communes :
- `id uuid` fourni par le client (avec `gen_random_uuid()` comme valeur par défaut de secours) ;
- colonnes `created_at` et `updated_at` (mises à jour par un trigger) ;
- montants en `integer` (centimes), suffixés `_cents` ; taux en `integer` (points de base), suffixés `_bp` ;
- RLS activée sur toutes les tables.

Les tables marquées ➕ s'ajoutent à la liste minimale de la spec.

### 4.1 Utilisateurs et paramètres
- **profiles** — `id` (= auth.users.id), `display_name`, `role` (`admin` par défaut ; `employee` est réservé pour plus tard)
- **settings** (une seule ligne) :
  - `vat_regime` (`franchise` | `assujetti`) ;
  - `discrepancy_threshold_cents`, `default_cash_float_cents`, `cash_count_includes_float` (bool) ;
  - `timezone`.
- **devices** — `name`, `last_seen_at`, `revoked_at` (prévu pour la V2)

### 4.2 Catalogue
- **➕ vat_rates** — `label`, `rate_bp`, `active` (vide en franchise)
- **categories** — `name`, `sort_order`, `active`, `vat_dine_in_id`, `vat_takeaway_id`, `vat_delivery_id` (tous null en franchise)
- **products** — `category_id`, `name`, `kind` (`item` | `formula` | `supplement`), `price_cents`, `menu_supplement_cents`, `menu_label`, `active`, `sort_order`, et les colonnes `vat_*_id` qui priment sur les taux de la catégorie
- **➕ product_channel_prices** — `product_id`, `channel`, `price_cents`, `menu_supplement_cents` (facultatif : prix spécifique à un canal)
- **product_variants** — `product_id`, `name`, `sort_order`, `active` (parfums de boisson, coulis, choix de box, bouchées)
- **➕ category_supplements** — `category_id`, `product_id` (exemple : Cheddar, Rosty et Oignon frit rattachés à BURGERS)
- **formulas** — `product_id` (relation 1–1), `description`
- **➕ formula_items** — `formula_id`, `label`, `quantity`, `item_type` (`bouchee` | `frites` | `boisson` | `sauce` | `autre`), `sort_order`
- **price_history** — `product_id`, `channel` (null = prix boutique), `price_cents`, `menu_supplement_cents`, `valid_from`, `changed_by` (rempli par un trigger)
- **offers** — `name`, `description`, `condition`, `price_cents`, `starts_on`, `ends_on`, `active`

### 4.3 Journées, commandes et lignes
- **sales_days** — `service_date` (unique), `status` (`draft` | `validated` | `locked`), plus les champs de clôture :
  - `cash_float_start_cents`, `cash_float_end_cents`, `cash_counted_cents` ;
  - `card_terminal_cents`, `meal_voucher_cents`, `z_ticket_cents` ;
  - `closing_comment`, `validated_at`, `locked_at`.
- **orders** — `sales_day_id`, `entry_mode` (`order` | `batch`), `service_mode` (`dine_in` | `takeaway` | `delivery`), `channel` (`direct` | `uber_eats` | `deliveroo` | `other`), `source` (`manual` | `tablet` | `import`), `status` (`in_progress` | `served` | `cancelled`), `ordered_at`, `note`, `device_id`
- **order_lines** — `order_id`, `parent_line_id` (rattache un supplément à sa ligne principale), `line_type` (`sale` | `free` | `promo` | `cancellation` | `discount`), `product_id`, `variant_id`, `offer_id`, `quantity`, `is_menu`
  - **instantané au moment de la vente** : `product_name`, `variant_name`, `unit_price_cents`, `menu_supplement_cents`, `vat_rate_bp` ;
  - **totaux calculés par le module domaine** : `total_ttc_cents`, `total_ht_cents`, `total_vat_cents`, `catalog_value_cents`.

### 4.4 Paiements et plateformes
- **➕ payment_methods** — `name`, `kind` (`cash` | `card` | `meal_voucher` | `platform` | `other`), `is_default`, `active`, `sort_order`
- **payments** — `sales_day_id`, `order_id` (null pour une répartition globale de la journée), `payment_method_id`, `amount_cents`
- **platforms** — `name`, `channel`, `payment_method_id`, `commission_bp`, `payout_delay_days`, `active`
- **platform_payouts** — `platform_id`, `period_start`, `period_end`, `expected_cents`, `received_cents`, `received_on`, `status` (`pending` | `received` | `discrepancy`), `note`

### 4.5 Corrections et traçabilité
- **adjustments** — `sales_day_id`, `kind` (`sale` | `payment`), `amount_cents` (signé), `payment_method_id`, `reason` (obligatoire), `author_id`
  - impossibles à modifier ou supprimer ; création refusée si la journée est verrouillée.
- **audit_log** — `actor_id`, `action`, `table_name`, `row_id`, `before`, `after`, `at`
  - écriture uniquement par trigger, en insertion seule.

### 4.6 Règles appliquées en base
- **`orders`, `order_lines`, `payments`** : toute écriture est refusée si la journée n'est pas en `draft`.
- **`sales_days`** :
  - transitions autorisées : `draft → validated → locked`, plus `validated → draft` via la fonction `reopen_day(day_id, reason)` (journalisée, refusée si la journée est `locked`) ;
  - une journée `validated` ou `locked` ne peut pas être supprimée ;
  - la validation est refusée sans commentaire si un écart dépasse le seuil.
- **Verrouillage mensuel** : la fonction `lock_month(year, month)` exige que toutes les journées du mois soient validées.
- **RLS** : accès réservé aux utilisateurs authentifiés dont le profil a le rôle `admin`. Aucun accès anonyme. `audit_log` est en lecture seule.
- **Vues** (elles font uniquement des sommes) : `v_day_summary`, `v_day_payments`, `v_vat_by_rate`, `v_product_sales`.
- **Realtime** : publication prête pour `orders` et `order_lines`, désactivée tant que la V2 n'est pas lancée.

---

## 5. Arborescence

```
lovelyfood81/
├── CLAUDE.md · README.md · PLAN.md · Spec.md
├── .env.example · .gitignore · vercel.json
├── index.html · package.json · tsconfig*.json · vite.config.ts
├── assets/                    # sources graphiques (logo d'origine)
├── public/                    # logo blanc pour fond noir, favicon
├── supabase/
│   ├── config.toml
│   ├── migrations/            # migrations versionnées
│   ├── seed.sql               # catalogue initial
│   └── tests/                 # tests pgTAP (RLS, verrouillage, audit)
└── src/
    ├── main.tsx
    ├── app/                   # router, providers, layouts, garde d'authentification
    ├── domain/                # logique métier pure + tests Vitest
    │   ├── money.ts · vat.ts · pricing.ts · totals.ts
    │   ├── reconciliation.ts · platforms.ts · csv.ts
    │   └── schemas/           # schémas Zod
    ├── services/              # seul point d'accès à Supabase
    ├── features/              # auth, catalog, entry, closing, platforms, dashboard, exports, settings
    ├── components/ui/         # Button, Card, Amount, Stepper, Badge, BrushStroke...
    ├── lib/                   # brouillon IndexedDB, dates
    ├── styles/                # theme.css (tokens DA), index.css
    └── types/database.ts      # types générés depuis Supabase
```

---

## 6. Infrastructure

- **Supabase** : le projet existant « Lovely Food » (`fvpuoyckiozzhraoqpgd`, région eu-west-3 Paris, Postgres 17, base vide) sera utilisé. Le schéma y sera appliqué par migrations en phase 2, après ta confirmation.
- **GitHub** : le connecteur GitHub de cette session n'est pas encore autorisé, et `gh` n'est pas installé. La création du dépôt et le premier push attendent donc l'autorisation du connecteur. D'ici là, le dépôt git reste local.
- **Vercel** : le connecteur est disponible. La configuration n'aura lieu qu'en phase 10, après ta confirmation.
