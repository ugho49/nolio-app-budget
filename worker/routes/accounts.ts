import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { currentMonth } from "../../shared/month";
import { toAccount, toEntry, toRecurring } from "../repositories";
import { importKeepNote } from "../services/keep-import.service";
import { createRecurring, deleteRecurring, updateRecurring } from "../services/recurring.service";
import { parseBody, todayIn } from "../util";
import { assertOwnTransferTarget } from "./guards";
import { assertOwnIcon } from "./icons";
import { accountInput, accountOrder, accountPatch, recurringInput, recurringPatch } from "./validation";

const notFound = { error: "not_found" } as const;

export const accountRoutes = new Hono<AppEnv>()
  .get("/", async (c) => c.json((await c.var.repos.accounts.listActive()).map(toAccount)))
  .post("/", async (c) => {
    const input = await parseBody(c, accountInput);
    await assertOwnIcon(c, input.iconId);
    const account = await c.var.repos.accounts.create(input, todayIn(c.var.user.timeZone));
    return c.json(toAccount(account), 201);
  })
  .put("/order", async (c) => {
    const { ids } = await parseBody(c, accountOrder);
    await c.var.repos.accounts.reorder(ids);
    return c.json((await c.var.repos.accounts.listActive()).map(toAccount));
  })
  .patch("/:id", async (c) => {
    const patch = await parseBody(c, accountPatch);
    await assertOwnIcon(c, patch.iconId);
    const account = await c.var.repos.accounts.update(c.req.param("id"), patch);
    return account ? c.json(toAccount(account)) : c.json(notFound, 404);
  })
  .put("/:id/balance", async (c) => {
    const { balanceCents } = await parseBody(c, z.object({ balanceCents: z.number().int() }));
    const account = await c.var.repos.accounts.updateBalance(c.req.param("id"), balanceCents, todayIn(c.var.user.timeZone));
    return account ? c.json(toAccount(account)) : c.json(notFound, 404);
  })
  .delete("/:id", async (c) => {
    const archived = await c.var.repos.accounts.archive(c.req.param("id"));
    return archived ? c.json({ ok: true }) : c.json(notFound, 404);
  })
  .get("/:id/recurring", async (c) =>
    c.json((await c.var.repos.recurring.listForAccount(c.req.param("id"))).map(toRecurring)),
  )
  .get("/:id/upcoming", async (c) => {
    // Prélèvements uniques pas encore passés : ce mois-ci et après, plus ceux sans date (qui suivent le mois courant).
    const rows = await c.var.repos.entries.listUpcomingOneOffs(c.req.param("id"), currentMonth(c.var.user.timeZone));
    return c.json(rows.map(toEntry));
  })
  .post("/:id/recurring", async (c) => {
    const input = await parseBody(c, recurringInput);
    await assertOwnIcon(c, input.iconId);
    await assertOwnTransferTarget(c, input.transferAccountId, c.req.param("id"));
    const template = await createRecurring(c.var.repos, c.req.param("id"), input, c.var.user.timeZone);
    return template ? c.json(toRecurring(template), 201) : c.json(notFound, 404);
  })
  .post("/:id/import-keep", async (c) => {
    const { text } = await parseBody(c, z.object({ text: z.string().max(20000) }));
    const result = await importKeepNote(c.var.repos, c.req.param("id"), text, c.var.user.timeZone);
    return result ? c.json(result) : c.json(notFound, 404);
  });

export const recurringRoutes = new Hono<AppEnv>()
  .patch("/:id", async (c) => {
    const input = await parseBody(c, recurringPatch);
    await assertOwnIcon(c, input.iconId);
    await assertOwnTransferTarget(c, input.transferAccountId);
    const template = await updateRecurring(c.var.repos, c.req.param("id"), input, c.var.user.timeZone);
    return template ? c.json(toRecurring(template)) : c.json(notFound, 404);
  })
  .delete("/:id", async (c) => {
    const deleted = await deleteRecurring(c.var.repos, c.req.param("id"), c.var.user.timeZone);
    return deleted ? c.json({ ok: true }) : c.json(notFound, 404);
  });
