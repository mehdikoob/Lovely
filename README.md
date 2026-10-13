# LovelyFood81 · Suivi des ventes

Outil interne de suivi du chiffre d'affaires et de rapprochement de trésorerie pour LovelyFood81 (Mazamet). Ce n'est pas une caisse enregistreuse.

## Démarrage

```bash
npm install
cp .env.example .env.local   # puis renseigner l'URL et la clé publishable Supabase
npm run dev
```

L'app est ensuite disponible sur http://localhost:5173.

## Scripts

| Commande | Rôle |
|---|---|
| `npm run dev` | serveur de développement |
| `npm run build` | vérification des types et build de production |
| `npm test` | tests de la logique métier (Vitest) |
| `npm run db:types` | régénération des types TypeScript depuis Supabase |

Pour la stack, l'architecture et les conventions, voir [CLAUDE.md](CLAUDE.md). Pour les décisions et les phases, voir [PLAN.md](PLAN.md).
