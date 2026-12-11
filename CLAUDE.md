# Nolio – notes pour les agents

- Gestionnaire de paquets : **bun** (`bun install`, `bun run …`). Ne pas ajouter de lockfile npm/yarn.
- Avant de pousser : `bun run typecheck && bun run test && bun run build`.
- Toute modification de `worker/db/schema.ts` doit être accompagnée d'une migration (`bun run db:generate`) ; la CI vérifie que `drizzle/` est à jour.
- Montants en centimes (entiers). Chaque requête SQL doit filtrer par `userId` (appli multi-utilisateur).
- UI en français, mobile-first, couleurs de la charte définies dans `src/index.css` (`forest`, `mint`, `cream`, `gold`, `ink`).
- Ne pas monter `@cloudflare/vite-plugin` en 2.x sans migrer la config (voir README).
