import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { createDb, type Db } from "../db/client";
import type { Env } from "../env";
import { createRepositories, usersRepository } from "../repositories";
import { refreshQuotes } from "../services/portfolio.service";
import { closingMessages, notifyUser } from "../services/push.service";
import { yahooQuotes } from "../quotes";
import { todayIn } from "../util";
import { webPushFromEnv, type PushMessage } from "../webpush";

/** Nouvelles tentatives quand Yahoo ne répond pour aucun cours (panne ponctuelle). */
const QUOTE_RETRIES = 3;

/**
 * Clôture de bourse, chaque jour ouvré à 17 h UTC (`schedules` dans wrangler.jsonc) : valorise les
 * PEA / comptes-titres de chaque utilisateur au cours de clôture, puis notifie ses appareils.
 *
 * Chaque `step.do` est une étape durable : son résultat est enregistré par Cloudflare, une étape
 * qui lève une erreur est rejouée seule (les précédentes ne le sont pas), et le tableau de bord
 * montre chaque exécution étape par étape. Une étape peut tourner dans une autre invocation que
 * la précédente : chacune ouvre donc sa propre connexion et ne renvoie que des données sérialisables.
 */
export class ClotureBourse extends WorkflowEntrypoint<Env> {
  async run(_event: WorkflowEvent<unknown>, step: WorkflowStep) {
    const users = await step.do("lister les utilisateurs", () => this.withDb((db) => usersRepository(db).listForJobs()));

    for (const user of users) {
      try {
        const today = todayIn(user.timeZone);
        const messages = await step.do(
          `cours de clôture ${user.id}`,
          { retries: { limit: QUOTE_RETRIES, delay: "10 minutes", backoff: "linear" }, timeout: "2 minutes" },
          async (ctx): Promise<PushMessage[]> =>
            this.withDb(async (db) => {
              const repos = createRepositories(db, user.id);
              // maxAgeMs 0 : on redemande toujours le cours, même consulté peu avant la clôture.
              const { updated, failed, portfolios } = await refreshQuotes(repos, yahooQuotes, today, { maxAgeMs: 0 });
              console.log(`cours de clôture : ${updated} mis à jour, ${failed} en échec (essai ${ctx.attempt})`);
              // Aucun cours obtenu : Yahoo est sans doute en panne, on réessaie plus tard. Au dernier
              // essai on garde le dernier cours connu plutôt que d'abandonner.
              if (updated === 0 && failed > 0 && ctx.attempt <= QUOTE_RETRIES) {
                throw new Error(`aucun cours obtenu (${failed} en échec)`);
              }
              return updated > 0 ? closingMessages(portfolios, today, user.timeZone) : [];
            }),
        );

        const push = webPushFromEnv(this.env);
        if (!push || messages.length === 0) continue;
        await step.do(`notifications ${user.id}`, () =>
          this.withDb((db) => notifyUser(createRepositories(db, user.id), push, messages)),
        );
      } catch (err) {
        // Un utilisateur en erreur (après ses nouvelles tentatives) ne prive pas les autres de leur clôture.
        console.error(`clôture en échec (${user.id})`, err);
      }
    }
  }

  /** Connexion à la base le temps d'une étape. */
  private async withDb<T>(fn: (db: Db) => Promise<T>): Promise<T> {
    const { db, client } = createDb(this.env.HYPERDRIVE.connectionString);
    try {
      return await fn(db);
    } finally {
      this.ctx.waitUntil(client.end());
    }
  }
}
