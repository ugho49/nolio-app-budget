import type { InstrumentMatch, Quote } from "../shared/portfolio";
import { MICROS } from "../shared/portfolio";

/**
 * Cours via les endpoints publics de Yahoo Finance (gratuits, sans clé) : chart pour le cours,
 * search pour retrouver un ticker à partir d'un ISIN ou d'un nom. Non officiels : en cas d'échec,
 * le dernier cours connu reste affiché et l'utilisateur peut passer la ligne en cours manuel.
 * Les réponses sont gardées dans le Cache API du Worker (gratuit, sans binding).
 */
export type QuoteSource = {
  quote(symbol: string): Promise<Quote | null>;
  search(query: string): Promise<InstrumentMatch[]>;
};

const UA = "Mozilla/5.0 (compatible; Nolio/1.0)";
const QUOTE_TTL_S = 10 * 60;
const SEARCH_TTL_S = 24 * 3600;

type EdgeCache = { match(req: Request): Promise<Response | undefined>; put(req: Request, res: Response): Promise<void> };

/** Lecture JSON avec cache edge (Cache API) quand il est disponible. */
async function cachedJson(url: string, ttlSeconds: number): Promise<unknown | null> {
  // Cache API du runtime Workers ; absent sous Node (tests), on lit alors sans cache.
  const cache = (globalThis as { caches?: { default?: EdgeCache } }).caches?.default;
  const key = new Request(url);
  const hit = await cache?.match(key);
  if (hit) return hit.json();
  let res: Response;
  try {
    res = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(5000) });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const body = await res.text();
  await cache?.put(
    key,
    new Response(body, { headers: { "content-type": "application/json", "cache-control": `public, max-age=${ttlSeconds}` } }),
  );
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

type ChartMeta = {
  symbol?: string;
  currency?: string;
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  regularMarketTime?: number;
  longName?: string;
  shortName?: string;
};

async function chartMeta(symbol: string): Promise<ChartMeta | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`;
  const body = (await cachedJson(url, QUOTE_TTL_S)) as { chart?: { result?: { meta?: ChartMeta }[] | null } } | null;
  const meta = body?.chart?.result?.[0]?.meta;
  return meta && typeof meta.regularMarketPrice === "number" ? meta : null;
}

/** Taux pour convertir la devise de cotation en euros (GBp = pence). */
async function toEurRate(currency: string): Promise<number | null> {
  if (currency === "EUR") return 1;
  const pence = currency === "GBp" || currency === "GBX";
  const base = pence ? "GBP" : currency.toUpperCase();
  const fx = await chartMeta(`${base}EUR=X`);
  if (!fx?.regularMarketPrice) return null;
  return fx.regularMarketPrice / (pence ? 100 : 1);
}

const EXCHANGE_RANK: Record<string, number> = { PAR: 0, AMS: 1, BRU: 2, LIS: 3, MIL: 4, GER: 5, FRA: 6 };

export const yahooQuotes: QuoteSource = {
  async quote(symbol) {
    const meta = await chartMeta(symbol);
    if (!meta) return null;
    const currency = meta.currency ?? "EUR";
    const rate = await toEurRate(currency);
    if (rate == null) return null;
    const toMicros = (v: number) => Math.round(v * rate * MICROS);
    return {
      symbol,
      priceMicros: toMicros(meta.regularMarketPrice!),
      previousCloseMicros: typeof meta.chartPreviousClose === "number" ? toMicros(meta.chartPreviousClose) : null,
      currency,
      at: new Date((meta.regularMarketTime ?? Date.now() / 1000) * 1000).toISOString(),
      name: meta.longName ?? meta.shortName ?? null,
    };
  },
  async search(query) {
    const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=10&newsCount=0&listsCount=0`;
    const body = (await cachedJson(url, SEARCH_TTL_S)) as {
      quotes?: { symbol?: string; longname?: string; shortname?: string; exchange?: string; exchDisp?: string; quoteType?: string }[];
    } | null;
    return (body?.quotes ?? [])
      .filter((q) => q.symbol && ["EQUITY", "ETF", "MUTUALFUND"].includes(q.quoteType ?? ""))
      .sort((a, b) => (EXCHANGE_RANK[a.exchange ?? ""] ?? 9) - (EXCHANGE_RANK[b.exchange ?? ""] ?? 9))
      .slice(0, 8)
      .map((q) => ({
        symbol: q.symbol!,
        name: q.longname ?? q.shortname ?? q.symbol!,
        exchange: q.exchDisp ?? q.exchange ?? "",
        type: q.quoteType === "EQUITY" ? "Action" : q.quoteType === "ETF" ? "ETF" : "Fonds",
      }));
  },
};
