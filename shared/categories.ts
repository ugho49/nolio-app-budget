export const CATEGORIES = [
  "logement",
  "alimentation",
  "transport",
  "abonnements",
  "energie",
  "assurance",
  "sante",
  "loisirs",
  "shopping",
  "impots",
  "epargne",
  "autre",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  logement: "Logement",
  alimentation: "Alimentation",
  transport: "Transport",
  abonnements: "Abonnements",
  energie: "Énergie",
  assurance: "Assurance",
  sante: "Santé",
  loisirs: "Loisirs",
  shopping: "Shopping",
  impots: "Impôts",
  epargne: "Épargne",
  autre: "Autre",
};

const KEYWORDS: [Category, RegExp][] = [
  ["logement", /\b(loyer|pr[eê]t|cr[eé]dit immo|syndic|copro|immo)\b/i],
  ["abonnements", /\b(orange|free|sfr|bouygues|sosh|red|netflix|spotify|disney|deezer|canal|youtube|icloud|google one|prime|apple|chatgpt|claude)\b/i],
  ["energie", /\b(edf|engie|total ?energies|gaz|[ée]lectricit[ée]|eau|veolia|suez)\b/i],
  ["assurance", /\b(assurance|maaf|axa|macif|maif|matmut|allianz|mutuelle|groupama|generali)\b/i],
  ["transport", /\b(essence|carburant|p[ée]age|sncf|navigo|tcl|tan|uber|voiture|auto|parking)\b/i],
  ["alimentation", /\b(courses|carrefour|leclerc|lidl|auchan|intermarch[ée]|super ?u|monoprix|resto|restaurant)\b/i],
  ["sante", /\b(m[ée]decin|pharmacie|dentiste|kin[ée]|ost[ée]o|sant[ée])\b/i],
  ["impots", /\b(imp[oô]ts?|taxe|urssaf|dgfip)\b/i],
  ["shopping", /\b(amazon|fnac|zalando|cadeau|kdo|vinted|ikea|decathlon)\b/i],
  ["loisirs", /\b(salle|sport|basic ?fit|cin[ée]ma|vacances|voyage|concert)\b/i],
  ["epargne", /\b([ée]pargne|livret|virement pea|pea|assurance vie|av)\b/i],
];

/** Devine une catégorie à partir du libellé ("Orange" -> abonnements). */
export function guessCategory(label: string): Category {
  for (const [cat, re] of KEYWORDS) if (re.test(label)) return cat;
  return "autre";
}
