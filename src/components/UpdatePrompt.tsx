import { useRegisterSW } from "virtual:pwa-register/react";
import { useState } from "react";
import { RefreshCw } from "lucide-react";

/** Une app installée sur l'écran d'accueil n'a pas de bouton « recharger » : on vérifie régulièrement. */
const CHECK_EVERY_MS = 30 * 60 * 1000;

/**
 * Active la version en attente puis recharge la page.
 * On ne s'appuie pas sur l'événement « controlling » de Workbox : il ne recharge la page que dans certains cas
 * (page déjà contrôlée au démarrage, mise à jour détectée par cet onglet), et sur desktop le clic restait sans effet.
 */
async function applyUpdate() {
  const registration = await navigator.serviceWorker?.getRegistration();
  const waiting = registration?.waiting;
  // Plus rien en attente (déjà activée par un autre onglet) : recharger suffit à prendre la nouvelle version.
  if (!waiting) return window.location.reload();
  let reloaded = false;
  const reload = () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  };
  waiting.addEventListener("statechange", () => {
    if (waiting.state === "activated") reload();
  });
  navigator.serviceWorker.addEventListener("controllerchange", reload);
  waiting.postMessage({ type: "SKIP_WAITING" });
  // Filet de sécurité si le navigateur ne signale pas l'activation.
  setTimeout(reload, 3000);
}

/**
 * Petit bandeau en bas de l'écran quand une nouvelle version de Nolio est déployée.
 * Le nouveau service worker attend ; « Mettre à jour » l'active et recharge la page.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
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

  const [updating, setUpdating] = useState(false);

  if (!needRefresh) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 z-50 flex justify-center px-4 bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)+4.75rem)] lg:bottom-6"
    >
      <div className="flex items-center gap-3 rounded-full bg-forest py-1.5 pr-1.5 pl-4 text-sm text-cream shadow-lg">
        <span className="whitespace-nowrap">Nouvelle version</span>
        <button
          className="flex items-center gap-1.5 rounded-full bg-mint px-3 py-1.5 font-semibold whitespace-nowrap text-forest dark:text-cream"
          disabled={updating}
          onClick={() => {
            setUpdating(true);
            void applyUpdate();
          }}
        >
          <RefreshCw className={`size-4 ${updating ? "animate-spin" : ""}`} /> Mettre à jour
        </button>
        <button className="px-1 text-cream/70" onClick={() => setNeedRefresh(false)} aria-label="Plus tard">
          ✕
        </button>
      </div>
    </div>
  );
}
