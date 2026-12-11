import { currentMonth, occursIn } from "../../shared/month";
import type { Repositories } from "../repositories";
import type { RecurringRow } from "../repositories/recurring-debits.repository";

/**
 * Génère la liste du mois à partir des modèles récurrents, une seule fois par compte et par mois
 * (comme "tout décocher" dans Keep, mais automatique). Les mois passés jamais ouverts restent vides.
 */
export async function ensureMonthOpened(repos: Repositories, accountIds: string[], month: string, timeZone: string) {
  if (accountIds.length === 0 || month < currentMonth(timeZone)) return;
  const claimed = await repos.entries.claimMonth(accountIds, month);
  if (claimed.length === 0) return;
  const templates = await repos.recurring.listActiveForAccounts(claimed);
  await repos.entries.addFromTemplates(
    templates.filter((t) => occursIn(t, month)),
    [month],
  );
}

/** Ajoute un modèle aux mois déjà ouverts (mois courant et suivants) où il tombe. */
export async function addTemplateToOpenMonths(repos: Repositories, template: RecurringRow, timeZone: string) {
  const opened = await repos.entries.listOpenMonths(template.accountId, currentMonth(timeZone));
  await repos.entries.addFromTemplates(
    [template],
    opened.filter((m) => occursIn(template, m)),
  );
}

/** Liste du mois pour l'onglet Mois : ouvre le mois si besoin et y reporte les uniques sans date. */
export async function loadMonth(repos: Repositories, month: string, timeZone: string) {
  const accounts = await repos.accounts.listTracked();
  await ensureMonthOpened(
    repos,
    accounts.map((a) => a.id),
    month,
    timeZone,
  );
  // Un unique sans date pas encore passé suit le mois courant.
  if (month === currentMonth(timeZone)) await repos.entries.carryOverUndated(month);
  const entries = await repos.entries.listForMonth(month);
  return { accounts, entries };
}
