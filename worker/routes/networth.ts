import { Hono } from "hono";
import { and, asc, eq, isNull } from "drizzle-orm";
import { schema } from "../db/client";
import type { AppEnv } from "../env";
import { signedBalance, type AccountKind } from "../../shared/accounts";
import { netWorthHistory } from "../../shared/networth";
import { toAccount } from "./accounts";

export const networthRoutes = new Hono<AppEnv>().get("/", async (c) => {
  const { user, db } = c.var;
  const [accounts, snapshots] = await Promise.all([
    db
      .select()
      .from(schema.accounts)
      .where(and(eq(schema.accounts.userId, user.id), isNull(schema.accounts.archivedAt)))
      .orderBy(asc(schema.accounts.position), asc(schema.accounts.createdAt)),
    db
      .select({
        accountId: schema.balanceSnapshots.accountId,
        date: schema.balanceSnapshots.date,
        balanceCents: schema.balanceSnapshots.balanceCents,
      })
      .from(schema.balanceSnapshots)
      .where(eq(schema.balanceSnapshots.userId, user.id)),
  ]);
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
