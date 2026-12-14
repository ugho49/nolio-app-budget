import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import type { Category } from "../../shared/categories";
import type { RecurringDebit } from "../../shared/types";

export type RecurringRow = typeof schema.recurringDebits.$inferSelect;
export type NewRecurring = {
  label: string;
  note?: string | null;
  dayOfMonth: number | null;
  lastDay?: boolean;
  /** Null : montant variable, renseigné chaque mois. */
  amountCents: number | null;
  category: Category;
  intervalMonths?: number;
  startMonth: string;
  active?: boolean;
};
export type RecurringPatch = Partial<NewRecurring>;

export function toRecurring(r: RecurringRow): RecurringDebit {
  return {
    id: r.id,
    accountId: r.accountId,
    label: r.label,
    note: r.note,
    dayOfMonth: r.dayOfMonth,
    lastDay: r.lastDay,
    amountCents: r.amountCents,
    category: r.category as Category,
    intervalMonths: r.intervalMonths,
    startMonth: r.startMonth,
    active: r.active,
  };
}

/** Modèles de prélèvements récurrents d'un utilisateur. */
export function recurringDebitsRepository(db: Db, userId: string) {
  const own = (id: string) => and(eq(schema.recurringDebits.id, id), eq(schema.recurringDebits.userId, userId));
  const ownsAccount = async (accountId: string) => {
    const rows = await db
      .select({ id: schema.accounts.id })
      .from(schema.accounts)
      .where(
        and(eq(schema.accounts.id, accountId), eq(schema.accounts.userId, userId), isNull(schema.accounts.archivedAt)),
      );
    return rows.length > 0;
  };

  /** Crée des modèles sur un compte de l'utilisateur ; null si le compte n'est pas le sien. */
  const createMany = async (accountId: string, inputs: NewRecurring[]): Promise<RecurringRow[] | null> => {
    if (!(await ownsAccount(accountId))) return null;
    if (inputs.length === 0) return [];
    return db
      .insert(schema.recurringDebits)
      .values(inputs.map((i) => ({ ...i, userId, accountId })))
      .returning();
  };

  return {
    /** Tri par jour, « fin de mois » comptant pour 31. */
    listForAccount(accountId: string): Promise<RecurringRow[]> {
      return db
        .select()
        .from(schema.recurringDebits)
        .where(and(eq(schema.recurringDebits.accountId, accountId), eq(schema.recurringDebits.userId, userId)))
        .orderBy(
          sql`case when ${schema.recurringDebits.lastDay} then 31 else ${schema.recurringDebits.dayOfMonth} end asc nulls last`,
          asc(schema.recurringDebits.label),
        );
    },
    listActiveForAccounts(accountIds: string[]): Promise<RecurringRow[]> {
      if (accountIds.length === 0) return Promise.resolve([]);
      return db
        .select()
        .from(schema.recurringDebits)
        .where(
          and(
            eq(schema.recurringDebits.userId, userId),
            eq(schema.recurringDebits.active, true),
            inArray(schema.recurringDebits.accountId, accountIds),
          ),
        );
    },
    async get(id: string): Promise<RecurringRow | null> {
      const [row] = await db.select().from(schema.recurringDebits).where(own(id));
      return row ?? null;
    },
    createMany,
    async create(accountId: string, input: NewRecurring): Promise<RecurringRow | null> {
      const rows = await createMany(accountId, [input]);
      return rows?.[0] ?? null;
    },
    async update(id: string, patch: RecurringPatch): Promise<RecurringRow | null> {
      const [row] = await db.update(schema.recurringDebits).set(patch).where(own(id)).returning();
      return row ?? null;
    },
    async delete(id: string) {
      const rows = await db.delete(schema.recurringDebits).where(own(id)).returning({ id: schema.recurringDebits.id });
      return rows.length > 0;
    },
    /** Supprime tous les modèles d'un compte ; renvoie leur nombre. */
    async deleteForAccount(accountId: string): Promise<number> {
      const rows = await db
        .delete(schema.recurringDebits)
        .where(and(eq(schema.recurringDebits.accountId, accountId), eq(schema.recurringDebits.userId, userId)))
        .returning({ id: schema.recurringDebits.id });
      return rows.length;
    },
  };
}
