import { and, eq, isNull } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import type { LoanTerms } from "../../shared/loans";

export type LoanRow = typeof schema.loans.$inferSelect;

export function toLoanTerms(l: LoanRow): LoanTerms {
  return {
    principalCents: l.principalCents,
    annualRateMilli: l.annualRateMilli,
    durationMonths: l.durationMonths,
    startMonth: l.startMonth,
    insuranceCents: l.insuranceCents,
    steps: l.steps,
  };
}

const t = schema.loans;

/** Caractéristiques des prêts d'un utilisateur (une ligne par compte de type prêt). */
export function loansRepository(db: Db, userId: string) {
  /** Le compte doit être un prêt actif de l'utilisateur. */
  const ownLoanAccount = async (accountId: string) => {
    const rows = await db
      .select({ id: schema.accounts.id })
      .from(schema.accounts)
      .where(
        and(
          eq(schema.accounts.id, accountId),
          eq(schema.accounts.userId, userId),
          eq(schema.accounts.kind, "loan"),
          isNull(schema.accounts.archivedAt),
        ),
      );
    return rows.length > 0;
  };

  return {
    async get(accountId: string): Promise<LoanRow | null> {
      const [row] = await db.select().from(t).where(and(eq(t.accountId, accountId), eq(t.userId, userId)));
      return row ?? null;
    },
    /** Prêts renseignés des comptes actifs (pour recalculer leur capital restant dû). */
    listActive(): Promise<LoanRow[]> {
      return db
        .select({ loan: t })
        .from(t)
        .innerJoin(schema.accounts, eq(schema.accounts.id, t.accountId))
        .where(and(eq(t.userId, userId), eq(schema.accounts.kind, "loan"), isNull(schema.accounts.archivedAt)))
        .then((rows) => rows.map((r) => r.loan));
    },
    /** Crée ou remplace les caractéristiques ; null si le compte n'est pas un prêt de l'utilisateur. */
    async save(accountId: string, terms: LoanTerms): Promise<LoanRow | null> {
      if (!(await ownLoanAccount(accountId))) return null;
      const [row] = await db
        .insert(t)
        .values({ accountId, userId, ...terms })
        .onConflictDoUpdate({ target: t.accountId, set: terms, where: eq(t.userId, userId) })
        .returning();
      return row ?? null;
    },
    async delete(accountId: string): Promise<boolean> {
      const rows = await db
        .delete(t)
        .where(and(eq(t.accountId, accountId), eq(t.userId, userId)))
        .returning({ id: t.accountId });
      return rows.length > 0;
    },
  };
}
