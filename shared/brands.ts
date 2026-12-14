/**
 * Banques françaises et marchands courants reconnus à partir d'un nom de banque ou d'un libellé.
 *
 * Droits : on ne copie aucun logo officiel. Chaque marque est affichée en pastille à sa couleur
 * (teinte approximative) avec ses initiales ; seules les marques présentes dans Simple Icons
 * (pictogrammes sous licence CC0, voir src/components/BrandIcon.tsx) ont un pictogramme.
 * Les marques restent la propriété de leurs titulaires : l'usage ici est purement indicatif.
 */

export type BrandKind = "bank" | "merchant";

export type Brand = {
  id: string;
  name: string;
  kind: BrandKind;
  /** Couleur de fond de la pastille (#RRGGBB). */
  color: string;
  /** 1 à 3 caractères affichés quand il n'y a pas de pictogramme. */
  initials: string;
  /** Testé sur le texte normalisé (minuscules, sans accents ni ponctuation). */
  match: RegExp;
};

const bank = (id: string, name: string, color: string, initials: string, match: RegExp): Brand => ({
  id,
  name,
  kind: "bank",
  color,
  initials,
  match,
});
const merchant = (id: string, name: string, color: string, initials: string, match: RegExp): Brand => ({
  id,
  name,
  kind: "merchant",
  color,
  initials,
  match,
});

/** L'ordre compte : la première marque qui correspond gagne (ex. Hello bank avant BNP, Sosh avant Orange). */
export const BRANDS: Brand[] = [
  // Banques en ligne et néobanques
  bank("hellobank", "Hello bank!", "#00A3E0", "H!", /\bhello ?bank\b/),
  bank("boursobank", "BoursoBank", "#D6006E", "B", /\bbourso(rama|bank)?\b/),
  bank("fortuneo", "Fortuneo", "#6AA121", "F", /\bfortuneo\b/),
  bank("monabanq", "Monabanq", "#E4007C", "M", /\bmonabanq\b/),
  bank("revolut", "Revolut", "#191C1F", "R", /\brevolut\b/),
  bank("n26", "N26", "#48AC98", "N26", /\bn ?26\b/),
  bank("nickel", "Nickel", "#1E1E1E", "N", /\bcompte nickel\b|\bnickel\b/),
  bank("qonto", "Qonto", "#1D1D1B", "Q", /\bqonto\b/),
  bank("shine", "Shine", "#2D2DFF", "S", /\bshine\b/),
  bank("wise", "Wise", "#9FE870", "W", /\b(transfer)?wise\b/),
  bank("lydia", "Lydia / Sumeria", "#0180FF", "L", /\b(lydia|sumeria)\b/),
  bank("paypal", "PayPal", "#002991", "PP", /\bpaypal\b/),
  bank("traderepublic", "Trade Republic", "#000000", "TR", /\btrade ?republic\b/),
  bank("boursedirect", "Bourse Direct", "#003B71", "BD", /\bbourse direct\b/),
  bank("linxea", "Linxea", "#E30613", "Lx", /\blinxea\b/),
  bank("ing", "ING", "#FF6200", "ING", /\bing( direct)?\b/),
  // Réseaux traditionnels
  bank("creditagricole", "Crédit Agricole", "#00865A", "CA", /\bcredit agricole\b|\bca (cib|centre|nord|sud|ile|alpes|aquitaine|atlantique|normandie|languedoc|anjou|des savoie)\b/),
  bank("lcl", "LCL", "#0A2E6E", "LCL", /\blcl\b|\bcredit lyonnais\b/),
  bank("bnp", "BNP Paribas", "#00915A", "BNP", /\bbnp( paribas)?\b/),
  bank("societegenerale", "Société Générale", "#E60028", "SG", /\bsociete generale\b|\bsg\b/),
  bank("labanquepostale", "La Banque Postale", "#004F9F", "LBP", /\b(la )?banque postale\b|\blbp\b/),
  bank("caissedepargne", "Caisse d'Épargne", "#D7001E", "CE", /\bcaisse d ?epargne\b/),
  bank("banquepopulaire", "Banque Populaire", "#0A3D91", "BP", /\bbanque populaire\b|\bbred\b/),
  bank("creditmutuel", "Crédit Mutuel", "#0060A9", "CM", /\bcredit mutuel\b|\bcmb\b|\barkea\b/),
  bank("cic", "CIC", "#00A0E1", "CIC", /\bcic\b/),
  bank("creditdunord", "Crédit du Nord", "#1C3F94", "CdN", /\bcredit du nord\b/),
  bank("axabanque", "AXA Banque", "#00008F", "AXA", /\baxa banque\b/),
  bank("hsbc", "HSBC", "#DB0011", "HSBC", /\bhsbc\b|\bccf\b/),
  bank("maafvie", "MAAF Vie", "#E2001A", "MAAF", /\bmaaf vie\b/),

  // Télécoms (Sosh avant Orange)
  merchant("sosh", "Sosh", "#000000", "S", /\bsosh\b/),
  merchant("orange", "Orange", "#FF7900", "O", /\borange\b/),
  merchant("free", "Free", "#CD1E25", "F", /\bfree( mobile|box)?\b|\bfreebox\b/),
  merchant("sfr", "SFR", "#E2001A", "SFR", /\bsfr\b|\bred by sfr\b/),
  merchant("bouygues", "Bouygues Telecom", "#00295A", "BT", /\bbouygues\b|\bb ?and ?you\b/),
  // Streaming et services en ligne
  merchant("netflix", "Netflix", "#E50914", "N", /\bnetflix\b/),
  merchant("spotify", "Spotify", "#1ED760", "S", /\bspotify\b/),
  merchant("deezer", "Deezer", "#A238FF", "D", /\bdeezer\b/),
  merchant("disneyplus", "Disney+", "#0E47A1", "D+", /\bdisney\b/),
  merchant("canalplus", "Canal+", "#000000", "C+", /\bcanal(\+| plus\b)/),
  merchant("primevideo", "Amazon Prime", "#1A98FF", "P", /\bprime video\b|\bamazon prime\b/),
  merchant("youtube", "YouTube", "#FF0000", "YT", /\byoutube\b/),
  merchant("applemusic", "Apple Music", "#FA243C", "♪", /\bapple music\b/),
  merchant("icloud", "iCloud", "#3693F3", "iC", /\bicloud\b/),
  merchant("apple", "Apple", "#000000", "A", /\bapple\b|\bapp store\b/),
  merchant("google", "Google", "#4285F4", "G", /\bgoogle\b/),
  merchant("claude", "Claude", "#D97757", "C", /\bclaude\b|\banthropic\b/),
  merchant("chatgpt", "ChatGPT", "#10A37F", "AI", /\bchat ?gpt\b|\bopenai\b/),
  merchant("mistral", "Mistral AI", "#FA520F", "M", /\bmistral\b/),
  merchant("playstation", "PlayStation", "#0070D1", "PS", /\bplaystation\b|\bps ?plus\b/),
  merchant("twitch", "Twitch", "#9146FF", "T", /\btwitch\b/),
  merchant("dropbox", "Dropbox", "#0061FF", "D", /\bdropbox\b/),
  merchant("notion", "Notion", "#000000", "N", /\bnotion\b/),
  merchant("audible", "Audible", "#F8991C", "A", /\baudible\b/),
  // Énergie
  merchant("edf", "EDF", "#FE5815", "EDF", /\bedf\b/),
  merchant("engie", "Engie", "#00AAFF", "E", /\bengie\b/),
  merchant("totalenergies", "TotalEnergies", "#ED0000", "TE", /\btotal ?energies\b|\btotal direct energie\b/),
  merchant("veolia", "Veolia", "#E2001A", "V", /\bveolia\b/),
  // Assurances et mutuelles
  merchant("maaf", "MAAF", "#E2001A", "MAAF", /\bmaaf\b/),
  merchant("axa", "AXA", "#00008F", "AXA", /\baxa\b/),
  merchant("maif", "MAIF", "#C8102E", "MAIF", /\bmaif\b/),
  merchant("macif", "MACIF", "#E30613", "MACIF", /\bmacif\b/),
  merchant("matmut", "Matmut", "#E2001A", "M", /\bmatmut\b/),
  merchant("allianz", "Allianz", "#003781", "Az", /\ballianz\b/),
  merchant("groupama", "Groupama", "#007A33", "G", /\bgroupama\b/),
  merchant("alan", "Alan", "#282AE2", "A", /\balan\b/),
  // Transport
  merchant("sncf", "SNCF", "#CA0939", "SNCF", /\bsncf\b|\bouigo\b|\btgv\b/),
  merchant("navigo", "Navigo", "#6E2C8C", "N", /\bnavigo\b|\bratp\b/),
  merchant("uber", "Uber", "#000000", "U", /\buber\b/),
  // Courses et achats
  merchant("carrefour", "Carrefour", "#004E9F", "C", /\bcarrefour\b/),
  merchant("lidl", "Lidl", "#0050AA", "L", /\blidl\b/),
  merchant("auchan", "Auchan", "#D6180B", "A", /\bauchan\b/),
  merchant("leclerc", "E.Leclerc", "#0066B3", "E", /\bleclerc\b/),
  merchant("amazon", "Amazon", "#FF9900", "a", /\bamazon\b/),
  merchant("ikea", "IKEA", "#0058A3", "IK", /\bikea\b/),
  merchant("vinted", "Vinted", "#007782", "V", /\bvinted\b/),
  merchant("decathlon", "Decathlon", "#0082C3", "D", /\bdecathlon\b/),
  merchant("fnac", "Fnac", "#E1A925", "F", /\bfnac\b/),
  // Sport
  merchant("basicfit", "Basic-Fit", "#FF7300", "BF", /\bbasic ?fit\b/),
];

/** Minuscules, sans accents ni ponctuation : "Caisse d'Épargne" -> "caisse d epargne". */
export function normalizeForMatch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, " ")
    .trim();
}

/** Marque reconnue dans un nom de banque ou un libellé ; `kind` restreint la recherche. */
export function findBrand(text: string | null | undefined, kind?: BrandKind): Brand | null {
  if (!text) return null;
  const normalized = normalizeForMatch(text);
  if (!normalized) return null;
  for (const b of BRANDS) {
    if (kind && b.kind !== kind) continue;
    if (b.match.test(normalized)) return b;
  }
  return null;
}
