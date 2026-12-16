import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { currentMonth, daysInMonth, fullDateLabel, monthLabel, todayDay, type MonthKey } from "../../shared/month";

/** Date choisie : un jour précis, le dernier jour du mois, ou rien (date inconnue). */
export type DateValue = { month: MonthKey; day: number | null; lastDay: boolean };

const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"];

/** Décalage du 1er du mois dans une semaine qui commence le lundi. */
function firstWeekday(month: MonthKey) {
  const [y, m] = month.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
}

/**
 * Champ date au clic : un bouton qui affiche la date et ouvre un petit calendrier en dessous.
 * - months : mois accessibles (triés) ; un seul mois = calendrier figé sur ce mois.
 * - allowUnknown : propose « Date inconnue » (prélèvement unique).
 */
export function DateField({
  id,
  label,
  value,
  months,
  allowUnknown,
  invalid,
  describedBy,
  onChange,
}: {
  id: string;
  label: string;
  value: DateValue;
  months: MonthKey[];
  allowUnknown?: boolean;
  invalid?: boolean;
  describedBy?: string;
  onChange: (v: DateValue) => void;
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(value.month);
  const known = value.day !== null || value.lastDay;
  const thisMonth = currentMonth();

  const text = value.lastDay
    ? `Dernier jour de ${monthLabel(value.month).toLowerCase()}`
    : value.day !== null
      ? capitalize(fullDateLabel(value.month, Math.min(value.day, daysInMonth(value.month)), thisMonth))
      : allowUnknown
        ? "Date inconnue"
        : "Choisir une date";

  const viewIndex = months.indexOf(view);
  const lead = firstWeekday(view);
  const count = daysInMonth(view);
  const isToday = (d: number) => view === thisMonth && d === todayDay();
  const selected = (d: number) =>
    view === value.month && (value.lastDay ? d === count : value.day !== null && d === Math.min(value.day, count));

  const pick = (v: DateValue) => {
    onChange(v);
    setOpen(false);
  };

  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <button
        id={id}
        type="button"
        aria-expanded={open}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onClick={() => {
          if (!open) setView(value.month);
          setOpen(!open);
        }}
        className={`field flex items-center justify-between gap-3 text-left ${invalid ? "border-danger" : ""} ${
          known ? "" : "text-ink-muted"
        }`}
      >
        <span className="truncate">{text}</span>
        <CalendarDays className="size-5 shrink-0 text-ink-muted" />
      </button>
      {open && (
        <div className="mt-2 rounded-2xl border border-line bg-surface p-3">
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              className="grid size-9 place-items-center rounded-full text-ink-muted hover:bg-ink/5 disabled:invisible"
              aria-label="Mois précédent"
              disabled={viewIndex <= 0}
              onClick={() => setView(months[viewIndex - 1])}
            >
              <ChevronLeft className="size-5" />
            </button>
            <span className="font-medium">{monthLabel(view)}</span>
            <button
              type="button"
              className="grid size-9 place-items-center rounded-full text-ink-muted hover:bg-ink/5 disabled:invisible"
              aria-label="Mois suivant"
              disabled={viewIndex < 0 || viewIndex >= months.length - 1}
              onClick={() => setView(months[viewIndex + 1])}
            >
              <ChevronRight className="size-5" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((w, i) => (
              <span key={i} className="py-1 text-xs font-medium text-ink-muted">
                {w}
              </span>
            ))}
            {Array.from({ length: lead }, (_, i) => (
              <span key={`pad-${i}`} />
            ))}
            {Array.from({ length: count }, (_, i) => i + 1).map((d) => (
              <button
                key={d}
                type="button"
                aria-label={fullDateLabel(view, d, "")}
                aria-pressed={selected(d)}
                onClick={() => pick({ month: view, day: d, lastDay: false })}
                className={`tabular grid aspect-square place-items-center rounded-full text-sm transition ${
                  selected(d)
                    ? "bg-forest font-semibold text-cream"
                    : isToday(d)
                      ? "font-semibold text-forest ring-1 ring-mint hover:bg-mint-50"
                      : "hover:bg-mint-50"
                }`}
              >
                {d}
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Chip active={value.lastDay && value.month === view} onClick={() => pick({ month: view, day: null, lastDay: true })}>
              Dernier jour du mois
            </Chip>
            {allowUnknown && (
              <Chip active={!known} onClick={() => pick({ month: value.month, day: null, lastDay: false })}>
                Date inconnue
              </Chip>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-sm ${
        active ? "border-mint bg-mint-100 text-forest" : "border-line bg-surface text-ink-muted"
      }`}
    >
      {children}
    </button>
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
