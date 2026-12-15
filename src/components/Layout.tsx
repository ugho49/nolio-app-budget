import { NavLink, Outlet, Navigate } from "react-router";
import { CalendarCheck, LayoutGrid, PieChart, UserRound } from "lucide-react";
import { useMe } from "../lib/queries";
import { ApiError } from "../lib/api";
import { EmptyState, Wordmark } from "./Mascot";
import { Bone } from "./Skeleton";

const TABS = [
  { to: "/", label: "Mois", icon: CalendarCheck },
  { to: "/patrimoine", label: "Patrimoine", icon: PieChart },
  { to: "/comptes", label: "Comptes", icon: LayoutGrid },
  { to: "/profil", label: "Profil", icon: UserRound },
];

export function Layout() {
  const me = useMe();
  if (me.error instanceof ApiError && me.error.status === 401) return <Navigate to="/login" replace />;
  if (me.isError) {
    return (
      <div className="mx-auto grid min-h-dvh max-w-md place-items-center p-6">
        <EmptyState mood="sleepy" title="Noli fait une petite sieste…">
          Impossible de joindre le serveur. Vérifie ta connexion et réessaie.
          <div className="mt-4">
            <button className="btn-primary" onClick={() => me.refetch()}>
              Réessayer
            </button>
          </div>
        </EmptyState>
      </div>
    );
  }

  // Pendant le chargement du profil, la coquille (onglets, logo) et la page s'affichent déjà : la page
  // lance ses requêtes en parallèle et montre son squelette au lieu d'un écran vide.
  const user = me.data;
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col lg:max-w-6xl lg:flex-row lg:gap-8 lg:px-6">
      {/* Desktop : barre latérale à gauche à la place des onglets du bas. */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-56 lg:shrink-0 lg:flex-col lg:py-8">
        <Wordmark className="mb-10 ml-3 h-8 self-start" />
        <nav className="flex flex-col gap-1">
          {TABS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-2xl px-3 py-2.5 font-medium transition ${
                  isActive ? "bg-mint-100 text-forest" : "text-ink-muted hover:bg-ink/5"
                }`
              }
            >
              <Icon className="size-5" />
              {label}
            </NavLink>
          ))}
        </nav>
        <NavLink to="/profil" className="mt-auto flex items-center gap-3 rounded-2xl px-3 py-2 hover:bg-ink/5">
          {user ? (
            <>
              <img
                src={user.avatarUrl ?? "/brand/avatar.webp"}
                alt=""
                referrerPolicy="no-referrer"
                className="size-9 rounded-full bg-mint-100 object-cover ring-2 ring-surface"
              />
              <span className="min-w-0 truncate text-sm font-medium">{user.name ?? user.email}</span>
            </>
          ) : (
            <>
              <Bone className="size-9 shrink-0" />
              <Bone className="h-3.5 w-28" />
            </>
          )}
        </NavLink>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="pt-safe flex items-center justify-between px-5 pb-2 lg:hidden">
          <Wordmark className="h-7" />
          <NavLink to="/profil" className="size-10 overflow-hidden rounded-full bg-mint-100 ring-2 ring-surface">
            {user ? (
              <img
                src={user.avatarUrl ?? "/brand/avatar.webp"}
                alt=""
                referrerPolicy="no-referrer"
                className="size-full object-cover"
              />
            ) : (
              <Bone className="size-full" />
            )}
          </NavLink>
        </header>
        <main className="flex-1 px-4 pb-28 lg:px-0 lg:pt-6 lg:pb-12">
          <Outlet />
        </main>
      </div>
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line/70 bg-cream/90 backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-4 px-3 pt-2">
          {TABS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 rounded-2xl py-1.5 text-[11px] font-medium transition ${
                  isActive ? "text-forest" : "text-ink-muted"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className={`grid h-8 w-14 place-items-center rounded-full ${isActive ? "bg-mint-100" : ""}`}>
                    <Icon className="size-5" />
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
