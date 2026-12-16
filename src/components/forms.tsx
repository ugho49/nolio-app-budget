import { useState, type FocusEvent, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { CATEGORIES, CATEGORY_LABELS, guessCategory, isTransfer, type Category } from "../../shared/categories";
import { ACCOUNT_KINDS, ACCOUNT_KIND_LABELS, canTrackDebits, INSTITUTION_SUGGESTIONS, type AccountKind } from "../../shared/accounts";
import { formatCents, parseAmountToCents } from "../../shared/money";
import { loanSummary, MAX_LOAN_STEPS, type LoanTerms } from "../../shared/loans";
import { currentMonth, INTERVAL_LABELS, INTERVALS, monthLabel, monthShortLabel, shiftMonth } from "../../shared/month";
import type { Account } from "../../shared/types";
import { AccountIcon, IconField } from "./BrandIcon";
import { useInstitutions } from "../lib/queries";

const centsToInput = (c: number | null | undefined) =>
  c == null ? "" : (c / 100).toLocaleString("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 2, useGrouping: false });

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
  /** Petite ligne de détail facultative. */
  note?: string | null;
  dayOfMonth: number | null;
  lastDay: boolean;
  /** Null : montant pas encore connu (unique seulement). */
  amountCents: number | null;
  category: Category;
  /** Récurrent : fréquence et première échéance. */
  intervalMonths?: number;
  startMonth?: string;
  /** Unique : mois du prélèvement, ou null si la date n'est pas encore connue. */
  month?: string | null;
};

/**
 * Formulaire d'une ligne "15 - Orange - 29€".
 * - recurring : modèle récurrent (fréquence + première échéance)
 * - one_off : prélèvement unique ; jour vide = date inconnue
 * Montant vide = pas encore connu (ou variable pour un récurrent), compté 0 dans les totaux.
 * - entry : une ligne récurrente d'un mois donné (jour, libellé, montant, catégorie)
 */
export function DebitForm({
  mode,
  initial,
  defaultMonth,
  submitLabel,
  onSubmit,
  onDelete,
  pending,
}: {
  mode: "recurring" | "one_off" | "entry";
  initial?: Partial<DebitFormValue>;
  /** Mois proposé par défaut (mois affiché) pour la première échéance ou la date d'un unique. */
  defaultMonth?: string;
  submitLabel: string;
  onSubmit: (v: DebitFormValue) => void;
  onDelete?: () => void;
  pending?: boolean;
}) {
  const thisMonth = currentMonth();
  const baseMonth = defaultMonth && defaultMonth > thisMonth ? defaultMonth : thisMonth;
  const [label, setLabel] = useState(initial?.label ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [day, setDay] = useState(initial?.dayOfMonth ? String(initial.dayOfMonth) : "");
  const [lastDay, setLastDay] = useState(initial?.lastDay ?? false);
  const [amount, setAmount] = useState(centsToInput(initial?.amountCents));
  const [category, setCategory] = useState<Category>(initial?.category ?? "autre");
  const [categoryTouched, setCategoryTouched] = useState(!!initial?.category);
  const [intervalMonths, setIntervalMonths] = useState(initial?.intervalMonths ?? 1);
  const [startMonth, setStartMonth] = useState(initial?.startMonth ?? baseMonth);
  const [month, setMonth] = useState(initial?.month ?? baseMonth);

  const oneOff = mode === "one_off";
  const amountCents = parseAmountToCents(amount);
  // Montant facultatif : pas encore connu (unique), ou variable d'un mois à l'autre (récurrent, ex. péages).
  const amountUnknown = !amount.trim();
  const dayNum = day ? Number(day) : null;
  const dayInvalid = dayNum !== null && (dayNum < 1 || dayNum > 31);
  // Un unique sans jour (ni fin de mois) est à date inconnue : pas besoin de choisir le mois.
  const dated = !oneOff || dayNum !== null || lastDay;
  const errs = useShowErrors();
  const errors = {
    day: dayInvalid
      ? "Entre 1 et 31"
      : mode === "recurring" && !dayNum && !lastDay
        ? "Indique un jour, ou coche « Dernier jour du mois »"
        : null,
    label: label.trim() ? null : "Indique un libellé",
    amount: amountUnknown ? null : amountError(amount, amountCents),
  };
  const dayBad = dayInvalid || (!!errors.day && errs.show("day"));
  const valid = !errors.day && !errors.label && !errors.amount;

  const months = monthOptions(thisMonth, [startMonth, month]);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return errs.submitAttempt();
        const base = {
          label: label.trim(),
          note: note.trim() || null,
          dayOfMonth: lastDay ? null : dayNum,
          lastDay,
          amountCents: amountUnknown ? null : amountCents,
          category,
        };
        if (mode === "recurring") onSubmit({ ...base, intervalMonths, startMonth });
        else if (mode === "one_off") onSubmit({ ...base, month: dated ? month : null });
        else onSubmit(base);
      }}
    >
      <div>
        <label className="label" htmlFor="amount">
          Montant <span className="font-normal">(optionnel)</span>
        </label>
        <div className="relative">
          <input
            id="amount"
            className={`field pr-10 text-lg font-semibold tabular ${errors.amount && errs.show("amount") ? "border-danger" : ""}`}
            inputMode="decimal"
            placeholder={mode === "recurring" ? "Variable" : "Pas encore connu"}
            aria-invalid={!!errors.amount && errs.show("amount")}
            aria-describedby={errors.amount && errs.show("amount") ? "amount-error" : undefined}
            onBlur={errs.blur("amount")}
            value={amount}
            autoFocus={!initial?.label}
            onChange={(e) => setAmount(e.target.value)}
          />
          <span className="absolute top-1/2 right-4 -translate-y-1/2 text-ink-muted">€</span>
        </div>
        {errors.amount && errs.show("amount") && <FieldError id="amount-error">{errors.amount}</FieldError>}
        {mode === "recurring" && amountUnknown && (
          <p className="mt-1.5 text-xs text-ink-muted">
            Laisse vide si le montant change chaque mois : tu le renseigneras sur la ligne du mois quand tu le connaîtras.
          </p>
        )}
      </div>
      <div className="grid grid-cols-[1fr_5rem] gap-3">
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
            onChange={(e) => {
              setLabel(e.target.value);
              if (!categoryTouched) setCategory(guessCategory(e.target.value));
            }}
          />
          {errors.label && errs.show("label") && <FieldError id="label-error">{errors.label}</FieldError>}
        </div>
        <div>
          <label className="label" htmlFor="day">
            Jour
          </label>
          <input
            id="day"
            className={`field text-center disabled:opacity-50 ${dayBad ? "border-danger" : ""}`}
            inputMode="numeric"
            placeholder={lastDay ? "fin" : oneOff ? "?" : "1–31"}
            disabled={lastDay}
            aria-invalid={dayBad}
            aria-describedby={dayBad ? "day-error" : undefined}
            onBlur={errs.blur("day")}
            value={lastDay ? "" : day}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 2);
              // Refuse ce qui ne peut pas être un jour du mois (32+, 00) au lieu de bloquer le bouton en silence.
              if (digits.length === 2 && (Number(digits) < 1 || Number(digits) > 31)) return;
              setDay(digits);
            }}
          />
        </div>
      </div>
      <div className="-mt-2 space-y-1">
        {dayBad && <FieldError id="day-error">{errors.day}</FieldError>}
        <label className="flex w-fit items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-forest"
            checked={lastDay}
            onChange={(e) => {
              setLastDay(e.target.checked);
              if (e.target.checked) setDay("");
            }}
          />
          Dernier jour du mois
        </label>
        {!lastDay && dayNum !== null && dayNum >= 29 && dayNum <= 31 && (
          <p className="text-xs text-ink-muted">Les mois plus courts, il tombera le dernier jour du mois.</p>
        )}
        {oneOff && !dated && (
          <p className="text-xs text-ink-muted">
            Jour vide : date inconnue. Il reste dans le mois en cours, et passe au suivant tant qu'il n'est pas coché.
          </p>
        )}
      </div>
      {oneOff && dated && (
        <div>
          <label className="label" htmlFor="month">
            Mois
          </label>
          <select id="month" className="field" value={month} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label className="label" htmlFor="note">
          Détail <span className="font-normal">(optionnel)</span>
        </label>
        <input
          id="note"
          className="field"
          maxLength={140}
          placeholder="Fibre + mobile, échéance 3/10, réf. contrat…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      {mode === "recurring" && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="interval">
              Fréquence
            </label>
            <select
              id="interval"
              className="field"
              value={intervalMonths}
              onChange={(e) => setIntervalMonths(Number(e.target.value))}
            >
              {INTERVALS.map((n) => (
                <option key={n} value={n}>
                  {INTERVAL_LABELS[n]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="start">
              {intervalMonths === 1 ? "À partir de" : "Prochaine échéance"}
            </label>
            <select id="start" className="field" value={startMonth} onChange={(e) => setStartMonth(e.target.value)}>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthShortLabel(m)}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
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
                category === c ? "border-mint bg-mint-100 text-forest" : "border-line bg-surface text-ink-muted"
              }`}
            >
              {CATEGORY_LABELS[c]}
            </button>
          ))}
        </div>
      </div>
      {isTransfer(category) && (
        <p className="-mt-2 text-xs text-ink-muted">
          L'argent reste à toi : ce virement ne compte pas dans le total du mois.
        </p>
      )}
      <div className="flex gap-3 pt-1">
        {onDelete && (
          <button type="button" className="btn bg-surface text-danger" onClick={onDelete} disabled={pending}>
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

/** Mois proposés : du mois courant à deux ans, plus les mois déjà choisis s'ils sont passés. */
function monthOptions(from: string, extra: string[]) {
  const set = new Set(Array.from({ length: 25 }, (_, i) => shiftMonth(from, i)));
  for (const m of extra) set.add(m);
  return [...set].sort();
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
  const [trackDebits, setTrackDebits] = useState(initial?.trackDebits ?? (kind === "checking" || kind === "joint"));
  const isNew = !initial?.id;
  const { data: institutions } = useInstitutions();
  const suggestions = [...new Set([...(institutions ?? []).map((i) => i.name), ...INSTITUTION_SUGGESTIONS])];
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
          trackDebits: trackDebits && canTrackDebits(kind),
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
        {!isNew && (
          <p className="mt-1.5 text-xs text-ink-muted">
            Changer ce nom déplace le compte vers cet établissement. Pour renommer l'établissement ou changer son
            icône, utilise le crayon à côté de son nom dans Comptes.
          </p>
        )}
        <datalist id="institutions">
          {suggestions.map((i) => (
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
                if (isNew) setTrackDebits(k === "checking" || k === "joint");
              }}
              className={`rounded-full border px-3 py-1.5 text-sm ${
                kind === k ? "border-forest bg-forest text-cream" : "border-line bg-surface text-ink-muted"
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
      {canTrackDebits(kind) && (
        <label className="flex items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3">
          <span>
            <span className="block font-medium">Suivi des prélèvements</span>
            <span className="text-sm text-ink-muted">
              {trackDebits || isNew
                ? "Afficher ce compte dans la liste du mois"
                : "Désactivé : les prélèvements saisis sont conservés mais n'apparaissent plus dans le mois"}
            </span>
          </span>
          <input
            type="checkbox"
            className="size-5 accent-forest"
            checked={trackDebits}
            onChange={(e) => setTrackDebits(e.target.checked)}
          />
        </label>
      )}
      <div className="flex gap-3 pt-1">
        {onDelete && (
          <button type="button" className="btn bg-surface text-danger" onClick={onDelete} disabled={pending}>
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

export type InstitutionFormValue = { name: string; iconId: string | null };

/** Nom et icône d'un établissement : valent pour tous ses comptes. */
export function InstitutionForm({
  initial,
  onSubmit,
  pending,
  error,
}: {
  initial: InstitutionFormValue;
  onSubmit: (v: InstitutionFormValue) => void;
  pending?: boolean;
  error?: string | null;
}) {
  const [name, setName] = useState(initial.name);
  const [iconId, setIconId] = useState<string | null>(initial.iconId);
  const errs = useShowErrors();
  const nameError = name.trim() ? null : "Indique le nom de l'établissement";
  const bad = !!nameError && errs.show("name");

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (nameError) return errs.submitAttempt();
        onSubmit({ name: name.trim(), iconId });
      }}
    >
      <div>
        <label className="label" htmlFor="institution-name">
          Nom
        </label>
        <input
          id="institution-name"
          className={`field ${bad ? "border-danger" : ""}`}
          aria-invalid={bad}
          onBlur={errs.blur("name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        {bad && <FieldError id="institution-name-error">{nameError}</FieldError>}
        {error && <FieldError id="institution-error">{error}</FieldError>}
      </div>
      <IconField
        value={iconId}
        onChange={setIconId}
        guessKind="bank"
        guessText={name}
        preview={(id) => <AccountIcon institution={name} iconId={id} />}
      />
      <button className="btn-primary w-full" disabled={pending}>
        Enregistrer
      </button>
    </form>
  );
}

const MONTH_NAMES = Array.from({ length: 12 }, (_, i) =>
  new Date(2024, i, 1).toLocaleDateString("fr-FR", { month: "long" }),
);

/** « 3,45 » → 3450 (millièmes de pour cent) ; null si illisible. */
function parseRateMilli(raw: string): number | null {
  const cleaned = raw.replace(/[%\s]/g, "").replace(",", ".");
  if (!/^\d{1,2}(\.\d{1,3})?$/.test(cleaned)) return null;
  return Math.round(parseFloat(cleaned) * 1000);
}
const rateToInput = (milli: number | undefined) =>
  milli === undefined ? "" : (milli / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 3 });

/** Caractéristiques d'un prêt : le capital restant dû se calcule ensuite tout seul, chaque mois. */
export function LoanForm({
  initial,
  onSubmit,
  onDelete,
  pending,
}: {
  initial?: LoanTerms | null;
  onSubmit: (v: LoanTerms) => void;
  onDelete?: () => void;
  pending?: boolean;
}) {
  const thisMonth = currentMonth();
  const [principal, setPrincipal] = useState(centsToInput(initial?.principalCents));
  const [rate, setRate] = useState(rateToInput(initial?.annualRateMilli));
  const [years, setYears] = useState(initial ? String(Math.floor(initial.durationMonths / 12)) : "");
  const [extraMonths, setExtraMonths] = useState(initial ? String(initial.durationMonths % 12 || "") : "");
  const [startYear, setStartYear] = useState(Number((initial?.startMonth ?? thisMonth).slice(0, 4)));
  const [startMonthNum, setStartMonthNum] = useState(Number((initial?.startMonth ?? thisMonth).slice(5, 7)));
  const [insurance, setInsurance] = useState(initial?.insuranceCents ? centsToInput(initial.insuranceCents) : "");
  const [steps, setSteps] = useState(
    (initial?.steps ?? []).map((s) => ({ months: String(s.months), payment: centsToInput(s.paymentCents) })),
  );
  const errs = useShowErrors();

  const principalCents = parseAmountToCents(principal);
  const rateMilli = parseRateMilli(rate);
  const durationMonths = (Number(years) || 0) * 12 + (Number(extraMonths) || 0);
  const insuranceCents = insurance.trim() ? parseAmountToCents(insurance) : 0;
  const startMonth = `${startYear}-${String(startMonthNum).padStart(2, "0")}`;
  const parsedSteps = steps.map((s) => ({ months: Number(s.months) || 0, paymentCents: parseAmountToCents(s.payment) }));
  const stepsTotal = parsedSteps.reduce((n, p) => n + p.months, 0);
  const errors = {
    principal: principalCents !== null && principalCents > 0 ? null : "Indique le capital emprunté",
    rate: rateMilli !== null && rateMilli <= 30_000 ? null : "Taux invalide (ex. 3,45)",
    duration: durationMonths >= 1 && durationMonths <= 600 ? null : "Indique la durée",
    insurance: insuranceCents !== null && insuranceCents >= 0 ? null : "Montant invalide (ex. 25,50)",
    steps: parsedSteps.some((s) => s.months < 1 || s.paymentCents === null || s.paymentCents <= 0)
      ? "Indique la durée et la mensualité de chaque palier"
      : durationMonths >= 1 && stepsTotal > durationMonths
        ? `Les paliers durent ${stepsTotal} mois, plus que la durée du prêt (${durationMonths} mois)`
        : null,
  };
  const valid = Object.values(errors).every((e) => !e);
  const terms: LoanTerms | null = valid
    ? {
        principalCents: principalCents!,
        annualRateMilli: rateMilli!,
        durationMonths,
        startMonth,
        insuranceCents: insuranceCents!,
        steps: parsedSteps.map((p) => ({ months: p.months, paymentCents: p.paymentCents! })),
      }
    : null;
  const preview = terms && loanSummary(terms, thisMonth);
  const show = (f: keyof typeof errors) => !!errors[f] && errs.show(f);
  const years_ = Array.from({ length: 41 }, (_, i) => Number(thisMonth.slice(0, 4)) - 35 + i);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!terms) return errs.submitAttempt();
        onSubmit(terms);
      }}
    >
      <div>
        <label className="label" htmlFor="principal">
          Capital emprunté
        </label>
        <div className="relative">
          <input
            id="principal"
            className={`field pr-10 text-lg font-semibold tabular ${show("principal") ? "border-danger" : ""}`}
            inputMode="decimal"
            placeholder="200 000"
            autoFocus={!initial}
            onBlur={errs.blur("principal")}
            value={principal}
            onChange={(e) => setPrincipal(e.target.value)}
          />
          <span className="absolute top-1/2 right-4 -translate-y-1/2 text-ink-muted">€</span>
        </div>
        {show("principal") && <FieldError id="principal-error">{errors.principal}</FieldError>}
      </div>
      <div className="grid grid-cols-[1fr_1.4fr] gap-3">
        <div>
          <label className="label" htmlFor="rate">
            Taux annuel
          </label>
          <div className="relative">
            <input
              id="rate"
              className={`field pr-9 tabular ${show("rate") ? "border-danger" : ""}`}
              inputMode="decimal"
              placeholder="3,45"
              onBlur={errs.blur("rate")}
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
            <span className="absolute top-1/2 right-4 -translate-y-1/2 text-ink-muted">%</span>
          </div>
        </div>
        <div>
          <span className="label">Durée</span>
          <div className="grid grid-cols-2 gap-2">
            <div className="relative">
              <input
                aria-label="Années"
                className={`field pr-10 tabular ${show("duration") ? "border-danger" : ""}`}
                inputMode="numeric"
                placeholder="20"
                onBlur={errs.blur("duration")}
                value={years}
                onChange={(e) => setYears(e.target.value.replace(/\D/g, "").slice(0, 2))}
              />
              <span className="absolute top-1/2 right-3 -translate-y-1/2 text-sm text-ink-muted">ans</span>
            </div>
            <div className="relative">
              <input
                aria-label="Mois en plus"
                className="field pr-11 tabular"
                inputMode="numeric"
                placeholder="0"
                value={extraMonths}
                onChange={(e) => setExtraMonths(e.target.value.replace(/\D/g, "").slice(0, 2))}
              />
              <span className="absolute top-1/2 right-3 -translate-y-1/2 text-sm text-ink-muted">mois</span>
            </div>
          </div>
        </div>
      </div>
      {(show("rate") || show("duration")) && <FieldError id="loan-error">{errors.rate ?? errors.duration}</FieldError>}
      <div>
        <span className="label">Première échéance</span>
        <div className="grid grid-cols-[1.4fr_1fr] gap-3">
          <select
            aria-label="Mois de la première échéance"
            className="field"
            value={startMonthNum}
            onChange={(e) => setStartMonthNum(Number(e.target.value))}
          >
            {MONTH_NAMES.map((m, i) => (
              <option key={m} value={i + 1}>
                {m.charAt(0).toUpperCase() + m.slice(1)}
              </option>
            ))}
          </select>
          <select
            aria-label="Année de la première échéance"
            className="field"
            value={startYear}
            onChange={(e) => setStartYear(Number(e.target.value))}
          >
            {years_.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="insurance">
          Assurance emprunteur <span className="font-normal">(optionnel, par mois)</span>
        </label>
        <div className="relative">
          <input
            id="insurance"
            className={`field pr-10 tabular ${show("insurance") ? "border-danger" : ""}`}
            inputMode="decimal"
            placeholder="0"
            onBlur={errs.blur("insurance")}
            value={insurance}
            onChange={(e) => setInsurance(e.target.value)}
          />
          <span className="absolute top-1/2 right-4 -translate-y-1/2 text-ink-muted">€</span>
        </div>
        {show("insurance") && <FieldError id="insurance-error">{errors.insurance}</FieldError>}
      </div>
      <div>
        <span className="label">
          Paliers <span className="font-normal">(prêt lissé ou modulable)</span>
        </span>
        {steps.length === 0 ? (
          <p className="text-xs text-ink-muted">
            Si ta mensualité change en cours de prêt (prêt lissé avec un autre crédit, prêt à paliers), ajoute les paliers
            de ton tableau d'amortissement.
          </p>
        ) : (
          <div className="space-y-2">
            {steps.map((st, i) => {
              const from = shiftMonth(startMonth, parsedSteps.slice(0, i).reduce((n, p) => n + p.months, 0));
              const months = Number(st.months) || 0;
              return (
                <div key={i}>
                  <div className="grid grid-cols-[1fr_1.3fr_auto] gap-2">
                    <div className="relative">
                      <input
                        aria-label={`Nombre d'échéances du palier ${i + 1}`}
                        className="field pr-12 tabular"
                        inputMode="numeric"
                        placeholder="180"
                        value={st.months}
                        onChange={(e) =>
                          setSteps(steps.map((s, j) => (j === i ? { ...s, months: e.target.value.replace(/\D/g, "").slice(0, 3) } : s)))
                        }
                      />
                      <span className="absolute top-1/2 right-3 -translate-y-1/2 text-sm text-ink-muted">mois</span>
                    </div>
                    <div className="relative">
                      <input
                        aria-label={`Mensualité hors assurance du palier ${i + 1}`}
                        className="field pr-10 tabular"
                        inputMode="decimal"
                        placeholder="Mensualité"
                        value={st.payment}
                        onChange={(e) => setSteps(steps.map((s, j) => (j === i ? { ...s, payment: e.target.value } : s)))}
                      />
                      <span className="absolute top-1/2 right-4 -translate-y-1/2 text-ink-muted">€</span>
                    </div>
                    <button
                      type="button"
                      className="btn-ghost p-2"
                      aria-label={`Supprimer le palier ${i + 1}`}
                      onClick={() => setSteps(steps.filter((_, j) => j !== i))}
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  {months > 0 && (
                    <p className="mt-1 text-xs text-ink-muted">
                      De {monthLabel(from).toLowerCase()} à {monthLabel(shiftMonth(from, months - 1)).toLowerCase()}
                    </p>
                  )}
                </div>
              );
            })}
            <p className="text-xs text-ink-muted">
              Mensualités hors assurance (capital + intérêts) : un simple changement d'assurance n'est pas un nouveau
              palier. Tu peux omettre le dernier palier : Nolio calcule alors la mensualité qui solde le prêt à la date
              prévue. La dernière échéance est ajustée de quelques centimes, comme sur le tableau de la banque.
            </p>
          </div>
        )}
        {steps.length < MAX_LOAN_STEPS && (
          <button
            type="button"
            className="btn-soft mt-2 px-3 py-1.5 text-sm"
            onClick={() => setSteps([...steps, { months: "", payment: "" }])}
          >
            <Plus className="size-4" /> Ajouter un palier
          </button>
        )}
        {steps.length > 0 && errors.steps && errs.show("steps") && <FieldError id="steps-error">{errors.steps}</FieldError>}
      </div>
      {preview && (
        <div className="rounded-2xl bg-mint-50 p-4 text-sm">
          <div className="flex justify-between">
            <span className="text-ink-muted">Mensualité</span>
            <span className="font-semibold tabular">
              {formatCents(preview.monthlyTotalCents)}
              {terms!.insuranceCents > 0 && <span className="font-normal text-ink-muted"> dont {formatCents(terms!.insuranceCents)} d'assurance</span>}
            </span>
          </div>
          {preview.nextChange && (
            <div className="mt-1 flex justify-between">
              <span className="text-ink-muted">À partir de {monthLabel(preview.nextChange.month).toLowerCase()}</span>
              <span className="font-semibold tabular">{formatCents(preview.nextChange.paymentCents + terms!.insuranceCents)}</span>
            </div>
          )}
          <div className="mt-1 flex justify-between">
            <span className="text-ink-muted">Capital restant dû ce mois-ci</span>
            <span className="font-semibold tabular">{formatCents(preview.remainingCents)}</span>
          </div>
          <p className="mt-2 text-xs text-ink-muted">
            Compare avec ton tableau d'amortissement : si les mensualités hors assurance correspondent, le capital restant dû sera juste.
          </p>
        </div>
      )}
      <button className="btn-primary w-full" disabled={pending}>
        Enregistrer
      </button>
      {onDelete && (
        <button type="button" className="btn w-full bg-surface text-danger" onClick={onDelete} disabled={pending}>
          Ne plus calculer automatiquement
        </button>
      )}
    </form>
  );
}
