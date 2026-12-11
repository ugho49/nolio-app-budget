import { parseAmountToCents } from "./money";
import { guessCategory, type Category } from "./categories";

export type ParsedKeepLine = {
  /** null = jour inconnu ("xx") : dépense ponctuelle */
  dayOfMonth: number | null;
  label: string;
  amountCents: number;
  category: Category;
  done: boolean;
};

/**
 * Parse une note Google Keep du type :
 *   ☐ 15 - Orange - 29€
 *   ☑ 05 - Loyer - 850,00 €
 *   xx - Amazon Kdo - 100€
 * Les lignes illisibles sont renvoyées dans `rejected`.
 */
export function parseKeepNote(text: string): { lines: ParsedKeepLine[]; rejected: string[] } {
  const lines: ParsedKeepLine[] = [];
  const rejected: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line) continue;
    let done = false;
    const box = line.match(/^(\[( |x|X)?\]|☐|☑|✅|✔️?|-\s\[( |x)\])\s*/);
    if (box) {
      done = /[xX☑✅✔]/.test(box[0]);
      line = line.slice(box[0].length);
    }
    const m = line.match(/^(\d{1,2}|x{1,2}|\?{1,2})\s*[-–—:]\s*(.+?)\s*[-–—:]\s*(-?[\d\s .,]+\s*(€|eur|euros?)?)$/i);
    if (!m) {
      rejected.push(raw);
      continue;
    }
    const day = /^\d+$/.test(m[1]) ? Number(m[1]) : null;
    const amount = parseAmountToCents(m[3]);
    if (amount === null || (day !== null && (day < 1 || day > 31))) {
      rejected.push(raw);
      continue;
    }
    const label = m[2].trim();
    lines.push({ dayOfMonth: day, label, amountCents: amount, category: guessCategory(label), done });
  }
  return { lines, rejected };
}
