import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { parseBody } from "../util";
import { webPushFromEnv } from "../webpush";
import { notifyUser } from "../services/push.service";

const b64url = z.string().regex(/^[A-Za-z0-9_-]+=*$/).max(200);
const endpoint = z.url({ protocol: /^https$/ }).max(1000);

const subscriptionBody = z.object({ endpoint, keys: z.object({ p256dh: b64url, auth: b64url }) });

/** Notifications push : abonnement de l'appareil (réglage du Profil) et notification d'essai. */
export const pushRoutes = new Hono<AppEnv>()
  .get("/key", (c) => {
    const publicKey = c.env.VAPID_PUBLIC_KEY;
    return publicKey ? c.json({ publicKey }) : c.json({ error: "push_not_configured" }, 503);
  })
  .put("/subscription", async (c) => {
    const { endpoint, keys } = await parseBody(c, subscriptionBody);
    await c.var.repos.pushSubscriptions.save({ endpoint, ...keys });
    return c.body(null, 204);
  })
  .delete("/subscription", async (c) => {
    const { endpoint: url } = await parseBody(c, z.object({ endpoint }));
    await c.var.repos.pushSubscriptions.remove(url);
    return c.body(null, 204);
  })
  .post("/test", async (c) => {
    const sender = webPushFromEnv(c.env);
    if (!sender) return c.json({ error: "push_not_configured" }, 503);
    const result = await notifyUser(c.var.repos, sender, [
      {
        title: "Notifications activées",
        body: "Tu recevras le solde de tes PEA chaque soir de bourse, après la clôture.",
        url: "/profil",
        tag: "essai",
      },
    ]);
    return c.json(result);
  });
