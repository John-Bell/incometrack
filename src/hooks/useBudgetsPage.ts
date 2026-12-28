import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import {
  filterAndSortBudgets,
  filterBudgetsByYear,
  getBudgetAccounts,
  getSelectableBudgetYears,
  calculateBudgetsSummaryTotals,
  calculateBudgetItemDetails,
} from '@/utils/budgetUtils';

export type SelectedBudgetYear = number | 'all';

export function useBudgetsPage() {
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [selectedYear, setSelectedYear] = useState<SelectedBudgetYear>(() =>
    new Date().getFullYear()
  );

  const budgets = useLiveQuery(() => db.budgets.toArray()) || [];
  const transactions = useLiveQuery(() => db.transactions.toArray()) || [];
  const accounts = useLiveQuery(() => db.accounts.toArray()) || [];

  const now = new Date();
  const availableYears = getSelectableBudgetYears(budgets, transactions, now.getFullYear());

  const yearBudgets =
    selectedYear === 'all' ? budgets : filterBudgetsByYear(budgets, selectedYear);

  const sortedBudgets = filterAndSortBudgets(yearBudgets, selectedAccountId);
  const budgetAccounts = getBudgetAccounts(accounts);
  const summaryTotals = calculateBudgetsSummaryTotals(sortedBudgets);

  const budgetItems = sortedBudgets.map((budget) => ({
    budget,
    details: calculateBudgetItemDetails(
      budget,
      transactions,
      now,
      selectedYear === 'all' ? undefined : selectedYear
    ),
  }));

  return {
    selectedAccountId,
    setSelectedAccountId,
    selectedYear,
    setSelectedYear,
    availableYears,
    summaryTotals,
    budgets,
    sortedBudgets,
    budgetAccounts,
    budgetItems,
  };
}
