import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { CalendarCheck, ChevronRight, Plus } from "lucide-react";
import { api } from "../lib/api";
import { useAccounts, useInvalidateAll } from "../lib/queries";
import { ACCOUNT_KIND_LABELS, signedBalance, type AccountKind } from "../../shared/accounts";
import type { Account } from "../../shared/types";
import { Columns } from "../components/Columns";
import { Money } from "../components/Money";
import { Sheet } from "../components/Sheet";
import { AccountForm, type AccountFormValue } from "../components/forms";
import { EmptyState } from "../components/Mascot";
import { AccountIcon, AccountKindIcon } from "../components/BrandIcon";

/** null = fermé ; "" = nouveau compte sans établissement ; sinon établissement pré-rempli. */
type Creating = string | null;

export function AccountsPage() {
  const { data, isPending } = useAccounts();
  const [creating, setCreating] = useState<Creating>(null);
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

  const byInstitution = new Map<string, Account[]>();
  for (const a of data ?? []) byInstitution.set(a.institution, [...(byInstitution.get(a.institution) ?? []), a]);

  return (
    <div className="space-y-4 pt-2">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold lg:text-2xl">Mes comptes</h1>
        <button className="btn-soft py-2" onClick={() => setCreating("")}>
          <Plus className="size-4" /> Nouvel établissement
        </button>
      </div>
      {isPending ? (
        <div className="card h-40 animate-pulse" />
      ) : byInstitution.size === 0 ? (
        <EmptyState mood="blink" title="Bienvenue sur Nolio !">
          Commence par ton compte courant : tu pourras y importer ta note Google Keep en un copier-coller.
        </EmptyState>
      ) : (
        <Columns>
          {[...byInstitution.entries()].map(([institution, accounts]) => (
            <InstitutionCard
              key={institution}
              institution={institution}
              accounts={accounts}
              onAdd={() => setCreating(institution)}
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
    </div>
  );
}

function InstitutionCard({
  institution,
  accounts,
  onAdd,
}: {
  institution: string;
  accounts: Account[];
  onAdd: () => void;
}) {
  const total = accounts.reduce((s, a) => s + signedBalance(a.kind as AccountKind, a.balanceCents), 0);
  // Le logo de la banque n'apparaît qu'une fois, dans l'en-tête ; une icône perso d'un des comptes le remplace.
  const customIcon = accounts.find((a) => a.iconId)?.iconId ?? null;

  return (
    <section className="card overflow-hidden">
      <header className="flex items-center gap-3 border-b border-line/70 px-5 py-4">
        <AccountIcon institution={institution} iconId={customIcon} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{institution}</h2>
          <div className="text-xs text-ink-muted">
            {accounts.length} compte{accounts.length > 1 ? "s" : ""} · <Money cents={total} />
          </div>
        </div>
      </header>
      <ul className="divide-y divide-line/70">
        {accounts.map((a) => (
          <li key={a.id}>
            <Link to={`/comptes/${a.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-black/[0.02]">
              <AccountKindIcon kind={a.kind} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 font-medium">
                  <span className="truncate">{a.name}</span>
                  {a.trackDebits && <CalendarCheck className="size-4 shrink-0 text-mint" aria-label="Suivi mensuel" />}
                </span>
                <span className="text-xs text-ink-muted">{ACCOUNT_KIND_LABELS[a.kind as AccountKind]}</span>
              </span>
              <Money cents={signedBalance(a.kind as AccountKind, a.balanceCents)} className="font-medium" />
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
