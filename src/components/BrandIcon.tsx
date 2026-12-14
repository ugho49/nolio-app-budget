import { useRef, useState } from "react";
import { Building2, ChartLine, Coins, Home, ImagePlus, Landmark, PiggyBank, Trash2, Undo2, Users, Wallet, X } from "lucide-react";
import {
  siApple,
  siApplemusic,
  siAudible,
  siAuchan,
  siCarrefour,
  siClaude,
  siDeezer,
  siDropbox,
  siFnac,
  siGoogle,
  siIcloud,
  siIkea,
  siLidl,
  siLydia,
  siMistralai,
  siN26,
  siNetflix,
  siNotion,
  siOrange,
  siPaypal,
  siPlaystation,
  siRevolut,
  siSncf,
  siSpotify,
  siTwitch,
  siUber,
  siVinted,
  siWise,
  siYoutube,
  type SimpleIcon,
} from "simple-icons";
import { findBrand, type Brand, type BrandKind } from "../../shared/brands";
import type { AccountKind } from "../../shared/accounts";
import type { Category } from "../../shared/categories";
import { iconUrl, uploadIcon } from "../lib/icons";
import { CategoryIcon } from "./CategoryIcon";

/** Pictogrammes Simple Icons (CC0) des marques qui y figurent ; les autres ont une pastille à initiales. */
const GLYPHS: Record<string, SimpleIcon> = {
  apple: siApple,
  applemusic: siApplemusic,
  audible: siAudible,
  auchan: siAuchan,
  carrefour: siCarrefour,
  claude: siClaude,
  deezer: siDeezer,
  dropbox: siDropbox,
  fnac: siFnac,
  google: siGoogle,
  icloud: siIcloud,
  ikea: siIkea,
  lidl: siLidl,
  lydia: siLydia,
  mistral: siMistralai,
  n26: siN26,
  netflix: siNetflix,
  notion: siNotion,
  orange: siOrange,
  paypal: siPaypal,
  playstation: siPlaystation,
  revolut: siRevolut,
  sncf: siSncf,
  spotify: siSpotify,
  twitch: siTwitch,
  uber: siUber,
  vinted: siVinted,
  wise: siWise,
  youtube: siYoutube,
};

const TILE = "grid size-10 shrink-0 place-items-center overflow-hidden rounded-2xl";

/** Texte foncé sur les couleurs claires (Wise, Spotify…), blanc sinon. */
function isLight(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 160;
}

export function BrandTile({ brand, className = "" }: { brand: Brand; className?: string }) {
  const glyph = GLYPHS[brand.id];
  const fg = isLight(brand.color) ? "#252a28" : "#ffffff";
  return (
    <span className={`${TILE} ${className}`} style={{ background: brand.color, color: fg }} title={brand.name} aria-hidden>
      {glyph ? (
        <svg viewBox="0 0 24 24" className="size-5" fill="currentColor">
          <path d={glyph.path} />
        </svg>
      ) : (
        <span className={`font-bold tracking-tight ${brand.initials.length > 2 ? "text-[0.62rem]" : "text-sm"}`}>
          {brand.initials}
        </span>
      )}
    </span>
  );
}

/** Icône envoyée par l'utilisateur ; si l'image ne charge pas, on affiche le repli. */
function UploadedTile({ id, fallback, className = "" }: { id: string; fallback: React.ReactNode; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return (
    <img
      src={iconUrl(id)}
      alt=""
      loading="lazy"
      className={`size-10 shrink-0 rounded-2xl bg-white object-cover ${className}`}
      onError={() => setFailed(true)}
    />
  );
}

/** Icône d'un prélèvement : icône perso, sinon marque reconnue dans le libellé, sinon catégorie. */
export function DebitIcon({
  label,
  category,
  iconId,
  brandIcon = true,
  className = "",
}: {
  label: string;
  category: Category | string;
  iconId?: string | null;
  /** false = logo deviné retiré : icône de la catégorie. */
  brandIcon?: boolean;
  className?: string;
}) {
  const brand = brandIcon ? findBrand(label) : null;
  const fallback = brand ? <BrandTile brand={brand} className={className} /> : <CategoryIcon category={category} className={className} />;
  return iconId ? <UploadedTile id={iconId} fallback={fallback} className={className} /> : fallback;
}

const KIND_ICONS: Partial<Record<AccountKind, typeof Wallet>> = {
  checking: Wallet,
  joint: Users,
  savings: PiggyBank,
  life_insurance: Landmark,
  pea: ChartLine,
  brokerage: ChartLine,
  crypto: Coins,
  real_estate: Home,
  loan: Landmark,
};

/** Icône d'un compte : icône perso, sinon logo de la banque (nom de l'établissement), sinon type de compte. */
export function AccountIcon({
  institution,
  kind,
  iconId,
  className = "",
}: {
  institution: string;
  kind?: AccountKind | string;
  iconId?: string | null;
  className?: string;
}) {
  const brand = findBrand(institution, "bank") ?? findBrand(institution);
  const Generic = KIND_ICONS[kind as AccountKind] ?? Building2;
  const fallback = brand ? (
    <BrandTile brand={brand} className={className} />
  ) : (
    <span className={`${TILE} bg-mint-100 text-forest ${className}`}>
      <Generic className="size-5" strokeWidth={2} />
    </span>
  );
  return iconId ? <UploadedTile id={iconId} fallback={fallback} className={className} /> : fallback;
}

/** Petite icône du type de compte (courant, livret…), quand le logo de la banque est déjà affiché à côté. */
export function AccountKindIcon({ kind, className = "" }: { kind: AccountKind | string; className?: string }) {
  const Generic = KIND_ICONS[kind as AccountKind] ?? Building2;
  return (
    <span className={`grid size-9 shrink-0 place-items-center rounded-xl bg-mint-50 text-forest ${className}`}>
      <Generic className="size-[18px]" strokeWidth={2} />
    </span>
  );
}

/**
 * Champ « Icône » des formulaires : aperçu de l'icône actuelle (perso ou devinée),
 * bouton pour envoyer une image et pour revenir à l'icône automatique.
 */
export function IconField({
  value,
  onChange,
  preview,
  guessKind,
  guessText,
  brandIcon,
  onBrandIconChange,
}: {
  value: string | null;
  onChange: (iconId: string | null) => void;
  /** Si fourni : permet de retirer le logo deviné quand il est faux (icône de la catégorie à la place). */
  brandIcon?: boolean;
  onBrandIconChange?: (brandIcon: boolean) => void;
  /** Rendu de l'icône pour un iconId donné (null = automatique). */
  preview: (iconId: string | null) => React.ReactNode;
  guessKind: BrandKind | "any";
  guessText: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const detected = findBrand(guessText, guessKind === "any" ? undefined : guessKind);
  const guessed = brandIcon === false ? null : detected;
  const canToggleBrand = !value && !!detected && !!onBrandIconChange;

  return (
    <div>
      <span className="label">Icône</span>
      <div className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3">
        {preview(value)}
        <span className="min-w-0 flex-1 text-sm text-ink-muted">
          {value
            ? "Image perso"
            : guessed
              ? `Automatique : ${guessed.name}`
              : detected && brandIcon === false
                ? "Icône de la catégorie"
                : "Automatique"}
        </span>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setBusy(true);
            setError(null);
            try {
              onChange(await uploadIcon(file));
            } catch {
              setError("Impossible d'envoyer cette image (PNG, JPEG ou WebP).");
            } finally {
              setBusy(false);
            }
          }}
        />
        {canToggleBrand &&
          (brandIcon === false ? (
            <button type="button" className="btn-ghost px-2 py-2 text-sm" onClick={() => onBrandIconChange!(true)}>
              <Undo2 className="size-4" /> Logo
            </button>
          ) : (
            <button
              type="button"
              className="btn-ghost p-2"
              onClick={() => onBrandIconChange!(false)}
              aria-label={`Retirer le logo ${detected!.name}`}
              title="Ce n'est pas le bon logo : utiliser l'icône de la catégorie"
            >
              <X className="size-4" />
            </button>
          ))}
        {value && (
          <button type="button" className="btn-ghost p-2" onClick={() => onChange(null)} aria-label="Revenir à l'icône automatique">
            <Trash2 className="size-4" />
          </button>
        )}
        <button
          type="button"
          className="btn-soft gap-1 px-3 py-2 text-sm"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <ImagePlus className="size-4" /> {busy ? "Envoi…" : value ? "Changer" : "Image"}
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}
