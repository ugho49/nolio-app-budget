import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { createDb } from "./db/client";
import type { AppEnv, Env } from "./env";
import { authRoutes, requireUser } from "./auth";
import { accountRoutes, positionRoutes, recurringRoutes } from "./routes/accounts";
import { entryRoutes, monthRoutes } from "./routes/months";
import { iconRoutes } from "./routes/icons";
import { institutionRoutes } from "./routes/institutions";
import { networthRoutes } from "./routes/networth";
import { quoteRoutes } from "./routes/quotes";
import { pushRoutes } from "./routes/push";
import { createRepositories, usersRepository } from "./repositories";
import { refreshQuotes } from "./services/portfolio.service";
import { closingMessages, notifyUser } from "./services/push.service";
import { webPushFromEnv } from "./webpush";
import { yahooQuotes } from "./quotes";
import { todayIn } from "./util";

const api = new Hono<AppEnv>()
  .use(async (c, next) => {
    const { db, client } = createDb(c.env.HYPERDRIVE.connectionString);
    c.set("db", db);
    try {
      await next();
    } finally {
      c.executionCtx.waitUntil(client.end());
    }
  })
  .route("/auth", authRoutes)
  .use(requireUser)
  .get("/me", (c) => {
    const { id, email, name, avatarUrl } = c.var.user;
    return c.json({ id, email, name, avatarUrl });
  })
  .route("/accounts", accountRoutes)
  .route("/institutions", institutionRoutes)
  .route("/recurring", recurringRoutes)
  .route("/positions", positionRoutes)
  .route("/quotes", quoteRoutes)
  .route("/months", monthRoutes)
  .route("/entries", entryRoutes)
  .route("/networth", networthRoutes)
  .route("/icons", iconRoutes)
  .route("/push", pushRoutes);

const app = new Hono<AppEnv>()
  .use(secureHeaders())
  .route("/api", api)
  .onError((err, c) => {
    if (err instanceof HTTPException) return err.getResponse();
    console.error(err);
    return c.json({ error: "internal_error" }, 500);
  });

/**
 * Cron Trigger (voir wrangler.jsonc), chaque jour ouvré après la clôture d'Euronext : valorise les
 * PEA / comptes-titres de chaque utilisateur au cours de clôture. Le solde et l'historique du
 * patrimoine ont ainsi un point par jour de bourse, même sans ouvrir l'appli. Les appareils
 * abonnés reçoivent ensuite une notification par compte avec le nouveau solde.
 */
async function scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
  const { db, client } = createDb(env.HYPERDRIVE.connectionString);
  const push = webPushFromEnv(env);
  try {
    for (const user of await usersRepository(db).listForJobs()) {
      try {
        const repos = createRepositories(db, user.id);
        const today = todayIn(user.timeZone);
        // maxAgeMs 0 : on redemande toujours le cours, même consulté peu avant la clôture.
        const { updated, failed, portfolios } = await refreshQuotes(repos, yahooQuotes, today, { maxAgeMs: 0 });
        if (updated || failed) console.log(`cours de clôture : ${updated} mis à jour, ${failed} en échec (${user.id})`);
        if (push && updated > 0) {
          const sent = await notifyUser(repos, push, closingMessages(portfolios, today, user.timeZone));
          if (sent.sent || sent.failed || sent.gone) console.log(`notifications de clôture : ${JSON.stringify(sent)} (${user.id})`);
        }
      } catch (err) {
        // Un utilisateur en erreur ne doit pas priver les autres de leur valorisation du soir.
        console.error(`cours de clôture en échec (${user.id})`, err);
      }
    }
  } finally {
    ctx.waitUntil(client.end());
  }
}

export default { fetch: app.fetch, scheduled } satisfies ExportedHandler<Env>;
