import type { Db } from "./db/client";
import type { Repositories } from "./repositories";
import type { User } from "../shared/types";

export type Env = {
  HYPERDRIVE: Hyperdrive;
  ASSETS: Fetcher;
  /** Bucket R2 des icônes envoyées par les utilisateurs. */
  ICONS: R2Bucket;
  /** Workflow planifié de clôture de bourse (worker/workflows/cloture-bourse.ts). */
  CLOTURE_BOURSE: Workflow;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  /** Liste d'emails autorisés, séparés par des virgules. Vide = tout compte Google. */
  ALLOWED_EMAILS?: string;
  /** "true" uniquement en local (.dev.vars) : active la connexion sans Google. */
  DEV_AUTH?: string;
  /** Clés VAPID des notifications push (voir README, ne jamais les changer). Sans elles, pas de notification. */
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  /** Contact pour les services de push (URL https ou mailto:) ; par défaut l'URL du dépôt. */
  VAPID_SUBJECT?: string;
};

export type AppEnv = {
  Bindings: Env;
  Variables: { db: Db; user: User & { timeZone: string }; repos: Repositories };
};
