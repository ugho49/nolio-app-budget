import { canTrackDebits, type AccountKind } from "../../shared/accounts";
import { parseKeepNote } from "../../shared/keep-import";
import { currentMonth } from "../../shared/month";
import type { Repositories } from "../repositories";
import { addTemplateToOpenMonths, ensureMonthOpened } from "./months.service";

/**
 * Importe une note Google Keep sur un compte : les lignes avec un jour deviennent des récurrents mensuels,
 * les « xx » des uniques à date inconnue du mois courant. Les cases cochées sont reprises.
 * Renvoie null si le compte n'est pas à l'utilisateur.
 */
export async function importKeepNote(repos: Repositories, accountId: string, text: string, timeZone: string) {
  const account = await repos.accounts.get(accountId);
  if (!account || !canTrackDebits(account.kind as AccountKind)) return null;
  if (!account.trackDebits) await repos.accounts.update(accountId, { trackDebits: true });
  const { lines, rejected } = parseKeepNote(text);
  const month = currentMonth(timeZone);
  const recurring = lines.filter((l) => l.dayOfMonth !== null);
  const oneOffs = lines.filter((l) => l.dayOfMonth === null);

  const templates =
    (await repos.recurring.createMany(
      accountId,
      recurring.map((l) => ({
        label: l.label,
        dayOfMonth: l.dayOfMonth,
        amountCents: l.amountCents,
        category: l.category,
        startMonth: month,
      })),
    )) ?? [];
  for (const t of templates) await addTemplateToOpenMonths(repos, t, timeZone);
  await ensureMonthOpened(repos, [accountId], month, timeZone);
  // Reporte les cases déjà cochées dans Keep sur le mois courant.
  for (const [i, t] of templates.entries()) if (recurring[i].done) await repos.entries.markTemplateDone(t.id, month);

  await repos.entries.createOneOffs(
    oneOffs.map((l) => ({
      accountId,
      month,
      label: l.label,
      dayOfMonth: null,
      amountCents: l.amountCents,
      category: l.category,
      done: l.done,
    })),
  );
  return { recurring: recurring.length, oneOffs: oneOffs.length, rejected };
}
