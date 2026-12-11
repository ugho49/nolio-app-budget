import { signedBalance, type AccountKind } from "./accounts";

type Snap = { accountId: string; date: string; balanceCents: number };

/**
 * Reconstitue l'évolution du patrimoine net : à chaque date où un solde a été saisi,
 * on additionne le dernier solde connu de chaque compte.
 */
export function netWorthHistory(snapshots: Snap[], kinds: Map<string, AccountKind>) {
  const sorted = snapshots.filter((s) => kinds.has(s.accountId)).sort((a, b) => a.date.localeCompare(b.date));
  const last = new Map<string, number>();
  const out: { date: string; totalCents: number }[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i];
    last.set(s.accountId, signedBalance(kinds.get(s.accountId)!, s.balanceCents));
    if (sorted[i + 1]?.date === s.date) continue;
    let total = 0;
    for (const v of last.values()) total += v;
    out.push({ date: s.date, totalCents: total });
  }
  return out;
}
