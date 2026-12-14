export const CATEGORIES = [
  "logement",
  "alimentation",
  "restaurants",
  "transport",
  "abonnements",
  "telephonie",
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
  "autre",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  logement: "Logement",
  alimentation: "Courses",
  restaurants: "Restaurants",
  transport: "Transport",
  abonnements: "Abonnements",
  telephonie: "Téléphone & internet",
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
  autre: "Autre",
};

/** L'ordre compte : la première catégorie dont le motif correspond gagne. */
const KEYWORDS: [Category, RegExp][] = [
  ["logement", /\b(loyer|cr[eé]dit immo|pr[eê]t immo|syndic|copro|immo)\b/i],
  ["credit", /\b(pr[eê]t|cr[eé]dit|emprunt|cofidis|cetelem|sofinco|leasing|loa|lld)\b/i],
  ["telephonie", /\b(orange|free|sfr|bouygues|sosh|red|box|forfait|mobile|internet|fibre)\b/i],
  ["abonnements", /\b(netflix|spotify|disney|deezer|canal|youtube|icloud|google one|prime|apple|chat ?gpt|claude|abonnement|abo)\b/i],
  ["energie", /\b(edf|engie|total ?energies|gaz|[ée]lectricit[ée]|eau|veolia|suez)\b/i],
  ["assurance", /\b(assurance|maaf|axa|macif|maif|matmut|allianz|mutuelle|groupama|generali|alan)\b/i],
  ["sport", /\b(sport|salle|basic ?fit|fitness|gym|crossfit|yoga|piscine|club|foot|tennis|padel|running|escalade|on air|keepcool|neoness)\b/i],
  ["transport", /\b(essence|carburant|p[ée]age|sncf|navigo|tcl|tan|uber|voiture|auto|parking|bus|m[ée]tro|v[ée]lo)\b/i],
  ["restaurants", /\b(resto|restaurant|deliveroo|uber ?eats|just ?eat|mcdo|burger|caf[ée]|bar)\b/i],
  ["alimentation", /\b(courses|carrefour|leclerc|lidl|auchan|intermarch[ée]|super ?u|monoprix|franprix|picard|biocoop)\b/i],
  ["sante", /\b(m[ée]decin|pharmacie|dentiste|kin[ée]|ost[ée]o|sant[ée]|psy|opticien|lunettes)\b/i],
  ["enfants", /\b(cr[eè]che|nounou|garderie|cantine|baby ?sitt?ing|enfants?|b[ée]b[ée])\b/i],
  ["animaux", /\b(v[ée]to|v[ée]t[ée]rinaire|croquettes|chien|chat|animaux)\b/i],
  ["education", /\b([ée]cole|universit[ée]|formation|cours|scolarit[ée]|udemy|coursera|livres?)\b/i],
  ["impots", /\b(imp[oô]ts?|taxe|urssaf|dgfip)\b/i],
  ["frais_bancaires", /\b(frais|agios|cotisation carte|commission)\b/i],
  ["vetements", /\b(v[eê]tements?|zara|h ?& ?m|uniqlo|kiabi|chaussures)\b/i],
  ["beaute", /\b(coiffeur|barbier|sephora|esth[ée]ticienne|manucure|beaut[ée])\b/i],
  ["shopping", /\b(amazon|fnac|zalando|kdo|vinted|ikea|decathlon|darty|boulanger)\b/i],
  ["cadeaux", /\b(cadeaux?|anniversaire|dons?|association|no[eë]l)\b/i],
  ["voyages", /\b(vacances|voyages?|h[oô]tel|airbnb|booking|avion|air france|easyjet|ryanair)\b/i],
  ["loisirs", /\b(cin[ée]ma|concert|th[ée][aâ]tre|mus[ée]e|jeux?|sortie)\b/i],
  ["epargne", /\b([ée]pargne|livret|virement pea|pea|assurance vie|av)\b/i],
];

/** Devine une catégorie à partir du libellé ("Orange" -> téléphone & internet). */
export function guessCategory(label: string): Category {
  for (const [cat, re] of KEYWORDS) if (re.test(label)) return cat;
  return "autre";
}
