import { and, asc, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import type { Category } from "../../shared/categories";
import type { MonthEntry } from "../../shared/types";
import type { RecurringRow } from "./recurring-debits.repository";

export type EntryRow = typeof schema.monthEntries.$inferSelect;
export type NewOneOff = {
  accountId: string;
  month: string;
  label: string;
  note?: string | null;
  dayOfMonth: number | null;
  lastDay?: boolean;
  amountCents: number;
  category: Category;
  iconId?: string | null;
  transferAccountId?: string | null;
  done?: boolean;
};
export type EntryPatch = Partial<{
  month: string;
  label: string;
  note: string | null;
  dayOfMonth: number | null;
  lastDay: boolean;
  amountCents: number;
  category: Category;
  iconId: string | null;
  transferAccountId: string | null;
  done: boolean;
}>;
type TemplateFields = Partial<Pick<RecurringRow, "label" | "note" | "dayOfMonth" | "lastDay" | "amountCents" | "category" | "iconId" | "transferAccountId">>;

export function toEntry(e: EntryRow): MonthEntry {
  return {
    id: e.id,
    accountId: e.accountId,
    month: e.month,
    recurringId: e.recurringId,
    label: e.label,
    note: e.note,
    dayOfMonth: e.dayOfMonth,
    lastDay: e.lastDay,
    amountCents: e.amountCents,
    category: e.category as Category,
    iconId: e.iconId,
    transferAccountId: e.transferAccountId,
    kind: e.kind as MonthEntry["kind"],
    doneAt: e.doneAt?.toISOString() ?? null,
  };
}

const t = schema.monthEntries;
/** Tri : jour effectif, « fin de mois » comptant pour 31, les lignes sans date à la fin. */
const byDay = sql`case when ${t.lastDay} then 31 else ${t.dayOfMonth} end asc nulls last`;
const undated = and(isNull(t.dayOfMonth), eq(t.lastDay, false));

/** Lignes des listes du mois (et ouverture des mois) d'un utilisateur. */
export function monthEntriesRepository(db: Db, userId: string) {
  const own = (id: string) => and(eq(t.id, id), eq(t.userId, userId));
  const ownAccountIds = async (accountIds: string[]) => {
    if (accountIds.length === 0) return [];
    const rows = await db
      .select({ id: schema.accounts.id })
      .from(schema.accounts)
      .where(
        and(
          inArray(schema.accounts.id, accountIds),
          eq(schema.accounts.userId, userId),
          isNull(schema.accounts.archivedAt),
        ),
      );
    return rows.map((r) => r.id);
  };
  /** Lignes d'un modèle pas encore passées, à partir d'un mois. */
  const pendingOf = (recurringId: string, fromMonth: string) =>
    and(eq(t.userId, userId), eq(t.recurringId, recurringId), isNull(t.doneAt), gte(t.month, fromMonth));

  /** Crée des uniques ; null si un des comptes n'est pas à l'utilisateur. */
  const createOneOffs = async (inputs: NewOneOff[]): Promise<EntryRow[] | null> => {
    const accountIds = [...new Set(inputs.map((i) => i.accountId))];
    if ((await ownAccountIds(accountIds)).length !== accountIds.length) return null;
    if (inputs.length === 0) return [];
    return db
      .insert(t)
      .values(inputs.map(({ done, ...i }) => ({ ...i, userId, kind: "one_off", doneAt: done ? new Date() : null })))
      .returning();
  };

  return {
    listForMonth(month: string): Promise<EntryRow[]> {
      return db
        .select()
        .from(t)
        .where(and(eq(t.userId, userId), eq(t.month, month)))
        .orderBy(byDay, asc(t.createdAt));
    },
    /** Uniques pas encore passés d'un compte : à partir de fromMonth, plus ceux sans date. */
    listUpcomingOneOffs(accountId: string, fromMonth: string): Promise<EntryRow[]> {
      return db
        .select()
        .from(t)
        .where(
          and(
            eq(t.userId, userId),
            eq(t.accountId, accountId),
            eq(t.kind, "one_off"),
            isNull(t.doneAt),
            or(gte(t.month, fromMonth), undated),
          ),
        )
        .orderBy(asc(t.month), byDay, asc(t.createdAt));
    },
    createOneOffs,
    async createOneOff(input: NewOneOff): Promise<EntryRow | null> {
      const rows = await createOneOffs([input]);
      return rows?.[0] ?? null;
    },
    async update(id: string, { done, ...fields }: EntryPatch): Promise<EntryRow | null> {
      const [row] = await db
        .update(t)
        .set({ ...fields, ...(done !== undefined ? { doneAt: done ? new Date() : null } : {}) })
        .where(own(id))
        .returning();
      return row ?? null;
    },
    async delete(id: string) {
      const rows = await db.delete(t).where(own(id)).returning({ id: t.id });
      return rows.length > 0;
    },

    /** Copie des modèles dans des mois (chaque modèle dans chaque mois, sans doublon si la ligne existe déjà). */
    async addFromTemplates(templates: RecurringRow[], months: string[]) {
      const own = templates.filter((tpl) => tpl.userId === userId);
      if (own.length === 0 || months.length === 0) return;
      await db
        .insert(t)
        .values(
          own.flatMap((tpl) =>
            months.map((month) => ({
              userId,
              accountId: tpl.accountId,
              month,
              recurringId: tpl.id,
              label: tpl.label,
              note: tpl.note,
              dayOfMonth: tpl.dayOfMonth,
              lastDay: tpl.lastDay,
              amountCents: tpl.amountCents,
              category: tpl.category,
              iconId: tpl.iconId,
              transferAccountId: tpl.transferAccountId,
              kind: "recurring",
            })),
          ),
        )
        .onConflictDoNothing();
    },
    async updatePendingOfTemplate(recurringId: string, fromMonth: string, fields: TemplateFields) {
      if (Object.keys(fields).length === 0) return;
      await db.update(t).set(fields).where(pendingOf(recurringId, fromMonth));
    },
    /**
     * Change le classement (catégorie, compte destinataire) des lignes d'un modèle à partir d'un mois,
     * y compris celles déjà passées : le montant et la date ne bougent pas.
     */
    async reclassifyOfTemplate(
      recurringId: string,
      fromMonth: string,
      fields: Partial<Pick<RecurringRow, "category" | "transferAccountId">>,
    ) {
      if (Object.keys(fields).length === 0) return;
      await db
        .update(t)
        .set(fields)
        .where(and(eq(t.userId, userId), eq(t.recurringId, recurringId), gte(t.month, fromMonth)));
    },
    async deletePendingOfTemplate(recurringId: string, fromMonth: string) {
      await db.delete(t).where(pendingOf(recurringId, fromMonth));
    },
    async markTemplateDone(recurringId: string, month: string) {
      await db
        .update(t)
        .set({ doneAt: new Date() })
        .where(and(eq(t.userId, userId), eq(t.recurringId, recurringId), eq(t.month, month)));
    },
    /** Déplace dans toMonth les uniques sans date restés non cochés dans les mois précédents. */
    async carryOverUndated(toMonth: string) {
      await db
        .update(t)
        .set({ month: toMonth })
        .where(and(eq(t.userId, userId), eq(t.kind, "one_off"), isNull(t.doneAt), undated, lt(t.month, toMonth)));
    },

    /**
     * Marque le mois comme ouvert pour ces comptes. Renvoie ceux qui ne l'étaient pas encore
     * (une seule génération par compte et par mois, même avec des requêtes concurrentes).
     */
    async claimMonth(accountIds: string[], month: string): Promise<string[]> {
      const owned = await ownAccountIds(accountIds);
      if (owned.length === 0) return [];
      const claimed = await db
        .insert(schema.monthOpenings)
        .values(owned.map((accountId) => ({ accountId, month })))
        .onConflictDoNothing()
        .returning({ accountId: schema.monthOpenings.accountId });
      return claimed.map((c) => c.accountId);
    },
    /** Mois déjà ouverts d'un compte, à partir de fromMonth. */
    async listOpenMonths(accountId: string, fromMonth: string): Promise<string[]> {
      const rows = await db
        .select({ month: schema.monthOpenings.month })
        .from(schema.monthOpenings)
        .innerJoin(schema.accounts, eq(schema.accounts.id, schema.monthOpenings.accountId))
        .where(
          and(
            eq(schema.monthOpenings.accountId, accountId),
            eq(schema.accounts.userId, userId),
            gte(schema.monthOpenings.month, fromMonth),
          ),
        );
      return rows.map((r) => r.month);
    },
  };
}
