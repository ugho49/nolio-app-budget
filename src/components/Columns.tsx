import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { masonry } from "../lib/masonry";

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
 * Une colonne sur mobile ; deux sur desktop. Les cartes gardent leur ordre de lecture et vont chacune
 * sous la colonne la plus courte : un petit compte se range sous un autre petit compte au lieu de
 * laisser un grand vide à côté d'un long.
 */
export function Columns({ children }: { children: React.ReactNode[] }) {
  const desktop = useIsDesktop();
  const nodes = useRef(new Map<number, HTMLDivElement>());
  const [placement, setPlacement] = useState<number[]>([]);

  useLayoutEffect(() => {
    if (!desktop) return;
    // Les deux colonnes ont la même largeur : la hauteur d'une carte ne dépend pas de sa colonne.
    const update = () => {
      const heights = children.map((_, i) => nodes.current.get(i)?.offsetHeight ?? 0);
      const next = masonry(heights);
      setPlacement((prev) => (prev.length === next.length && prev.every((c, i) => c === next[i]) ? prev : next));
    };
    update();
    const ro = new ResizeObserver(update);
    nodes.current.forEach((n) => ro.observe(n));
    return () => ro.disconnect();
  });

  if (!desktop) return <div className="space-y-4">{children}</div>;
  const colOf = (i: number) => placement[i] ?? i % 2;
  return (
    <div className="grid grid-cols-2 items-start gap-4">
      {[0, 1].map((col) => (
        <div key={col} className="space-y-4">
          {children.map((child, i) =>
            colOf(i) === col ? (
              <div
                key={i}
                ref={(n) => {
                  if (n) nodes.current.set(i, n);
                  else nodes.current.delete(i);
                }}
              >
                {child}
              </div>
            ) : null,
          )}
        </div>
      ))}
    </div>
  );
}
