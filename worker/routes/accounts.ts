import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { currentMonth } from "../../shared/month";
import { toAccount, toEntry, toLoanTerms, toPosition, toRecurring } from "../repositories";
import { createAccount, deleteAllDebits, updateAccount } from "../services/accounts.service";
import { importKeepNote } from "../services/keep-import.service";
import { refreshLoanBalances, saveLoanTerms } from "../services/loans.service";
import {
  addPosition,
  deletePosition,
  getPortfolio,
  refreshPortfolioBalances,
  refreshQuotes,
  savePortfolioSettings,
  updatePosition,
} from "../services/portfolio.service";
import { yahooQuotes } from "../quotes";
import { createRecurring, deleteRecurring, updateRecurring } from "../services/recurring.service";
import { parseBody, todayIn } from "../util";
import {
  accountInput,
  accountOrder,
  accountPatch,
  loanInput,
  portfolioSettingsInput,
  positionInput,
  recurringInput,
  recurringPatch,
} from "./validation";

const notFound = { error: "not_found" } as const;

export const accountRoutes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const tz = c.var.user.timeZone;
    await refreshLoanBalances(c.var.repos, currentMonth(tz), todayIn(tz));
    await refreshPortfolioBalances(c.var.repos, todayIn(tz));
    return c.json((await c.var.repos.accounts.listActive()).map(toAccount));
  })
  .post("/", async (c) => {
    const input = await parseBody(c, accountInput);
    const account = await createAccount(c.var.repos, input, todayIn(c.var.user.timeZone));
    return account ? c.json(toAccount(account), 201) : c.json(notFound, 404);
  })
  .put("/order", async (c) => {
    const { ids } = await parseBody(c, accountOrder);
    await c.var.repos.accounts.reorder(ids);
    return c.json((await c.var.repos.accounts.listActive()).map(toAccount));
  })
  .patch("/:id", async (c) => {
    const patch = await parseBody(c, accountPatch);
    const account = await updateAccount(c.var.repos, c.req.param("id"), patch);
    return account ? c.json(toAccount(account)) : c.json(notFound, 404);
  })
  .put("/:id/balance", async (c) => {
    const { balanceCents } = await parseBody(c, z.object({ balanceCents: z.number().int() }));
    const account = await c.var.repos.accounts.updateBalance(c.req.param("id"), balanceCents, todayIn(c.var.user.timeZone));
    return account ? c.json(toAccount(account)) : c.json(notFound, 404);
  })
  /** Soldes successifs du compte (un point par jour de saisie) ; 404 si le compte n'est pas à l'utilisateur. */
  .get("/:id/history", async (c) => {
    const id = c.req.param("id");
    if (!(await c.var.repos.accounts.exists(id))) return c.json(notFound, 404);
    return c.json(await c.var.repos.accounts.listBalanceHistory(id));
  })
  .get("/:id/loan", async (c) => {
    const loan = await c.var.repos.loans.get(c.req.param("id"));
    return c.json(loan ? toLoanTerms(loan) : null);
  })
  .put("/:id/loan", async (c) => {
    const terms = await parseBody(c, loanInput);
    const tz = c.var.user.timeZone;
    const loan = await saveLoanTerms(c.var.repos, c.req.param("id"), terms, currentMonth(tz), todayIn(tz));
    return loan ? c.json(toLoanTerms(loan)) : c.json(notFound, 404);
  })
  .delete("/:id/loan", async (c) => {
    const deleted = await c.var.repos.loans.delete(c.req.param("id"));
    return deleted ? c.json({ ok: true }) : c.json(notFound, 404);
  })
  /** Portefeuille (PEA, compte-titres) avec des cours de moins de 15 min ; ?refresh=1 force la mise à jour. */
  .get("/:id/portfolio", async (c) => {
    const today = todayIn(c.var.user.timeZone);
    const force = c.req.query("refresh") === "1";
    await refreshQuotes(c.var.repos, yahooQuotes, today, force ? { maxAgeMs: 60_000 } : {});
    const portfolio = await getPortfolio(c.var.repos, c.req.param("id"));
    return portfolio ? c.json(portfolio) : c.json(notFound, 404);
  })
  .put("/:id/portfolio", async (c) => {
    const input = await parseBody(c, portfolioSettingsInput);
    const saved = await savePortfolioSettings(c.var.repos, c.req.param("id"), input, todayIn(c.var.user.timeZone));
    return saved ? c.json({ ok: true }) : c.json(notFound, 404);
  })
  .post("/:id/positions", async (c) => {
    const input = await parseBody(c, positionInput);
    const row = await addPosition(c.var.repos, yahooQuotes, c.req.param("id"), input, todayIn(c.var.user.timeZone));
    return row ? c.json(toPosition(row), 201) : c.json(notFound, 404);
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
    const template = await createRecurring(c.var.repos, c.req.param("id"), input, c.var.user.timeZone);
    return template ? c.json(toRecurring(template), 201) : c.json(notFound, 404);
  })
  /** Supprime tous les prélèvements d'un compte dont le suivi est désactivé. */
  .delete("/:id/debits", async (c) => {
    const result = await deleteAllDebits(c.var.repos, c.req.param("id"));
    if (result === null) return c.json(notFound, 404);
    if (result === "tracked") return c.json({ error: "tracking_enabled" }, 409);
    return c.json(result);
  })
  .post("/:id/import-keep", async (c) => {
    const { text } = await parseBody(c, z.object({ text: z.string().max(20000) }));
    const result = await importKeepNote(c.var.repos, c.req.param("id"), text, c.var.user.timeZone);
    return result ? c.json(result) : c.json(notFound, 404);
  });

export const recurringRoutes = new Hono<AppEnv>()
  .patch("/:id", async (c) => {
    const input = await parseBody(c, recurringPatch);
    const template = await updateRecurring(c.var.repos, c.req.param("id"), input, c.var.user.timeZone);
    return template ? c.json(toRecurring(template)) : c.json(notFound, 404);
  })
  .delete("/:id", async (c) => {
    const deleted = await deleteRecurring(c.var.repos, c.req.param("id"), c.var.user.timeZone);
    return deleted ? c.json({ ok: true }) : c.json(notFound, 404);
  });

export const positionRoutes = new Hono<AppEnv>()
  .put("/:id", async (c) => {
    const input = await parseBody(c, positionInput);
    const row = await updatePosition(c.var.repos, yahooQuotes, c.req.param("id"), input, todayIn(c.var.user.timeZone));
    return row ? c.json(toPosition(row)) : c.json(notFound, 404);
  })
  .delete("/:id", async (c) => {
    const deleted = await deletePosition(c.var.repos, c.req.param("id"), todayIn(c.var.user.timeZone));
    return deleted ? c.json({ ok: true }) : c.json(notFound, 404);
  });
