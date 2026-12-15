import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { CalendarCheck, ChevronRight, Pencil, Plus } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { useAccounts, useInvalidateAll } from "../lib/queries";
import { ACCOUNT_KIND_LABELS, balanceKnown, signedBalance, type AccountKind } from "../../shared/accounts";
import type { Account } from "../../shared/types";
import { Columns } from "../components/Columns";
import { AccountBalance, Money } from "../components/Money";
import { Sheet } from "../components/Sheet";
import { AccountForm, InstitutionForm, type AccountFormValue, type InstitutionFormValue } from "../components/forms";
import { EmptyState } from "../components/Mascot";
import { AccountIcon, AccountKindIcon } from "../components/BrandIcon";
import { AccountsSkeleton } from "../components/Skeleton";

/** null = fermé ; "" = nouveau compte sans établissement ; sinon établissement pré-rempli. */
type Creating = string | null;

export function AccountsPage() {
  const { data, isPending } = useAccounts();
  const [creating, setCreating] = useState<Creating>(null);
  const [editing, setEditing] = useState<{ id: string } & InstitutionFormValue | null>(null);
  const invalidate = useInvalidateAll();
  const navigate = useNavigate();
  const create = useMutation({
    mutationFn: (v: AccountFormValue) => api<Account>("/accounts", { method: "POST", json: v }),
    onSuccess: (a) => {
      setCreating(null);
      invalidate();
      navigate(`/comptes/${a.id}`);
    },
  });

  const editInstitution = useMutation({
    mutationFn: ({ id, ...v }: { id: string } & InstitutionFormValue) =>
      api(`/institutions/${id}`, { method: "PATCH", json: v }),
    onSuccess: () => {
      setEditing(null);
      invalidate();
    },
  });

  // Un groupe par établissement, dans l'ordre de leur premier compte.
  const byInstitution = new Map<string, Account[]>();
  for (const a of data ?? []) byInstitution.set(a.institutionId, [...(byInstitution.get(a.institutionId) ?? []), a]);

  return (
    <div className="space-y-4 pt-2">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold lg:text-2xl">Mes comptes</h1>
        <button className="btn-soft py-2" onClick={() => setCreating("")}>
          <Plus className="size-4" /> Nouvel établissement
        </button>
      </div>
      {isPending ? (
        <AccountsSkeleton />
      ) : byInstitution.size === 0 ? (
        <EmptyState mood="blink" title="Bienvenue sur Nolio !">
          Commence par ton compte courant : tu pourras y importer ta note Google Keep en un copier-coller.
        </EmptyState>
      ) : (
        <Columns>
          {[...byInstitution.entries()].map(([institutionId, accounts]) => (
            <InstitutionCard
              key={institutionId}
              accounts={accounts}
              onAdd={() => setCreating(accounts[0].institution)}
              onEdit={() => {
                editInstitution.reset();
                setEditing({ id: institutionId, name: accounts[0].institution, iconId: accounts[0].institutionIconId });
              }}
            />
          ))}
        </Columns>
      )}
      <Sheet
        open={creating !== null}
        onClose={() => setCreating(null)}
        title={creating ? `Nouveau compte · ${creating}` : "Nouveau compte"}
      >
        {creating !== null && (
          <AccountForm
            key={creating}
            initial={creating ? { institution: creating } : undefined}
            submitLabel="Créer le compte"
            pending={create.isPending}
            onSubmit={(v) => create.mutate(v)}
          />
        )}
      </Sheet>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title="Modifier l'établissement">
        {editing && (
          <>
            <p className="-mt-2 mb-4 text-sm text-ink-muted">Le nom et l'icône valent pour tous ses comptes.</p>
            <InstitutionForm
              key={editing.id}
              initial={editing}
              pending={editInstitution.isPending}
              error={
                editInstitution.error instanceof ApiError && editInstitution.error.status === 409
                  ? "Un autre établissement porte déjà ce nom."
                  : editInstitution.isError
                    ? "Impossible d'enregistrer, réessaie."
                    : null
              }
              onSubmit={(v) => editInstitution.mutate({ id: editing.id, ...v })}
            />
          </>
        )}
      </Sheet>
    </div>
  );
}

function InstitutionCard({
  accounts,
  onAdd,
  onEdit,
}: {
  accounts: Account[];
  onAdd: () => void;
  onEdit: () => void;
}) {
  const { institution, institutionIconId } = accounts[0];
  const known = accounts.filter(balanceKnown);
  const total = known.reduce((s, a) => s + signedBalance(a.kind as AccountKind, a.balanceCents), 0);

  return (
    <section className="card overflow-hidden">
      <header className="flex items-center gap-3 border-b border-line/70 px-5 py-4">
        <AccountIcon institution={institution} iconId={institutionIconId} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{institution}</h2>
          <div className="text-xs text-ink-muted">
            {accounts.length} compte{accounts.length > 1 ? "s" : ""} ·{" "}
            {known.length > 0 ? <Money cents={total} /> : "solde inconnu"}
          </div>
        </div>
        <button
          className="btn-ghost p-2"
          onClick={onEdit}
          aria-label={`Modifier l'établissement ${institution}`}
          title="Modifier le nom ou l'icône"
        >
          <Pencil className="size-4" />
        </button>
      </header>
      <ul className="divide-y divide-line/70">
        {accounts.map((a) => (
          <li key={a.id}>
            <Link to={`/comptes/${a.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-ink/[0.03]">
              <AccountKindIcon kind={a.kind} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 font-medium">
                  <span className="truncate">{a.name}</span>
                  {a.trackDebits && <CalendarCheck className="size-4 shrink-0 text-mint" aria-label="Suivi mensuel" />}
                </span>
                <span className="text-xs text-ink-muted">{ACCOUNT_KIND_LABELS[a.kind as AccountKind]}</span>
              </span>
              <AccountBalance account={a} className="font-medium" />
              <ChevronRight className="size-4 text-ink-muted" />
            </Link>
          </li>
        ))}
      </ul>
      <button
        className="flex w-full items-center gap-3 border-t border-line/70 px-5 py-3 text-left text-sm font-medium text-forest transition hover:bg-mint-50"
        onClick={onAdd}
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-dashed border-mint">
          <Plus className="size-4" />
        </span>
        Ajouter un compte {institution}
      </button>
    </section>
  );
}
