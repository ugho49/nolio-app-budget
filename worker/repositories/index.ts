import type { Db } from "../db/client";
import { accountsRepository } from "./accounts.repository";
import { iconsRepository } from "./icons.repository";
import { institutionsRepository } from "./institutions.repository";
import { loansRepository } from "./loans.repository";
import { monthEntriesRepository } from "./month-entries.repository";
import { recurringDebitsRepository } from "./recurring-debits.repository";
import { portfoliosRepository } from "./portfolios.repository";
import { positionsRepository } from "./positions.repository";
import { pushSubscriptionsRepository } from "./push-subscriptions.repository";

export { usersRepository, type GoogleProfile } from "./users.repository";
export { sessionsRepository } from "./sessions.repository";
export { toAccount } from "./accounts.repository";
export { toInstitution } from "./institutions.repository";
export { toRecurring } from "./recurring-debits.repository";
export { toEntry } from "./month-entries.repository";
export { toLoanTerms } from "./loans.repository";
export { toPortfolioSettings } from "./portfolios.repository";
export { toPosition } from "./positions.repository";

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
    portfolios: portfoliosRepository(db, userId),
    positions: positionsRepository(db, userId),
    pushSubscriptions: pushSubscriptionsRepository(db, userId),
  };
}

export type Repositories = ReturnType<typeof createRepositories>;
