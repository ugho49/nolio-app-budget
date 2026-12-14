import { schema, type Db } from "../db/client";

export type UserRow = typeof schema.users.$inferSelect;
export type GoogleProfile = { sub: string; email: string; name?: string | null; picture?: string | null };

/** Utilisateurs : pas de scope, utilisé par l'authentification. */
export function usersRepository(db: Db) {
  return {
    /** Tous les utilisateurs (tâche planifiée qui rafraîchit les cours de chacun). */
    listForJobs(): Promise<{ id: string; timeZone: string }[]> {
      return db.select({ id: schema.users.id, timeZone: schema.users.timeZone }).from(schema.users);
    },
    /** Crée l'utilisateur à sa première connexion, ou met à jour son profil Google. */
    async upsertFromGoogle(profile: GoogleProfile): Promise<UserRow> {
      const values = { email: profile.email, name: profile.name ?? null, avatarUrl: profile.picture ?? null };
      const [user] = await db
        .insert(schema.users)
        .values({ googleSub: profile.sub, ...values })
        .onConflictDoUpdate({ target: schema.users.googleSub, set: values })
        .returning();
      return user;
    },
  };
}
