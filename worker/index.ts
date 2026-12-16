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

/** Tâche planifiée de clôture de bourse (voir worker/workflows et wrangler.jsonc). */
export { ClotureBourse } from "./workflows/cloture-bourse";

export default { fetch: app.fetch } satisfies ExportedHandler<Env>;
