import type { Repositories } from "../repositories";
import { toPortfolioSettings, toPosition } from "../repositories";
import type { QuoteSource } from "../quotes";
import type { AccountKind } from "../../shared/accounts";
import {
  hasPortfolio,
  portfolioDrivesBalance,
  portfolioSummary,
  type Portfolio,
  type PortfolioSettings,
  type PositionInput,
} from "../../shared/portfolio";

/** Un cours de plus de 15 minutes est redemandé (le cache edge en garde 10). */
export const QUOTE_MAX_AGE_MS = 15 * 60_000;

/** Valeur d'un PEA / compte-titres après recalcul de son solde. */
export type PortfolioValuation = {
  accountId: string;
  name: string;
  totalCents: number;
  dayChangeCents: number;
  dayChangePct: number | null;
  /** Heure du cours automatique le plus récent ; null si aucune ligne n'a de cours automatique. */
  lastQuoteAt: Date | null;
};

/**
 * Met le solde des PEA / comptes-titres renseignés à la valeur de leurs lignes au dernier cours
 * plus les liquidités. N'écrit que si le montant a changé : l'historique garde un point par jour.
 * Renvoie la valorisation de chacun (pour la notification de clôture).
 */
export async function refreshPortfolioBalances(repos: Repositories, today: string): Promise<PortfolioValuation[]> {
  const [settings, positions, accounts] = await Promise.all([
    repos.portfolios.listActive(),
    repos.positions.listActive(),
    repos.accounts.listActive(),
  ]);
  const cash = new Map(settings.map((s) => [s.accountId, toPortfolioSettings(s)]));
  const valuations: PortfolioValuation[] = [];
  for (const account of accounts) {
    if (!hasPortfolio(account.kind as AccountKind)) continue;
    const rows = positions.filter((p) => p.accountId === account.id);
    const portfolio = { ...(cash.get(account.id) ?? toPortfolioSettings(null)), positions: rows.map(toPosition) };
    if (!portfolioDrivesBalance(portfolio)) continue;
    const summary = portfolioSummary(portfolio);
    if (summary.totalCents !== account.balanceCents) await repos.accounts.updateBalance(account.id, summary.totalCents, today);
    const quoteTimes = rows.filter((p) => p.priceSource === "auto" && p.priceAt).map((p) => p.priceAt!.getTime());
    valuations.push({
      accountId: account.id,
      name: account.name,
      totalCents: summary.totalCents,
      dayChangeCents: summary.dayChangeCents,
      dayChangePct: summary.dayChangePct,
      lastQuoteAt: quoteTimes.length ? new Date(Math.max(...quoteTimes)) : null,
    });
  }
  return valuations;
}

/**
 * Récupère les cours des lignes automatiques dont le cours a plus de `maxAgeMs`, puis recalcule
 * les soldes. Une source en panne n'empêche rien : le dernier cours connu reste.
 */
export async function refreshQuotes(
  repos: Repositories,
  source: QuoteSource,
  today: string,
  { now = new Date(), maxAgeMs = QUOTE_MAX_AGE_MS }: { now?: Date; maxAgeMs?: number } = {},
) {
  const symbols = await repos.positions.listStaleSymbols(new Date(now.getTime() - maxAgeMs));
  const quotes = await Promise.all(symbols.map((s) => source.quote(s).catch(() => null)));
  let failed = 0;
  for (const [i, q] of quotes.entries()) {
    if (q) await repos.positions.applyQuote(q);
    else {
      failed++;
      await repos.positions.markChecked(symbols[i]);
    }
  }
  const portfolios = await refreshPortfolioBalances(repos, today);
  return { updated: symbols.length - failed, failed, portfolios };
}

/** Portefeuille d'un compte ; null si ce n'est pas un PEA / compte-titres de l'utilisateur. */
export async function getPortfolio(repos: Repositories, accountId: string): Promise<Portfolio | null> {
  const account = await repos.accounts.get(accountId);
  if (!account || !hasPortfolio(account.kind as AccountKind)) return null;
  const [settings, positions] = await Promise.all([repos.portfolios.get(accountId), repos.positions.listByAccount(accountId)]);
  return { accountId, ...toPortfolioSettings(settings), positions: positions.map(toPosition) };
}

export async function savePortfolioSettings(repos: Repositories, accountId: string, settings: PortfolioSettings, today: string) {
  const saved = await repos.portfolios.save(accountId, settings);
  if (!saved) return null;
  await refreshPortfolioBalances(repos, today);
  return saved;
}

/** Ajoute une ligne et va chercher son cours tout de suite. */
export async function addPosition(repos: Repositories, source: QuoteSource, accountId: string, input: PositionInput, today: string) {
  const row = await repos.positions.create(accountId, input);
  if (!row) return null;
  await refreshQuotes(repos, source, today);
  return repos.positions.get(row.id);
}

export async function updatePosition(repos: Repositories, source: QuoteSource, id: string, input: PositionInput, today: string) {
  const row = await repos.positions.update(id, input);
  if (!row) return null;
  await refreshQuotes(repos, source, today);
  return repos.positions.get(row.id);
}

export async function deletePosition(repos: Repositories, id: string, today: string) {
  const row = await repos.positions.delete(id);
  if (!row) return false;
  await refreshPortfolioBalances(repos, today);
  return true;
}
