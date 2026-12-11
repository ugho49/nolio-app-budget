import { Hono } from "hono";
import { z } from "zod";
import { and, asc, eq, gte, isNull, or, sql } from "drizzle-orm";
import { schema } from "../db/client";
import type { AppEnv } from "../env";
import { ACCOUNT_KINDS } from "../../shared/accounts";
import { CATEGORIES } from "../../shared/categories";
import { parseKeepNote } from "../../shared/keep-import";
import { currentMonth, INTERVALS, MONTH_RE } from "../../shared/month";
import { addTemplateToOpenMonths, ensureMonthOpened, pendingEntriesOf } from "../months";
import { entryDayOrder, toEntry } from "./months";
import { parseBody, todayIn } from "../util";

const accountInput = z.object({
  name: z.string().trim().min(1).max(80),
  institution: z.string().trim().min(1).max(80),
  kind: z.enum(ACCOUNT_KINDS),
  balanceCents: z.number().int().optional(),
  trackDebits: z.boolean().optional(),
  color: z.string().max(20).nullable().optional(),
  position: z.number().int().optional(),
});

const recurringFields = z.object({
  label: z.string().trim().min(1).max(120),
  dayOfMonth: z.number().int().min(1).max(31).nullable(),
  lastDay: z.boolean().optional(),
  amountCents: z.number().int(),
  category: z.enum(CATEGORIES),
  intervalMonths: z
    .number()
    .int()
    .refine((n) => (INTERVALS as readonly number[]).includes(n))
    .optional(),
  startMonth: z.string().regex(MONTH_RE).optional(),
  active: z.boolean().optional(),
});
const lastDayRule = (v: { dayOfMonth?: number | null; lastDay?: boolean }) => !(v.lastDay && v.dayOfMonth != null);
const lastDayError = { message: "dayOfMonth must be null when lastDay is true", path: ["dayOfMonth"] };
const recurringInput = recurringFields.refine(lastDayRule, lastDayError);
const recurringPatch = recurringFields.partial().refine(lastDayRule, lastDayError);

export const accountRoutes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const rows = await c.var.db
      .select()
      .from(schema.accounts)
      .where(and(eq(schema.accounts.userId, c.var.user.id), isNull(schema.accounts.archivedAt)))
      .orderBy(asc(schema.accounts.position), asc(schema.accounts.createdAt));
    return c.json(rows.map(toAccount));
  })
  .post("/", async (c) => {
    const input = await parseBody(c, accountInput);
    const { user, db } = c.var;
    const [account] = await db
      .insert(schema.accounts)
      .values({
        ...input,
        userId: user.id,
        balanceCents: input.balanceCents ?? 0,
        balanceUpdatedAt: input.balanceCents !== undefined ? new Date() : null,
      })
      .returning();
    if (input.balanceCents !== undefined) {
      await db
        .insert(schema.balanceSnapshots)
        .values({ accountId: account.id, userId: user.id, date: todayIn(user.timeZone), balanceCents: input.balanceCents });
    }
    return c.json(toAccount(account), 201);
  })
  .patch("/:id", async (c) => {
    const input = await parseBody(c, accountInput.omit({ balanceCents: true }).partial());
    const [account] = await c.var.db
      .update(schema.accounts)
      .set(input)
      .where(ownAccount(c.req.param("id"), c.var.user.id))
      .returning();
    return account ? c.json(toAccount(account)) : c.json({ error: "not_found" }, 404);
  })
  .put("/:id/balance", async (c) => {
    const { balanceCents } = await parseBody(c, z.object({ balanceCents: z.number().int() }));
    const { user, db } = c.var;
    const [account] = await db
      .update(schema.accounts)
      .set({ balanceCents, balanceUpdatedAt: new Date() })
      .where(ownAccount(c.req.param("id"), user.id))
      .returning();
    if (!account) return c.json({ error: "not_found" }, 404);
    await db
      .insert(schema.balanceSnapshots)
      .values({ accountId: account.id, userId: user.id, date: todayIn(user.timeZone), balanceCents })
      .onConflictDoUpdate({
        target: [schema.balanceSnapshots.accountId, schema.balanceSnapshots.date],
        set: { balanceCents },
      });
    return c.json(toAccount(account));
  })
  .delete("/:id", async (c) => {
    // Archivage plutôt que suppression : l'historique du patrimoine reste cohérent.
    const [account] = await c.var.db
      .update(schema.accounts)
      .set({ archivedAt: new Date() })
      .where(ownAccount(c.req.param("id"), c.var.user.id))
      .returning({ id: schema.accounts.id });
    return account ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
  })
  .get("/:id/recurring", async (c) => {
    const rows = await c.var.db
      .select()
      .from(schema.recurringDebits)
      .where(
        and(eq(schema.recurringDebits.accountId, c.req.param("id")), eq(schema.recurringDebits.userId, c.var.user.id)),
      )
      .orderBy(
        sql`case when ${schema.recurringDebits.lastDay} then 31 else ${schema.recurringDebits.dayOfMonth} end asc nulls last`,
        asc(schema.recurringDebits.label),
      );
    return c.json(rows.map(toRecurring));
  })
  .get("/:id/upcoming", async (c) => {
    // Prélèvements uniques pas encore passés : ce mois-ci et après, plus ceux sans date (qui suivent le mois courant).
    const { user, db } = c.var;
    const rows = await db
      .select()
      .from(schema.monthEntries)
      .where(
        and(
          eq(schema.monthEntries.userId, user.id),
          eq(schema.monthEntries.accountId, c.req.param("id")),
          eq(schema.monthEntries.kind, "one_off"),
          isNull(schema.monthEntries.doneAt),
          or(
            gte(schema.monthEntries.month, currentMonth(user.timeZone)),
            and(isNull(schema.monthEntries.dayOfMonth), eq(schema.monthEntries.lastDay, false)),
          ),
        ),
      )
      .orderBy(asc(schema.monthEntries.month), entryDayOrder, asc(schema.monthEntries.createdAt));
    return c.json(rows.map(toEntry));
  })
  .post("/:id/recurring", async (c) => {
    const input = await parseBody(c, recurringInput);
    const { user, db } = c.var;
    const accountId = c.req.param("id");
    if (!(await accountExists(db, accountId, user.id))) return c.json({ error: "not_found" }, 404);
    const [template] = await db
      .insert(schema.recurringDebits)
      .values({ ...input, userId: user.id, accountId, startMonth: input.startMonth ?? currentMonth(user.timeZone) })
      .returning();
    await addTemplateToOpenMonths(db, template, user.timeZone);
    return c.json(toRecurring(template), 201);
  })
  .post("/:id/import-keep", async (c) => {
    const { text } = await parseBody(c, z.object({ text: z.string().max(20000) }));
    const { user, db } = c.var;
    const accountId = c.req.param("id");
    if (!(await accountExists(db, accountId, user.id))) return c.json({ error: "not_found" }, 404);
    await db.update(schema.accounts).set({ trackDebits: true }).where(ownAccount(accountId, user.id));

    const { lines, rejected } = parseKeepNote(text);
    const month = currentMonth(user.timeZone);
    const recurring = lines.filter((l) => l.dayOfMonth !== null);
    const oneOffs = lines.filter((l) => l.dayOfMonth === null);

    if (recurring.length > 0) {
      const templates = await db
        .insert(schema.recurringDebits)
        .values(
          recurring.map((l) => ({
            userId: user.id,
            accountId,
            label: l.label,
            dayOfMonth: l.dayOfMonth,
            amountCents: l.amountCents,
            category: l.category,
          })),
        )
        .returning();
      for (const t of templates) await addTemplateToOpenMonths(db, t, user.timeZone);
      await ensureMonthOpened(db, user.id, [accountId], month, user.timeZone);
      // Reporte les cases déjà cochées dans Keep sur le mois courant.
      const doneIds = templates.filter((_, i) => recurring[i].done).map((t) => t.id);
      for (const id of doneIds) {
        await db
          .update(schema.monthEntries)
          .set({ doneAt: new Date() })
          .where(and(eq(schema.monthEntries.recurringId, id), eq(schema.monthEntries.month, month)));
      }
    } else {
      await ensureMonthOpened(db, user.id, [accountId], month, user.timeZone);
    }
    if (oneOffs.length > 0) {
      await db.insert(schema.monthEntries).values(
        oneOffs.map((l) => ({
          userId: user.id,
          accountId,
          month,
          label: l.label,
          dayOfMonth: null,
          amountCents: l.amountCents,
          category: l.category,
          kind: "one_off",
          doneAt: l.done ? new Date() : null,
        })),
      );
    }
    return c.json({ recurring: recurring.length, oneOffs: oneOffs.length, rejected });
  });

export const recurringRoutes = new Hono<AppEnv>()
  .patch("/:id", async (c) => {
    const input = await parseBody(c, recurringPatch);
    const { user, db } = c.var;
    const id = c.req.param("id");
    const [template] = await db
      .update(schema.recurringDebits)
      .set(input)
      .where(and(eq(schema.recurringDebits.id, id), eq(schema.recurringDebits.userId, user.id)))
      .returning();
    if (!template) return c.json({ error: "not_found" }, 404);
    const scheduleChanged = input.intervalMonths !== undefined || input.startMonth !== undefined;
    if (input.active === false || (scheduleChanged && !template.active)) {
      await db.delete(schema.monthEntries).where(pendingEntriesOf(id, user.timeZone));
    } else if (scheduleChanged) {
      // Nouvelle fréquence : on régénère les lignes pas encore passées des mois ouverts.
      await db.delete(schema.monthEntries).where(pendingEntriesOf(id, user.timeZone));
      await addTemplateToOpenMonths(db, template, user.timeZone);
    } else {
      const { active: _active, intervalMonths: _i, startMonth: _s, ...fields } = input;
      if (Object.keys(fields).length > 0) {
        await db.update(schema.monthEntries).set(fields).where(pendingEntriesOf(id, user.timeZone));
      }
      if (input.active === true) await addTemplateToOpenMonths(db, template, user.timeZone);
    }
    return c.json(toRecurring(template));
  })
  .delete("/:id", async (c) => {
    const { user, db } = c.var;
    const id = c.req.param("id");
    const [template] = await db
      .select({ id: schema.recurringDebits.id })
      .from(schema.recurringDebits)
      .where(and(eq(schema.recurringDebits.id, id), eq(schema.recurringDebits.userId, user.id)));
    if (!template) return c.json({ error: "not_found" }, 404);
    await db.delete(schema.monthEntries).where(pendingEntriesOf(id, user.timeZone));
    await db.delete(schema.recurringDebits).where(eq(schema.recurringDebits.id, id));
    return c.json({ ok: true });
  });

function ownAccount(id: string, userId: string) {
  return and(eq(schema.accounts.id, id), eq(schema.accounts.userId, userId), isNull(schema.accounts.archivedAt));
}

async function accountExists(db: AppEnv["Variables"]["db"], id: string, userId: string) {
  const rows = await db.select({ id: schema.accounts.id }).from(schema.accounts).where(ownAccount(id, userId));
  return rows.length > 0;
}

export function toAccount(a: typeof schema.accounts.$inferSelect) {
  return {
    id: a.id,
    name: a.name,
    institution: a.institution,
    kind: a.kind,
    balanceCents: a.balanceCents,
    balanceUpdatedAt: a.balanceUpdatedAt?.toISOString() ?? null,
    trackDebits: a.trackDebits,
    color: a.color,
    position: a.position,
  };
}

function toRecurring(r: typeof schema.recurringDebits.$inferSelect) {
  return {
    id: r.id,
    accountId: r.accountId,
    label: r.label,
    dayOfMonth: r.dayOfMonth,
    lastDay: r.lastDay,
    amountCents: r.amountCents,
    category: r.category,
    intervalMonths: r.intervalMonths,
    startMonth: r.startMonth,
    active: r.active,
  };
}
