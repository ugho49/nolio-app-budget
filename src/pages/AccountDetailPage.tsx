import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ClipboardPaste, EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { createDebit, entryToForm, scheduleText, updateEntry } from "../lib/debits";
import { qk, useAccounts, useBalanceHistory, useInvalidateAll, useLoan, usePortfolio, useRecurring, useUpcoming } from "../lib/queries";
import { ACCOUNT_KIND_LABELS, canTrackDebits, type AccountKind } from "../../shared/accounts";
import { parseKeepNote } from "../../shared/keep-import";
import { formatCents } from "../../shared/money";
import { currentMonth, effectiveDay, INTERVAL_LABELS, monthLabel, monthShortLabel, nextOccurrence } from "../../shared/month";
import { loanStepCount, loanSummary, type LoanTerms } from "../../shared/loans";
import type { MonthEntry, RecurringDebit } from "../../shared/types";
import {
  hasPortfolio,
  portfolioDrivesBalance,
  portfolioSummary,
  type Portfolio,
  type PortfolioSettings,
  type PositionInput,
  type PositionLine,
} from "../../shared/portfolio";
import { lineColor, PortfolioCard, PortfolioSettingsForm, PositionDetail, PositionForm } from "../components/Portfolio";
import { AccountIcon } from "../components/BrandIcon";
import { BalanceChart } from "../components/BalanceChart";
import { CategoryIcon } from "../components/CategoryIcon";
import { Money } from "../components/Money";
import { Sheet } from "../components/Sheet";
import { AccountForm, BalanceForm, DebitForm, LoanForm, type AccountFormValue, type DebitFormValue } from "../components/forms";
import { AccountDetailSkeleton, ChartCardSkeleton, ListCardSkeleton, TextCardSkeleton } from "../components/Skeleton";

export function AccountDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const accounts = useAccounts();
  const recurring = useRecurring(id);
  const upcoming = useUpcoming(id);
  const history = useBalanceHistory(id);
  const invalidate = useInvalidateAll();
  const [sheet, setSheet] = useState<
    | "edit"
    | "balance"
    | "loan"
    | "portfolio"
    | "add-position"
    | "add-recurring"
    | "add-one-off"
    | "import"
    | "delete-debits"
    | null
  >(null);
  const [openLine, setOpenLine] = useState<{ line: PositionLine; color: string; editing: boolean } | null>(null);
  const qc = useQueryClient();
  const [editingDebit, setEditingDebit] = useState<RecurringDebit | null>(null);
  const [editingEntry, setEditingEntry] = useState<MonthEntry | null>(null);
  const close = () => {
    setOpenLine(null);
    setSheet(null);
    setEditingDebit(null);
    setEditingEntry(null);
  };
  const done = () => {
    close();
    invalidate();
  };

  const updateAccount = useMutation({
    mutationFn: (v: Partial<AccountFormValue>) => api(`/accounts/${id}`, { method: "PATCH", json: v }),
    onSuccess: done,
  });
  const archive = useMutation({
    mutationFn: () => api(`/accounts/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidate();
      navigate("/comptes");
    },
  });
  const deleteAllDebits = useMutation({
    mutationFn: () => api(`/accounts/${id}/debits`, { method: "DELETE" }),
    onSuccess: done,
  });
  const saveBalance = useMutation({
    mutationFn: (cents: number) => api(`/accounts/${id}/balance`, { method: "PUT", json: { balanceCents: cents } }),
    onSuccess: done,
  });
  const saveLoan = useMutation({
    mutationFn: (terms: LoanTerms) => api(`/accounts/${id}/loan`, { method: "PUT", json: terms }),
    onSuccess: done,
  });
  const deleteLoan = useMutation({
    mutationFn: () => api(`/accounts/${id}/loan`, { method: "DELETE" }),
    onSuccess: done,
  });
  const addDebit = useMutation({
    mutationFn: ({ mode, v }: { mode: "recurring" | "one_off"; v: DebitFormValue }) => createDebit(id, mode, v),
    onSuccess: done,
  });
  const updateDebit = useMutation({
    mutationFn: ({ debit, v }: { debit: RecurringDebit; v: Partial<DebitFormValue> & { active?: boolean } }) => {
      const { intervalMonths, startMonth, month: _m, ...json } = v;
      // On n'envoie la fréquence que si elle change : sinon le serveur régénèrerait les lignes déjà ajustées du mois.
      const schedule = {
        ...(intervalMonths !== undefined && intervalMonths !== debit.intervalMonths ? { intervalMonths } : {}),
        ...(startMonth !== undefined && startMonth !== debit.startMonth ? { startMonth } : {}),
      };
      return api(`/recurring/${debit.id}`, { method: "PATCH", json: { ...json, ...schedule } });
    },
    onSuccess: done,
  });
  const updateOneOff = useMutation({
    mutationFn: ({ entry, v }: { entry: MonthEntry; v: DebitFormValue }) => updateEntry(entry, v),
    onSuccess: done,
  });
  const deleteOneOff = useMutation({
    mutationFn: (eid: string) => api(`/entries/${eid}`, { method: "DELETE" }),
    onSuccess: done,
  });
  const deleteDebit = useMutation({
    mutationFn: (rid: string) => api(`/recurring/${rid}`, { method: "DELETE" }),
    onSuccess: done,
  });

  const savePortfolio = useMutation({
    mutationFn: (v: PortfolioSettings) => api(`/accounts/${id}/portfolio`, { method: "PUT", json: v }),
    onSuccess: done,
  });
  const addPosition = useMutation({
    mutationFn: (v: PositionInput) => api(`/accounts/${id}/positions`, { method: "POST", json: v }),
    onSuccess: done,
  });
  const updatePosition = useMutation({
    mutationFn: ({ positionId, v }: { positionId: string; v: PositionInput }) =>
      api(`/positions/${positionId}`, { method: "PUT", json: v }),
    onSuccess: done,
  });
  const deletePosition = useMutation({
    mutationFn: (positionId: string) => api(`/positions/${positionId}`, { method: "DELETE" }),
    onSuccess: done,
  });
  const refreshQuotes = useMutation({
    mutationFn: () => api<Portfolio>(`/accounts/${id}/portfolio?refresh=1`),
    onSuccess: (p) => {
      qc.setQueryData(qk.portfolio(id), p);
      invalidate();
    },
  });

  const account = accounts.data?.find((a) => a.id === id);
  const loan = useLoan(id, account?.kind === "loan");
  const isPortfolio = !!account && hasPortfolio(account.kind as AccountKind);
  const portfolio = usePortfolio(id, isPortfolio);
  const portfolioActive = !!portfolio.data && portfolioDrivesBalance(portfolio.data);
  const summary = portfolio.data ? portfolioSummary(portfolio.data) : null;
  if (accounts.isPending) {
    return (
      <div className="space-y-4 pt-2">
        <Link to="/comptes" className="inline-flex items-center gap-1 text-sm text-ink-muted">
          <ChevronLeft className="size-4" /> Comptes
        </Link>
        <AccountDetailSkeleton />
      </div>
    );
  }
  if (!account) return <p className="p-4">Compte introuvable.</p>;

  const debits = recurring.data ?? [];
  const oneOffs = upcoming.data ?? [];
  const thisMonth = currentMonth();
  // Équivalent mensuel : un prélèvement trimestriel compte pour un tiers.
  const monthlyTotal = debits.filter((d) => d.active).reduce((s, d) => s + (d.amountCents ?? 0) / d.intervalMonths, 0);
  const hasNonMonthly = debits.some((d) => d.active && d.intervalMonths > 1);
  const canTrack = canTrackDebits(account.kind as AccountKind);
  const keptCount = debits.length + oneOffs.length;

  return (
    <div className="space-y-4 pt-2">
      <Link to="/comptes" className="inline-flex items-center gap-1 text-sm text-ink-muted">
        <ChevronLeft className="size-4" /> Comptes
      </Link>
      <section className="card p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <AccountIcon institution={account.institution} kind={account.kind} iconId={account.institutionIconId} />
            <div className="min-w-0">
              <div className="truncate text-xs font-medium tracking-wide text-ink-muted uppercase">{account.institution}</div>
              <h1 className="truncate text-xl font-semibold">{account.name}</h1>
              <div className="text-sm text-ink-muted">{ACCOUNT_KIND_LABELS[account.kind as AccountKind]}</div>
            </div>
          </div>
          <button className="btn-ghost p-2" onClick={() => setSheet("edit")} aria-label="Modifier le compte">
            <Pencil className="size-4" />
          </button>
        </div>
        <button
          className="mt-4 w-full rounded-2xl bg-mint-50 p-4 text-left"
          onClick={() => setSheet(loan.data ? "loan" : portfolioActive ? "portfolio" : "balance")}
        >
          <div className="text-sm text-ink-muted">
            {account.kind === "loan" ? "Capital restant dû" : portfolioActive ? "Valeur du compte" : "Solde"}
          </div>
          {portfolioActive && summary ? (
            <Money cents={summary.totalCents} className="text-2xl font-semibold" />
          ) : account.balanceUpdatedAt || loan.data ? (
            <Money cents={account.balanceCents} className="text-2xl font-semibold" />
          ) : (
            <div className="text-2xl font-semibold text-ink-muted">Inconnu</div>
          )}
          <div className="text-xs text-ink-muted">
            {loan.data
              ? "Calculé chaque mois à partir du tableau d'amortissement"
              : portfolioActive
              ? "Lignes au dernier cours + liquidités · toucher pour les liquidités"
              : account.balanceUpdatedAt
              ? `Mis à jour le ${new Date(account.balanceUpdatedAt).toLocaleDateString("fr-FR")} · toucher pour modifier`
              : "Toucher pour saisir le solde"}
          </div>
        </button>
      </section>

      {history.isPending && <ChartCardSkeleton />}
      {history.data && (
        <section className="card p-5">
          <BalanceChart
            title={account.kind === "loan" ? "Évolution du capital restant dû" : "Évolution du solde"}
            points={history.data.map((p) => ({ date: p.date, cents: p.balanceCents }))}
            emptyText="Solde inconnu pour l'instant : la courbe démarrera à ta première saisie."
          />
        </section>
      )}

      {account.kind === "loan" && loan.isPending && <TextCardSkeleton />}
      {account.kind === "loan" && !loan.isPending && (
        <LoanCard terms={loan.data ?? null} onEdit={() => setSheet("loan")} />
      )}

      {isPortfolio && portfolio.isPending && <ListCardSkeleton rows={3} icon={false} />}
      {isPortfolio && portfolio.data && summary && (
        <PortfolioCard
          portfolio={portfolio.data}
          summary={summary}
          isPea={account.kind === "pea"}
          refreshing={refreshQuotes.isPending}
          onRefresh={() => refreshQuotes.mutate()}
          onAdd={() => setSheet("add-position")}
          onOpen={(line) => setOpenLine({ line, color: lineColor(summary.lines.indexOf(line)), editing: false })}
          onSettings={() => setSheet("portfolio")}
        />
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {recurring.isPending || upcoming.isPending ? (
          account.trackDebits ? (
            <ListCardSkeleton rows={4} icon={false} dense />
          ) : (
            <TextCardSkeleton />
          )
        ) : account.trackDebits ? (
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between px-5 pt-4 pb-2">
              <div>
                <h2 className="font-semibold">Récurrents</h2>
                <p className="text-sm text-ink-muted">
                  {hasNonMonthly ? "≈ " : ""}
                  {formatCents(Math.round(monthlyTotal))} / mois · {debits.filter((d) => d.active).length} lignes
                </p>
              </div>
              <div className="flex gap-1">
                <button className="btn-ghost p-2" onClick={() => setSheet("import")} aria-label="Importer depuis Keep">
                  <ClipboardPaste className="size-5" />
                </button>
                <button className="btn-soft gap-1 px-3 py-2 text-sm" onClick={() => setSheet("add-recurring")}>
                  <Plus className="size-4" /> Récurrent
                </button>
              </div>
            </div>
            {debits.length === 0 ? (
              <div className="px-5 pb-5 text-sm text-ink-muted">
                Aucun prélèvement. Ajoute-les un par un ou{" "}
                <button className="font-medium text-forest underline" onClick={() => setSheet("import")}>
                  colle ta note Google Keep
                </button>
                .
              </div>
            ) : (
              <ul className="divide-y divide-line/70">
                {debits.map((d) => (
                  <li key={d.id} className={`flex items-center gap-3 px-4 py-2.5 ${d.active ? "" : "opacity-50"}`}>
                    <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setEditingDebit(d)}>
                      <span className="w-7 text-center text-sm font-semibold text-ink-muted tabular">
                        {d.lastDay ? "fin" : (d.dayOfMonth ?? "–")}
                      </span>
                      <CategoryIcon category={d.category} />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 font-medium break-words">{d.label}</span>
                        {d.note && <span className="block truncate text-sm text-ink-muted">{d.note}</span>}
                        {(d.intervalMonths > 1 || d.startMonth > thisMonth) && (
                          <span className="block truncate text-xs text-ink-muted">
                            {[
                              d.intervalMonths > 1 && INTERVAL_LABELS[d.intervalMonths]?.toLowerCase(),
                              `prochain : ${monthShortLabel(nextOccurrence(d, thisMonth))}`,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        )}
                      </span>
                      <Money cents={d.amountCents} className="font-semibold" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : keptCount > 0 ? (
          <section className="card p-5 text-sm">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <EyeOff className="size-4 text-ink-muted" /> Suivi désactivé
            </h2>
            <p className="mt-1 text-ink-muted">
              {keptLabel(debits.length, oneOffs.length)} conservé{keptCount > 1 ? "s" : ""}, mais masqué
              {keptCount > 1 ? "s" : ""} de la liste du mois.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {canTrack && (
                <button
                  className="btn-soft"
                  disabled={updateAccount.isPending}
                  onClick={() => updateAccount.mutate({ trackDebits: true })}
                >
                  Réactiver le suivi
                </button>
              )}
              <button className="btn gap-1.5 bg-surface text-danger" onClick={() => setSheet("delete-debits")}>
                <Trash2 className="size-4" /> Supprimer les prélèvements
              </button>
            </div>
          </section>
        ) : canTrack ? (
          <section className="card p-5 text-sm">
            <p className="text-ink-muted">Le suivi mensuel des prélèvements n'est pas activé pour ce compte.</p>
            <button className="btn-soft mt-3" onClick={() => updateAccount.mutate({ trackDebits: true })}>
              Activer le suivi
            </button>
          </section>
        ) : null}

        {account.trackDebits && upcoming.isPending && <ListCardSkeleton rows={1} icon={false} dense />}
        {account.trackDebits && !upcoming.isPending && (
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between px-5 pt-4 pb-2">
              <div>
                <h2 className="font-semibold">Uniques à venir</h2>
                <p className="text-sm text-ink-muted">
                  {oneOffs.length > 0
                    ? `${formatCents(oneOffs.reduce((s, e) => s + (e.amountCents ?? 0), 0))} · ${oneOffs.length} ligne${oneOffs.length > 1 ? "s" : ""}`
                    : "Rien de prévu"}
                </p>
              </div>
              <button className="btn-soft gap-1 px-3 py-2 text-sm" onClick={() => setSheet("add-one-off")}>
                <Plus className="size-4" /> Unique
              </button>
            </div>
            {oneOffs.length > 0 && (
              <ul className="divide-y divide-line/70">
                {oneOffs.map((e) => {
                  const dated = !!(e.dayOfMonth || e.lastDay);
                  return (
                    <li key={e.id} className="flex items-center gap-3 px-4 py-2.5">
                      <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setEditingEntry(e)}>
                        <CategoryIcon category={e.category} />
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 font-medium break-words">{e.label}</span>
                          {e.note && <span className="block truncate text-sm text-ink-muted">{e.note}</span>}
                          <span className="text-xs text-ink-muted">
                            {dated ? scheduleText(e.month, effectiveDay(e, e.month), false) : "date inconnue"}
                          </span>
                        </span>
                        <Money cents={e.amountCents} className="font-semibold" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {oneOffs.length === 0 && <div className="pb-3" />}
          </section>
        )}
      </div>

      {account.trackDebits && (
        <button
          className="btn-ghost mx-auto flex gap-1.5 text-sm text-ink-muted"
          disabled={updateAccount.isPending}
          onClick={() => updateAccount.mutate({ trackDebits: false })}
        >
          <EyeOff className="size-4" /> Désactiver le suivi des prélèvements
        </button>
      )}

      <Sheet open={sheet === "delete-debits"} onClose={close} title="Supprimer les prélèvements ?">
        <DeleteDebitsConfirm
          accountName={account.name}
          what={keptLabel(debits.length, oneOffs.length)}
          pending={deleteAllDebits.isPending}
          onCancel={close}
          onConfirm={() => deleteAllDebits.mutate()}
        />
      </Sheet>

      <Sheet open={sheet === "edit"} onClose={close} title="Modifier le compte">
        <AccountForm
          initial={account}
          submitLabel="Enregistrer"
          pending={updateAccount.isPending || archive.isPending}
          onSubmit={({ balanceCents: _b, ...v }) => updateAccount.mutate(v)}
          onDelete={() => confirm("Archiver ce compte ? Il disparaîtra du patrimoine.") && archive.mutate()}
        />
      </Sheet>
      <Sheet open={sheet === "balance"} onClose={close} title="Mettre à jour le solde">
        <BalanceForm account={account} pending={saveBalance.isPending} onSubmit={(c) => saveBalance.mutate(c)} />
      </Sheet>
      <Sheet open={sheet === "loan"} onClose={close} title="Caractéristiques du prêt">
        <LoanForm
          initial={loan.data}
          pending={saveLoan.isPending || deleteLoan.isPending}
          onSubmit={(t) => saveLoan.mutate(t)}
          onDelete={loan.data ? () => deleteLoan.mutate() : undefined}
        />
      </Sheet>
      {portfolio.data && (
        <Sheet open={sheet === "portfolio"} onClose={close} title="Liquidités et versements">
          <PortfolioSettingsForm
            initial={portfolio.data}
            isPea={account.kind === "pea"}
            pending={savePortfolio.isPending}
            onSubmit={(v) => savePortfolio.mutate(v)}
          />
        </Sheet>
      )}
      <Sheet open={sheet === "add-position"} onClose={close} title="Nouvelle ligne">
        <PositionForm pending={addPosition.isPending} onSubmit={(v) => addPosition.mutate(v)} />
      </Sheet>
      <Sheet
        open={!!openLine}
        onClose={close}
        title={openLine ? (openLine.editing ? "Modifier la ligne" : openLine.line.position.name) : ""}
      >
        {openLine &&
          (openLine.editing ? (
            <PositionForm
              key={openLine.line.position.id}
              initial={openLine.line.position}
              pending={updatePosition.isPending || deletePosition.isPending}
              onSubmit={(v) => updatePosition.mutate({ positionId: openLine.line.position.id, v })}
              onDelete={() => deletePosition.mutate(openLine.line.position.id)}
            />
          ) : (
            <PositionDetail
              line={openLine.line}
              color={openLine.color}
              onEdit={() => setOpenLine({ ...openLine, editing: true })}
            />
          ))}
      </Sheet>
      <Sheet open={sheet === "add-recurring"} onClose={close} title="Nouveau prélèvement récurrent">
        <DebitForm
          mode="recurring"
          submitLabel="Ajouter"
          pending={addDebit.isPending}
          onSubmit={(v) => addDebit.mutate({ mode: "recurring", v })}
        />
      </Sheet>
      <Sheet open={sheet === "add-one-off"} onClose={close} title="Nouveau prélèvement unique">
        <DebitForm
          mode="one_off"
          submitLabel="Ajouter"
          pending={addDebit.isPending}
          onSubmit={(v) => addDebit.mutate({ mode: "one_off", v })}
        />
      </Sheet>
      <Sheet open={!!editingDebit} onClose={close} title="Prélèvement récurrent">
        {editingDebit && (
          <>
            <DebitForm
              key={editingDebit.id}
              mode="recurring"
              initial={editingDebit}
              submitLabel="Enregistrer"
              pending={updateDebit.isPending || deleteDebit.isPending}
              onSubmit={(v) => updateDebit.mutate({ debit: editingDebit, v })}
              onDelete={() => deleteDebit.mutate(editingDebit.id)}
            />
            <button
              className="btn-ghost mt-2 w-full"
              onClick={() => updateDebit.mutate({ debit: editingDebit, v: { active: !editingDebit.active } })}
            >
              {editingDebit.active ? "Mettre en pause (ne plus l'ajouter)" : "Réactiver"}
            </button>
          </>
        )}
      </Sheet>
      <Sheet open={!!editingEntry} onClose={close} title="Prélèvement unique">
        {editingEntry && (
          <DebitForm
            key={editingEntry.id}
            mode="one_off"
            initial={entryToForm(editingEntry)}
            submitLabel="Enregistrer"
            pending={updateOneOff.isPending || deleteOneOff.isPending}
            onSubmit={(v) => updateOneOff.mutate({ entry: editingEntry, v })}
            onDelete={() => deleteOneOff.mutate(editingEntry.id)}
          />
        )}
      </Sheet>
      <Sheet open={sheet === "import"} onClose={close} title="Importer depuis Google Keep">
        <KeepImport accountId={id} onDone={done} />
      </Sheet>
    </div>
  );
}

/** « 3 récurrents et 1 unique », pour parler des prélèvements conservés d'un compte non suivi. */
function keptLabel(recurringCount: number, oneOffCount: number): string {
  const parts = [
    recurringCount > 0 && `${recurringCount} récurrent${recurringCount > 1 ? "s" : ""}`,
    oneOffCount > 0 && `${oneOffCount} unique${oneOffCount > 1 ? "s" : ""} à venir`,
  ].filter(Boolean);
  return parts.join(" et ");
}

/**
 * Confirmation de la suppression de tous les prélèvements : bouton désactivé tant que la case
 * n'est pas cochée, pour qu'un clic égaré ne suffise pas.
 */
function DeleteDebitsConfirm({
  accountName,
  what,
  pending,
  onCancel,
  onConfirm,
}: {
  accountName: string;
  what: string;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [sure, setSure] = useState(false);
  return (
    <div className="space-y-4">
      <p>
        Les prélèvements de <span className="font-semibold">{accountName}</span> ({what}) seront supprimés, ainsi que
        leurs lignes dans les mois passés.
      </p>
      <p className="rounded-2xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">
        Cette action est définitive : ils ne pourront pas être récupérés.
      </p>
      <label className="flex items-center gap-3 rounded-2xl bg-surface px-4 py-3">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-danger"
          checked={sure}
          onChange={(e) => setSure(e.target.checked)}
        />
        <span>Je veux supprimer définitivement ces prélèvements</span>
      </label>
      <div className="flex gap-3 pt-1">
        <button type="button" className="btn flex-1 bg-surface" onClick={onCancel}>
          Annuler
        </button>
        <button
          type="button"
          className="btn flex-1 bg-danger text-white dark:text-cream disabled:opacity-40"
          disabled={!sure || pending}
          onClick={onConfirm}
        >
          Supprimer
        </button>
      </div>
    </div>
  );
}

/** Résumé d'un prêt renseigné, ou invitation à le renseigner pour ne plus saisir le capital restant dû à la main. */
function LoanCard({ terms, onEdit }: { terms: LoanTerms | null; onEdit: () => void }) {
  if (!terms) {
    return (
      <section className="card p-5">
        <h2 className="font-semibold">Calcul automatique</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Renseigne le capital emprunté, le taux, la durée et la première échéance : Nolio calcule le capital restant dû
          chaque mois, sans synchro bancaire.
        </p>
        <button className="btn-soft mt-3 px-4 py-2 text-sm" onClick={onEdit}>
          <Plus className="size-4" /> Renseigner le prêt
        </button>
      </section>
    );
  }
  const s = loanSummary(terms, currentMonth());
  const repaid = Math.round(((terms.principalCents - s.remainingCents) / terms.principalCents) * 100);
  return (
    <section className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Prêt</h2>
          <p className="text-sm text-ink-muted">
            {formatCents(terms.principalCents, { round: true })} à{" "}
            {(terms.annualRateMilli / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 3 })} % sur{" "}
            {terms.durationMonths % 12 === 0 ? `${terms.durationMonths / 12} ans` : `${terms.durationMonths} mois`}
            {loanStepCount(terms) > 1 && `, ${loanStepCount(terms)} paliers`}
          </p>
        </div>
        <button className="btn-ghost p-2" onClick={onEdit} aria-label="Modifier le prêt">
          <Pencil className="size-4" />
        </button>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-mint-50">
        <div className="h-full rounded-full bg-mint" style={{ width: `${repaid}%` }} />
      </div>
      <p className="mt-1 text-xs text-ink-muted">{repaid} % du capital remboursé</p>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <div>
          <dt className="text-ink-muted">Mensualité</dt>
          <dd className="font-semibold tabular">{formatCents(s.monthlyTotalCents)}</dd>
          {terms.insuranceCents > 0 && s.monthlyTotalCents > 0 && (
            <dd className="text-xs text-ink-muted">dont {formatCents(terms.insuranceCents)} d'assurance</dd>
          )}
          {s.nextChange && (
            <dd className="text-xs text-ink-muted">
              puis {formatCents(s.nextChange.paymentCents + terms.insuranceCents)} dès{" "}
              {monthLabel(s.nextChange.month).toLowerCase()}
            </dd>
          )}
        </div>
        <div>
          <dt className="text-ink-muted">Échéances restantes</dt>
          <dd className="font-semibold tabular">
            {s.remainingCount} / {terms.durationMonths}
          </dd>
          <dd className="text-xs text-ink-muted">dernière en {monthLabel(s.endMonth).toLowerCase()}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">Intérêts restant à payer</dt>
          <dd className="font-semibold tabular">{formatCents(s.remainingInterestCents, { round: true })}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">Coût total des intérêts</dt>
          <dd className="font-semibold tabular">{formatCents(s.totalInterestCents, { round: true })}</dd>
        </div>
      </dl>
    </section>
  );
}

function KeepImport({ accountId, onDone }: { accountId: string; onDone: () => void }) {
  const [text, setText] = useState("");
  const parsed = parseKeepNote(text);
  const run = useMutation({
    mutationFn: () => api(`/accounts/${accountId}/import-keep`, { method: "POST", json: { text } }),
    onSuccess: onDone,
  });
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">
        Copie le contenu de ta note (une ligne par dépense, ex. <code>15 - Orange - 29€</code>). Les lignes avec un jour
        deviennent des prélèvements récurrents mensuels, les lignes en <code>xx</code> des prélèvements uniques à date
        inconnue. Les cases
        déjà cochées sont reprises.
      </p>
      <textarea
        className="field h-48 font-mono text-sm"
        placeholder={"05 - Loyer - 850€\n15 - Orange - 29€\nxx - Amazon Kdo - 100€"}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {text.trim() && (
        <div className="rounded-2xl bg-surface p-3 text-sm">
          <div className="font-medium">
            {parsed.lines.length} ligne{parsed.lines.length > 1 ? "s" : ""} reconnue{parsed.lines.length > 1 ? "s" : ""}
            {parsed.lines.length > 0 && (
              <> · {formatCents(parsed.lines.reduce((s, l) => s + l.amountCents, 0))}</>
            )}
          </div>
          {parsed.rejected.length > 0 && (
            <div className="mt-1 text-danger">
              Ignorées : {parsed.rejected.slice(0, 3).join(" · ")}
              {parsed.rejected.length > 3 && "…"}
            </div>
          )}
        </div>
      )}
      <button className="btn-primary w-full" disabled={parsed.lines.length === 0 || run.isPending} onClick={() => run.mutate()}>
        Importer
      </button>
    </div>
  );
}
