import { useEffect, useState } from "react";

/** Choix d'apparence du Profil. « system » suit le réglage de l'appareil (par défaut). */
export type ThemePreference = "light" | "dark" | "system";

/** Même clé et mêmes couleurs que le script en tête d'index.html (appliqué avant le premier rendu). */
const STORAGE_KEY = "nolio-theme";
/** Couleur de la barre d'état (meta theme-color) : le fond « cream » de chaque mode. */
const BAR_COLORS = { light: "#F4F4ED", dark: "#0F1714" } as const;

const media = () => window.matchMedia("(prefers-color-scheme: dark)");

export function getThemePreference(): ThemePreference {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === "light" || v === "dark") return v;
  } catch {
    // Stockage indisponible (navigation privée) : on suit le système.
  }
  return "system";
}

function resolve(pref: ThemePreference): "light" | "dark" {
  if (pref === "system") return media().matches ? "dark" : "light";
  return pref;
}

/** Pose la classe « dark » sur <html> et accorde la barre d'état. */
export function applyTheme(pref: ThemePreference = getThemePreference()) {
  const mode = resolve(pref);
  document.documentElement.classList.toggle("dark", mode === "dark");
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute("content", BAR_COLORS[mode]);
}

export function setThemePreference(pref: ThemePreference) {
  try {
    if (pref === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // Choix gardé pour la session seulement.
  }
  applyTheme(pref);
  window.dispatchEvent(new Event(EVENT));
}

const EVENT = "nolio-theme-change";

/** Suit le réglage de l'appareil quand le choix est « Système ». À appeler une fois au démarrage. */
export function watchSystemTheme() {
  applyTheme();
  media().addEventListener("change", () => {
    if (getThemePreference() === "system") applyTheme("system");
  });
}

/** Choix courant et setter, pour le sélecteur du Profil. */
export function useThemePreference() {
  const [pref, setPref] = useState<ThemePreference>(getThemePreference);
  useEffect(() => {
    const sync = () => setPref(getThemePreference());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return [pref, setThemePreference] as const;
}
