import type { Repositories } from "../repositories";
import type { AccountPatch, AccountView, NewAccount } from "../repositories/accounts.repository";

/** Saisie d'un compte : l'établissement est donné par son nom (créé au besoin). */
export type AccountInput = Omit<NewAccount, "institutionId"> & { institution: string };
export type AccountInputPatch = Omit<AccountPatch, "institutionId"> & { institution?: string };

export async function createAccount(repos: Repositories, input: AccountInput, today: string): Promise<AccountView | null> {
  const { institution, ...rest } = input;
  const { id: institutionId } = await repos.institutions.findOrCreate(institution);
  return repos.accounts.create({ ...rest, institutionId }, today);
}

/** Changer le nom d'établissement d'un compte le déplace vers cet établissement (créé au besoin). */
export async function updateAccount(repos: Repositories, id: string, patch: AccountInputPatch): Promise<AccountView | null> {
  const { institution, ...rest } = patch;
  const institutionId = institution !== undefined ? (await repos.institutions.findOrCreate(institution)).id : undefined;
  return repos.accounts.update(id, { ...rest, ...(institutionId ? { institutionId } : {}) });
}
