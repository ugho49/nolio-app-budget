import { CalendarClock, Repeat } from "lucide-react";

export type AddMode = "recurring" | "one_off";

/** Premier écran du « + » : récurrent ou unique. */
export function AddDebitChoice({ onChoose }: { onChoose: (mode: AddMode) => void }) {
  const choices = [
    {
      mode: "recurring" as const,
      Icon: Repeat,
      title: "Nouveau prélèvement récurrent",
      text: "Tous les mois, trimestres, ans… (loyer, abonnement, péages au montant variable)",
    },
    {
      mode: "one_off" as const,
      Icon: CalendarClock,
      title: "Nouveau prélèvement unique",
      text: "Une seule fois, à une date connue ou pas encore (rattrapage d'impôts, achat), même sans montant",
    },
  ];
  return (
    <div className="space-y-3">
      {choices.map(({ mode, Icon, title, text }) => (
        <button
          key={mode}
          type="button"
          onClick={() => onChoose(mode)}
          className="flex w-full items-center gap-4 rounded-2xl bg-surface p-4 text-left transition hover:bg-mint-50"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-mint-100 text-forest">
            <Icon className="size-5" />
          </span>
          <span>
            <span className="block font-medium">{title}</span>
            <span className="text-sm text-ink-muted">{text}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
