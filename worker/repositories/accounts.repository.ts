import { type SQL, and, asc, eq, getTableColumns, inArray, isNull, sql } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import type { AccountKind } from "../../shared/accounts";
import type { Account } from "../../shared/types";

export type AccountRow = typeof schema.accounts.$inferSelect;
/** Un compte avec le nom et l'icône de son établissement. */
export type AccountView = AccountRow & { institutionName: string; institutionIconId: string | null };
export type NewAccount = {
  name: string;
  institutionId: string;
  kind: AccountKind;
  balanceCents?: number;
  trackDebits?: boolean;
  color?: string | null;
  position?: number;
};
export type AccountPatch = Partial<Omit<NewAccount, "balanceCents">>;

export function toAccount(a: AccountView): Account {
  return {
    id: a.id,
    name: a.name,
    institutionId: a.institutionId,
    institution: a.institutionName,
    institutionIconId: a.institutionIconId,
    kind: a.kind as AccountKind,
    balanceCents: a.balanceCents,
    balanceUpdatedAt: a.balanceUpdatedAt?.toISOString() ?? null,
    trackDebits: a.trackDebits,
    color: a.color,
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
  const withInstitution = () =>
    db
      .select({
        ...getTableColumns(schema.accounts),
        institutionName: schema.institutions.name,
        institutionIconId: schema.institutions.iconId,
      })
      .from(schema.accounts)
      .innerJoin(schema.institutions, eq(schema.institutions.id, schema.accounts.institutionId));
  const get = async (id: string): Promise<AccountView | null> => {
    const [row] = await withInstitution().where(own(id));
    return row ?? null;
  };
  /** L'établissement visé doit appartenir à l'utilisateur. */
  const ownsInstitution = async (institutionId: string) => {
    const rows = await db
      .select({ id: schema.institutions.id })
      .from(schema.institutions)
      .where(and(eq(schema.institutions.id, institutionId), eq(schema.institutions.userId, userId)));
    return rows.length > 0;
  };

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
    listActive(): Promise<AccountView[]> {
      return withInstitution().where(active()).orderBy(...ordered);
    },
    /** Comptes affichés dans l'onglet Mois. */
    listTracked(): Promise<AccountView[]> {
      return withInstitution()
        .where(active(eq(schema.accounts.trackDebits, true)))
        .orderBy(...ordered);
    },
    get,
    async exists(id: string) {
      const rows = await db.select({ id: schema.accounts.id }).from(schema.accounts).where(own(id));
      return rows.length > 0;
    },
    /**
     * Crée le compte ; un solde initial est daté du jour et entre dans l'historique.
     * null si l'établissement n'est pas à l'utilisateur.
     */
    async create(input: NewAccount, today: string): Promise<AccountView | null> {
      if (!(await ownsInstitution(input.institutionId))) return null;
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
      return get(account.id);
    },
    async update(id: string, patch: AccountPatch): Promise<AccountView | null> {
      if (patch.institutionId !== undefined && !(await ownsInstitution(patch.institutionId))) return null;
      const [account] = await db.update(schema.accounts).set(patch).where(own(id)).returning({ id: schema.accounts.id });
      return account ? get(account.id) : null;
    },
    /** Nouveau solde : met à jour le compte et le point du jour dans l'historique. */
    async updateBalance(id: string, balanceCents: number, today: string): Promise<AccountView | null> {
      const [account] = await db
        .update(schema.accounts)
        .set({ balanceCents, balanceUpdatedAt: new Date() })
        .where(own(id))
        .returning();
      if (!account) return null;
      await snapshot(account.id, today, balanceCents);
      return get(account.id);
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
    /** Tous les points d'historique de l'utilisateur, comptes archivés compris. */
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
    /** Historique des soldes d'un compte (non archivé), du plus ancien au plus récent. */
    listBalanceHistory(accountId: string) {
      return db
        .select({ date: schema.balanceSnapshots.date, balanceCents: schema.balanceSnapshots.balanceCents })
        .from(schema.balanceSnapshots)
        .innerJoin(schema.accounts, eq(schema.accounts.id, schema.balanceSnapshots.accountId))
        .where(and(eq(schema.balanceSnapshots.userId, userId), own(accountId)))
        .orderBy(asc(schema.balanceSnapshots.date));
    },
    /** Type et date d'archivage de tous les comptes, archivés compris : de quoi recalculer le patrimoine passé. */
    listForHistory() {
      return db
        .select({ id: schema.accounts.id, kind: schema.accounts.kind, archivedAt: schema.accounts.archivedAt })
        .from(schema.accounts)
        .where(eq(schema.accounts.userId, userId));
    },
  };
}
