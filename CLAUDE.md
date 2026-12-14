# Nolio – notes pour les agents

- Gestionnaire de paquets : **bun** (`bun install`, `bun run …`). Ne pas ajouter de lockfile npm/yarn.
- Avant de pousser : `bun run typecheck && bun run test && bun run build`.
- Toute modification de `worker/db/schema.ts` doit être accompagnée d'une migration (`bun run db:generate`) ; la CI vérifie que `drizzle/` est à jour.
- Montants en centimes (entiers). Chaque requête SQL doit filtrer par `userId` (appli multi-utilisateur).
- Worker en trois couches : `routes/` (validation zod → service ou repository → JSON) → `services/` (logique qui touche plusieurs tables : ouverture d'un mois, propagation d'un récurrent, import Keep) → `repositories/` (un fichier par table, seul endroit où l'on écrit du Drizzle).
  - Aucun import de `drizzle-orm` ni de `db/client` dans `worker/routes/` ou `worker/services/`.
  - Les repositories métier sont construits avec le `userId` (`createRepositories(db, userId)`, exposé en `c.var.repos`) et filtrent chaque requête dessus ; seuls `users`/`sessions` ne sont pas scopés (auth).
  - Nouvelle requête → nouvelle méthode au nom métier dans le bon repository, avec un test dans `tests/integration/` si elle touche à l'isolation entre utilisateurs.
- Tests d'intégration : `DATABASE_URL=postgres://… bun run test` sur une base migrée (sautés sans `DATABASE_URL`).
- UI en français, mobile-first, couleurs de la charte définies dans `src/index.css` (`forest`, `mint`, `cream`, `gold`, `ink`, `surface`…).
  - Mode sombre : ces couleurs sont redéfinies sous `.dark`. Utiliser les jetons (`bg-surface` et non `bg-white`, `hover:bg-ink/5` et non `bg-black/5`, `var(--chart-…)` pour les graphiques), pas de couleurs en dur.
- Ne pas monter `@cloudflare/vite-plugin` en 2.x sans migrer la config (voir README).
