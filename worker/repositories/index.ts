import type { Db } from "../db/client";
import { accountsRepository } from "./accounts.repository";
import { iconsRepository } from "./icons.repository";
import { institutionsRepository } from "./institutions.repository";
import { loansRepository } from "./loans.repository";
import { monthEntriesRepository } from "./month-entries.repository";
import { recurringDebitsRepository } from "./recurring-debits.repository";

export { usersRepository, type GoogleProfile } from "./users.repository";
export { sessionsRepository } from "./sessions.repository";
export { toAccount } from "./accounts.repository";
export { toInstitution } from "./institutions.repository";
export { toRecurring } from "./recurring-debits.repository";
export { toEntry } from "./month-entries.repository";
export { toLoanTerms } from "./loans.repository";

/**
 * Accès aux données d'un utilisateur : chaque repository est construit avec son userId
 * et filtre toutes ses requêtes dessus.
 */
export function createRepositories(db: Db, userId: string) {
  return {
    accounts: accountsRepository(db, userId),
    institutions: institutionsRepository(db, userId),
    recurring: recurringDebitsRepository(db, userId),
    entries: monthEntriesRepository(db, userId),
    icons: iconsRepository(db, userId),
    loans: loansRepository(db, userId),
  };
}

export type Repositories = ReturnType<typeof createRepositories>;
