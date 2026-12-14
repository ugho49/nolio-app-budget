import { useRegisterSW } from "virtual:pwa-register/react";
import { RefreshCw } from "lucide-react";

/** Une app installée sur l'écran d'accueil n'a pas de bouton « recharger » : on vérifie régulièrement. */
const CHECK_EVERY_MS = 30 * 60 * 1000;

/**
 * Petit bandeau en bas de l'écran quand une nouvelle version de Nolio est déployée.
 * Le nouveau service worker attend ; « Mettre à jour » l'active et recharge la page.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => {
        if (navigator.onLine) registration.update().catch(() => {});
      };
      setInterval(check, CHECK_EVERY_MS);
      // Rouvrir l'app (retour depuis l'écran d'accueil ou un autre onglet) relance aussi la vérification.
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") check();
      });
    },
  });

  if (!needRefresh) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 z-50 flex justify-center px-4 bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)+4.75rem)] lg:bottom-6"
    >
      <div className="flex items-center gap-3 rounded-full bg-forest py-1.5 pr-1.5 pl-4 text-sm text-cream shadow-lg">
        <span className="whitespace-nowrap">Nouvelle version</span>
        <button
          className="flex items-center gap-1.5 rounded-full bg-mint px-3 py-1.5 font-semibold whitespace-nowrap text-forest"
          onClick={() => updateServiceWorker(true)}
        >
          <RefreshCw className="size-4" /> Mettre à jour
        </button>
        <button className="px-1 text-cream/70" onClick={() => setNeedRefresh(false)} aria-label="Plus tard">
          ✕
        </button>
      </div>
    </div>
  );
}
