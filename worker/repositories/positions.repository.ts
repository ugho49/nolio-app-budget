import { and, asc, eq, isNull, isNotNull, lt, or } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import type { Position, PositionInput, Quote } from "../../shared/portfolio";
import { ownsPortfolioAccount } from "./portfolios.repository";

export type PositionRow = typeof schema.positions.$inferSelect;

export function toPosition(p: PositionRow): Position {
  return {
    id: p.id,
    accountId: p.accountId,
    name: p.name,
    isin: p.isin,
    symbol: p.symbol,
    quantityMicros: p.quantityMicros,
    unitCostMicros: p.unitCostMicros,
    acquiredOn: p.acquiredOn,
    priceSource: p.priceSource === "manual" ? "manual" : "auto",
    priceMicros: p.priceMicros,
    previousCloseMicros: p.previousCloseMicros,
    priceAt: p.priceAt?.toISOString() ?? null,
    currency: p.currency,
  };
}

const t = schema.positions;

/** Lignes (actions, ETF…) des portefeuilles d'un utilisateur. */
export function positionsRepository(db: Db, userId: string) {
  const own = (id: string) => and(eq(t.id, id), eq(t.userId, userId));
  const activeAccounts = () =>
    db
      .select({ p: t })
      .from(t)
      .innerJoin(schema.accounts, eq(schema.accounts.id, t.accountId))
      .$dynamic();

  return {
    listByAccount(accountId: string): Promise<PositionRow[]> {
      return db
        .select()
        .from(t)
        .where(and(eq(t.accountId, accountId), eq(t.userId, userId)))
        .orderBy(asc(t.createdAt));
    },
    /** Lignes des comptes actifs (pour recalculer leur valeur). */
    listActive(): Promise<PositionRow[]> {
      return activeAccounts()
        .where(and(eq(t.userId, userId), isNull(schema.accounts.archivedAt)))
        .then((rows) => rows.map((r) => r.p));
    },
    /** Symboles des lignes à cours automatique dont le cours est absent ou plus ancien que `before`. */
    async listStaleSymbols(before: Date): Promise<string[]> {
      const rows = await activeAccounts()
        .where(
          and(
            eq(t.userId, userId),
            isNull(schema.accounts.archivedAt),
            eq(t.priceSource, "auto"),
            isNotNull(t.symbol),
            or(isNull(t.priceCheckedAt), lt(t.priceCheckedAt, before)),
          ),
        );
      return [...new Set(rows.map((r) => r.p.symbol!))];
    },
    async get(id: string): Promise<PositionRow | null> {
      const [row] = await db.select().from(t).where(own(id));
      return row ?? null;
    },
    /** null si le compte n'est pas un portefeuille de l'utilisateur. */
    async create(accountId: string, input: PositionInput): Promise<PositionRow | null> {
      if (!(await ownsPortfolioAccount(db, userId, accountId))) return null;
      const [row] = await db
        .insert(t)
        .values({ ...input, accountId, userId, priceAt: input.priceSource === "manual" ? new Date() : null })
        .returning();
      return row ?? null;
    },
    async update(id: string, input: PositionInput): Promise<PositionRow | null> {
      const before = await this.get(id);
      if (!before) return null;
      // Nouveau symbole ou passage en automatique : le cours stocké ne vaut plus, il sera récupéré.
      const symbolChanged = input.priceSource === "auto" && (before.symbol !== input.symbol || before.priceSource !== "auto");
      const [row] = await db
        .update(t)
        .set({
          ...input,
          ...(input.priceSource === "manual"
            ? { previousCloseMicros: null, priceAt: new Date() }
            : symbolChanged
              ? { priceMicros: null, previousCloseMicros: null, priceAt: null, priceCheckedAt: null }
              : { priceMicros: before.priceMicros }),
        })
        .where(own(id))
        .returning();
      return row ?? null;
    },
    async delete(id: string): Promise<PositionRow | null> {
      const [row] = await db.delete(t).where(own(id)).returning();
      return row ?? null;
    },
    /** Note qu'un symbole n'a pas donné de cours, pour ne pas réessayer avant l'expiration du cache. */
    async markChecked(symbol: string): Promise<void> {
      await db
        .update(t)
        .set({ priceCheckedAt: new Date() })
        .where(and(eq(t.userId, userId), eq(t.symbol, symbol), eq(t.priceSource, "auto")));
    },
    /** Applique un cours à toutes les lignes automatiques de l'utilisateur sur ce symbole. */
    async applyQuote(q: Quote): Promise<void> {
      await db
        .update(t)
        .set({
          priceMicros: q.priceMicros,
          previousCloseMicros: q.previousCloseMicros,
          priceAt: new Date(q.at),
          priceCheckedAt: new Date(),
          currency: q.currency,
        })
        .where(and(eq(t.userId, userId), eq(t.symbol, q.symbol), eq(t.priceSource, "auto")));
    },
  };
}
