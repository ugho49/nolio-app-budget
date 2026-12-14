import { Hono } from "hono";
import type { AppEnv } from "../env";
import { yahooQuotes } from "../quotes";

/** Recherche d'un titre (ISIN, ticker ou nom) et cours ponctuel, pour le formulaire d'une ligne. */
export const quoteRoutes = new Hono<AppEnv>()
  .get("/search", async (c) => {
    const q = (c.req.query("q") ?? "").trim();
    if (q.length < 2 || q.length > 60) return c.json([]);
    return c.json(await yahooQuotes.search(q));
  })
  .get("/:symbol", async (c) => {
    const symbol = c.req.param("symbol").toUpperCase();
    if (!/^[A-Z0-9.\-=^]{1,24}$/.test(symbol)) return c.json({ error: "not_found" }, 404);
    const quote = await yahooQuotes.quote(symbol);
    return quote ? c.json(quote) : c.json({ error: "not_found" }, 404);
  });
