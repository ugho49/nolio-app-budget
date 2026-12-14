import { and, eq } from "drizzle-orm";
import { schema, type Db } from "../db/client";

export type IconRow = typeof schema.icons.$inferSelect;

/** Clé R2 de l'image : préfixée par l'utilisateur. */
export const iconObjectKey = (userId: string, iconId: string) => `icons/${userId}/${iconId}`;

/** Métadonnées des icônes envoyées par un utilisateur. */
export function iconsRepository(db: Db, userId: string) {
  const own = (id: string) => and(eq(schema.icons.id, id), eq(schema.icons.userId, userId));
  const get = async (id: string): Promise<IconRow | null> => {
    const [row] = await db.select().from(schema.icons).where(own(id));
    return row ?? null;
  };
  return {
    objectKey: (id: string) => iconObjectKey(userId, id),
    async create(input: { contentType: string; sizeBytes: number }): Promise<IconRow> {
      const [row] = await db
        .insert(schema.icons)
        .values({ ...input, userId })
        .returning();
      return row;
    },
    get,
    async exists(id: string) {
      return (await get(id)) !== null;
    },
    /** Les comptes, modèles et lignes qui l'utilisaient repassent à l'icône automatique (on delete set null). */
    async delete(id: string) {
      const rows = await db.delete(schema.icons).where(own(id)).returning({ id: schema.icons.id });
      return rows.length > 0;
    },
  };
}
