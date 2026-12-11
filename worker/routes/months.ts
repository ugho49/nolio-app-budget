import { Hono } from "hono";
import { z } from "zod";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { schema } from "../db/client";
import type { AppEnv } from "../env";
import { CATEGORIES } from "../../shared/categories";
import { currentMonth, MONTH_RE } from "../../shared/month";
import { carryOverUndatedOneOffs, ensureMonthOpened } from "../months";
import { parseBody } from "../util";
import { toAccount } from "./accounts";

const entryFields = z.object({
  label: z.string().trim().min(1).max(120),
  dayOfMonth: z.number().int().min(1).max(31).nullable(),
  lastDay: z.boolean().optional(),
  amountCents: z.number().int(),
  category: z.enum(CATEGORIES),
});
/** « Dernier jour du mois » remplace le jour : les deux ensemble n'ont pas de sens. */
const lastDayRule = (v: { dayOfMonth?: number | null; lastDay?: boolean }) => !(v.lastDay && v.dayOfMonth != null);
const lastDayError = { message: "dayOfMonth must be null when lastDay is true", path: ["dayOfMonth"] };

/** Tri : jour effectif, « fin de mois » comptant pour 31, les lignes sans date à la fin. */
export const entryDayOrder = sql`case when ${schema.monthEntries.lastDay} then 31 else ${schema.monthEntries.dayOfMonth} end asc nulls last`;

export const monthRoutes = new Hono<AppEnv>()
  .get("/:month", async (c) => {
    const month = c.req.param("month");
    if (!MONTH_RE.test(month)) return c.json({ error: "invalid_month" }, 400);
    const { user, db } = c.var;
    const accounts = await db
      .select()
      .from(schema.accounts)
      .where(
        and(
          eq(schema.accounts.userId, user.id),
          eq(schema.accounts.trackDebits, true),
          isNull(schema.accounts.archivedAt),
        ),
      )
      .orderBy(asc(schema.accounts.position), asc(schema.accounts.createdAt));
    await ensureMonthOpened(
      db,
      user.id,
      accounts.map((a) => a.id),
      month,
      user.timeZone,
    );
    if (month === currentMonth(user.timeZone)) await carryOverUndatedOneOffs(db, user.id, month);
    const entries = await db
      .select()
      .from(schema.monthEntries)
      .where(and(eq(schema.monthEntries.userId, user.id), eq(schema.monthEntries.month, month)))
      .orderBy(entryDayOrder, asc(schema.monthEntries.createdAt));
    return c.json({
      month,
      accounts: accounts.map((a) => ({
        ...toAccount(a),
        entries: entries.filter((e) => e.accountId === a.id).map(toEntry),
      })),
    });
  })
  .post("/:month/entries", async (c) => {
    const month = c.req.param("month");
    if (!MONTH_RE.test(month)) return c.json({ error: "invalid_month" }, 400);
    const input = await parseBody(c, entryFields.extend({ accountId: z.string().uuid() }).refine(lastDayRule, lastDayError));
    const { user, db } = c.var;
    const [account] = await db
      .select({ id: schema.accounts.id })
      .from(schema.accounts)
      .where(and(eq(schema.accounts.id, input.accountId), eq(schema.accounts.userId, user.id)));
    if (!account) return c.json({ error: "not_found" }, 404);
    const [entry] = await db
      .insert(schema.monthEntries)
      .values({ ...input, userId: user.id, month, kind: "one_off" })
      .returning();
    return c.json(toEntry(entry), 201);
  });

export const entryRoutes = new Hono<AppEnv>()
  .patch("/:id", async (c) => {
    const { done, ...fields } = await parseBody(
      c,
      entryFields
        .partial()
        .extend({ done: z.boolean().optional(), month: z.string().regex(MONTH_RE).optional() })
        .refine(lastDayRule, lastDayError),
    );
    const [entry] = await c.var.db
      .update(schema.monthEntries)
      .set({ ...fields, ...(done !== undefined ? { doneAt: done ? new Date() : null } : {}) })
      .where(and(eq(schema.monthEntries.id, c.req.param("id")), eq(schema.monthEntries.userId, c.var.user.id)))
      .returning();
    return entry ? c.json(toEntry(entry)) : c.json({ error: "not_found" }, 404);
  })
  .delete("/:id", async (c) => {
    const rows = await c.var.db
      .delete(schema.monthEntries)
      .where(and(eq(schema.monthEntries.id, c.req.param("id")), eq(schema.monthEntries.userId, c.var.user.id)))
      .returning({ id: schema.monthEntries.id });
    return rows.length ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
  });

export function toEntry(e: typeof schema.monthEntries.$inferSelect) {
  return {
    id: e.id,
    accountId: e.accountId,
    month: e.month,
    recurringId: e.recurringId,
    label: e.label,
    dayOfMonth: e.dayOfMonth,
    lastDay: e.lastDay,
    amountCents: e.amountCents,
    category: e.category,
    kind: e.kind,
    doneAt: e.doneAt?.toISOString() ?? null,
  };
}
