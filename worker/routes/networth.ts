import { Hono } from "hono";
import type { AppEnv } from "../env";
import { signedBalance, type AccountKind } from "../../shared/accounts";
import { netWorthHistory } from "../../shared/networth";
import { toAccount } from "../repositories";
import { refreshLoanBalances } from "../services/loans.service";
import { refreshQuotes } from "../services/portfolio.service";
import { yahooQuotes } from "../quotes";
import { currentMonth } from "../../shared/month";
import { todayIn } from "../util";

export const networthRoutes = new Hono<AppEnv>().get("/", async (c) => {
  const { accounts: repo } = c.var.repos;
  const tz = c.var.user.timeZone;
  await refreshLoanBalances(c.var.repos, currentMonth(tz), todayIn(tz));
  // Valorise les PEA / comptes-titres au dernier cours (cache de 15 min).
  await refreshQuotes(c.var.repos, yahooQuotes, todayIn(tz));
  const [accounts, snapshots, all] = await Promise.all([repo.listActive(), repo.listSnapshots(), repo.listForHistory()]);
  let assets = 0;
  let debts = 0;
  for (const a of accounts) {
    const v = signedBalance(a.kind as AccountKind, a.balanceCents);
    if (v < 0) debts += v;
    else assets += v;
  }
  const historyAccounts = all.map((a) => ({
    id: a.id,
    kind: a.kind as AccountKind,
    archivedOn: a.archivedAt ? todayIn(tz, a.archivedAt) : null,
  }));
  return c.json({
    totalCents: assets + debts,
    assetsCents: assets,
    debtsCents: debts,
    accounts: accounts.map(toAccount),
    history: netWorthHistory(snapshots, historyAccounts),
  });
});
