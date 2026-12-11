# Nolio

PWA perso pour suivre son budget et son patrimoine, pensée pour tourner **gratuitement** sur Cloudflare.

- **Le mois** : la liste des prélèvements de chaque compte (`15 - Orange - 29€`), à cocher quand ils passent. Les prélèvements récurrents sont recréés automatiquement chaque mois, les dépenses ponctuelles ne concernent que le mois en cours. Import direct d'une note Google Keep par copier-coller.
- **Le patrimoine** : tous les comptes (courant, livrets, PEA, assurance vie, prêts, immobilier…) agrégés, avec la répartition et la courbe d'évolution du patrimoine net. Saisie manuelle des soldes pour l'instant (le modèle prévoit `external_provider` / `external_id` pour brancher un agrégateur plus tard).
- Connexion Google, données cloisonnées par utilisateur.

## Stack

| Brique | Choix | Coût |
| --- | --- | --- |
| Front | React 19 + Vite + Tailwind 4, PWA (`vite-plugin-pwa`) | – |
| API | Hono sur **Cloudflare Workers** (assets statiques servis par le même Worker) | Free : 100k requêtes/jour |
| Base | **Postgres sur Neon** (free : 1 Go/projet, 100 h de calcul/mois, mise en veille auto) via **Cloudflare Hyperdrive** | Free : 100k requêtes/jour |
| ORM | Drizzle (`drizzle/` = migrations SQL) | – |
| Auth | Google OAuth (code + PKCE) maison, sessions en base, cookie HttpOnly | – |
| Outils | Bun (install, scripts), Vitest, GitHub Actions | – |

Les montants sont stockés en **centimes** (entiers). Les prêts sont saisis en capital restant dû (positif) et comptent en négatif dans le patrimoine.

## Développement local

Prérequis : Bun ≥ 1.2 et un Postgres local (ou Docker).

```bash
bun install
docker run -d --name nolio-pg -e POSTGRES_USER=nolio -e POSTGRES_PASSWORD=nolio -e POSTGRES_DB=nolio -p 5432:5432 postgres:16
cp .dev.vars.example .dev.vars        # DEV_AUTH=true active un bouton "Connexion de développement"
bun run db:migrate
bun run dev                           # http://localhost:5173
```

Scripts utiles : `bun run typecheck`, `bun run test`, `bun run build`, `bun run db:generate` (après une modif de `worker/db/schema.ts`).

## Mise en production (une seule fois)

1. **Neon** : créer un compte gratuit et un projet (région Europe, ex. `aws-eu-central-1`), récupérer la connection string `postgres://…`.
2. **Hyperdrive** :
   ```bash
   bunx wrangler login
   bunx wrangler hyperdrive create nolio-db --connection-string="postgres://…"
   ```
   Copier l'`id` renvoyé dans `wrangler.jsonc` (`hyperdrive[0].id`).
3. **Google OAuth** : dans Google Cloud Console → *APIs & Services → Credentials*, créer un *OAuth client ID* de type *Web application* avec l'URI de redirection `https://<ton-worker>.workers.dev/api/auth/google/callback` (et `http://localhost:5173/api/auth/google/callback` pour le local). Puis :
   ```bash
   bunx wrangler secret put GOOGLE_CLIENT_ID
   bunx wrangler secret put GOOGLE_CLIENT_SECRET
   ```
4. **Restreindre l'accès** : mettre ton email dans `ALLOWED_EMAILS` (`wrangler.jsonc`) pour que personne d'autre ne puisse créer de compte.
5. **Déploiement auto** : dans GitHub → *Settings → Secrets and variables → Actions*, ajouter `CLOUDFLARE_API_TOKEN` (modèle *Edit Cloudflare Workers*), `CLOUDFLARE_ACCOUNT_ID` et `DATABASE_URL` (la connection string Neon, utilisée pour les migrations). Chaque push sur `main` migre la base puis déploie. Sans ces secrets, le workflow se contente de passer.

## Structure

```
shared/      logique partagée front/back (montants, mois, catégories, import Keep, patrimoine)
worker/      API Hono
  routes/        endpoints : validation zod, puis appel d'un service ou d'un repository
  services/      logique sur plusieurs tables (ouverture d'un mois, récurrents, import Keep)
  repositories/  accès base, un fichier par table, scopé par utilisateur
  db/            schéma Drizzle et connexion
tests/       tests unitaires (shared/) et d'intégration (tests/integration, avec DATABASE_URL)
src/         front React (pages Mois, Patrimoine, Comptes, Profil)
drizzle/     migrations SQL générées
public/brand logos et mascotte (provisoires, extraits de la planche d'identité)
```

## Notes

- `@cloudflare/vite-plugin` est volontairement en **1.x** : la 2.0 (déc. 2026) remplace `wrangler.jsonc` par `cloudflare.config.ts` et le CLI `cf`. Migration possible plus tard via `npx cf migrate`.
- Les logos de `public/brand/` sont des découpes provisoires de la planche d'identité, à remplacer par les fichiers définitifs.
