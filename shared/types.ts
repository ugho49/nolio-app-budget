import type { AccountKind } from "./accounts";
import type { Category } from "./categories";

export type User = { id: string; email: string; name: string | null; avatarUrl: string | null };

/** Établissement (banque…) : son nom et son icône valent pour tous ses comptes. */
export type Institution = {
  id: string;
  name: string;
  /** Icône envoyée par l'utilisateur (sinon logo deviné à partir du nom). */
  iconId: string | null;
};

export type Account = {
  id: string;
  name: string;
  institutionId: string;
  /** Nom de l'établissement. */
  institution: string;
  /** Icône perso de l'établissement. */
  institutionIconId: string | null;
  kind: AccountKind;
  balanceCents: number;
  balanceUpdatedAt: string | null;
  trackDebits: boolean;
  color: string | null;
  position: number;
};

export type RecurringDebit = {
  id: string;
  accountId: string;
  label: string;
  /** Petite ligne de détail facultative. */
  note: string | null;
  dayOfMonth: number | null;
  lastDay: boolean;
  amountCents: number;
  category: Category;
  iconId: string | null;
  /** false = logo deviné retiré : icône de la catégorie. */
  brandIcon: boolean;
  intervalMonths: number;
  startMonth: string;
  active: boolean;
};

export type MonthEntry = {
  id: string;
  accountId: string;
  month: string;
  recurringId: string | null;
  label: string;
  note: string | null;
  dayOfMonth: number | null;
  lastDay: boolean;
  amountCents: number;
  category: Category;
  iconId: string | null;
  brandIcon: boolean;
  kind: "recurring" | "one_off";
  doneAt: string | null;
};

export type MonthView = {
  month: string;
  accounts: (Account & { entries: MonthEntry[] })[];
};

export type NetWorthView = {
  totalCents: number;
  assetsCents: number;
  debtsCents: number;
  accounts: Account[];
  history: { date: string; totalCents: number }[];
};
