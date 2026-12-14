import { currentMonth } from "../../shared/month";
import type { Repositories } from "../repositories";
import type { NewRecurring, RecurringPatch, RecurringRow } from "../repositories/recurring-debits.repository";
import { addTemplateToOpenMonths } from "./months.service";

export async function createRecurring(
  repos: Repositories,
  accountId: string,
  input: Omit<NewRecurring, "startMonth"> & { startMonth?: string },
  timeZone: string,
): Promise<RecurringRow | null> {
  const template = await repos.recurring.create(accountId, {
    ...input,
    startMonth: input.startMonth ?? currentMonth(timeZone),
  });
  if (template) await addTemplateToOpenMonths(repos, template, timeZone);
  return template;
}

/** Modifie un modèle et répercute le changement sur les lignes pas encore passées du mois courant et des suivants. */
export async function updateRecurring(
  repos: Repositories,
  id: string,
  patch: RecurringPatch,
  timeZone: string,
): Promise<RecurringRow | null> {
  const template = await repos.recurring.update(id, patch);
  if (!template) return null;
  const from = currentMonth(timeZone);
  const scheduleChanged = patch.intervalMonths !== undefined || patch.startMonth !== undefined;
  if (patch.active === false || (scheduleChanged && !template.active)) {
    await repos.entries.deletePendingOfTemplate(id, from);
  } else if (scheduleChanged) {
    // Nouvelle fréquence : on régénère les lignes pas encore passées des mois ouverts.
    await repos.entries.deletePendingOfTemplate(id, from);
    await addTemplateToOpenMonths(repos, template, timeZone);
  } else {
    const { active: _active, intervalMonths: _i, startMonth: _s, ...fields } = patch;
    await repos.entries.updatePendingOfTemplate(id, from, fields);
    // Catégorie (virement interne…) et icône valent aussi pour les lignes déjà cochées ce mois-ci,
    // sinon le total et l'affichage du mois en cours resteraient faux jusqu'au mois suivant.
    const { category, iconId, brandIcon } = fields;
    await repos.entries.restyleOfTemplate(id, from, {
      ...(category !== undefined ? { category } : {}),
      ...(iconId !== undefined ? { iconId } : {}),
      ...(brandIcon !== undefined ? { brandIcon } : {}),
    });
    if (patch.active === true) await addTemplateToOpenMonths(repos, template, timeZone);
  }
  return template;
}

/** Supprime un modèle et ses lignes à venir ; les lignes déjà passées restent dans l'historique. */
export async function deleteRecurring(repos: Repositories, id: string, timeZone: string) {
  if (!(await repos.recurring.get(id))) return false;
  await repos.entries.deletePendingOfTemplate(id, currentMonth(timeZone));
  return repos.recurring.delete(id);
}
