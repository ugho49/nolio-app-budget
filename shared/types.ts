import type { AccountKind } from "./accounts";
import type { Category } from "./categories";

export type User = { id: string; email: string; name: string | null; avatarUrl: string | null };

export type Account = {
  id: string;
  name: string;
  institution: string;
  kind: AccountKind;
  balanceCents: number;
  balanceUpdatedAt: string | null;
  trackDebits: boolean;
  color: string | null;
  /** Icône envoyée par l'utilisateur (sinon icône devinée). */
  iconId: string | null;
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
  /** Virement interne : compte qui reçoit l'argent (null = compte hors Nolio ou pas un virement). */
  transferAccountId: string | null;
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
  transferAccountId: string | null;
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
