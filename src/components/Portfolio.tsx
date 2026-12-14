import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Pencil, Plus, RefreshCw, Search } from "lucide-react";
import { api } from "../lib/api";
import { formatCents, parseAmountToCents } from "../../shared/money";
import {
  formatPct,
  formatPrice,
  formatQuantity,
  isValidIsin,
  microsToInput,
  parseMicros,
  PEA_CEILING_CENTS,
  type InstrumentMatch,
  type Portfolio,
  type PortfolioSettings,
  type PortfolioSummary,
  type PositionInput,
  type PositionLine,
  type Quote,
} from "../../shared/portfolio";

/** Couleurs des lignes dans la barre de répartition (charte : forest, mint, gold et nuances), en variables CSS pour le mode sombre. */
const LINE_COLORS = Array.from({ length: 8 }, (_, i) => `var(--chart-${i + 1})`);
export const lineColor = (i: number) => LINE_COLORS[i % LINE_COLORS.length];

const centsToInput = (c: number | null | undefined) =>
  c == null ? "" : (c / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2, useGrouping: false });

/** Montant signé coloré : vert si positif, rouge si négatif. */
export function Gain({ cents, pct, className = "" }: { cents: number; pct?: number | null; className?: string }) {
  const color = cents > 0 ? "text-gain" : cents < 0 ? "text-danger" : "text-ink-muted";
  return (
    <span className={`tabular whitespace-nowrap ${color} ${className}`}>
      {cents > 0 ? "+" : ""}
      {formatCents(cents)}
      {pct !== undefined && <span className="font-normal"> · {formatPct(pct)}</span>}
    </span>
  );
}

const timeLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? `aujourd'hui à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`
    : `le ${d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
};

/** Heure du cours le plus récent des lignes automatiques. */
export function lastQuoteAt(p: Portfolio) {
  const times = p.positions.filter((x) => x.priceSource === "auto" && x.priceAt).map((x) => x.priceAt!);
  return times.length ? times.sort().at(-1)! : null;
}

function Stat({ label, children, sub }: { label: string; children: ReactNode; sub?: ReactNode }) {
  return (
    <div>
      <dt className="text-ink-muted">{label}</dt>
      <dd className="font-semibold">{children}</dd>
      {sub && <dd className="text-xs text-ink-muted">{sub}</dd>}
    </div>
  );
}

/** Lignes d'un PEA / compte-titres : répartition, plus-values, variation du jour. */
export function PortfolioCard({
  portfolio,
  summary,
  isPea,
  refreshing,
  onRefresh,
  onAdd,
  onOpen,
  onSettings,
}: {
  portfolio: Portfolio;
  summary: PortfolioSummary;
  isPea: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onAdd: () => void;
  onOpen: (line: PositionLine) => void;
  onSettings: () => void;
}) {
  const s = summary;
  const quotedAt = lastQuoteAt(portfolio);
  const failing = portfolio.positions.filter((p) => p.priceSource === "auto" && p.priceMicros == null).length;

  if (portfolio.positions.length === 0) {
    return (
      <section className="card p-5">
        <h2 className="font-semibold">Lignes du portefeuille</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Ajoute tes actions et ETF (ISIN ou ticker, quantité, prix de revient) : Nolio les valorise au cours de bourse
          et met à jour la valeur du compte dans ton patrimoine.
        </p>
        <button className="btn-soft mt-3 px-4 py-2 text-sm" onClick={onAdd}>
          <Plus className="size-4" /> Ajouter une ligne
        </button>
      </section>
    );
  }

  return (
    <section className="card overflow-hidden">
      <div className="flex items-start justify-between gap-3 px-5 pt-4">
        <div className="min-w-0">
          <h2 className="font-semibold">
            {portfolio.positions.length} ligne{portfolio.positions.length > 1 ? "s" : ""}
          </h2>
          <p className="text-xs text-ink-muted">
            {quotedAt ? `Cours ${timeLabel(quotedAt)}` : "Cours saisis à la main"}
            {failing > 0 && <span className="text-danger"> · {failing} cours introuvable{failing > 1 ? "s" : ""}</span>}
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <button className="btn-ghost p-2" onClick={onRefresh} disabled={refreshing} aria-label="Actualiser les cours">
            <RefreshCw className={`size-5 ${refreshing ? "animate-spin" : ""}`} />
          </button>
          <button className="btn-soft gap-1 px-3 py-2 text-sm" onClick={onAdd}>
            <Plus className="size-4" /> Ligne
          </button>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-5 pt-3 text-sm">
        <Stat label="Plus-value latente" sub={`sur ${formatCents(s.costCents, { round: true })} investis`}>
          <Gain cents={s.gainCents} />
          <span className={`block text-xs font-normal ${s.gainCents < 0 ? "text-danger" : "text-gain"}`}>
            {formatPct(s.gainPct)}
          </span>
        </Stat>
        <Stat label="Aujourd'hui">
          <Gain cents={s.dayChangeCents} />
          <span className={`block text-xs font-normal ${s.dayChangeCents < 0 ? "text-danger" : "text-gain"}`}>
            {formatPct(s.dayChangePct)}
          </span>
        </Stat>
        <button className="-m-1 rounded-xl p-1 text-left hover:bg-ink/5" onClick={onSettings}>
          <Stat label="Liquidités" sub="toucher pour modifier">
            <span className="tabular">{formatCents(s.cashCents)}</span>
          </Stat>
        </button>
        <button className="-m-1 rounded-xl p-1 text-left hover:bg-ink/5" onClick={onSettings}>
          {s.performanceCents != null ? (
            <Stat label="Depuis l'ouverture" sub={`${formatCents(portfolio.contributionsCents!, { round: true })} versés`}>
              <Gain cents={s.performanceCents} />
              <span className={`block text-xs font-normal ${s.performanceCents < 0 ? "text-danger" : "text-gain"}`}>
                {formatPct(s.performancePct)}
              </span>
            </Stat>
          ) : (
            <Stat label="Versements" sub="à renseigner pour la performance globale">
              <span className="text-ink-muted">–</span>
            </Stat>
          )}
        </button>
      </dl>

      {isPea && portfolio.contributionsCents != null && (
        <div className="px-5 pt-4">
          <div className="h-2 overflow-hidden rounded-full bg-mint-50">
            <div
              className="h-full rounded-full bg-gold"
              style={{ width: `${Math.min(100, (portfolio.contributionsCents / PEA_CEILING_CENTS) * 100)}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Plafond des versements : {formatCents(portfolio.contributionsCents, { round: true })} sur{" "}
            {formatCents(PEA_CEILING_CENTS, { round: true })} · reste{" "}
            {formatCents(Math.max(0, PEA_CEILING_CENTS - portfolio.contributionsCents), { round: true })}
          </p>
        </div>
      )}

      <div className="px-5 pt-4">
        <div className="flex h-3 overflow-hidden rounded-full bg-line dark:bg-ink-muted/40" aria-hidden>
          {s.lines.map((l, i) => (
            <div key={l.position.id} style={{ width: `${l.weight * 100}%`, background: lineColor(i) }} />
          ))}
        </div>
      </div>

      <ul className="mt-3 divide-y divide-line/70">
        {s.lines.map((l, i) => (
          <li key={l.position.id}>
            <button className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => onOpen(l)}>
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: lineColor(i) }} />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-1 font-medium break-words">{l.position.name}</span>
                <span className="block truncate text-xs text-ink-muted tabular">
                  {formatQuantity(l.position.quantityMicros)} ×{" "}
                  {l.priceKnown ? formatPrice(l.position.priceMicros!) : "cours ?"}
                  {" · "}
                  {(l.weight * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %
                  {l.position.priceSource === "manual" && " · manuel"}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-semibold tabular">{formatCents(l.valueCents)}</span>
                <span className={`block text-xs tabular ${l.gainCents < 0 ? "text-danger" : "text-gain"}`}>
                  {l.gainCents > 0 ? "+" : ""}
                  {formatCents(l.gainCents, { round: true })} · {formatPct(l.gainPct)}
                </span>
              </span>
            </button>
          </li>
        ))}
        {s.cashCents !== 0 && (
          <li className="flex items-center gap-3 px-4 py-3">
            <span className="size-2.5 shrink-0 rounded-full bg-line dark:bg-ink-muted/40" />
            <span className="min-w-0 flex-1">
              <span className="font-medium">Liquidités</span>
              <span className="block text-xs text-ink-muted tabular">
                {((s.cashCents / Math.max(1, s.totalCents)) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %
              </span>
            </span>
            <span className="font-semibold tabular">{formatCents(s.cashCents)}</span>
          </li>
        )}
      </ul>
    </section>
  );
}

function heldFor(acquiredOn: string) {
  const from = new Date(acquiredOn);
  const now = new Date();
  const months = (now.getFullYear() - from.getFullYear()) * 12 + now.getMonth() - from.getMonth() - (now.getDate() < from.getDate() ? 1 : 0);
  if (months < 1) return "moins d'un mois";
  if (months < 12) return `${months} mois`;
  const y = Math.floor(months / 12);
  const m = months % 12;
  return `${y} an${y > 1 ? "s" : ""}${m ? ` et ${m} mois` : ""}`;
}

/** Fiche d'une ligne : toutes les infos utiles avant de la modifier. */
export function PositionDetail({ line, color, onEdit }: { line: PositionLine; color: string; onEdit: () => void }) {
  const p = line.position;
  const dayPerShare = p.previousCloseMicros != null && p.priceMicros != null ? p.priceMicros - p.previousCloseMicros : null;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-mint-50 p-4">
        <div className="flex items-center gap-2 text-xs font-medium tracking-wide text-ink-muted uppercase">
          <span className="size-2.5 rounded-full" style={{ background: color }} />
          {[p.symbol, p.isin].filter(Boolean).join(" · ") || "Saisie manuelle"}
        </div>
        <div className="mt-1 text-2xl font-semibold tabular">{formatCents(line.valueCents)}</div>
        <Gain cents={line.gainCents} pct={line.gainPct} className="text-sm font-semibold" />
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <Stat
          label="Cours"
          sub={
            p.priceAt
              ? `${p.priceSource === "manual" ? "saisi" : "coté"} ${timeLabel(p.priceAt)}`
              : p.priceSource === "auto"
                ? "introuvable pour l'instant"
                : undefined
          }
        >
          <span className="tabular">{p.priceMicros != null ? formatPrice(p.priceMicros) : "–"}</span>
        </Stat>
        <Stat label="Aujourd'hui">
          {line.dayChangeCents != null ? (
            <>
              <Gain cents={line.dayChangeCents} />
              <span className={`block text-xs font-normal ${line.dayChangeCents < 0 ? "text-danger" : "text-gain"}`}>
                {dayPerShare != null && `${dayPerShare > 0 ? "+" : ""}${formatPrice(dayPerShare)} · `}
                {formatPct(line.dayChangePct)}
              </span>
            </>
          ) : (
            <span className="text-ink-muted">–</span>
          )}
        </Stat>
        <Stat label="Quantité">
          <span className="tabular">{formatQuantity(p.quantityMicros)}</span>
        </Stat>
        <Stat label="Prix de revient unitaire">
          <span className="tabular">{formatPrice(p.unitCostMicros)}</span>
        </Stat>
        <Stat label="Investi">
          <span className="tabular">{formatCents(line.costCents)}</span>
        </Stat>
        <Stat label="Poids dans le compte">
          <span className="tabular">{(line.weight * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %</span>
        </Stat>
        {p.acquiredOn && (
          <Stat label="Premier achat" sub={`détenu depuis ${heldFor(p.acquiredOn)}`}>
            {new Date(p.acquiredOn).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}
          </Stat>
        )}
        {p.currency !== "EUR" && (
          <Stat label="Devise de cotation" sub="cours converti en euros">
            {p.currency}
          </Stat>
        )}
      </dl>
      <button className="btn-soft w-full" onClick={onEdit}>
        <Pencil className="size-4" /> Modifier la ligne
      </button>
    </div>
  );
}

function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * Formulaire d'une ligne : on cherche le titre (ISIN, ticker ou nom) pour un cours automatique,
 * ou on passe en cours manuel (fonds non coté, titre introuvable).
 */
export function PositionForm({
  initial,
  onSubmit,
  onDelete,
  pending,
}: {
  initial?: PositionInput | null;
  onSubmit: (v: PositionInput) => void;
  onDelete?: () => void;
  pending?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [symbol, setSymbol] = useState(initial?.symbol ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [isin, setIsin] = useState(initial?.isin ?? "");
  const [quantity, setQuantity] = useState(microsToInput(initial?.quantityMicros));
  const [unitCost, setUnitCost] = useState(microsToInput(initial?.unitCostMicros));
  const [acquiredOn, setAcquiredOn] = useState(initial?.acquiredOn ?? "");
  const [manual, setManual] = useState(initial?.priceSource === "manual");
  const [price, setPrice] = useState(microsToInput(initial?.priceSource === "manual" ? initial.priceMicros : null));
  const [submitted, setSubmitted] = useState(false);

  const q = useDebounced(query.trim());
  const results = useQuery({
    queryKey: ["quote-search", q],
    queryFn: () => api<InstrumentMatch[]>(`/quotes/search?q=${encodeURIComponent(q)}`),
    enabled: q.length >= 2,
    staleTime: 60 * 60_000,
  });
  const quote = useQuery({
    queryKey: ["quote", symbol],
    queryFn: () => api<Quote>(`/quotes/${encodeURIComponent(symbol)}`),
    enabled: !manual && !!symbol,
    retry: false,
    staleTime: 5 * 60_000,
  });

  const pick = (m: InstrumentMatch) => {
    setSymbol(m.symbol);
    setName(m.name);
    const typed = query.trim().toUpperCase();
    if (isValidIsin(typed)) setIsin(typed);
    setQuery("");
  };

  const quantityMicros = parseMicros(quantity);
  const unitCostMicros = parseMicros(unitCost);
  const priceMicros = manual ? parseMicros(price) : null;
  const isinClean = isin.trim().toUpperCase();
  const errors = {
    title: manual ? (name.trim() ? null : "Indique le nom du titre") : symbol ? null : "Choisis un titre dans la recherche",
    quantity: quantityMicros && quantityMicros > 0 ? null : "Quantité invalide (ex. 12 ou 0,5)",
    unitCost: unitCostMicros !== null ? null : "Prix de revient invalide (ex. 512,34)",
    price: !manual || priceMicros !== null ? null : "Indique le cours",
    isin: !isinClean || isValidIsin(isinClean) ? null : "ISIN invalide (12 caractères, ex. FR0011871128)",
  };
  const valid = Object.values(errors).every((e) => !e);
  const show = (f: keyof typeof errors) => submitted && errors[f];
  const value = valid && quote.data && quantityMicros ? (quantityMicros / 1e6) * (quote.data.priceMicros / 1e6) * 100 : null;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setSubmitted(true);
        if (!valid) return;
        onSubmit({
          name: name.trim(),
          isin: isinClean || null,
          symbol: manual ? symbol || null : symbol,
          quantityMicros: quantityMicros!,
          unitCostMicros: unitCostMicros!,
          acquiredOn: acquiredOn || null,
          priceSource: manual ? "manual" : "auto",
          priceMicros,
        });
      }}
    >
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-mint-50 p-1 text-sm font-medium">
        {(["auto", "manual"] as const).map((m) => (
          <button
            key={m}
            type="button"
            className={`rounded-xl py-2 ${(m === "manual") === manual ? "bg-surface shadow-soft text-forest dark:bg-forest/15" : "text-ink-muted"}`}
            onClick={() => setManual(m === "manual")}
          >
            {m === "auto" ? "Cours automatique" : "Cours manuel"}
          </button>
        ))}
      </div>

      {!manual && (
        <div>
          <label className="label" htmlFor="pos-search">
            Titre
          </label>
          {symbol && !query ? (
            <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
              <Check className="size-4 shrink-0 text-forest" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-1 font-medium">{name}</span>
                <span className="block text-xs text-ink-muted tabular">
                  {symbol}
                  {quote.data && ` · ${formatPrice(quote.data.priceMicros)}`}
                  {quote.isError && " · cours introuvable"}
                </span>
              </span>
              <button type="button" className="text-sm font-medium text-forest" onClick={() => setQuery(isin || symbol)}>
                Changer
              </button>
            </div>
          ) : (
            <div className="relative">
              <Search className="absolute top-1/2 left-4 size-4 -translate-y-1/2 text-ink-muted" />
              <input
                id="pos-search"
                className={`field pl-10 ${show("title") ? "border-danger" : ""}`}
                placeholder="ISIN, ticker ou nom"
                autoFocus={!initial}
                autoComplete="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          )}
          {query.trim().length >= 2 && (
            <ul className="mt-2 divide-y divide-line/70 overflow-hidden rounded-2xl border border-line bg-surface">
              {results.isFetching && !results.data && <li className="px-4 py-3 text-sm text-ink-muted">Recherche…</li>}
              {results.data?.length === 0 && (
                <li className="px-4 py-3 text-sm text-ink-muted">
                  Rien trouvé. Essaie le ticker ou le nom, ou passe en cours manuel.
                </li>
              )}
              {results.data?.map((m) => (
                <li key={m.symbol}>
                  <button type="button" className="flex w-full items-center gap-3 px-4 py-2.5 text-left" onClick={() => pick(m)}>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-1 text-sm font-medium">{m.name}</span>
                      <span className="block text-xs text-ink-muted">
                        {m.symbol} · {m.type} · {m.exchange}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {show("title") && <p className="mt-1 text-xs text-danger">{errors.title}</p>}
        </div>
      )}

      {manual && (
        <div>
          <label className="label" htmlFor="pos-name">
            Nom du titre
          </label>
          <input
            id="pos-name"
            className={`field ${show("title") ? "border-danger" : ""}`}
            placeholder="Amundi PEA S&P 500"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {show("title") && <p className="mt-1 text-xs text-danger">{errors.title}</p>}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="pos-qty">
            Quantité
          </label>
          <input
            id="pos-qty"
            className={`field tabular ${show("quantity") ? "border-danger" : ""}`}
            inputMode="decimal"
            placeholder="12"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="pos-pru">
            Prix de revient (PRU)
          </label>
          <div className="relative">
            <input
              id="pos-pru"
              className={`field pr-9 tabular ${show("unitCost") ? "border-danger" : ""}`}
              inputMode="decimal"
              placeholder="512,34"
              value={unitCost}
              onChange={(e) => setUnitCost(e.target.value)}
            />
            <span className="absolute top-1/2 right-4 -translate-y-1/2 text-ink-muted">€</span>
          </div>
        </div>
      </div>
      {(show("quantity") || show("unitCost")) && (
        <p className="-mt-2 text-xs text-danger">{errors.quantity ?? errors.unitCost}</p>
      )}

      {manual && (
        <div>
          <label className="label" htmlFor="pos-price">
            Cours actuel
          </label>
          <div className="relative">
            <input
              id="pos-price"
              className={`field pr-9 tabular ${show("price") ? "border-danger" : ""}`}
              inputMode="decimal"
              placeholder="530,10"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
            <span className="absolute top-1/2 right-4 -translate-y-1/2 text-ink-muted">€</span>
          </div>
          {show("price") && <p className="mt-1 text-xs text-danger">{errors.price}</p>}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <label className="label" htmlFor="pos-date">
            Premier achat
          </label>
          <div className="relative">
            <input
              id="pos-date"
              type="date"
              className={`peer field ${acquiredOn ? "" : "text-transparent focus:text-ink"}`}
              max={new Date().toISOString().slice(0, 10)}
              value={acquiredOn}
              onChange={(e) => setAcquiredOn(e.target.value)}
            />
            {/* iOS n'affiche rien dans un champ date vide (et Chrome un « jj/mm/aaaa » peu lisible). */}
            {!acquiredOn && (
              <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-muted/60 peer-focus:hidden">
                Facultatif
              </span>
            )}
          </div>
        </div>
        <div className="min-w-0">
          <label className="label" htmlFor="pos-isin">
            ISIN <span className="font-normal">(facultatif)</span>
          </label>
          <input
            id="pos-isin"
            className={`field uppercase ${show("isin") ? "border-danger" : ""}`}
            placeholder="FR0011871128"
            autoComplete="off"
            value={isin}
            onChange={(e) => setIsin(e.target.value.toUpperCase().replace(/\s/g, "").slice(0, 12))}
          />
        </div>
      </div>
      {show("isin") && <p className="-mt-2 text-xs text-danger">{errors.isin}</p>}

      {value != null && (
        <p className="rounded-2xl bg-mint-50 px-4 py-3 text-sm">
          Valeur au cours actuel : <strong className="tabular">{formatCents(Math.round(value))}</strong>
        </p>
      )}

      <button className="btn-primary w-full" disabled={pending}>
        {initial ? "Enregistrer" : "Ajouter la ligne"}
      </button>
      {onDelete && (
        <button
          type="button"
          className="btn-ghost w-full text-danger"
          disabled={pending}
          onClick={() => confirm("Supprimer cette ligne ?") && onDelete()}
        >
          Supprimer la ligne
        </button>
      )}
    </form>
  );
}

/** Liquidités et versements d'un PEA / compte-titres. */
export function PortfolioSettingsForm({
  initial,
  isPea,
  onSubmit,
  pending,
}: {
  initial: PortfolioSettings;
  isPea: boolean;
  onSubmit: (v: PortfolioSettings) => void;
  pending?: boolean;
}) {
  const [cash, setCash] = useState(centsToInput(initial.cashCents));
  const [contrib, setContrib] = useState(centsToInput(initial.contributionsCents));
  const [submitted, setSubmitted] = useState(false);
  const cashCents = cash.trim() ? parseAmountToCents(cash) : 0;
  const contributionsCents = contrib.trim() ? parseAmountToCents(contrib) : null;
  const errors = {
    cash: cashCents === null ? "Montant invalide (ex. 120,50)" : null,
    contrib: contrib.trim() && (contributionsCents === null || contributionsCents < 0) ? "Montant invalide (ex. 45 000)" : null,
  };
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setSubmitted(true);
        if (errors.cash || errors.contrib) return;
        onSubmit({ cashCents: cashCents!, contributionsCents });
      }}
    >
      <div>
        <label className="label" htmlFor="pf-cash">
          Liquidités sur le compte
        </label>
        <div className="relative">
          <input
            id="pf-cash"
            autoFocus
            className={`field pr-10 text-lg font-semibold tabular ${submitted && errors.cash ? "border-danger" : ""}`}
            inputMode="decimal"
            placeholder="0"
            value={cash}
            onChange={(e) => setCash(e.target.value)}
          />
          <span className="absolute top-1/2 right-4 -translate-y-1/2 text-ink-muted">€</span>
        </div>
        {submitted && errors.cash && <p className="mt-1 text-xs text-danger">{errors.cash}</p>}
      </div>
      <div>
        <label className="label" htmlFor="pf-contrib">
          Total des versements <span className="font-normal">(facultatif)</span>
        </label>
        <div className="relative">
          <input
            id="pf-contrib"
            className={`field pr-10 tabular ${submitted && errors.contrib ? "border-danger" : ""}`}
            inputMode="decimal"
            placeholder="45 000"
            value={contrib}
            onChange={(e) => setContrib(e.target.value)}
          />
          <span className="absolute top-1/2 right-4 -translate-y-1/2 text-ink-muted">€</span>
        </div>
        <p className="mt-1 text-xs text-ink-muted">
          Sert à calculer la performance globale du compte
          {isPea ? " et ce qu'il reste avant le plafond de 150 000 €" : ""}.
        </p>
        {submitted && errors.contrib && <p className="mt-1 text-xs text-danger">{errors.contrib}</p>}
      </div>
      <button className="btn-primary w-full" disabled={pending}>
        Enregistrer
      </button>
    </form>
  );
}
