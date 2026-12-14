import { useSyncExternalStore } from "react";

const DESKTOP = "(min-width: 1024px)";

function useIsDesktop() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(DESKTOP);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(DESKTOP).matches,
    () => false,
  );
}

/**
 * Une colonne sur mobile ; deux sur desktop, remplies en alternance (1 et 3 à gauche, 2 et 4 à droite)
 * pour garder l'ordre de lecture sans laisser de trous sous les cartes courtes.
 */
export function Columns({ children }: { children: React.ReactNode[] }) {
  const desktop = useIsDesktop();
  if (!desktop) return <div className="space-y-4">{children}</div>;
  return (
    <div className="grid grid-cols-2 items-start gap-4">
      {[0, 1].map((col) => (
        <div key={col} className="space-y-4">
          {children.filter((_, i) => i % 2 === col)}
        </div>
      ))}
    </div>
  );
}
