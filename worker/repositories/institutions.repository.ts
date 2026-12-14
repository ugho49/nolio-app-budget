import { and, asc, eq, sql } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import type { Institution } from "../../shared/types";

export type InstitutionRow = typeof schema.institutions.$inferSelect;
export type InstitutionPatch = Partial<{ name: string; iconId: string | null }>;

export function toInstitution(i: InstitutionRow): Institution {
  return { id: i.id, name: i.name, iconId: i.iconId };
}

const t = schema.institutions;

/** Établissements (banques…) d'un utilisateur : nom et icône partagés par leurs comptes. */
export function institutionsRepository(db: Db, userId: string) {
  const own = (id: string) => and(eq(t.id, id), eq(t.userId, userId));
  /** Le nom est comparé sans tenir compte de la casse : « revolut » et « Revolut » sont le même établissement. */
  const findByName = async (name: string): Promise<InstitutionRow | null> => {
    const [row] = await db
      .select()
      .from(t)
      .where(and(eq(t.userId, userId), sql`lower(${t.name}) = lower(${name.trim()})`));
    return row ?? null;
  };

  return {
    list(): Promise<InstitutionRow[]> {
      return db.select().from(t).where(eq(t.userId, userId)).orderBy(asc(t.createdAt));
    },
    async get(id: string): Promise<InstitutionRow | null> {
      const [row] = await db.select().from(t).where(own(id));
      return row ?? null;
    },
    findByName,
    /** Établissement de ce nom, créé s'il n'existe pas encore. */
    async findOrCreate(name: string): Promise<InstitutionRow> {
      const existing = await findByName(name);
      if (existing) return existing;
      const [row] = await db
        .insert(t)
        .values({ userId, name: name.trim() })
        .onConflictDoNothing()
        .returning();
      // Création concurrente du même nom : on relit celui qui a gagné.
      return row ?? (await findByName(name))!;
    },
    async update(id: string, patch: InstitutionPatch): Promise<InstitutionRow | null> {
      const [row] = await db
        .update(t)
        .set({ ...patch, ...(patch.name !== undefined ? { name: patch.name.trim() } : {}) })
        .where(own(id))
        .returning();
      return row ?? null;
    },
  };
}
