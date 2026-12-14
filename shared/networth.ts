import { signedBalance, type AccountKind } from "./accounts";

type Snap = { accountId: string; date: string; balanceCents: number };
/** Compte vu par l'historique ; archivedOn = jour de l'archivage (YYYY-MM-DD) dans le fuseau de l'utilisateur. */
type HistoryAccount = { id: string; kind: AccountKind; archivedOn: string | null };

/**
 * Reconstitue l'évolution du patrimoine net : à chaque date où un solde a été saisi,
 * on additionne le dernier solde connu de chaque compte.
 *
 * - Un compte n'entre dans la courbe qu'à sa première saisie : un solde inconnu ne compte jamais pour 0.
 * - Un compte archivé compte jusqu'à son archivage puis sort de la courbe : archiver ne réécrit pas le passé.
 */
export function netWorthHistory(snapshots: Snap[], accounts: HistoryAccount[]) {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  type Event = { date: string; accountId: string; cents: number | null };
  const events: Event[] = [];
  for (const s of snapshots) {
    const a = byId.get(s.accountId);
    if (!a || (a.archivedOn !== null && s.date >= a.archivedOn)) continue;
    events.push({ date: s.date, accountId: s.accountId, cents: signedBalance(a.kind, s.balanceCents) });
  }
  for (const a of accounts) if (a.archivedOn !== null) events.push({ date: a.archivedOn, accountId: a.id, cents: null });
  events.sort((x, y) => x.date.localeCompare(y.date));

  const last = new Map<string, number>();
  const out: { date: string; totalCents: number }[] = [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.cents === null) last.delete(e.accountId);
    else last.set(e.accountId, e.cents);
    if (events[i + 1]?.date === e.date) continue;
    // Un archivage sans aucune saisie avant lui ne crée pas de point.
    if (out.length === 0 && last.size === 0) continue;
    let total = 0;
    for (const v of last.values()) total += v;
    out.push({ date: e.date, totalCents: total });
  }
  return out;
}
