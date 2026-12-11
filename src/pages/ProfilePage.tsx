import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { LogOut } from "lucide-react";
import { api } from "../lib/api";
import { useMe } from "../lib/queries";
import { Mascot } from "../components/Mascot";

export function ProfilePage() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const logout = async () => {
    await api("/auth/logout", { method: "POST" });
    qc.clear();
    navigate("/login");
  };
  return (
    <div className="space-y-4 pt-2">
      <section className="card flex items-center gap-4 p-5">
        <Mascot mood="calm" className="h-24" />
        <div className="min-w-0">
          <div className="text-lg font-semibold">{me?.name ?? "Moi"}</div>
          <div className="truncate text-sm text-ink-muted">{me?.email}</div>
        </div>
      </section>
      <section className="card p-5 text-sm text-ink-muted">
        <h2 className="mb-1 font-semibold text-ink">Installer l'app</h2>
        Sur iPhone : bouton Partager puis « Sur l'écran d'accueil ». Sur Android : menu ⋮ puis « Installer l'application ».
      </section>
      <button className="btn w-full bg-white text-danger" onClick={logout}>
        <LogOut className="size-4" /> Se déconnecter
      </button>
    </div>
  );
}
