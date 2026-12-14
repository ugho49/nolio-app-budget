import { and, eq, inArray, isNull } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import { PORTFOLIO_KINDS, type PortfolioSettings } from "../../shared/portfolio";

export type PortfolioRow = typeof schema.portfolios.$inferSelect;

export const toPortfolioSettings = (p: PortfolioRow | null): PortfolioSettings => ({
  cashCents: p?.cashCents ?? 0,
  contributionsCents: p?.contributionsCents ?? null,
});

/** Le compte doit être un PEA ou compte-titres actif de l'utilisateur. */
export async function ownsPortfolioAccount(db: Db, userId: string, accountId: string) {
  const rows = await db
    .select({ id: schema.accounts.id })
    .from(schema.accounts)
    .where(
      and(
        eq(schema.accounts.id, accountId),
        eq(schema.accounts.userId, userId),
        inArray(schema.accounts.kind, [...PORTFOLIO_KINDS]),
        isNull(schema.accounts.archivedAt),
      ),
    );
  return rows.length > 0;
}

const t = schema.portfolios;

/** Liquidités et versements des portefeuilles d'un utilisateur (une ligne par compte). */
export function portfoliosRepository(db: Db, userId: string) {
  return {
    async get(accountId: string): Promise<PortfolioRow | null> {
      const [row] = await db.select().from(t).where(and(eq(t.accountId, accountId), eq(t.userId, userId)));
      return row ?? null;
    },
    /** Réglages des portefeuilles des comptes actifs. */
    listActive(): Promise<PortfolioRow[]> {
      return db
        .select({ p: t })
        .from(t)
        .innerJoin(schema.accounts, eq(schema.accounts.id, t.accountId))
        .where(and(eq(t.userId, userId), isNull(schema.accounts.archivedAt)))
        .then((rows) => rows.map((r) => r.p));
    },
    /** Crée ou remplace les réglages ; null si le compte n'est pas un portefeuille de l'utilisateur. */
    async save(accountId: string, settings: PortfolioSettings): Promise<PortfolioRow | null> {
      if (!(await ownsPortfolioAccount(db, userId, accountId))) return null;
      const [row] = await db
        .insert(t)
        .values({ accountId, userId, ...settings })
        .onConflictDoUpdate({ target: t.accountId, set: settings, where: eq(t.userId, userId) })
        .returning();
      return row ?? null;
    },
  };
}
