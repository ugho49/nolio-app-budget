import type { Db } from "./db/client";
import type { Repositories } from "./repositories";
import type { User } from "../shared/types";

export type Env = {
  HYPERDRIVE: Hyperdrive;
  ASSETS: Fetcher;
  /** Bucket R2 des icônes envoyées par les utilisateurs. */
  ICONS: R2Bucket;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  /** Liste d'emails autorisés, séparés par des virgules. Vide = tout compte Google. */
  ALLOWED_EMAILS?: string;
  /** "true" uniquement en local (.dev.vars) : active la connexion sans Google. */
  DEV_AUTH?: string;
};

export type AppEnv = {
  Bindings: Env;
  Variables: { db: Db; user: User & { timeZone: string }; repos: Repositories };
};
