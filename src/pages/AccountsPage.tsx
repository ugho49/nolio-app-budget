import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { CalendarCheck, ChevronRight, Plus } from "lucide-react";
import { api } from "../lib/api";
import { useAccounts, useInvalidateAll } from "../lib/queries";
import { ACCOUNT_KIND_LABELS, signedBalance, type AccountKind } from "../../shared/accounts";
import type { Account } from "../../shared/types";
import { Money } from "../components/Money";
import { Sheet } from "../components/Sheet";
import { AccountForm, type AccountFormValue } from "../components/forms";
import { EmptyState } from "../components/Mascot";
import { AccountIcon } from "../components/BrandIcon";

export function AccountsPage() {
  const { data, isPending } = useAccounts();
  const [creating, setCreating] = useState(false);
  const invalidate = useInvalidateAll();
  const navigate = useNavigate();
  const create = useMutation({
    mutationFn: (v: AccountFormValue) => api<Account>("/accounts", { method: "POST", json: v }),
    onSuccess: (a) => {
      setCreating(false);
      invalidate();
      navigate(`/comptes/${a.id}`);
    },
  });

  const byInstitution = new Map<string, Account[]>();
  for (const a of data ?? []) byInstitution.set(a.institution, [...(byInstitution.get(a.institution) ?? []), a]);

  return (
    <div className="space-y-4 pt-2">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Mes comptes</h1>
        <button className="btn-soft py-2" onClick={() => setCreating(true)}>
          <Plus className="size-4" /> Ajouter
        </button>
      </div>
      {isPending ? (
        <div className="card h-40 animate-pulse" />
      ) : byInstitution.size === 0 ? (
        <EmptyState mood="blink" title="Bienvenue sur Nolio !">
          Commence par ton compte courant : tu pourras y importer ta note Google Keep en un copier-coller.
        </EmptyState>
      ) : (
        [...byInstitution.entries()].map(([institution, accounts]) => (
          <section key={institution} className="card overflow-hidden">
            <h2 className="px-5 pt-4 pb-1 text-xs font-medium tracking-wide text-ink-muted uppercase">{institution}</h2>
            <ul className="divide-y divide-line/70">
              {accounts.map((a) => (
                <li key={a.id}>
                  <Link to={`/comptes/${a.id}`} className="flex items-center gap-3 px-5 py-3">
                    <AccountIcon institution={a.institution} kind={a.kind} iconId={a.iconId} />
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
          </section>
        ))
      )}
      <Sheet open={creating} onClose={() => setCreating(false)} title="Nouveau compte">
        <AccountForm submitLabel="Créer le compte" pending={create.isPending} onSubmit={(v) => create.mutate(v)} />
      </Sheet>
    </div>
  );
}
