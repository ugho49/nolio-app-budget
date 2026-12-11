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
  position: number;
};

export type RecurringDebit = {
  id: string;
  accountId: string;
  label: string;
  dayOfMonth: number | null;
  lastDay: boolean;
  amountCents: number;
  category: Category;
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
  dayOfMonth: number | null;
  lastDay: boolean;
  amountCents: number;
  category: Category;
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
