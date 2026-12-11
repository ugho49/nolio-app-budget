import { and, eq, gte, inArray, isNull } from "drizzle-orm";
import { schema, type Db } from "./db/client";
import { currentMonth } from "../shared/month";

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

  const templates = await db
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
  if (templates.length === 0) return;
  await db
    .insert(schema.monthEntries)
    .values(
      templates.map((t) => ({
        userId,
        accountId: t.accountId,
        month,
        recurringId: t.id,
        label: t.label,
        dayOfMonth: t.dayOfMonth,
        amountCents: t.amountCents,
        category: t.category,
        kind: "recurring",
      })),
    )
    .onConflictDoNothing();
}

/** Ajoute un nouveau modèle aux mois déjà ouverts (mois courant et suivants). */
export async function addTemplateToOpenMonths(
  db: Db,
  template: typeof schema.recurringDebits.$inferSelect,
  timeZone: string,
) {
  const opened = await db
    .select({ month: schema.monthOpenings.month })
    .from(schema.monthOpenings)
    .where(
      and(eq(schema.monthOpenings.accountId, template.accountId), gte(schema.monthOpenings.month, currentMonth(timeZone))),
    );
  if (opened.length === 0) return;
  await db
    .insert(schema.monthEntries)
    .values(
      opened.map(({ month }) => ({
        userId: template.userId,
        accountId: template.accountId,
        month,
        recurringId: template.id,
        label: template.label,
        dayOfMonth: template.dayOfMonth,
        amountCents: template.amountCents,
        category: template.category,
        kind: "recurring",
      })),
    )
    .onConflictDoNothing();
}

/** Répercute la modification d'un modèle sur les lignes pas encore passées du mois courant et des suivants. */
export function pendingEntriesOf(recurringId: string, timeZone: string) {
  return and(
    eq(schema.monthEntries.recurringId, recurringId),
    isNull(schema.monthEntries.doneAt),
    gte(schema.monthEntries.month, currentMonth(timeZone)),
  );
}
