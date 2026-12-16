# Nolio

PWA perso pour suivre son budget et son patrimoine, pensée pour tourner **gratuitement** sur Cloudflare.

- **Le mois** : la liste des prélèvements de chaque compte (`15 - Orange - 29€`), à cocher quand ils passent. Les prélèvements récurrents sont recréés automatiquement chaque mois, les dépenses ponctuelles ne concernent que le mois en cours. Import direct d'une note Google Keep par copier-coller.
- **Le patrimoine** : tous les comptes (courant, livrets, PEA, assurance vie, prêts, immobilier…) agrégés, avec la répartition et la courbe d'évolution du patrimoine net. Saisie manuelle des soldes pour l'instant (le modèle prévoit `external_provider` / `external_id` pour brancher un agrégateur plus tard).
- **PEA et comptes-titres** : les lignes (ticker/ISIN, quantité, prix de revient, date d'achat) sont valorisées au cours de bourse ; la valeur des lignes plus les liquidités devient le solde du compte dans le patrimoine. Cours manuel possible pour un titre non coté. Chaque soir de bourse, une notification push donne le nouveau solde et la variation du jour (à activer dans le Profil).
- Connexion Google, données cloisonnées par utilisateur.

## Stack

| Brique | Choix | Coût |
| --- | --- | --- |
| Front | React 19 + Vite + Tailwind 4, PWA (`vite-plugin-pwa`) | – |
| API | Hono sur **Cloudflare Workers** (assets statiques servis par le même Worker) | Free : 100k requêtes/jour |
| Base | **Postgres sur Neon** (free : 1 Go/projet, 100 h de calcul/mois, mise en veille auto) via **Cloudflare Hyperdrive** | Free : 100k requêtes/jour |
| Icônes perso | **Cloudflare R2** (bucket `nolio-icons`, images 128 px de quelques Ko) | Free : 10 Go stockés, 1M écritures et 10M lectures/mois, sortie gratuite |
| ORM | Drizzle (`drizzle/` = migrations SQL) | – |
| Auth | Google OAuth (code + PKCE) maison, sessions en base, cookie HttpOnly | – |
| Cours de bourse | Endpoints publics de **Yahoo Finance** (`chart` et `search`, sans clé), réponses gardées 10 min dans le **Cache API** du Worker, cours stocké en base sur chaque ligne ; **Cron Trigger** en semaine à 17 h UTC pour valoriser après la clôture d'Euronext | Gratuit (non officiel : en cas de panne, le dernier cours connu reste et la ligne peut passer en cours manuel). Free Workers : 5 Cron Triggers |
| Notifications | **Web Push** standard (VAPID + chiffrement aes128gcm en WebCrypto, sans dépendance), service worker de la PWA | Gratuit, sans service tiers |
| Outils | Bun (install, scripts), Vitest, GitHub Actions | – |

**Icônes** : les prélèvements n'affichent que l'icône de leur catégorie. Les banques françaises sont reconnues dans le nom de l'établissement (`shared/brands.ts`) et affichés en pastille à leur couleur, avec le pictogramme [Simple Icons](https://simpleicons.org) (CC0) quand il existe, sinon leurs initiales : aucun logo officiel n'est copié dans le repo. L'utilisateur peut aussi envoyer sa propre image pour un établissement (recadrée en 128 px côté navigateur, PNG/JPEG/WebP uniquement, stockée dans R2).

Les montants sont stockés en **centimes** (entiers), les cours et quantités des lignes en **millionièmes** (entiers). Les prêts sont saisis en capital restant dû (positif) et comptent en négatif dans le patrimoine.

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

Tout tient dans les offres gratuites : Cloudflare Workers + Hyperdrive, Neon, Google OAuth. Compter ~30 min.

1. **Neon (base Postgres)** : créer un compte sur [neon.com](https://neon.com), un projet `nolio` en région Europe (ex. *AWS Europe Central 1 (Frankfurt)*, proche des datacenters Cloudflare européens). Dans *Connect*, **décocher « Connection pooling »** et copier la connection string directe (`postgresql://…@ep-xxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`, sans `-pooler` dans l'hôte) : Hyperdrive fait déjà le pooling.
2. **Migrer la base** depuis ta machine (la CI le refera ensuite à chaque déploiement) :
   ```bash
   DATABASE_URL="postgresql://…" bun run db:migrate
   ```
3. **Cloudflare (Worker + Hyperdrive)** :
   ```bash
   bunx wrangler login
   bunx wrangler hyperdrive create nolio-db --caching-disabled --connection-string="postgresql://…"
   ```
   `--caching-disabled` évite qu'une lecture serve une donnée vieille de 60 s juste après une modification. Copier l'`id` renvoyé dans `wrangler.jsonc` (`hyperdrive[0].id`) et le commiter (ce n'est pas un secret).
   Activer aussi R2 une fois dans le dashboard Cloudflare (*R2 Object Storage*) : le workflow Deploy crée ensuite le bucket `nolio-icons` s'il manque (à la main : `bunx wrangler r2 bucket create nolio-icons`).
4. **Premier déploiement** pour obtenir l'URL : `bun run deploy`. Wrangler affiche `https://nolio.<ton-sous-domaine>.workers.dev` (le sous-domaine est demandé la première fois).
5. **Google OAuth** : dans [Google Cloud Console](https://console.cloud.google.com/) → nouveau projet → *APIs & Services → OAuth consent screen* (type *External*, ajouter ton email en *test user*, ou publier l'app) → *Credentials → Create credentials → OAuth client ID* de type *Web application* avec :
   - origines JS autorisées : `https://nolio.<ton-sous-domaine>.workers.dev`
   - URI de redirection : `https://nolio.<ton-sous-domaine>.workers.dev/api/auth/google/callback` (et `http://localhost:5173/api/auth/google/callback` pour le local)
6. **Secrets du Worker** (le repo est public : rien de tout ça dans `wrangler.jsonc`) :
   ```bash
   bunx wrangler secret put GOOGLE_CLIENT_ID
   bunx wrangler secret put GOOGLE_CLIENT_SECRET
   bunx wrangler secret put ALLOWED_EMAILS   # ton.email@gmail.com — sinon n'importe quel compte Google peut s'inscrire
   ```
   Les secrets sont pris en compte immédiatement, sans redéployer.

   **Notifications push** (solde des PEA chaque soir de bourse) : secrets `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY`, déjà posés en production. **Ne jamais les changer** : les abonnements des appareils sont liés à la clé publique, il faudrait réactiver les notifications partout. Seulement pour une nouvelle installation : `bun -e 'import { generateVapidKeys } from "./worker/webpush"; console.log(await generateVapidKeys())'`, puis `bunx wrangler secret put` pour chacune. Puis, dans l'app installée sur l'écran d'accueil (obligatoire sur iPhone, iOS 16.4 ou plus), *Profil → Notifications*.
7. **Déploiement auto** : dans GitHub → *Settings → Secrets and variables → Actions*, ajouter :
   - `CLOUDFLARE_API_TOKEN` : [dash.cloudflare.com/profile/api-tokens](https://dash.cloudflare.com/profile/api-tokens) → *Create Token* → modèle *Edit Cloudflare Workers*, en vérifiant qu'il contient *Workers R2 Storage : Edit* (sinon l'ajouter) ;
   - `CLOUDFLARE_ACCOUNT_ID` : visible dans le dashboard Cloudflare (*Workers & Pages*, colonne de droite) ;
   - `DATABASE_URL` : la connection string Neon (sert aux migrations).

   Ensuite, chaque push sur `main` dont la CI est verte migre la base puis déploie. Tant qu'un secret ou l'id Hyperdrive manque, le workflow se contente de passer. Lancement manuel possible depuis *Actions → Deploy → Run workflow*.
8. **Domaine perso (optionnel)** : si le domaine est géré par Cloudflare, ajouter dans `wrangler.jsonc` `"routes": [{ "pattern": "budget.mondomaine.fr", "custom_domain": true }]`, redéployer, puis ajouter les URLs correspondantes dans le client OAuth Google.
9. **Changer d'adresse** (nouveau sous-domaine `workers.dev` ou domaine perso) : le code ne contient aucune URL en dur (l'URI de redirection Google est déduite de la requête). Il suffit de :
   - ajouter la nouvelle origine et la nouvelle URI de redirection (`…/api/auth/google/callback`) dans le client OAuth Google, sinon la connexion échoue avec `redirect_uri_mismatch` ;
   - sur chaque appareil, réinstaller l'app depuis la nouvelle adresse et se reconnecter : session, thème et app installée sont liés à l'ancienne origine ;
   - réactiver les notifications dans *Profil → Notifications* depuis la nouvelle app. Les clés VAPID restent les mêmes (ne pas les régénérer) ; les anciens abonnements sont supprimés automatiquement quand le service de push répond 404/410.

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
