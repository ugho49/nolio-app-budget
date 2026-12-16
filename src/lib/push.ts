import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "./api";

/**
 * État des notifications push sur cet appareil :
 * - install : iPhone / iPad dans Safari, le push n'existe que pour l'app ajoutée à l'écran d'accueil ;
 * - unsupported : navigateur sans Web Push (ou sans service worker, comme en dev) ;
 * - denied : notifications refusées dans les réglages du téléphone ;
 * - off / on : abonnement absent ou actif.
 */
export type PushStatus = "loading" | "install" | "unsupported" | "denied" | "off" | "on";

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

async function registration() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

/** Clé VAPID base64url → octets (tous les Safari n'acceptent pas la chaîne directement). */
function keyBytes(b64url: string) {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
}

const saveSubscription = (sub: PushSubscription) => api("/push/subscription", { method: "PUT", json: sub.toJSON() });

export function usePushNotifications() {
  const [status, setStatus] = useState<PushStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const reg = await registration();
      let next: PushStatus;
      if (!reg) next = isIos() && !standalone() ? "install" : "unsupported";
      else if (Notification.permission === "denied") next = "denied";
      else {
        const sub = await reg.pushManager.getSubscription();
        // Réenvoyé à chaque visite : le serveur a pu l'oublier (expiré, autre compte connecté entre-temps).
        if (sub) await saveSubscription(sub).catch(() => {});
        next = sub ? "on" : "off";
      }
      if (!cancelled) setStatus(next);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const run = useCallback(async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 503
          ? "Les notifications ne sont pas encore configurées sur le serveur."
          : "Impossible de modifier les notifications. Réessaie dans un instant.",
      );
    } finally {
      setBusy(false);
    }
  }, []);

  const enable = () =>
    run(async () => {
      const reg = await registration();
      if (!reg) return;
      // Doit suivre directement le toucher : Safari ne demande la permission que sur un geste.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        return;
      }
      const { publicKey } = await api<{ publicKey: string }>("/push/key");
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      await saveSubscription(sub);
      setStatus("on");
      await api("/push/test", { method: "POST" });
    });

  const disable = () =>
    run(async () => {
      const sub = await (await registration())?.pushManager.getSubscription();
      if (sub) {
        await api("/push/subscription", { method: "DELETE", json: { endpoint: sub.endpoint } }).catch(() => {});
        await sub.unsubscribe();
      }
      setStatus("off");
    });

  const test = () =>
    run(async () => {
      await api("/push/test", { method: "POST" });
    });

  return { status, error, busy, enable, disable, test };
}
