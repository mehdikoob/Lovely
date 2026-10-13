\# SPEC — LovelyFood81 : app de suivi des ventes et rapprochement de trésorerie



\## 0. Instructions pour Claude Code (mode plan)

\- Lis toute cette spécification avant de proposer un plan.

\- Pose tes questions bloquantes AVANT de coder, une liste courte et numérotée.

\- Travaille phase par phase (section 16). À la fin de chaque phase : résumé de ce qui est fait, ce qui reste, puis attends ma validation.

\- Ne crée jamais de projet payant, ne supprime jamais de données et ne lance aucun déploiement en production sans ma confirmation explicite.

\- Ne mets jamais de secret dans le code ni dans un commit. Fournis un fichier .env.example.

\- Crée un fichier CLAUDE.md à la racine qui résume la stack, les conventions et les commandes utiles.



\## 1. Contexte

LovelyFood81 est un fast-food halal à Mazamet (à emporter et livraison).

Le gérant veut, en fin de service, saisir les commandes du jour, les valider, puis suivre son CA et rapprocher ses ventes de sa trésorerie (espèces, CB, tickets restaurant, plateformes de livraison).



Cette app est un OUTIL DE SUIVI INTERNE, pas un logiciel de caisse.

Elle ne doit être ni présentée ni utilisée comme caisse enregistreuse, et ne gère aucun encaissement en temps réel.



\## 2. Utilisateurs et rôles

\- Gérant (admin) : accès complet, catalogue, validation des journées, dashboard, exports, paramètres

\- Employé (optionnel) : saisie uniquement, pas de validation ni de modification du catalogue

\- Rôles stockés dans une table profiles, appliqués par les politiques RLS de Supabase



\## 3. Supports

\- Responsive, priorité tablette et mobile

\- Saisie possible à une main, boutons larges



\## 4. Stack technique

\- Front : React + Vite + TypeScript

\- Style : Tailwind CSS

\- Routage : React Router

\- Validation des données : Zod

\- Backend : Supabase (Postgres, Auth, Row Level Security, Realtime, Edge Functions si nécessaire)

\- Hébergement front : Vercel

\- Code source : dépôt GitHub, connecté à Vercel pour le déploiement automatique

\- Tests : Vitest pour la logique métier



\## 5. Règles de données transverses

\- Montants stockés en centimes (entiers), jamais en décimal flottant

\- Fuseau horaire : Europe/Paris

\- Notion de "journée de service" distincte de la date calendaire : une commande passée après minuit pendant le service appartient à la journée de service du jour d'ouverture

\- Identifiants UUID générés côté client (prépare la synchronisation tablette)

\- Horodatage created\_at et updated\_at sur toutes les tables métier

\- Logique métier (prix, formules, TVA, totaux, écarts) centralisée dans un module partagé, testée unitairement, jamais dupliquée dans les composants

\- Accès aux données via une couche de services isolée, jamais d'appels Supabase dispersés dans les composants



\## 6. Catalogue (100 % éditable par le gérant)

Tout est modifiable depuis l'app : catégories, produits, formules, compositions, suppléments, prix, taux de TVA, activation et désactivation.



Fonctionnalités :

\- Catégories ordonnables

\- Produit : nom, catégorie, prix, taux de TVA, actif/inactif, ordre d'affichage

\- Variantes facultatives (parfum de boisson, coulis) : non obligatoires à la saisie

\- Option "menu" sur un produit : supplément fixe (ex. +3 € frites + boisson)

\- Suppléments payants rattachables à une catégorie

\- Formules composées : prix fixe + composition descriptive + éléments inclus

\- Offres temporaires : nom, prix, condition, date de début et de fin, activation manuelle

\- Historique des prix : chaque modification est datée, l'ancien prix est conservé

\- Un produit désactivé reste visible dans l'historique et les statistiques



Catalogue initial à charger via un fichier seed :



BURGERS (option menu +3 € frites et boisson)

Crispy 6,50 / Spicy 6,50 / Lovely 7,00 / CBR 7,00 / 2Chicken 8,00 / 2 Fish 8,00 / Cordon bleu 6,50 / Chèvre 7,00 / Falafel 7,00 / Chicken 5,50 / Fish 5,50 / Veggie 8,00

Suppléments : Cheddar +0,50 / Rosty +1,50 / Oignon frit +0,50

Sauces (gratuites) : Biggy, Blanche, Barbecue, Ketchup, Mayo, Brazil, Cheezy, Algérienne, Samouraï, Chili, Andalouse, Curry, Poivre



BOX AU CHOIX

Petite faim 2,90 € : Crispy x2, Spicy x2, Wingos x2, Chèvres x2, Nuggets x3, Camemberts x3, Mozzasticks x3, Bries x3, Chili cheese x3

Grosse faim 5,00 € : quantités doublées



BUCKET SOLO 10 € (inclus : 1 frite, 1 boisson, 3 sauces)

Crispy (7 crispy) / Spicy (6 spicy) / Wingos (7 wingos) / Cheezy (2 camemberts, 2 mozzasticks, 2 bries, 2 chèvres) / Criswin (4 crispy, 3 wingos) / Krisskam (3 crispy, 4 camemberts) / Krissmozz (3 crispy, 4 mozzasticks) / Chicken (2 crispy, 3 nuggets, 2 wingos)



BUCKET DUO 20 € (inclus : 2 frites, 2 boissons, 6 sauces)

Crispy (14 crispy) / Criswin (7 crispy, 7 wingos) / Cheezy (4 camemberts, 4 mozzasticks, 4 bries, 4 chèvres) / Krisskam (7 crispy, 7 camemberts) / Krissmozz (7 crispy, 7 mozzasticks) / Chicken (5 crispy, 5 nuggets, 4 wingos)



BUCKET FAMILY 30 € (inclus : 1 kg de frites, 1 bouteille, 8 sauces)

Crispy (21 crispy) / Cheezy (7 camemberts, 6 mozzasticks, 6 bries, 6 chèvres) / Krisskam (11 crispy, 10 camemberts) / Lovely (10 crispy, 6 camemberts, 6 mozzasticks) / Chicken (7 crispy, 7 wingos, 8 nuggets) / Criswin (11 crispy, 10 wingos)



BUCKET PERSO (bouchées au choix : Crispy, Nuggets, Wings, Falafel, Camemberts, Mozzasticks, Bries, Chèvres, Chili cheese chèvre)

Solo 7 pièces 10,90 (1 frite, 1 boisson, 3 sauces) / Duo 15 pièces 21,90 (2 frites, 2 boissons, 6 sauces) / Family 22 pièces 32,90 (1 kg de frites, 1 bouteille, 8 sauces)



SALADES

Crispy 8,90 / Spicy 8,90 / Chicken 8,90 / Krisskam 9,90 / Cheezy 9,90 / Lovely 11,90 (13,00 avec boisson)



FRITES

Portion 2,50 / 1 kg 8,00



BOISSONS

Canette 2,00 (variantes : Coca-Cola, Coca Cherry, Coca Zéro, Perrier, Oasis Tropical, Oasis Pomme Cassis, Ice Tea, 7 Up, 7 Up Mojito, Fanta Orange, Fanta Dragon, Orangina)

Bouteille 3,50 (variantes : Pepsi, Coca Cherry, Coca Zéro, 7 Up, Ice Tea, Oasis, Fanta, Orangina)

Eau 50 cl 1,00



DESSERTS

Tiramisu speculoos 3,80 (coulis : chocolat, caramel, fruits rouges)



OFFRE TEMPORAIRE (exemple, désactivée par défaut)

Bouchées +1 € pour tout menu acheté : Nuggets x2, Camembert x2 ou Mozza stick x2



\## 7. Saisie du jour

Objectif : saisir une journée complète en moins de 5 minutes.



\- Sélection de la journée de service (par défaut : aujourd'hui), saisie d'un jour passé autorisée

\- Grille de boutons produits par catégorie, gros boutons, recherche rapide

\- Deux modes de saisie :

&#x20; a) Par commande : plusieurs lignes + mode (sur place, à emporter, livraison) + canal (direct, Uber Eats, Deliveroo, autre)

&#x20; b) Par lot : quantités totales vendues par produit pour la journée

\- Boutons +/- sur les quantités, duplication de la dernière commande

\- Types de lignes distincts : vente, offert, offre promo, annulation, remise

\- Chaque ligne enregistre un instantané : nom du produit, prix unitaire et taux de TVA au moment de la vente

\- Chaque commande porte un champ source (manuel, tablette, import) et un statut (en\_cours, servie, annulée)

\- Brouillon sauvegardé automatiquement, aucune perte en cas de coupure réseau



\## 8. Paiements

Moyens de paiement paramétrables : Espèces, CB, Tickets restaurant, Uber Eats, Deliveroo, Autre.



Plateformes de livraison :

\- Taux de commission paramétrable par plateforme

\- Délai de versement paramétrable

\- Suivi des montants attendus et des versements reçus (statuts : en attente, reçu, écart)



\## 9. Clôture et rapprochement de la journée

Écran de clôture en fin de saisie :

\- Total théorique calculé à partir des ventes saisies, par moyen de paiement

\- Saisie du réel : fond de caisse début et fin, comptage espèces, total TPE (CB), total tickets restaurant, total ticket Z de la caisse si disponible (facultatif)

\- Calcul automatique des écarts par moyen de paiement

\- Commentaire obligatoire si un écart dépasse un seuil paramétrable

\- Statuts de journée : Brouillon → Validée → Verrouillée



Règles d'intégrité (appliquées côté base de données, pas seulement côté interface) :

\- Une journée validée n'est plus modifiable ni supprimable (trigger Postgres + RLS)

\- Correction uniquement par ligne d'ajustement datée, avec motif et auteur

\- Journal d'audit de toutes les actions sensibles (qui, quoi, quand, avant/après)



\## 10. TVA

\- Taux paramétrable par produit et par mode de vente (sur place, à emporter, livraison)

\- Aucun taux codé en dur : valeurs saisies par le gérant après validation de son expert-comptable

\- Calcul HT, TVA et TTC par ligne, par jour et par période



\## 11. Dashboard

\- CA TTC et HT du jour, de la semaine et du mois, comparé à la période précédente

\- Répartition du CA par moyen de paiement et par canal

\- Écarts de caisse par jour, alerte au-delà du seuil

\- Montants plateformes en attente de versement

\- Top produits et top catégories

\- Panier moyen et nombre de commandes

\- Total des offerts, remises et annulations

\- Journées non saisies ou non validées, signalées en alerte

\- Filtres par période



\## 12. Exports

\- Export CSV par période : ventes détaillées, synthèse journalière, TVA par taux, paiements

\- Format exploitable par un expert-comptable (séparateur point-virgule, montants en euros avec virgule)



\## 13. Direction artistique

Style sombre et sobre, fidèle à l'identité LovelyFood81.

\- Fond : noir profond (#0B0B0B), cartes gris très foncé (#161616), bordures discrètes (#2A2A2A)

\- Actions principales (boutons, alertes, statut urgent) : rouge (#D7261E)

\- Montants, totaux et KPI : or (#D4A017)

\- Texte : blanc cassé (#F5F5F5), texte secondaire gris clair (#9A9A9A)

\- Titres : typo condensée bold (Bebas Neue ou Oswald)

\- Textes et chiffres : Inter, chiffres tabulaires pour aligner les colonnes

\- Logo : losange LovelyFood81 en en-tête et écran de connexion uniquement

\- Touche perso : traits de pinceau rouge discrets en fond de section, sans gêner la lecture

\- Couleurs marketing (violet, rose, bleu) : hors outil

\- Ergonomie de caisse : lisible vite, boutons larges, contrastes forts

\- Pas d'animations superflues, transitions courtes

\- Tokens de couleur et de typo centralisés dans la config Tailwind



\## 14. Évolutivité : prise de commande sur tablette (V2, à anticiper dès la V1)

La V1 ne contient pas ce module, mais l'architecture doit permettre de l'ajouter sans refonte.



Principe V2 :

\- Une tablette au comptoir permet de noter les commandes pendant le service

\- Les commandes arrivent en temps réel dans la journée en cours, au statut brouillon

\- À la clôture, le gérant revoit, corrige et valide comme pour une saisie manuelle

\- La tablette ne gère PAS les encaissements (pas de fonction caisse)



Exigences dès la V1 :

\- Une seule table orders pour toutes les sources (champ source)

\- UUID côté client pour l'idempotence de la synchronisation

\- Table devices : appareils autorisés, nom, dernier accès, révocation possible

\- Supabase Realtime activable sur orders et order\_lines



Exigences V2 :

\- PWA installable sur tablette

\- Fonctionnement hors ligne avec file d'attente de synchronisation

\- Gestion des conflits : la dernière modification gagne, sauf si la journée est validée (synchro refusée et signalée)

\- Interface tactile : grille produits, choix des compositions, notes libres par commande



\## 15. Infrastructure et déploiement

Supabase :

\- Projet dédié, région Europe (Paris) pour le RGPD

\- Schéma géré par migrations versionnées dans supabase/migrations (Supabase CLI)

\- Catalogue initial dans supabase/seed.sql

\- RLS activée sur TOUTES les tables, aucune table publique

\- Politiques RLS testées (un employé ne peut pas valider une journée ni modifier le catalogue)

\- Tables minimales : profiles, categories, products, product\_variants, formulas, price\_history, offers, sales\_days, orders, order\_lines, payments, platforms, platform\_payouts, adjustments, devices, audit\_log, settings



Sécurité :

\- Front : uniquement l'URL du projet et la clé publique (anon / publishable)

\- La clé service\_role n'apparaît jamais dans le front, dans Vercel côté client, ni dans le dépôt

\- .env.local ignoré par git, .env.example fourni



Vercel :

\- Projet relié au dépôt GitHub, déploiement automatique sur la branche main

\- Previews automatiques sur les autres branches

\- Variables d'environnement : VITE\_SUPABASE\_URL, VITE\_SUPABASE\_ANON\_KEY

\- Réécriture des routes vers index.html (SPA)



Sauvegardes :

\- Prévoir le plan Supabase adapté à des données comptables (sauvegardes)

\- Export CSV complet accessible au gérant à tout moment



\## 16. Phases de réalisation (validation obligatoire entre chaque phase)

Phase 0 — Plan : questions bloquantes, schéma de données proposé, arborescence du projet

Phase 1 — Socle : init du projet, Tailwind + DA, CLAUDE.md, .env.example, connexion Supabase

Phase 2 — Base de données : migrations, RLS, triggers de verrouillage, seed du catalogue

Phase 3 — Authentification et rôles

Phase 4 — Gestion du catalogue

Phase 5 — Saisie du jour

Phase 6 — Paiements, clôture, verrouillage, ajustements, audit

Phase 7 — Dashboard

Phase 8 — Exports CSV

Phase 9 — Tests de la logique métier et des politiques RLS

Phase 10 — Déploiement Vercel (après ma confirmation)



\## 17. Hors périmètre V1 (noté pour plus tard)

\- Prise de commande sur tablette (section 14)

\- Dépenses fournisseurs et vision trésorerie complète

\- Gestion des stocks à partir des compositions

\- Connexion directe à une caisse ou aux API des plateformes

