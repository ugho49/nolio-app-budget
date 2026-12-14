import type { Repositories } from "../repositories";
import { toLoanTerms } from "../repositories";
import type { LoanTerms } from "../../shared/loans";
import { remainingAfter, paidInstallments } from "../../shared/loans";

/**
 * Met le solde des prêts renseignés au capital restant dû du mois (tableau d'amortissement),
 * sans synchro bancaire. N'écrit que si le montant a changé : l'historique garde un point par changement.
 */
export async function refreshLoanBalances(repos: Repositories, month: string, today: string) {
  const [loans, accounts] = await Promise.all([repos.loans.listActive(), repos.accounts.listActive()]);
  const balances = new Map(accounts.map((a) => [a.id, a.balanceCents]));
  for (const loan of loans) {
    const terms = toLoanTerms(loan);
    const remaining = remainingAfter(terms, paidInstallments(terms, month));
    if (balances.get(loan.accountId) !== remaining) await repos.accounts.updateBalance(loan.accountId, remaining, today);
  }
}

/** Enregistre les caractéristiques d'un prêt et recalcule tout de suite son capital restant dû. */
export async function saveLoanTerms(repos: Repositories, accountId: string, terms: LoanTerms, month: string, today: string) {
  const loan = await repos.loans.save(accountId, terms);
  if (!loan) return null;
  await refreshLoanBalances(repos, month, today);
  return loan;
}
