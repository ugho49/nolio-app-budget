import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router";
import { api } from "../lib/api";
import { Mascot, Wordmark } from "../components/Mascot";

const ERRORS: Record<string, string> = {
  forbidden: "Ce compte Google n'est pas autorisé sur cette instance de Nolio.",
  state: "La connexion a expiré, réessaie.",
  google: "Google n'a pas validé la connexion, réessaie.",
};

export function LoginPage() {
  const [params] = useSearchParams();
  const error = params.get("error");
  const config = useQuery({ queryKey: ["auth-config"], queryFn: () => api<{ devAuth: boolean }>("/auth/config") });
  const qc = useQueryClient();
  const navigate = useNavigate();
  const devLogin = async () => {
    await api("/auth/dev-login", { method: "POST" });
    await qc.invalidateQueries();
    navigate("/");
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <img src="/brand/logo.png" alt="nolio" className="h-14 dark:hidden" />
      {/* En sombre, le logo complet (tête vert foncé) se perdrait : logo texte seul, Noli est juste dessous. */}
      <Wordmark className="hidden h-12 dark:block" />
      <Mascot mood="hello" className="my-6 h-64" />
      <h1 className="text-2xl font-semibold tracking-tight">Ton budget, sous contrôle.</h1>
      <p className="mt-2 text-ink-muted">Tes prélèvements du mois et tout ton patrimoine, au même endroit.</p>
      {error && <p className="mt-4 rounded-2xl bg-danger-50 px-4 py-3 text-sm text-danger">{ERRORS[error] ?? "Erreur de connexion."}</p>}
      <a href="/api/auth/google" className="btn mt-8 w-full border border-line bg-surface text-ink shadow-soft">
        <GoogleIcon /> Continuer avec Google
      </a>
      {config.data?.devAuth && (
        <button className="btn-ghost mt-2 w-full text-sm" onClick={devLogin}>
          Connexion de développement
        </button>
      )}
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
