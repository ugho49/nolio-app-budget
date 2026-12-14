import { findBrand, normalizeForMatch } from "./brands";

export const CATEGORIES = [
  "logement",
  "charges",
  "alimentation",
  "restaurants",
  "transport",
  "abonnements",
  "telephonie",
  "internet",
  "energie",
  "assurance",
  "sante",
  "sport",
  "loisirs",
  "voyages",
  "shopping",
  "vetements",
  "beaute",
  "enfants",
  "animaux",
  "education",
  "cadeaux",
  "frais_bancaires",
  "credit",
  "impots",
  "epargne",
  "virement",
  "autre",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  logement: "Logement",
  charges: "Charges",
  alimentation: "Courses",
  restaurants: "Restaurants",
  transport: "Transport",
  abonnements: "Abonnements",
  telephonie: "Téléphonie",
  internet: "Internet",
  energie: "Énergie",
  assurance: "Assurance",
  sante: "Santé",
  sport: "Sport",
  loisirs: "Loisirs",
  voyages: "Voyages",
  shopping: "Shopping",
  vetements: "Vêtements",
  beaute: "Beauté & soins",
  enfants: "Enfants",
  animaux: "Animaux",
  education: "Éducation",
  cadeaux: "Cadeaux & dons",
  frais_bancaires: "Frais bancaires",
  credit: "Crédits",
  impots: "Impôts",
  epargne: "Épargne",
  virement: "Virement interne",
  autre: "Autre",
};

/** L'ordre compte : la première catégorie dont le motif correspond gagne. */
const KEYWORDS: [Category, RegExp][] = [
  ["virement", /\b(virement|vir|transferts?|transfer)\b/i],
  ["charges", /\b(charges?|syndic|copro|copropri[eé]t[eé]|foncia|nexity|citya|ordures|teom)\b/i],
  ["logement", /\b(loyer|cr[eé]dit immo|pr[eê]t immo|immo)\b/i],
  ["credit", /\b(pr[eê]t|cr[eé]dit(?! (mutuel|agricole|du nord|lyonnais|coop[eé]ratif))|emprunt|cofidis|cetelem|sofinco|leasing|loa|lld)\b/i],
  // Box et fibre avant les opérateurs : « Sosh Fibre » est de l'internet, « Sosh Portable » de la téléphonie.
  ["internet", /\b(internet|fibre|box|livebox|freebox|bbox|adsl|vdsl|starlink|wifi)\b/i],
  ["telephonie", /\b(orange|free|sfr|bouygues|sosh|red|forfait|mobile|portable|t[ée]l[ée]phone|t[ée]l[ée]phonie)\b/i],
  ["abonnements", /\b(netflix|spotify|disney|deezer|canal|youtube|icloud|google one|prime|apple|chat ?gpt|claude|abonnement|abo)\b/i],
  ["energie", /\b(edf|engie|total ?energies|gaz|[ée]lectricit[ée]|eau|veolia|suez)\b/i],
  ["assurance", /\b(assurance|maaf|axa|macif|maif|matmut|allianz|mutuelle|groupama|generali|alan)\b/i],
  ["sport", /\b(sport|salle|basic ?fit|fitness|gym|crossfit|yoga|piscine|club|foot|tennis|padel|running|escalade|on air|keepcool|neoness)\b/i],
  ["transport", /\b(essence|carburant|p[ée]ages?|sncf|navigo|tcl|tan|uber|voiture|auto|parking|bus|m[ée]tro|v[ée]lo)\b/i],
  ["restaurants", /\b(resto|restaurant|deliveroo|uber ?eats|just ?eat|mcdo|burger|caf[ée]|bar)\b/i],
  ["alimentation", /\b(courses|carrefour|leclerc|lidl|auchan|intermarch[ée]|super ?u|monoprix|franprix|picard|biocoop)\b/i],
  ["sante", /\b(m[ée]decin|pharmacie|dentiste|kin[ée]|ost[ée]o|sant[ée]|psy|opticien|lunettes)\b/i],
  ["enfants", /\b(cr[eè]che|nounou|garderie|cantine|baby ?sitt?ing|enfants?|b[ée]b[ée])\b/i],
  ["animaux", /\b(v[ée]to|v[ée]t[ée]rinaire|croquettes|chien|chat|animaux)\b/i],
  ["education", /\b([ée]cole|universit[ée]|formation|cours|scolarit[ée]|udemy|coursera|livres?)\b/i],
  ["impots", /\b(imp[oô]ts?|taxe|urssaf|dgfip)\b/i],
  ["frais_bancaires", /\b(frais|agios|cotisation|commission|carte (gold|premier|platinum|infinite|visa|mastercard)|gold|premier)\b/i],
  ["vetements", /\b(v[eê]tements?|zara|h ?& ?m|uniqlo|kiabi|chaussures)\b/i],
  ["beaute", /\b(coiffeur|barbier|sephora|esth[ée]ticienne|manucure|beaut[ée])\b/i],
  ["shopping", /\b(amazon|fnac|zalando|kdo|vinted|ikea|decathlon|darty|boulanger)\b/i],
  ["cadeaux", /\b(cadeaux?|anniversaire|dons?|association|no[eë]l)\b/i],
  ["voyages", /\b(vacances|voyages?|h[oô]tel|airbnb|booking|avion|air france|easyjet|ryanair)\b/i],
  ["loisirs", /\b(cin[ée]ma|concert|th[ée][aâ]tre|mus[ée]e|jeux?|sortie)\b/i],
  ["epargne", /\b([ée]pargne|livret|virement pea|pea|assurance vie|av)\b/i],
];

/** Une ligne de cette catégorie déplace de l'argent entre deux comptes de l'utilisateur : ce n'est pas une dépense. */
export const isTransfer = (category: string) => category === "virement";

/** Devine une catégorie à partir du libellé ("Orange" -> téléphonie, "Revolut" -> virement interne). */
export function guessCategory(label: string): Category {
  for (const [cat, re] of KEYWORDS) if (re.test(label)) return cat;
  // Un libellé qui n'est qu'un nom de banque (« Revolut ») est presque toujours un virement vers un autre compte.
  const bank = findBrand(label, "bank");
  if (bank && bank.id !== "paypal" && !normalizeForMatch(label).replace(bank.match, "").trim()) return "virement";
  return "autre";
}
