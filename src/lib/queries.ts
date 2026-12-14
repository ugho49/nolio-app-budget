import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { Portfolio } from "../../shared/portfolio";
import type { Account, Institution, LoanTerms, MonthEntry, MonthView, NetWorthView, RecurringDebit, User } from "../../shared/types";

export const qk = {
  me: ["me"] as const,
  accounts: ["accounts"] as const,
  institutions: ["institutions"] as const,
  month: (m: string) => ["month", m] as const,
  recurring: (accountId: string) => ["recurring", accountId] as const,
  upcoming: (accountId: string) => ["upcoming", accountId] as const,
  networth: ["networth"] as const,
  loan: (accountId: string) => ["loan", accountId] as const,
  portfolio: (accountId: string) => ["portfolio", accountId] as const,
  history: (accountId: string) => ["history", accountId] as const,
};

export const useMe = () => useQuery({ queryKey: qk.me, queryFn: () => api<User>("/me"), retry: false });
export const useAccounts = () => useQuery({ queryKey: qk.accounts, queryFn: () => api<Account[]>("/accounts") });
export const useInstitutions = () =>
  useQuery({ queryKey: qk.institutions, queryFn: () => api<Institution[]>("/institutions") });
export const useMonth = (month: string) =>
  useQuery({ queryKey: qk.month(month), queryFn: () => api<MonthView>(`/months/${month}`) });
export const useNetWorth = () => useQuery({ queryKey: qk.networth, queryFn: () => api<NetWorthView>("/networth") });
export const useRecurring = (accountId: string) =>
  useQuery({ queryKey: qk.recurring(accountId), queryFn: () => api<RecurringDebit[]>(`/accounts/${accountId}/recurring`) });

export const useUpcoming = (accountId: string) =>
  useQuery({ queryKey: qk.upcoming(accountId), queryFn: () => api<MonthEntry[]>(`/accounts/${accountId}/upcoming`) });

/** Caractéristiques d'un prêt (null tant qu'elles ne sont pas renseignées). */
export const useLoan = (accountId: string, enabled: boolean) =>
  useQuery({ queryKey: qk.loan(accountId), queryFn: () => api<LoanTerms | null>(`/accounts/${accountId}/loan`), enabled });

/** Lignes d'un PEA / compte-titres, valorisées au dernier cours. */
export const usePortfolio = (accountId: string, enabled: boolean) =>
  useQuery({ queryKey: qk.portfolio(accountId), queryFn: () => api<Portfolio>(`/accounts/${accountId}/portfolio`), enabled });

/** Soldes successifs d'un compte (un point par jour de saisie). */
export const useBalanceHistory = (accountId: string, enabled = true) =>
  useQuery({
    queryKey: qk.history(accountId),
    queryFn: () => api<{ date: string; balanceCents: number }[]>(`/accounts/${accountId}/history`),
    enabled,
  });

/** Invalide tout ce qui dépend des comptes / prélèvements après une écriture. */
export function useInvalidateAll() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: qk.accounts }),
      qc.invalidateQueries({ queryKey: qk.institutions }),
      qc.invalidateQueries({ queryKey: ["month"] }),
      qc.invalidateQueries({ queryKey: ["recurring"] }),
      qc.invalidateQueries({ queryKey: ["upcoming"] }),
      qc.invalidateQueries({ queryKey: qk.networth }),
      qc.invalidateQueries({ queryKey: ["loan"] }),
      qc.invalidateQueries({ queryKey: ["portfolio"] }),
      qc.invalidateQueries({ queryKey: ["history"] }),
    ]);
}

export function useToggleEntry(month: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (e: { id: string; done: boolean }) =>
      api<MonthEntry>(`/entries/${e.id}`, { method: "PATCH", json: { done: e.done } }),
    onMutate: async ({ id, done }) => {
      await qc.cancelQueries({ queryKey: qk.month(month) });
      const prev = qc.getQueryData<MonthView>(qk.month(month));
      if (prev) {
        qc.setQueryData<MonthView>(qk.month(month), {
          ...prev,
          accounts: prev.accounts.map((a) => ({
            ...a,
            entries: a.entries.map((e) => (e.id === id ? { ...e, doneAt: done ? new Date().toISOString() : null } : e)),
          })),
        });
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(qk.month(month), ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.month(month) }),
  });
}
