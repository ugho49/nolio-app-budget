import { and, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import { schema, type Db } from "./db/client";
import { currentMonth, occursIn } from "../shared/month";

type Template = typeof schema.recurringDebits.$inferSelect;

const entryFromTemplate = (t: Template, month: string) => ({
  userId: t.userId,
  accountId: t.accountId,
  month,
  recurringId: t.id,
  label: t.label,
  dayOfMonth: t.dayOfMonth,
  lastDay: t.lastDay,
  amountCents: t.amountCents,
  category: t.category,
  kind: "recurring",
});

/**
 * Génère la liste du mois à partir des modèles récurrents, une seule fois par compte et par mois
 * (comme "tout décocher" dans Keep, mais automatique). Les mois passés jamais ouverts restent vides.
 */
export async function ensureMonthOpened(db: Db, userId: string, accountIds: string[], month: string, timeZone: string) {
  if (accountIds.length === 0 || month < currentMonth(timeZone)) return;
  const claimed = await db
    .insert(schema.monthOpenings)
    .values(accountIds.map((accountId) => ({ accountId, month })))
    .onConflictDoNothing()
    .returning({ accountId: schema.monthOpenings.accountId });
  if (claimed.length === 0) return;

  const all = await db
    .select()
    .from(schema.recurringDebits)
    .where(
      and(
        eq(schema.recurringDebits.userId, userId),
        eq(schema.recurringDebits.active, true),
        inArray(
          schema.recurringDebits.accountId,
          claimed.map((c) => c.accountId),
        ),
      ),
    );
  const templates = all.filter((t) => occursIn(t, month));
  if (templates.length === 0) return;
  await db
    .insert(schema.monthEntries)
    .values(templates.map((t) => entryFromTemplate(t, month)))
    .onConflictDoNothing();
}

/** Ajoute un modèle aux mois déjà ouverts (mois courant et suivants) où il tombe. */
export async function addTemplateToOpenMonths(db: Db, template: Template, timeZone: string) {
  const opened = await db
    .select({ month: schema.monthOpenings.month })
    .from(schema.monthOpenings)
    .where(
      and(eq(schema.monthOpenings.accountId, template.accountId), gte(schema.monthOpenings.month, currentMonth(timeZone))),
    );
  const months = opened.map((o) => o.month).filter((m) => occursIn(template, m));
  if (months.length === 0) return;
  await db
    .insert(schema.monthEntries)
    .values(months.map((m) => entryFromTemplate(template, m)))
    .onConflictDoNothing();
}

/**
 * Un prélèvement unique sans date qui n'est pas encore passé suit le mois courant : à l'ouverture du mois,
 * ceux restés non cochés dans les mois précédents y sont déplacés.
 */
export async function carryOverUndatedOneOffs(db: Db, userId: string, month: string) {
  await db
    .update(schema.monthEntries)
    .set({ month })
    .where(
      and(
        eq(schema.monthEntries.userId, userId),
        eq(schema.monthEntries.kind, "one_off"),
        isNull(schema.monthEntries.doneAt),
        isNull(schema.monthEntries.dayOfMonth),
        eq(schema.monthEntries.lastDay, false),
        lt(schema.monthEntries.month, month),
      ),
    );
}

/** Répercute la modification d'un modèle sur les lignes pas encore passées du mois courant et des suivants. */
export function pendingEntriesOf(recurringId: string, timeZone: string) {
  return and(
    eq(schema.monthEntries.recurringId, recurringId),
    isNull(schema.monthEntries.doneAt),
    gte(schema.monthEntries.month, currentMonth(timeZone)),
  );
}
