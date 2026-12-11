import { and, eq, gt } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import type { UserRow } from "./users.repository";

/** Sessions : l'id est le SHA-256 du jeton du cookie, le jeton brut n'est jamais stocké. */
export function sessionsRepository(db: Db) {
  return {
    async create(id: string, userId: string, expiresAt: Date) {
      await db.insert(schema.sessions).values({ id, userId, expiresAt });
    },
    async delete(id: string) {
      await db.delete(schema.sessions).where(eq(schema.sessions.id, id));
    },
    /** Utilisateur d'une session encore valide, ou null. */
    async findActiveUser(id: string, now = new Date()): Promise<UserRow | null> {
      const [row] = await db
        .select({ user: schema.users })
        .from(schema.sessions)
        .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
        .where(and(eq(schema.sessions.id, id), gt(schema.sessions.expiresAt, now)))
        .limit(1);
      return row?.user ?? null;
    },
  };
}
