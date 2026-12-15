import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useInvalidateAll, useNetWorth } from "../lib/queries";
import { hasPortfolio } from "../../shared/portfolio";
import { GROUP_LABELS, GROUP_ORDER, balanceKnown, groupOf, signedBalance, type AccountKind, type AssetGroup } from "../../shared/accounts";
import type { Account } from "../../shared/types";
import { Columns } from "../components/Columns";
import { AccountBalance, Money } from "../components/Money";
import { Sheet } from "../components/Sheet";
import { BalanceForm } from "../components/forms";
import { EmptyState } from "../components/Mascot";
import { BalanceChart } from "../components/BalanceChart";
import { AccountIcon } from "../components/BrandIcon";
import { WealthSkeleton } from "../components/Skeleton";

// Variables CSS (index.css) : les teintes changent en mode sombre.
const GROUP_COLORS: Record<AssetGroup, string> = {
  cash: "var(--chart-cash)",
  savings: "var(--chart-savings)",
  investments: "var(--chart-investments)",
  real_estate: "var(--chart-real-estate)",
  other: "var(--chart-other)",
  debts: "var(--chart-debts)",
};

export function WealthPage() {
  const { data, isPending } = useNetWorth();
  const [editing, setEditing] = useState<Account | null>(null);
  const navigate = useNavigate();
  const invalidate = useInvalidateAll();
  const saveBalance = useMutation({
    mutationFn: ({ id, cents }: { id: string; cents: number }) =>
      api(`/accounts/${id}/balance`, { method: "PUT", json: { balanceCents: cents } }),
    onSuccess: () => {
      setEditing(null);
      invalidate();
    },
  });

  if (isPending) return <WealthSkeleton />;
  if (!data || data.accounts.length === 0) {
    return (
      <div className="pt-2">
        <EmptyState mood="thinking" title="Ton patrimoine est encore vide">
          Ajoute tes comptes (courant, livrets, PEA, assurance vie, prêts…) pour voir l'ensemble au même endroit.
          <div className="mt-4">
            <Link to="/comptes" className="btn-primary">
              Ajouter un compte
            </Link>
          </div>
        </EmptyState>
      </div>
    );
  }

  const groups = new Map<AssetGroup, Account[]>();
  for (const a of data.accounts) {
    const g = groupOf(a.kind as AccountKind);
    groups.set(g, [...(groups.get(g) ?? []), a]);
  }
  const groupTotal = (g: AssetGroup) =>
    (groups.get(g) ?? []).reduce((s, a) => s + signedBalance(a.kind as AccountKind, a.balanceCents), 0);
  // Comptes dont le solde n'a jamais été saisi : ils comptent pour 0 dans les totaux, on le dit.
  const unknown = data.accounts.filter((a) => !balanceKnown(a));
  const unknownIn = (g: AssetGroup) => (groups.get(g) ?? []).filter((a) => !balanceKnown(a)).length;
  const assetGroups = GROUP_ORDER.filter((g) => g !== "debts" && groupTotal(g) > 0);
  const prev = data.history.length >= 2 ? data.history[data.history.length - 2].totalCents : null;
  const delta = prev !== null ? data.totalCents - prev : null;

  return (
    <div className="space-y-4 pt-2">
      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <section className="card p-5">
          <div className="text-sm text-ink-muted">Patrimoine net</div>
          <Money cents={data.totalCents} round className="block text-4xl font-semibold tracking-tight" />
          {unknown.length > 0 && (
            <div className="mt-1 text-xs text-ink-muted">
              hors {unknown.length === 1 ? `${unknown[0].name} (solde inconnu)` : `${unknown.length} comptes au solde inconnu`}
            </div>
          )}
          {delta !== null && delta !== 0 && (
            <div className={`mt-1 text-sm font-medium ${delta > 0 ? "text-gain" : "text-danger"}`}>
              {delta > 0 ? "+" : ""}
              <Money cents={delta} round /> depuis la dernière mise à jour
            </div>
          )}
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-2xl bg-mint-50 p-3">
              <div className="text-ink-muted">Actifs</div>
              <Money cents={data.assetsCents} round className="text-lg font-semibold" />
            </div>
            <div className="rounded-2xl bg-danger-50 p-3">
              <div className="text-ink-muted">Dettes</div>
              <Money cents={data.debtsCents} round className="text-lg font-semibold" />
            </div>
          </div>
          <div className="mt-5">
            <BalanceChart
              title="Évolution du patrimoine net"
              points={data.history.map((p) => ({ date: p.date, cents: p.totalCents }))}
              emptyText="La courbe démarrera dès que tu auras saisi un premier solde."
            />
          </div>
        </section>

        {data.assetsCents > 0 && (
          <section className="card p-5">
            <h3 className="mb-3 font-semibold">Répartition des actifs</h3>
            <div className="flex h-3 overflow-hidden rounded-full">
              {assetGroups.map((g) => (
                <div
                  key={g}
                  style={{ width: `${(groupTotal(g) / data.assetsCents) * 100}%`, background: GROUP_COLORS[g] }}
                />
              ))}
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-2 text-sm">
              {assetGroups.map((g) => (
                <li key={g} className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: GROUP_COLORS[g] }} />
                  <span className="text-ink-muted">{GROUP_LABELS[g]}</span>
                  <span className="ml-auto font-medium tabular">
                    {Math.round((groupTotal(g) / data.assetsCents) * 100)} %
                  </span>
                </li>
              ))}
            </ul>
            {unknown.length > 0 && (
              <p className="mt-3 text-xs text-ink-muted">
                Calculée sans les soldes inconnus (
                {GROUP_ORDER.filter((g) => g !== "debts" && unknownIn(g) > 0)
                  .map((g) => GROUP_LABELS[g].toLowerCase())
                  .join(", ")}
                ).
              </p>
            )}
          </section>
        )}
      </div>

      <Columns>
        {GROUP_ORDER.filter((g) => groups.has(g)).map((g) => (
          <section key={g} className="card overflow-hidden">
            <div className="flex items-center justify-between px-5 pt-4 pb-2">
              <h3 className="flex items-center gap-2 font-semibold">
                <span className="size-2.5 rounded-full" style={{ background: GROUP_COLORS[g] }} />
                {GROUP_LABELS[g]}
              </h3>
              {/* Tous les soldes du groupe inconnus : pas de « 0 € ». Une partie inconnue : total partiel. */}
              {unknownIn(g) === groups.get(g)!.length ? (
                <span className="font-semibold text-ink-muted">Inconnu</span>
              ) : (
                <span className="text-right">
                  <Money cents={groupTotal(g)} round className="block font-semibold" />
                  {unknownIn(g) > 0 && (
                    <span className="block text-xs text-ink-muted">
                      hors {unknownIn(g)} solde{unknownIn(g) > 1 ? "s" : ""} inconnu{unknownIn(g) > 1 ? "s" : ""}
                    </span>
                  )}
                </span>
              )}
            </div>
            <ul className="divide-y divide-line/70">
              {groups.get(g)!.map((a) => (
                <li key={a.id}>
                  <button className="flex w-full items-center gap-3 px-5 py-3 text-left" onClick={() => (hasPortfolio(a.kind as AccountKind) ? navigate(`/comptes/${a.id}`) : setEditing(a))}
                  >
                    <AccountIcon institution={a.institution} kind={a.kind} iconId={a.institutionIconId} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{a.name}</span>
                      <span className="text-xs text-ink-muted">
                        {a.institution}
                        {a.balanceUpdatedAt &&
                          ` · màj ${new Date(a.balanceUpdatedAt).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}`}
                      </span>
                    </span>
                    <AccountBalance account={a} className="font-medium" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </Columns>
      <p className="px-2 text-center text-xs text-ink-muted">Touche un compte pour mettre à jour son solde (ou voir les lignes d'un PEA).</p>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing ? `${editing.institution} · ${editing.name}` : ""}>
        {editing && (
          <BalanceForm
            account={editing}
            pending={saveBalance.isPending}
            onSubmit={(cents) => saveBalance.mutate({ id: editing.id, cents })}
          />
        )}
      </Sheet>
    </div>
  );
}
