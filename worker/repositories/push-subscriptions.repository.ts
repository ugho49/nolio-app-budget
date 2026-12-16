import { and, eq } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import type { PushSubscriptionKeys } from "../webpush";

const t = schema.pushSubscriptions;

/** Appareils d'un utilisateur abonnés aux notifications push. */
export function pushSubscriptionsRepository(db: Db, userId: string) {
  return {
    list(): Promise<PushSubscriptionKeys[]> {
      return db.select({ endpoint: t.endpoint, p256dh: t.p256dh, auth: t.auth }).from(t).where(eq(t.userId, userId));
    },
    /**
     * Enregistre l'abonnement de l'appareil. L'endpoint est propre au navigateur : s'il était à un
     * autre compte (déconnexion puis connexion avec un autre), il passe à l'utilisateur courant,
     * le seul connecté sur cet appareil.
     */
    async save(sub: PushSubscriptionKeys) {
      await db
        .insert(t)
        .values({ ...sub, userId })
        .onConflictDoUpdate({ target: t.endpoint, set: { userId, p256dh: sub.p256dh, auth: sub.auth } });
    },
    /** Désabonne un appareil (réglage coupé, ou abonnement expiré signalé par le service de push). */
    async remove(endpoint: string) {
      const rows = await db
        .delete(t)
        .where(and(eq(t.endpoint, endpoint), eq(t.userId, userId)))
        .returning({ id: t.id });
      return rows.length > 0;
    },
  };
}
