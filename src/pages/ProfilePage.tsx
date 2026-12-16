import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { Bell, LogOut, Moon, Smartphone, Sun } from "lucide-react";
import { api } from "../lib/api";
import { useMe } from "../lib/queries";
import { Mascot } from "../components/Mascot";
import { Bone } from "../components/Skeleton";
import { useThemePreference, type ThemePreference } from "../lib/theme";
import { usePushNotifications, type PushStatus } from "../lib/push";

const THEMES: { id: ThemePreference; label: string; icon: typeof Sun }[] = [
  { id: "light", label: "Clair", icon: Sun },
  { id: "dark", label: "Sombre", icon: Moon },
  { id: "system", label: "Système", icon: Smartphone },
];

export function ProfilePage() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [theme, setTheme] = useThemePreference();
  const logout = async () => {
    await api("/auth/logout", { method: "POST" });
    qc.clear();
    navigate("/login");
  };
  return (
    <div className="space-y-4 pt-2">
      <section className="card flex items-center gap-4 p-5">
        <Mascot mood="calm" className="h-24" />
        {me ? (
          <div className="min-w-0">
            <div className="text-lg font-semibold">{me.name ?? "Moi"}</div>
            <div className="truncate text-sm text-ink-muted">{me.email}</div>
          </div>
        ) : (
          <div className="min-w-0 flex-1 space-y-2.5" aria-busy="true">
            <Bone className="h-5 w-32" />
            <Bone className="h-3.5 w-48" />
          </div>
        )}
      </section>
      <section className="card p-5">
        <h2 className="font-semibold">Apparence</h2>
        <p className="mt-0.5 text-sm text-ink-muted">« Système » suit le mode clair ou sombre de ton téléphone.</p>
        <div className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-mint-50 p-1 text-sm font-medium" role="radiogroup" aria-label="Apparence">
          {THEMES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              role="radio"
              aria-checked={theme === id}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
                theme === id ? "bg-surface text-forest shadow-soft dark:bg-forest/15" : "text-ink-muted"
              }`}
              onClick={() => setTheme(id)}
            >
              <Icon className="size-4" /> {label}
            </button>
          ))}
        </div>
      </section>
      <NotificationsSection />
      <section className="card p-5 text-sm text-ink-muted">
        <h2 className="mb-1 font-semibold text-ink">Installer l'app</h2>
        Sur iPhone : bouton Partager puis « Sur l'écran d'accueil ». Sur Android : menu ⋮ puis « Installer l'application ».
      </section>
      <button className="btn w-full bg-surface text-danger" onClick={logout}>
        <LogOut className="size-4" /> Se déconnecter
      </button>
    </div>
  );
}

const PUSH_HINTS: Partial<Record<PushStatus, string>> = {
  install: "Sur iPhone, les notifications ne marchent que dans l'app ajoutée à l'écran d'accueil (voir ci-dessous).",
  unsupported: "Ce navigateur ne gère pas les notifications. Ouvre Nolio depuis l'app installée sur ton téléphone.",
  denied: "Notifications refusées : autorise-les pour Nolio dans les réglages du téléphone, puis reviens ici.",
};

/** Notification à la clôture : abonnement de cet appareil au push. */
function NotificationsSection() {
  const push = usePushNotifications();
  const available = push.status === "on" || push.status === "off";
  const hint = PUSH_HINTS[push.status];
  return (
    <section className="card p-5">
      <label className={`flex items-center justify-between gap-3 ${available ? "" : "opacity-60"}`}>
        <span>
          <span className="flex items-center gap-1.5 font-semibold">
            <Bell className="size-4 text-forest" /> Notifications
          </span>
          <span className="mt-0.5 block text-sm text-ink-muted">
            Le solde de tes PEA chaque soir de bourse, après la clôture.
          </span>
        </span>
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-forest"
          checked={push.status === "on"}
          disabled={!available || push.busy}
          onChange={(e) => (e.target.checked ? push.enable() : push.disable())}
        />
      </label>
      {hint && <p className="mt-3 text-sm text-ink-muted">{hint}</p>}
      {push.error && (
        <p className="mt-3 text-sm text-danger" role="alert">
          {push.error}
        </p>
      )}
      {push.status === "on" && (
        <button className="btn-soft mt-3 w-full py-2 text-sm" disabled={push.busy} onClick={push.test}>
          Envoyer une notification d'essai
        </button>
      )}
    </section>
  );
}
