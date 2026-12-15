/**
 * Squelettes de chargement : la forme des cartes s'affiche tout de suite (réseau lent, rien en cache)
 * au lieu d'une page vide. Teinte `ink/10` : un voile sombre en clair, clair en sombre, sans couleur en dur.
 */

/** Une forme grise qui pulse (texte, montant, icône…). */
export function Bone({ className = "" }: { className?: string }) {
  // Pilule par défaut ; une forme passée en className (rounded-2xl…) la remplace.
  const shape = /\brounded-/.test(className) ? "" : "rounded-full";
  return <span aria-hidden className={`block animate-pulse bg-ink/10 ${shape} ${className}`} />;
}

/** Enveloppe annoncée aux lecteurs d'écran ; le contenu visuel est caché. */
function Loading({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={className} aria-busy="true" role="status">
      <span className="sr-only">Chargement…</span>
      {children}
    </div>
  );
}

/** Icône carrée d'un compte / établissement (même taille que AccountIcon). */
function IconBone() {
  return <Bone className="size-10 shrink-0 rounded-2xl" />;
}

const ROW_WIDTHS = ["w-32", "w-24", "w-40", "w-28", "w-36"];

/** Lignes d'une liste : icône, libellé (+ sous-titre), montant à droite. */
function Rows({ count, dense = false, check = false }: { count: number; dense?: boolean; check?: boolean }) {
  return (
    <ul className="divide-y divide-line/70">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className={`flex items-center gap-3 px-5 ${dense ? "py-2.5" : "py-3"}`}>
          {check && <Bone className="size-7 shrink-0" />}
          {dense ? <Bone className="size-9 shrink-0 rounded-xl" /> : <IconBone />}
          <span className="min-w-0 flex-1 space-y-1.5">
            <Bone className={`h-3.5 ${ROW_WIDTHS[i % ROW_WIDTHS.length]}`} />
            <Bone className="h-2.5 w-16" />
          </span>
          <Bone className="h-3.5 w-14" />
        </li>
      ))}
    </ul>
  );
}

/** Carte « liste » : en-tête (icône ou titre) puis quelques lignes. */
export function ListCardSkeleton({
  rows = 3,
  icon = true,
  dense = false,
  check = false,
}: {
  rows?: number;
  icon?: boolean;
  dense?: boolean;
  /** Case à cocher en tête de ligne (page Mois). */
  check?: boolean;
}) {
  return (
    <div aria-hidden className="card overflow-hidden">
      <div className="flex items-center gap-3 px-5 pt-4 pb-3">
        {icon && <IconBone />}
        <div className="min-w-0 flex-1 space-y-2">
          <Bone className="h-4 w-36" />
          <Bone className="h-3 w-24" />
        </div>
        <Bone className="size-9 shrink-0" />
      </div>
      <Rows count={rows} dense={dense} check={check} />
    </div>
  );
}

/** Zone de courbe (même hauteur que BalanceChart). */
function ChartBone() {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <Bone className="h-3.5 w-40" />
        <Bone className="h-7 w-28" />
      </div>
      <Bone className="h-[168px] w-full rounded-2xl" />
    </div>
  );
}

/** Carte contenant une courbe d'évolution. */
export function ChartCardSkeleton() {
  return (
    <div aria-hidden className="card p-5">
      <ChartBone />
    </div>
  );
}

/** Carte simple : titre et deux lignes de texte. */
export function TextCardSkeleton() {
  return (
    <div aria-hidden className="card space-y-2.5 p-5">
      <Bone className="h-4 w-40" />
      <Bone className="h-3 w-full" />
      <Bone className="h-3 w-2/3" />
    </div>
  );
}

/** Page Mois : anneau de progression + comptes suivis. */
export function MonthSkeleton() {
  return (
    <Loading className="space-y-4">
      <section className="card flex items-center gap-5 p-5">
        <Bone className="size-[108px] shrink-0" />
        <div className="min-w-0 flex-1 space-y-2.5">
          <Bone className="h-3 w-28" />
          <Bone className="h-8 w-36" />
          <Bone className="h-3 w-32" />
        </div>
      </section>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <ListCardSkeleton rows={4} dense check />
        <ListCardSkeleton rows={2} dense check />
      </div>
    </Loading>
  );
}

/** Page Patrimoine : total net + courbe, répartition, puis les groupes de comptes. */
export function WealthSkeleton() {
  return (
    <Loading className="space-y-4 pt-2">
      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <section className="card p-5">
          <Bone className="h-3 w-24" />
          <Bone className="mt-2.5 h-9 w-44" />
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="space-y-2 rounded-2xl bg-mint-50 p-3">
              <Bone className="h-3 w-12" />
              <Bone className="h-5 w-24" />
            </div>
            <div className="space-y-2 rounded-2xl bg-danger-50 p-3">
              <Bone className="h-3 w-12" />
              <Bone className="h-5 w-24" />
            </div>
          </div>
          <div className="mt-5">
            <ChartBone />
          </div>
        </section>
        <section className="card p-5">
          <Bone className="h-4 w-40" />
          <Bone className="mt-4 h-3 w-full" />
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="flex items-center gap-2">
                <Bone className="size-2.5 shrink-0" />
                <Bone className="h-3 flex-1" />
                <Bone className="h-3 w-8" />
              </div>
            ))}
          </div>
        </section>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <GroupSkeleton rows={2} />
        <GroupSkeleton rows={3} />
      </div>
    </Loading>
  );
}

/** Un groupe de la page Patrimoine (Liquidités, Épargne…). */
function GroupSkeleton({ rows }: { rows: number }) {
  return (
    <section className="card overflow-hidden">
      <div className="flex items-center justify-between px-5 pt-4 pb-2">
        <Bone className="h-4 w-28" />
        <Bone className="h-4 w-20" />
      </div>
      <Rows count={rows} />
    </section>
  );
}

/** Page Comptes : une carte par établissement. */
export function AccountsSkeleton() {
  return (
    <Loading className="grid items-start gap-4 lg:grid-cols-2">
      <ListCardSkeleton rows={3} />
      <ListCardSkeleton rows={1} />
    </Loading>
  );
}

/** Fiche compte : en-tête avec le solde, la courbe, puis les prélèvements. */
export function AccountDetailSkeleton() {
  return (
    <Loading className="space-y-4">
      <section className="card p-5">
        <div className="flex items-center gap-3">
          <IconBone />
          <div className="min-w-0 flex-1 space-y-2">
            <Bone className="h-2.5 w-20" />
            <Bone className="h-5 w-40" />
            <Bone className="h-3 w-24" />
          </div>
        </div>
        <div className="mt-4 space-y-2 rounded-2xl bg-mint-50 p-4">
          <Bone className="h-3 w-12" />
          <Bone className="h-7 w-36" />
          <Bone className="h-2.5 w-48" />
        </div>
      </section>
      <ChartCardSkeleton />
      <ListCardSkeleton rows={4} icon={false} dense />
    </Loading>
  );
}
