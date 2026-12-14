import { canTrackDebits, type AccountKind } from "../../shared/accounts";
import type { Repositories } from "../repositories";
import type { AccountPatch, AccountView, NewAccount } from "../repositories/accounts.repository";

/** Saisie d'un compte : l'établissement est donné par son nom (créé au besoin). */
export type AccountInput = Omit<NewAccount, "institutionId"> & { institution: string };
export type AccountInputPatch = Omit<AccountPatch, "institutionId"> & { institution?: string };

export async function createAccount(repos: Repositories, input: AccountInput, today: string): Promise<AccountView | null> {
  const { institution, ...rest } = input;
  const { id: institutionId } = await repos.institutions.findOrCreate(institution);
  const trackDebits = !!rest.trackDebits && canTrackDebits(rest.kind);
  return repos.accounts.create({ ...rest, trackDebits, institutionId }, today);
}

/**
 * Changer le nom d'établissement d'un compte le déplace vers cet établissement (créé au besoin).
 * Un compte d'un type sans prélèvements (prêt, PER…) ne peut pas être suivi : passer à un tel type
 * arrête le suivi, les prélèvements déjà saisis sont conservés.
 */
export async function updateAccount(repos: Repositories, id: string, patch: AccountInputPatch): Promise<AccountView | null> {
  const { institution, ...rest } = patch;
  if (rest.trackDebits || rest.kind) {
    const current = await repos.accounts.get(id);
    if (!current) return null;
    const kind = rest.kind ?? (current.kind as AccountKind);
    if (!canTrackDebits(kind) && (rest.trackDebits || current.trackDebits)) rest.trackDebits = false;
  }
  const institutionId = institution !== undefined ? (await repos.institutions.findOrCreate(institution)).id : undefined;
  return repos.accounts.update(id, { ...rest, ...(institutionId ? { institutionId } : {}) });
}

/**
 * Supprime tous les prélèvements d'un compte (récurrents et lignes des mois, passées comprises).
 * Réservé à un compte dont le suivi est désactivé, pour éviter une suppression depuis la vue suivie.
 * null si le compte n'est pas à l'utilisateur, "tracked" si son suivi est encore actif.
 */
export async function deleteAllDebits(
  repos: Repositories,
  accountId: string,
): Promise<{ recurring: number; entries: number } | null | "tracked"> {
  const account = await repos.accounts.get(accountId);
  if (!account) return null;
  if (account.trackDebits) return "tracked";
  const entries = await repos.entries.deleteForAccount(accountId);
  const recurring = await repos.recurring.deleteForAccount(accountId);
  return { recurring, entries };
}
