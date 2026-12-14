import { Hono } from "hono";
import type { AppEnv } from "../env";
import { signedBalance, type AccountKind } from "../../shared/accounts";
import { netWorthHistory } from "../../shared/networth";
import { toAccount } from "../repositories";
import { refreshLoanBalances } from "../services/loans.service";
import { currentMonth } from "../../shared/month";
import { todayIn } from "../util";

export const networthRoutes = new Hono<AppEnv>().get("/", async (c) => {
  const { accounts: repo } = c.var.repos;
  const tz = c.var.user.timeZone;
  await refreshLoanBalances(c.var.repos, currentMonth(tz), todayIn(tz));
  const [accounts, snapshots] = await Promise.all([repo.listActive(), repo.listSnapshots()]);
  let assets = 0;
  let debts = 0;
  for (const a of accounts) {
    const v = signedBalance(a.kind as AccountKind, a.balanceCents);
    if (v < 0) debts += v;
    else assets += v;
  }
  const kinds = new Map(accounts.map((a) => [a.id, a.kind as AccountKind]));
  return c.json({
    totalCents: assets + debts,
    assetsCents: assets,
    debtsCents: debts,
    accounts: accounts.map(toAccount),
    history: netWorthHistory(snapshots, kinds),
  });
});
