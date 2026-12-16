import { useState } from "react";
import { Link } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronDown, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { api } from "../lib/api";
import { createDebit, entryToForm, scheduleText, updateEntry as patchEntry } from "../lib/debits";
import { useInvalidateAll, useMonth, useToggleEntry } from "../lib/queries";
import { isTransfer } from "../../shared/categories";
import { currentMonth, effectiveDay, monthLabel, shiftMonth, todayDay } from "../../shared/month";
import type { MonthEntry, MonthView } from "../../shared/types";
import { AccountIcon } from "../components/BrandIcon";
import { CategoryIcon } from "../components/CategoryIcon";
import { Columns } from "../components/Columns";
import { Money } from "../components/Money";
import { Ring } from "../components/Ring";
import { Sheet } from "../components/Sheet";
import { EmptyState, Mascot } from "../components/Mascot";
import { DebitForm, type DebitFormValue } from "../components/forms";
import { AddDebitChoice, type AddMode } from "../components/AddDebitChoice";
import { MonthSkeleton } from "../components/Skeleton";

type AccountWithEntries = MonthView["accounts"][number];

/** Total des lignes ; un montant pas encore connu compte 0. */
const sum = (es: MonthEntry[]) => es.reduce((s, e) => s + (e.amountCents ?? 0), 0);

export function MonthPage() {
  const thisMonth = currentMonth();
  const [month, setMonth] = useState(thisMonth);
  const { data, isPending } = useMonth(month);
  const [adding, setAdding] = useState<{ account: AccountWithEntries; mode: AddMode | null } | null>(null);
  const [editing, setEditing] = useState<MonthEntry | null>(null);
  const [reordering, setReordering] = useState(false);
  const invalidate = useInvalidateAll();

  const all = data?.accounts.flatMap((a) => a.entries) ?? [];
  // Un virement vers un autre de ses comptes n'est pas une dépense : il reste hors du total du mois.
  const spending = all.filter((e) => !isTransfer(e.category));
  const transfers = all.filter((e) => isTransfer(e.category));
  const total = sum(spending);
  const done = sum(spending.filter((e) => e.doneAt));
  const remaining = total - done;
  const ratio = total > 0 ? done / total : 0;

  const addEntry = useMutation({
    mutationFn: ({ accountId, mode, v }: { accountId: string; mode: AddMode; v: DebitFormValue }) =>
      createDebit(accountId, mode, v),
    onSuccess: () => {
      setAdding(null);
      invalidate();
    },
  });
  const updateEntry = useMutation({
    mutationFn: ({ entry, v }: { entry: MonthEntry; v: DebitFormValue }) => patchEntry(entry, v),
    onSuccess: () => {
      setEditing(null);
      invalidate();
    },
  });
  const saveOrder = useMutation({
    mutationFn: (ids: string[]) => api("/accounts/order", { method: "PUT", json: { ids } }),
    onSuccess: () => {
      setReordering(false);
      invalidate();
    },
  });
  const deleteEntry = useMutation({
    mutationFn: (id: string) => api(`/entries/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      setEditing(null);
      invalidate();
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pt-2">
        <button className="btn-ghost p-2" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mois précédent">
          <ChevronLeft className="size-5" />
        </button>
        <button className="text-lg font-semibold" onClick={() => setMonth(thisMonth)}>
          {monthLabel(month)}
        </button>
        <button className="btn-ghost p-2" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Mois suivant">
          <ChevronRight className="size-5" />
        </button>
      </div>

      {isPending ? (
        <MonthSkeleton />
      ) : !data || data.accounts.length === 0 ? (
        <EmptyState mood="thinking" title="Aucun compte suivi pour l'instant">
          Ajoute ton compte courant et active le suivi des prélèvements, ou importe ta note Google Keep.
          <div className="mt-4">
            <Link to="/comptes" className="btn-primary">
              Ajouter un compte
            </Link>
          </div>
        </EmptyState>
      ) : (
        <>
          <section className="card flex items-center gap-5 p-5">
            <Ring value={ratio} size={108} stroke={11}>
              <div>
                <div className="text-2xl font-semibold tabular">{Math.round(ratio * 100)} %</div>
                <div className="text-xs text-ink-muted">passé</div>
              </div>
            </Ring>
            <div className="min-w-0 flex-1">
              <div className="text-sm text-ink-muted">Reste à prélever</div>
              <Money cents={remaining} className="block text-3xl font-semibold tracking-tight" />
              <div className="mt-1 text-sm text-ink-muted">
                sur <Money cents={total} /> ce mois-ci
              </div>
              {transfers.length > 0 && (
                <div className="mt-1 text-xs text-ink-muted">
                  hors <Money cents={sum(transfers)} /> de virements entre tes comptes
                </div>
              )}
            </div>
            {total > 0 && remaining === 0 && <Mascot mood="happy" className="h-20" />}
          </section>

          {month >= thisMonth &&
            data.accounts
              .filter((a) => a.balanceUpdatedAt && a.balanceCents - sum(a.entries.filter((e) => !e.doneAt)) < 0)
              .map((a) => (
                <section key={a.id} className="card flex items-center gap-3 border-gold bg-gold-100/70 p-4">
                  <Mascot mood="worried" className="h-20" />
                  <p className="text-sm">
                    <span className="font-semibold">
                      {a.institution} · {a.name}
                    </span>{" "}
                    risque de passer dans le rouge : solde estimé en fin de mois{" "}
                    <Money
                      cents={a.balanceCents - sum(a.entries.filter((e) => !e.doneAt))}
                      className="font-semibold text-danger"
                    />
                    .
                  </p>
                </section>
              ))}

          {all.length === 0 && (
            <EmptyState mood="sleepy" title="Rien de prévu ce mois-ci">
              {month < thisMonth
                ? "Nolio n'a pas d'historique pour ce mois."
                : "Ajoute un prélèvement avec le bouton + d'un compte."}
            </EmptyState>
          )}

          {data.accounts.length > 1 && (
            <div className="flex justify-end">
              <button className="btn-ghost px-3 py-1.5 text-sm" onClick={() => setReordering(true)}>
                <ArrowUpDown className="size-4" /> Réorganiser les comptes
              </button>
            </div>
          )}

          <Columns>
            {data.accounts.map((a) => (
              <AccountBlock
                key={a.id}
                account={a}
                month={month}
                isCurrent={month === thisMonth}
                onEdit={setEditing}
                onAdd={() => setAdding({ account: a, mode: null })}
              />
            ))}
          </Columns>
        </>
      )}

      <Sheet
        open={!!adding}
        onClose={() => setAdding(null)}
        title={
          adding?.mode === "recurring"
            ? "Nouveau prélèvement récurrent"
            : adding?.mode === "one_off"
              ? "Nouveau prélèvement unique"
              : `Ajouter · ${adding?.account.name ?? ""}`
        }
      >
        {adding &&
          (adding.mode === null ? (
            <AddDebitChoice onChoose={(mode) => setAdding({ ...adding, mode })} />
          ) : (
            <>
              <p className="-mt-2 mb-4 text-sm text-ink-muted">
                {adding.account.institution} · {adding.account.name}
              </p>
              <DebitForm
                key={adding.mode}
                mode={adding.mode}
                defaultMonth={month}
                submitLabel="Ajouter"
                pending={addEntry.isPending}
                onSubmit={(v) => addEntry.mutate({ accountId: adding.account.id, mode: adding.mode!, v })}
              />
            </>
          ))}
      </Sheet>
      <Sheet open={reordering} onClose={() => setReordering(false)} title="Ordre des comptes">
        {reordering && data && (
          <ReorderAccounts
            accounts={data.accounts}
            pending={saveOrder.isPending}
            onSave={(ids) => saveOrder.mutate(ids)}
          />
        )}
      </Sheet>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title="Modifier la ligne">
        {editing && (
          <>
            {editing.kind === "recurring" && (
              <p className="mb-4 rounded-2xl bg-gold-100 px-4 py-3 text-sm">
                Prélèvement récurrent : la modification ne s'applique qu'à ce mois. Pour le changer à chaque échéance,
                passe par l'onglet Comptes.
              </p>
            )}
            <DebitForm
              key={editing.id}
              mode={editing.kind === "one_off" ? "one_off" : "entry"}
              initial={entryToForm(editing)}
              defaultMonth={month}
              submitLabel="Enregistrer"
              pending={updateEntry.isPending || deleteEntry.isPending}
              onSubmit={(v) => updateEntry.mutate({ entry: editing, v })}
              onDelete={() => deleteEntry.mutate(editing.id)}
            />
          </>
        )}
      </Sheet>
    </div>
  );
}

function AccountBlock({
  account,
  month,
  isCurrent,
  onEdit,
  onAdd,
}: {
  account: AccountWithEntries;
  month: string;
  isCurrent: boolean;
  onEdit: (e: MonthEntry) => void;
  onAdd: () => void;
}) {
  const toggle = useToggleEntry(month);
  const pending = account.entries.filter((e) => !e.doneAt);
  const done = account.entries.filter((e) => e.doneAt);
  const remaining = sum(pending);
  // Les lignes passées sont repliées sous les lignes à venir : on voit d'abord ce qui reste à prélever.
  const [showDone, setShowDone] = useState(false);
  const today = isCurrent ? todayDay() : month < currentMonth() ? 99 : 0;
  const renderRow = (e: MonthEntry) => {
    const isDone = !!e.doneAt;
    const day = effectiveDay(e, month);
    const late = !isDone && day !== null && day < today;
    return (
      <li key={e.id} className="flex items-center gap-3 px-4 py-2.5">
        <button
          onClick={() => toggle.mutate({ id: e.id, done: !isDone })}
          aria-label={isDone ? "Marquer comme à venir" : "Marquer comme passé"}
          className={`grid size-7 shrink-0 place-items-center rounded-full border-2 transition ${
            isDone ? "border-mint bg-mint text-white dark:text-cream" : late ? "border-gold" : "border-line"
          }`}
        >
          {isDone && <Check className="size-4" strokeWidth={3} />}
        </button>
        <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onEdit(e)}>
          <CategoryIcon category={e.category} className={isDone ? "opacity-50" : ""} />
          <span className={`min-w-0 flex-1 ${isDone ? "text-ink-muted line-through decoration-ink/30" : ""}`}>
            <span className="line-clamp-2 font-medium break-words">{e.label}</span>
            {e.note && <span className="block truncate text-sm text-ink-muted">{e.note}</span>}
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
              <span>{scheduleText(month, day, isDone, { withYear: false })}</span>
              {e.kind === "one_off" && <span className="rounded-full bg-gold-100 px-2 py-0.5">unique</span>}
              {e.amountCents === null && <span className="rounded-full bg-cream px-2 py-0.5">montant inconnu</span>}
              {isTransfer(e.category) && (
                <span className="rounded-full bg-mint-50 px-2 py-0.5 text-forest">virement interne</span>
              )}
              {late && <span className="text-gold-700">pas encore passé</span>}
            </span>
          </span>
          <Money cents={e.amountCents} className={`font-semibold ${isDone ? "text-ink-muted" : ""}`} />
        </button>
      </li>
    );
  };

  return (
    <section className="card overflow-hidden">
      <div className="flex items-center gap-3 px-5 pt-4 pb-3">
        <AccountIcon institution={account.institution} kind={account.kind} iconId={account.institutionIconId} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium tracking-wide text-ink-muted uppercase">{account.institution}</div>
          <h3 className="truncate font-semibold">{account.name}</h3>
          <div className="flex flex-wrap gap-x-3 text-xs text-ink-muted">
            <span>
              reste <Money cents={remaining} className="font-semibold text-ink" />
            </span>
            {account.balanceUpdatedAt && (
              <span>
                fin de mois ≈ <Money cents={account.balanceCents - remaining} />
              </span>
            )}
          </div>
        </div>
        <button className="btn-soft size-9 shrink-0 rounded-full p-0" onClick={onAdd} aria-label={`Ajouter un prélèvement sur ${account.name}`}>
          <Plus className="size-5" />
        </button>
      </div>
      {account.entries.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-ink-muted">
          Rien de prévu. Touche + pour ajouter un prélèvement.
        </p>
      ) : (
        <>
          {pending.length > 0 ? (
            <ul className="divide-y divide-line/70">{pending.map(renderRow)}</ul>
          ) : (
            <p className="px-5 pb-3 text-sm text-ink-muted">Tout est passé pour ce mois-ci.</p>
          )}
          {done.length > 0 && (
            <>
              <button
                className="flex w-full items-center gap-3 border-t border-line/70 bg-cream/50 px-4 py-2.5 text-left text-sm text-ink-muted"
                onClick={() => setShowDone((v) => !v)}
                aria-expanded={showDone}
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-mint text-white dark:text-cream">
                  <Check className="size-4" strokeWidth={3} />
                </span>
                <span className="flex-1">
                  {done.length} déjà passé{done.length > 1 ? "s" : ""} · <Money cents={sum(done)} />
                </span>
                <span className="text-xs">{showDone ? "Masquer" : "Afficher"}</span>
                <ChevronDown className={`size-4 transition ${showDone ? "rotate-180" : ""}`} />
              </button>
              {showDone && <ul className="divide-y divide-line/70 border-t border-line/70">{done.map(renderRow)}</ul>}
            </>
          )}
        </>
      )}
    </section>
  );
}

/** Liste des comptes avec des flèches pour monter / descendre ; l'ordre est enregistré pour tous les mois. */
function ReorderAccounts({
  accounts,
  pending,
  onSave,
}: {
  accounts: AccountWithEntries[];
  pending: boolean;
  onSave: (ids: string[]) => void;
}) {
  const [order, setOrder] = useState(accounts);
  const move = (i: number, delta: number) =>
    setOrder((o) => {
      const next = [...o];
      [next[i], next[i + delta]] = [next[i + delta], next[i]];
      return next;
    });
  const changed = order.some((a, i) => a.id !== accounts[i].id);

  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {order.map((a, i) => (
          <li key={a.id} className="flex items-center gap-3 rounded-2xl bg-surface px-3 py-2.5">
            <AccountIcon institution={a.institution} kind={a.kind} iconId={a.institutionIconId} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-medium tracking-wide text-ink-muted uppercase">{a.institution}</span>
              <span className="block truncate font-medium">{a.name}</span>
            </span>
            <button
              className="btn-ghost p-2"
              disabled={i === 0}
              onClick={() => move(i, -1)}
              aria-label={`Monter ${a.name}`}
            >
              <ArrowUp className="size-5" />
            </button>
            <button
              className="btn-ghost p-2"
              disabled={i === order.length - 1}
              onClick={() => move(i, 1)}
              aria-label={`Descendre ${a.name}`}
            >
              <ArrowDown className="size-5" />
            </button>
          </li>
        ))}
      </ul>
      <button className="btn-primary w-full" disabled={!changed || pending} onClick={() => onSave(order.map((a) => a.id))}>
        Enregistrer l'ordre
      </button>
    </div>
  );
}
