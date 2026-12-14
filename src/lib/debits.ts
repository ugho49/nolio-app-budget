import { api } from "./api";
import type { DebitFormValue } from "../components/forms";
import type { MonthEntry } from "../../shared/types";
import { currentMonth } from "../../shared/month";

const fields = (v: DebitFormValue) => ({
  label: v.label,
  dayOfMonth: v.dayOfMonth,
  lastDay: v.lastDay,
  amountCents: v.amountCents,
  category: v.category,
  iconId: v.iconId ?? null,
});

/** Crée un prélèvement récurrent (modèle) ou unique (ligne du mois choisi, ou du mois courant si date inconnue). */
export function createDebit(accountId: string, mode: "recurring" | "one_off", v: DebitFormValue) {
  if (mode === "recurring") {
    return api(`/accounts/${accountId}/recurring`, {
      method: "POST",
      json: { ...fields(v), intervalMonths: v.intervalMonths, startMonth: v.startMonth },
    });
  }
  return api(`/months/${v.month ?? currentMonth()}/entries`, { method: "POST", json: { ...fields(v), accountId } });
}

/** Modifie une ligne d'un mois ; un unique peut changer de mois (ou perdre sa date). */
export function updateEntry(entry: MonthEntry, v: DebitFormValue) {
  // Sans date, un unique pas encore passé vit dans le mois courant (il s'y reporte) ; déjà passé, il reste où il est.
  const move = entry.kind === "one_off" ? { month: v.month ?? (entry.doneAt ? entry.month : currentMonth()) } : {};
  return api(`/entries/${entry.id}`, { method: "PATCH", json: { ...fields(v), ...move } });
}

/** Valeurs initiales du formulaire pour une ligne existante. */
export function entryToForm(e: MonthEntry): Partial<DebitFormValue> {
  return { ...e, month: e.kind === "one_off" && (e.dayOfMonth || e.lastDay) ? e.month : null };
}

/** "le 15", "fin de mois", "date inconnue". */
export function dayText(e: { dayOfMonth: number | null; lastDay: boolean }, effective: number | null) {
  if (e.lastDay) return "fin de mois";
  return effective ? `le ${effective}` : "date inconnue";
}
