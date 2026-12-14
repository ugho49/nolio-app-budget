import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { ChevronLeft, ClipboardPaste, Pencil, Plus } from "lucide-react";
import { api } from "../lib/api";
import { createDebit, entryToForm, scheduleText, updateEntry } from "../lib/debits";
import { useAccounts, useInvalidateAll, useRecurring, useUpcoming } from "../lib/queries";
import { ACCOUNT_KIND_LABELS, type AccountKind } from "../../shared/accounts";
import { parseKeepNote } from "../../shared/keep-import";
import { formatCents } from "../../shared/money";
import { currentMonth, effectiveDay, INTERVAL_LABELS, monthShortLabel, nextOccurrence } from "../../shared/month";
import type { MonthEntry, RecurringDebit } from "../../shared/types";
import { AccountIcon, DebitIcon } from "../components/BrandIcon";
import { Money } from "../components/Money";
import { Sheet } from "../components/Sheet";
import { AccountForm, BalanceForm, DebitForm, type AccountFormValue, type DebitFormValue } from "../components/forms";

export function AccountDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const accounts = useAccounts();
  const recurring = useRecurring(id);
  const upcoming = useUpcoming(id);
  const invalidate = useInvalidateAll();
  const [sheet, setSheet] = useState<"edit" | "balance" | "add-recurring" | "add-one-off" | "import" | null>(null);
  const [editingDebit, setEditingDebit] = useState<RecurringDebit | null>(null);
  const [editingEntry, setEditingEntry] = useState<MonthEntry | null>(null);
  const close = () => {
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
  const saveBalance = useMutation({
    mutationFn: (cents: number) => api(`/accounts/${id}/balance`, { method: "PUT", json: { balanceCents: cents } }),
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

  const account = accounts.data?.find((a) => a.id === id);
  if (accounts.isPending) return <div className="card mt-2 h-40 animate-pulse" />;
  if (!account) return <p className="p-4">Compte introuvable.</p>;

  const debits = recurring.data ?? [];
  const oneOffs = upcoming.data ?? [];
  const thisMonth = currentMonth();
  // Équivalent mensuel : un prélèvement trimestriel compte pour un tiers.
  const monthlyTotal = debits.filter((d) => d.active).reduce((s, d) => s + d.amountCents / d.intervalMonths, 0);
  const hasNonMonthly = debits.some((d) => d.active && d.intervalMonths > 1);

  return (
    <div className="space-y-4 pt-2">
      <Link to="/comptes" className="inline-flex items-center gap-1 text-sm text-ink-muted">
        <ChevronLeft className="size-4" /> Comptes
      </Link>
      <section className="card p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <AccountIcon institution={account.institution} kind={account.kind} iconId={account.iconId} />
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
        <button className="mt-4 w-full rounded-2xl bg-mint-50 p-4 text-left" onClick={() => setSheet("balance")}>
          <div className="text-sm text-ink-muted">{account.kind === "loan" ? "Capital restant dû" : "Solde"}</div>
          <Money cents={account.balanceCents} className="text-2xl font-semibold" />
          <div className="text-xs text-ink-muted">
            {account.balanceUpdatedAt
              ? `Mis à jour le ${new Date(account.balanceUpdatedAt).toLocaleDateString("fr-FR")} · toucher pour modifier`
              : "Toucher pour saisir le solde"}
          </div>
        </button>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {account.trackDebits ? (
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
                      <DebitIcon label={d.label} category={d.category} iconId={d.iconId} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{d.label}</span>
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
        ) : (
          <section className="card p-5 text-sm">
            <p className="text-ink-muted">Le suivi mensuel des prélèvements n'est pas activé pour ce compte.</p>
            <button className="btn-soft mt-3" onClick={() => updateAccount.mutate({ trackDebits: true })}>
              Activer le suivi
            </button>
          </section>
        )}

        {account.trackDebits && (
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between px-5 pt-4 pb-2">
              <div>
                <h2 className="font-semibold">Uniques à venir</h2>
                <p className="text-sm text-ink-muted">
                  {oneOffs.length > 0
                    ? `${formatCents(oneOffs.reduce((s, e) => s + e.amountCents, 0))} · ${oneOffs.length} ligne${oneOffs.length > 1 ? "s" : ""}`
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
                        <DebitIcon label={e.label} category={e.category} iconId={e.iconId} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{e.label}</span>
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
      <Sheet open={sheet === "add-recurring"} onClose={close} title="Nouveau prélèvement récurrent">
        <DebitForm
          mode="recurring"
          accountId={account.id}
          submitLabel="Ajouter"
          pending={addDebit.isPending}
          onSubmit={(v) => addDebit.mutate({ mode: "recurring", v })}
        />
      </Sheet>
      <Sheet open={sheet === "add-one-off"} onClose={close} title="Nouveau prélèvement unique">
        <DebitForm
          mode="one_off"
          accountId={account.id}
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
              accountId={account.id}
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
            accountId={account.id}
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
        <div className="rounded-2xl bg-white p-3 text-sm">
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
