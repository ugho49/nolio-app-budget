import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

export function createDb(connectionString: string) {
  // Hyperdrive gère le pool côté Cloudflare : une petite connexion par requête suffit.
  const client = postgres(connectionString, { max: 5, fetch_types: false, prepare: true });
  return { db: drizzle(client, { schema }), client };
}

export type Db = ReturnType<typeof createDb>["db"];
export { schema };
