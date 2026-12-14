import { type SQL, and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import type { AccountKind } from "../../shared/accounts";
import type { Account } from "../../shared/types";

export type AccountRow = typeof schema.accounts.$inferSelect;
export type NewAccount = {
  name: string;
  institution: string;
  kind: AccountKind;
  balanceCents?: number;
  trackDebits?: boolean;
  color?: string | null;
  iconId?: string | null;
  position?: number;
};
export type AccountPatch = Partial<Omit<NewAccount, "balanceCents">>;

export function toAccount(a: AccountRow): Account {
  return {
    id: a.id,
    name: a.name,
    institution: a.institution,
    kind: a.kind as AccountKind,
    balanceCents: a.balanceCents,
    balanceUpdatedAt: a.balanceUpdatedAt?.toISOString() ?? null,
    trackDebits: a.trackDebits,
    color: a.color,
    iconId: a.iconId,
    position: a.position,
  };
}

/** Comptes (et historique des soldes) d'un utilisateur. Les comptes archivés sont invisibles. */
export function accountsRepository(db: Db, userId: string) {
  const own = (id: string) =>
    and(eq(schema.accounts.id, id), eq(schema.accounts.userId, userId), isNull(schema.accounts.archivedAt));
  const active = (extra?: SQL) =>
    and(eq(schema.accounts.userId, userId), isNull(schema.accounts.archivedAt), extra);
  const ordered = [asc(schema.accounts.position), asc(schema.accounts.createdAt)];

  const snapshot = async (accountId: string, date: string, balanceCents: number) => {
    await db
      .insert(schema.balanceSnapshots)
      .values({ accountId, userId, date, balanceCents })
      .onConflictDoUpdate({
        target: [schema.balanceSnapshots.accountId, schema.balanceSnapshots.date],
        set: { balanceCents },
      });
  };

  return {
    listActive(): Promise<AccountRow[]> {
      return db.select().from(schema.accounts).where(active()).orderBy(...ordered);
    },
    /** Comptes affichés dans l'onglet Mois. */
    listTracked(): Promise<AccountRow[]> {
      return db
        .select()
        .from(schema.accounts)
        .where(active(eq(schema.accounts.trackDebits, true)))
        .orderBy(...ordered);
    },
    async exists(id: string) {
      const rows = await db.select({ id: schema.accounts.id }).from(schema.accounts).where(own(id));
      return rows.length > 0;
    },
    /** Crée le compte ; un solde initial est daté du jour et entre dans l'historique. */
    async create(input: NewAccount, today: string): Promise<AccountRow> {
      // Sans position explicite, le nouveau compte se range après les autres.
      const position =
        input.position ??
        (
          await db
            .select({ next: sql<number>`coalesce(max(${schema.accounts.position}) + 1, 0)::integer` })
            .from(schema.accounts)
            .where(active())
        )[0].next;
      const [account] = await db
        .insert(schema.accounts)
        .values({
          ...input,
          position,
          userId,
          balanceCents: input.balanceCents ?? 0,
          balanceUpdatedAt: input.balanceCents !== undefined ? new Date() : null,
        })
        .returning();
      if (input.balanceCents !== undefined) await snapshot(account.id, today, input.balanceCents);
      return account;
    },
    async update(id: string, patch: AccountPatch): Promise<AccountRow | null> {
      const [account] = await db.update(schema.accounts).set(patch).where(own(id)).returning();
      return account ?? null;
    },
    /** Nouveau solde : met à jour le compte et le point du jour dans l'historique. */
    async updateBalance(id: string, balanceCents: number, today: string): Promise<AccountRow | null> {
      const [account] = await db
        .update(schema.accounts)
        .set({ balanceCents, balanceUpdatedAt: new Date() })
        .where(own(id))
        .returning();
      if (!account) return null;
      await snapshot(account.id, today, balanceCents);
      return account;
    },
    /**
     * Range les comptes dans l'ordre donné (positions 0, 1, 2…). Les ids inconnus ou d'un autre
     * utilisateur sont ignorés ; les comptes absents de la liste gardent leur position.
     */
    async reorder(ids: string[]): Promise<void> {
      if (ids.length === 0) return;
      const position = sql`case ${schema.accounts.id} ${sql.join(
        ids.map((id, i) => sql`when ${id}::uuid then ${i}::integer`),
        sql` `,
      )} end`;
      await db
        .update(schema.accounts)
        .set({ position })
        .where(active(inArray(schema.accounts.id, ids)));
    },
    /** Archivage plutôt que suppression : l'historique du patrimoine reste cohérent. */
    async archive(id: string) {
      const rows = await db
        .update(schema.accounts)
        .set({ archivedAt: new Date() })
        .where(own(id))
        .returning({ id: schema.accounts.id });
      return rows.length > 0;
    },
    listSnapshots() {
      return db
        .select({
          accountId: schema.balanceSnapshots.accountId,
          date: schema.balanceSnapshots.date,
          balanceCents: schema.balanceSnapshots.balanceCents,
        })
        .from(schema.balanceSnapshots)
        .where(eq(schema.balanceSnapshots.userId, userId));
    },
  };
}
