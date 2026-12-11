import { useState, type FocusEvent, type ReactNode } from "react";
import { CATEGORIES, CATEGORY_LABELS, guessCategory, type Category } from "../../shared/categories";
import { ACCOUNT_KINDS, ACCOUNT_KIND_LABELS, INSTITUTION_SUGGESTIONS, type AccountKind } from "../../shared/accounts";
import { parseAmountToCents } from "../../shared/money";
import type { Account } from "../../shared/types";

const centsToInput = (c: number | undefined) =>
  c === undefined ? "" : (c / 100).toLocaleString("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 2, useGrouping: false });

function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="mt-1 text-xs text-danger">
      {children}
    </p>
  );
}

/** Erreurs affichées seulement une fois le champ quitté (blur) ou après une tentative d'envoi. */
function useShowErrors() {
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  return {
    show: (field: string) => submitted || !!touched[field],
    // Un champ laissé vide au passage n'est signalé qu'à l'envoi, pour ne pas crier dès qu'on change de champ.
    blur: (field: string) => (e: FocusEvent<HTMLInputElement>) => {
      if (e.target.value.trim()) setTouched((t) => ({ ...t, [field]: true }));
    },
    submitAttempt: () => setSubmitted(true),
  };
}

const amountError = (raw: string, cents: number | null) =>
  cents !== null ? null : raw.trim() ? "Montant invalide (ex. 29,99)" : "Indique un montant";

export type DebitFormValue = {
  label: string;
  dayOfMonth: number | null;
  amountCents: number;
  category: Category;
  accountId?: string;
  recurring?: boolean;
};

/** Formulaire d'une ligne "15 - Orange - 29€" (ponctuelle ou récurrente). */
export function DebitForm({
  initial,
  accounts,
  allowRecurringChoice,
  submitLabel,
  onSubmit,
  onDelete,
  pending,
}: {
  initial?: Partial<DebitFormValue>;
  accounts?: Pick<Account, "id" | "name" | "institution">[];
  allowRecurringChoice?: boolean;
  submitLabel: string;
  onSubmit: (v: DebitFormValue) => void;
  onDelete?: () => void;
  pending?: boolean;
}) {
  const [label, setLabel] = useState(initial?.label ?? "");
  const [day, setDay] = useState(initial?.dayOfMonth ? String(initial.dayOfMonth) : "");
  const [amount, setAmount] = useState(centsToInput(initial?.amountCents));
  const [category, setCategory] = useState<Category>(initial?.category ?? "autre");
  const [categoryTouched, setCategoryTouched] = useState(!!initial?.category);
  const [accountId, setAccountId] = useState(initial?.accountId ?? accounts?.[0]?.id);
  const [recurring, setRecurring] = useState(initial?.recurring ?? false);

  const amountCents = parseAmountToCents(amount);
  const dayNum = day ? Number(day) : null;
  const dayInvalid = dayNum !== null && (dayNum < 1 || dayNum > 31);
  const errs = useShowErrors();
  const errors = {
    day: dayInvalid ? "Entre 1 et 31" : recurring && !dayNum ? "Un prélèvement mensuel a besoin d'un jour" : null,
    label: label.trim() ? null : "Indique un libellé",
    amount: amountError(amount, amountCents),
  };
  const showDay = dayInvalid || (!!errors.day && errs.show("day"));
  const valid = !errors.day && !errors.label && !errors.amount;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return errs.submitAttempt();
        onSubmit({ label: label.trim(), dayOfMonth: dayNum, amountCents: amountCents!, category, accountId, recurring });
      }}
    >
      {accounts && accounts.length > 1 && (
        <div>
          <label className="label">Compte</label>
          <div className="flex flex-wrap gap-2">
            {accounts.map((a) => (
              <button
                type="button"
                key={a.id}
                onClick={() => setAccountId(a.id)}
                className={`rounded-full border px-3 py-1.5 text-sm ${
                  accountId === a.id ? "border-forest bg-forest text-cream" : "border-line bg-white"
                }`}
              >
                {a.institution} · {a.name}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-[5rem_1fr] gap-3">
        <div>
          <label className="label" htmlFor="day">
            Jour
          </label>
          <input
            id="day"
            className={`field text-center ${showDay ? "border-danger" : ""}`}
            inputMode="numeric"
            placeholder="xx"
            aria-invalid={showDay}
            aria-describedby={showDay ? "day-error" : undefined}
            onBlur={errs.blur("day")}
            value={day}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 2);
              // Refuse ce qui ne peut pas être un jour du mois (32+, 00) au lieu de bloquer le bouton en silence.
              if (digits.length === 2 && (Number(digits) < 1 || Number(digits) > 31)) return;
              setDay(digits);
            }}
          />
          {showDay && <FieldError id="day-error">{errors.day}</FieldError>}
        </div>
        <div>
          <label className="label" htmlFor="label">
            Libellé
          </label>
          <input
            id="label"
            className={`field ${errors.label && errs.show("label") ? "border-danger" : ""}`}
            placeholder="Orange, Loyer, Amazon Kdo…"
            aria-invalid={!!errors.label && errs.show("label")}
            aria-describedby={errors.label && errs.show("label") ? "label-error" : undefined}
            onBlur={errs.blur("label")}
            value={label}
            autoFocus={!initial?.label}
            onChange={(e) => {
              setLabel(e.target.value);
              if (!categoryTouched) setCategory(guessCategory(e.target.value));
            }}
          />
          {errors.label && errs.show("label") && <FieldError id="label-error">{errors.label}</FieldError>}
        </div>
      </div>
      {dayNum !== null && dayNum >= 29 && dayNum <= 31 && (
        <p className="-mt-2 text-xs text-ink-muted">Les mois plus courts, il tombera le dernier jour du mois.</p>
      )}
      <div>
        <label className="label" htmlFor="amount">
          Montant
        </label>
        <div className="relative">
          <input
            id="amount"
            className={`field pr-10 text-lg font-semibold tabular ${errors.amount && errs.show("amount") ? "border-danger" : ""}`}
            inputMode="decimal"
            placeholder="29,99"
            aria-invalid={!!errors.amount && errs.show("amount")}
            aria-describedby={errors.amount && errs.show("amount") ? "amount-error" : undefined}
            onBlur={errs.blur("amount")}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <span className="absolute top-1/2 right-4 -translate-y-1/2 text-ink-muted">€</span>
        </div>
        {errors.amount && errs.show("amount") && <FieldError id="amount-error">{errors.amount}</FieldError>}
      </div>
      <div>
        <label className="label">Catégorie</label>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              type="button"
              key={c}
              onClick={() => {
                setCategory(c);
                setCategoryTouched(true);
              }}
              className={`rounded-full border px-3 py-1.5 text-sm ${
                category === c ? "border-mint bg-mint-100 text-forest" : "border-line bg-white text-ink-muted"
              }`}
            >
              {CATEGORY_LABELS[c]}
            </button>
          ))}
        </div>
      </div>
      {allowRecurringChoice && (
        <label className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3">
          <span>
            <span className="block font-medium">Tous les mois</span>
            <span className="text-sm text-ink-muted">Sinon, dépense ponctuelle pour ce mois uniquement</span>
          </span>
          <input
            type="checkbox"
            className="size-5 accent-forest"
            checked={recurring}
            onChange={(e) => setRecurring(e.target.checked)}
          />
        </label>
      )}
      <div className="flex gap-3 pt-1">
        {onDelete && (
          <button type="button" className="btn bg-white text-danger" onClick={onDelete} disabled={pending}>
            Supprimer
          </button>
        )}
        <button className="btn-primary flex-1" disabled={pending}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

export type AccountFormValue = {
  name: string;
  institution: string;
  kind: AccountKind;
  balanceCents?: number;
  trackDebits: boolean;
};

export function AccountForm({
  initial,
  submitLabel,
  onSubmit,
  onDelete,
  pending,
}: {
  initial?: Partial<Account>;
  submitLabel: string;
  onSubmit: (v: AccountFormValue) => void;
  onDelete?: () => void;
  pending?: boolean;
}) {
  const [institution, setInstitution] = useState(initial?.institution ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [kind, setKind] = useState<AccountKind>((initial?.kind as AccountKind) ?? "checking");
  const [balance, setBalance] = useState("");
  const [trackDebits, setTrackDebits] = useState(initial?.trackDebits ?? kind === "checking");
  const isNew = !initial?.id;
  const balanceCents = balance ? parseAmountToCents(balance) : undefined;
  const errs = useShowErrors();
  const errors = {
    institution: institution.trim() ? null : "Indique l'établissement",
    name: name.trim() ? null : "Indique le nom du compte",
    balance: balanceCents === null ? "Montant invalide (ex. 1 250,00)" : null,
  };
  const valid = !errors.institution && !errors.name && !errors.balance;
  const bad = (f: keyof typeof errors) => !!errors[f] && errs.show(f);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return errs.submitAttempt();
        onSubmit({
          name: name.trim(),
          institution: institution.trim(),
          kind,
          trackDebits,
          ...(isNew && balanceCents != null ? { balanceCents } : {}),
        });
      }}
    >
      <div>
        <label className="label" htmlFor="institution">
          Établissement
        </label>
        <input
          id="institution"
          className={`field ${bad("institution") ? "border-danger" : ""}`}
          list="institutions"
          placeholder="Crédit Mutuel, Revolut…"
          aria-invalid={bad("institution")}
          aria-describedby={bad("institution") ? "institution-error" : undefined}
          onBlur={errs.blur("institution")}
          value={institution}
          onChange={(e) => setInstitution(e.target.value)}
        />
        {bad("institution") && <FieldError id="institution-error">{errors.institution}</FieldError>}
        <datalist id="institutions">
          {INSTITUTION_SUGGESTIONS.map((i) => (
            <option key={i} value={i} />
          ))}
        </datalist>
      </div>
      <div>
        <label className="label" htmlFor="name">
          Nom du compte
        </label>
        <input
          id="name"
          className={`field ${bad("name") ? "border-danger" : ""}`}
          placeholder="Compte courant, Livret Bleu, Prêt immo 1…"
          aria-invalid={bad("name")}
          aria-describedby={bad("name") ? "name-error" : undefined}
          onBlur={errs.blur("name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        {bad("name") && <FieldError id="name-error">{errors.name}</FieldError>}
      </div>
      <div>
        <label className="label">Type</label>
        <div className="flex flex-wrap gap-2">
          {ACCOUNT_KINDS.map((k) => (
            <button
              type="button"
              key={k}
              onClick={() => {
                setKind(k);
                if (isNew) setTrackDebits(k === "checking");
              }}
              className={`rounded-full border px-3 py-1.5 text-sm ${
                kind === k ? "border-forest bg-forest text-cream" : "border-line bg-white text-ink-muted"
              }`}
            >
              {ACCOUNT_KIND_LABELS[k]}
            </button>
          ))}
        </div>
      </div>
      {isNew && (
        <div>
          <label className="label" htmlFor="balance">
            {kind === "loan" ? "Capital restant dû" : "Solde actuel"} <span className="font-normal">(optionnel)</span>
          </label>
          <input
            id="balance"
            className={`field tabular ${bad("balance") ? "border-danger" : ""}`}
            inputMode="decimal"
            placeholder="0"
            aria-invalid={bad("balance")}
            aria-describedby={bad("balance") ? "balance-error" : undefined}
            onBlur={errs.blur("balance")}
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
          />
          {bad("balance") && <FieldError id="balance-error">{errors.balance}</FieldError>}
        </div>
      )}
      <label className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3">
        <span>
          <span className="block font-medium">Suivi des prélèvements</span>
          <span className="text-sm text-ink-muted">Afficher ce compte dans la liste du mois</span>
        </span>
        <input
          type="checkbox"
          className="size-5 accent-forest"
          checked={trackDebits}
          onChange={(e) => setTrackDebits(e.target.checked)}
        />
      </label>
      <div className="flex gap-3 pt-1">
        {onDelete && (
          <button type="button" className="btn bg-white text-danger" onClick={onDelete} disabled={pending}>
            Archiver
          </button>
        )}
        <button className="btn-primary flex-1" disabled={pending}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

export function BalanceForm({
  account,
  onSubmit,
  pending,
}: {
  account: Account;
  onSubmit: (cents: number) => void;
  pending?: boolean;
}) {
  const [value, setValue] = useState(centsToInput(account.balanceCents));
  const cents = parseAmountToCents(value);
  const errs = useShowErrors();
  const error = amountError(value, cents);
  const bad = !!error && errs.show("bal");
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (cents === null) return errs.submitAttempt();
        onSubmit(cents);
      }}
    >
      <div>
        <label className="label" htmlFor="bal">
          {account.kind === "loan" ? "Capital restant dû" : "Nouveau solde"}
        </label>
        <div className="relative">
          <input
            id="bal"
            autoFocus
            className={`field pr-10 text-2xl font-semibold tabular ${bad ? "border-danger" : ""}`}
            inputMode="decimal"
            aria-invalid={bad}
            aria-describedby={bad ? "bal-error" : undefined}
            onBlur={errs.blur("bal")}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <span className="absolute top-1/2 right-4 -translate-y-1/2 text-ink-muted">€</span>
        </div>
        {bad && <FieldError id="bal-error">{error}</FieldError>}
      </div>
      <button className="btn-primary w-full" disabled={pending}>
        Enregistrer
      </button>
    </form>
  );
}
