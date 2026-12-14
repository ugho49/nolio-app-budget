import { Hono } from "hono";
import type { AppEnv } from "../env";
import { MONTH_RE } from "../../shared/month";
import { toAccount, toEntry } from "../repositories";
import { loadMonth } from "../services/months.service";
import { parseBody } from "../util";
import { assertOwnTransferTarget } from "./guards";
import { assertOwnIcon } from "./icons";
import { entryPatch, oneOffInput } from "./validation";

export const monthRoutes = new Hono<AppEnv>()
  .get("/:month", async (c) => {
    const month = c.req.param("month");
    if (!MONTH_RE.test(month)) return c.json({ error: "invalid_month" }, 400);
    const { accounts, entries } = await loadMonth(c.var.repos, month, c.var.user.timeZone);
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
    const input = await parseBody(c, oneOffInput);
    await assertOwnIcon(c, input.iconId);
    await assertOwnTransferTarget(c, input.transferAccountId, input.accountId);
    const entry = await c.var.repos.entries.createOneOff({ ...input, month });
    return entry ? c.json(toEntry(entry), 201) : c.json({ error: "not_found" }, 404);
  });

export const entryRoutes = new Hono<AppEnv>()
  .patch("/:id", async (c) => {
    const patch = await parseBody(c, entryPatch);
    await assertOwnIcon(c, patch.iconId);
    await assertOwnTransferTarget(c, patch.transferAccountId);
    const entry = await c.var.repos.entries.update(c.req.param("id"), patch);
    return entry ? c.json(toEntry(entry)) : c.json({ error: "not_found" }, 404);
  })
  .delete("/:id", async (c) => {
    const deleted = await c.var.repos.entries.delete(c.req.param("id"));
    return deleted ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
  });
