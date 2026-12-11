import { NavLink, Outlet, Navigate } from "react-router";
import { CalendarCheck, LayoutGrid, PieChart, UserRound } from "lucide-react";
import { useMe } from "../lib/queries";
import { ApiError } from "../lib/api";
import { EmptyState, Mascot } from "./Mascot";

const TABS = [
  { to: "/", label: "Mois", icon: CalendarCheck },
  { to: "/patrimoine", label: "Patrimoine", icon: PieChart },
  { to: "/comptes", label: "Comptes", icon: LayoutGrid },
  { to: "/profil", label: "Profil", icon: UserRound },
];

export function Layout() {
  const me = useMe();
  if (me.isPending) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Mascot mood="calm" className="h-28 animate-pulse" />
      </div>
    );
  }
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

  const user = me.data;
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col">
      <header className="pt-safe flex items-center justify-between px-5 pb-2">
        <img src="/brand/wordmark.png" alt="nolio" className="h-7" />
        <NavLink to="/profil" className="size-10 overflow-hidden rounded-full bg-mint-100 ring-2 ring-white">
          <img
            src={user.avatarUrl ?? "/brand/avatar.webp"}
            alt=""
            referrerPolicy="no-referrer"
            className="size-full object-cover"
          />
        </NavLink>
      </header>
      <main className="flex-1 px-4 pb-28">
        <Outlet />
      </main>
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line/70 bg-cream/90 backdrop-blur">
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
