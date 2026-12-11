import { useState } from "react";
import { Link } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { api } from "../lib/api";
import { useInvalidateAll, useMonth, useToggleEntry } from "../lib/queries";
import { currentMonth, daysInMonth, monthLabel, shiftMonth, todayDay } from "../../shared/month";
import type { MonthEntry, MonthView } from "../../shared/types";
import { CategoryIcon } from "../components/CategoryIcon";
import { Money } from "../components/Money";
import { Ring } from "../components/Ring";
import { Sheet } from "../components/Sheet";
import { EmptyState, Mascot } from "../components/Mascot";
import { DebitForm, type DebitFormValue } from "../components/forms";

type AccountWithEntries = MonthView["accounts"][number];

const sum = (es: MonthEntry[]) => es.reduce((s, e) => s + e.amountCents, 0);

export function MonthPage() {
  const thisMonth = currentMonth();
  const [month, setMonth] = useState(thisMonth);
  const { data, isPending } = useMonth(month);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<MonthEntry | null>(null);
  const invalidate = useInvalidateAll();

  const all = data?.accounts.flatMap((a) => a.entries) ?? [];
  const total = sum(all);
  const done = sum(all.filter((e) => e.doneAt));
  const remaining = total - done;
  const ratio = total > 0 ? done / total : 0;

  const addEntry = useMutation({
    mutationFn: async (v: DebitFormValue) => {
      const body = { label: v.label, dayOfMonth: v.dayOfMonth, amountCents: v.amountCents, category: v.category };
      if (v.recurring) return api(`/accounts/${v.accountId}/recurring`, { method: "POST", json: body });
      return api(`/months/${month}/entries`, { method: "POST", json: { ...body, accountId: v.accountId } });
    },
    onSuccess: () => {
      setAdding(false);
      invalidate();
    },
  });
  const updateEntry = useMutation({
    mutationFn: (v: DebitFormValue & { id: string }) =>
      api(`/entries/${v.id}`, {
        method: "PATCH",
        json: { label: v.label, dayOfMonth: v.dayOfMonth, amountCents: v.amountCents, category: v.category },
      }),
    onSuccess: () => {
      setEditing(null);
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
        <div className="card h-40 animate-pulse" />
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
                : "Ajoute tes prélèvements récurrents depuis l'onglet Comptes, ou une dépense avec le bouton +."}
            </EmptyState>
          )}

          {all.length > 0 && data.accounts.map((a) => (
            <AccountBlock key={a.id} account={a} month={month} isCurrent={month === thisMonth} onEdit={setEditing} />
          ))}
        </>
      )}

      {data && data.accounts.length > 0 && (
        <button
          className="btn-primary fixed right-5 bottom-24 z-30 size-14 rounded-full p-0 shadow-lg"
          onClick={() => setAdding(true)}
          aria-label="Ajouter une dépense"
        >
          <Plus className="size-6" />
        </button>
      )}

      <Sheet open={adding} onClose={() => setAdding(false)} title="Nouvelle dépense">
        <DebitForm
          accounts={data?.accounts}
          allowRecurringChoice
          submitLabel="Ajouter"
          pending={addEntry.isPending}
          onSubmit={(v) => addEntry.mutate(v)}
        />
      </Sheet>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title="Modifier la ligne">
        {editing && (
          <>
            {editing.kind === "recurring" && (
              <p className="mb-4 rounded-2xl bg-gold-100 px-4 py-3 text-sm">
                Ligne récurrente : la modification ne s'applique qu'à ce mois. Pour la changer tous les mois, passe par
                l'onglet Comptes.
              </p>
            )}
            <DebitForm
              key={editing.id}
              initial={{ ...editing, category: editing.category }}
              submitLabel="Enregistrer"
              pending={updateEntry.isPending || deleteEntry.isPending}
              onSubmit={(v) => updateEntry.mutate({ ...v, id: editing.id })}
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
}: {
  account: AccountWithEntries;
  month: string;
  isCurrent: boolean;
  onEdit: (e: MonthEntry) => void;
}) {
  const toggle = useToggleEntry(month);
  const pending = account.entries.filter((e) => !e.doneAt);
  const remaining = sum(pending);
  const today = isCurrent ? todayDay() : month < currentMonth() ? 99 : 0;
  const lastDay = daysInMonth(month);

  return (
    <section className="card overflow-hidden">
      <div className="flex items-end justify-between gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0">
          <div className="text-xs font-medium tracking-wide text-ink-muted uppercase">{account.institution}</div>
          <h3 className="truncate font-semibold">{account.name}</h3>
        </div>
        <div className="text-right text-sm">
          <div className="text-ink-muted">
            reste <Money cents={remaining} className="font-semibold text-ink" />
          </div>
          {account.balanceUpdatedAt && (
            <div className="text-xs text-ink-muted">
              fin de mois ≈ <Money cents={account.balanceCents - remaining} />
            </div>
          )}
        </div>
      </div>
      {account.entries.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-ink-muted">
          Rien de prévu. Ajoute des prélèvements récurrents depuis l'onglet Comptes.
        </p>
      ) : (
        <ul className="divide-y divide-line/70">
          {account.entries.map((e) => {
            const isDone = !!e.doneAt;
            const day = e.dayOfMonth ? Math.min(e.dayOfMonth, lastDay) : null;
            const late = !isDone && day !== null && day < today;
            return (
              <li key={e.id} className="flex items-center gap-3 px-4 py-2.5">
                <button
                  onClick={() => toggle.mutate({ id: e.id, done: !isDone })}
                  aria-label={isDone ? "Marquer comme à venir" : "Marquer comme passé"}
                  className={`grid size-7 shrink-0 place-items-center rounded-full border-2 transition ${
                    isDone ? "border-mint bg-mint text-white" : late ? "border-gold" : "border-line"
                  }`}
                >
                  {isDone && <Check className="size-4" strokeWidth={3} />}
                </button>
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onEdit(e)}>
                  <CategoryIcon category={e.category} className={isDone ? "opacity-50" : ""} />
                  <span className={`min-w-0 flex-1 ${isDone ? "text-ink-muted line-through decoration-ink/30" : ""}`}>
                    <span className="block truncate font-medium">{e.label}</span>
                    <span className="text-xs text-ink-muted">
                      {day ? `le ${day}` : "date libre"}
                      {e.kind === "one_off" && <span className="ml-2 rounded-full bg-gold-100 px-2 py-0.5">ponctuel</span>}
                      {late && <span className="ml-2 text-[#a87a2c]">pas encore passé</span>}
                    </span>
                  </span>
                  <Money cents={e.amountCents} className={`font-semibold ${isDone ? "text-ink-muted" : ""}`} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
