import { describe, it, expect } from 'vitest';
import type { Account, Budget, Transaction } from '@/lib/db';
import {
  filterCurrentAccounts,
  getAvailableBudgets,
  getAvailableBudgetsForDate,
  parsePaymentDateString,
  filterTransactions,
  createBudgetsMap,
  groupTransactionsByDate,
  formatTransactionAmount,
  getUpdatedSearchParamsOnAccountChange,
  getUpdatedSearchParamsOnBudgetChange,
  buildTransactionUrl,
  getPostSaveTransactionRedirectUrl,
  findSuggestedBudgetIdsForPayee,
  resolveBudgetIdForAccount,
} from './transactionUtils';

describe('transactionUtils', () => {
  const sampleAccounts: Account[] = [
    { id: 'acc1', name: 'Zebra Account', category: 'Current Account', ownerId: 'p1', balance: 1000 },
    { id: 'acc2', name: 'Alpha Account', category: 'Current Account', ownerId: 'p1', balance: 500 },
    { id: 'acc3', name: 'Savings Pot', category: 'Easy Access Savings', ownerId: 'p1', balance: 2000 },
  ];

  const sampleBudgets: Budget[] = [
    { id: 'b1', name: 'Groceries', amount: 300, frequency: 'monthly', accountId: 'acc1' },
    { id: 'b2', name: 'Utilities', amount: 150, frequency: 'monthly', accountId: 'acc2' },
    { id: 'b3', name: 'Dining Out', amount: 100, frequency: 'monthly', accountId: 'acc1' },
  ];

  const sampleTransactions: Transaction[] = [
    { id: 'tx1', payee: 'Tesco', amount: 45.5, type: 'expense', date: '2025-05-15', accountId: 'acc1', budgetId: 'b1', icon: 'shopping_cart' },
    { id: 'tx2', payee: 'British Gas', amount: 80, type: 'expense', date: '2025-05-14', accountId: 'acc2', budgetId: 'b2', icon: 'bolt' },
    { id: 'tx3', payee: 'Salary', amount: 2000, type: 'income', date: '2025-05-15', accountId: 'acc1', icon: 'payments' },
  ];

  describe('filterCurrentAccounts', () => {
    it('filters Current Accounts only and sorts them alphabetically', () => {
      const result = filterCurrentAccounts(sampleAccounts);
      expect(result).toHaveLength(2);
      expect(result[0].name).toBe('Alpha Account');
      expect(result[1].name).toBe('Zebra Account');
    });
  });

  describe('getAvailableBudgets', () => {
    it('returns all budgets sorted alphabetically when no accountId is selected', () => {
      const result = getAvailableBudgets(sampleBudgets, '');
      expect(result).toHaveLength(3);
      expect(result.map((b) => b.name)).toEqual(['Dining Out', 'Groceries', 'Utilities']);
    });

    it('filters budgets matching selected accountId and sorts them', () => {
      const result = getAvailableBudgets(sampleBudgets, 'acc1');
      expect(result).toHaveLength(2);
      expect(result.map((b) => b.name)).toEqual(['Dining Out', 'Groceries']);
    });
  });

  describe('filterTransactions', () => {
    const budgetsMap = createBudgetsMap(sampleBudgets);

    it('returns all transactions when no filters selected', () => {
      const result = filterTransactions(sampleTransactions, '', '');
      expect(result).toHaveLength(3);
    });

    it('filters transactions by accountId', () => {
      const result = filterTransactions(sampleTransactions, 'acc2', '');
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('tx2');
    });

    it('filters transactions by budgetId', () => {
      const result = filterTransactions(sampleTransactions, 'acc1', 'b1');
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('tx1');
    });

    it('returns empty array when account and budget filters do not match any transaction', () => {
      const result = filterTransactions(sampleTransactions, 'acc2', 'b1');
      expect(result).toHaveLength(0);
    });

    it('filters transactions by startDate (inclusive)', () => {
      const result = filterTransactions(sampleTransactions, '', '', '2025-05-15', '');
      expect(result).toHaveLength(2);
      expect(result.map((t) => t.id)).toEqual(['tx1', 'tx3']);
    });

    it('filters transactions by endDate (inclusive)', () => {
      const result = filterTransactions(sampleTransactions, '', '', '', '2025-05-14');
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('tx2');
    });

    it('filters transactions within a date range', () => {
      const result = filterTransactions(sampleTransactions, '', '', '2025-05-14', '2025-05-15');
      expect(result).toHaveLength(3);

      const pastResult = filterTransactions(sampleTransactions, '', '', '2025-05-01', '2025-05-10');
      expect(pastResult).toHaveLength(0);
    });

    it('filters transactions by text search on payee (case-insensitive)', () => {
      const result = filterTransactions(sampleTransactions, '', '', '', '', 'tesco');
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('tx1');

      const upperResult = filterTransactions(sampleTransactions, '', '', '', '', 'BRITISH');
      expect(upperResult).toHaveLength(1);
      expect(upperResult[0].id).toBe('tx2');
    });

    it('filters transactions by text search on budget name', () => {
      const result = filterTransactions(sampleTransactions, '', '', '', '', 'groceries', budgetsMap);
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('tx1');
    });

    it('filters transactions by text search matching uncategorized', () => {
      const result = filterTransactions(sampleTransactions, '', '', '', '', 'uncat', budgetsMap);
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('tx3');
    });

    it('combines account, budget, date range, and search query filters', () => {
      const result = filterTransactions(
        sampleTransactions,
        'acc1',
        'b1',
        '2025-05-14',
        '2025-05-15',
        'tesco',
        budgetsMap
      );
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('tx1');

      const noMatch = filterTransactions(
        sampleTransactions,
        'acc1',
        'b1',
        '2025-05-14',
        '2025-05-15',
        'british',
        budgetsMap
      );
      expect(noMatch).toHaveLength(0);
    });
  });

  describe('createBudgetsMap', () => {
    it('maps budget array to budget object indexed by id', () => {
      const map = createBudgetsMap(sampleBudgets);
      expect(map['b1']).toEqual(sampleBudgets[0]);
      expect(map['b2']).toEqual(sampleBudgets[1]);
    });
  });

  describe('groupTransactionsByDate', () => {
    const fixedNow = new Date(2025, 4, 15, 12, 0, 0); // May 15, 2025

    it('groups transactions into Today, Yesterday, and formatted date strings', () => {
      const txToday: Transaction = { id: 't1', payee: 'P1', amount: 10, type: 'expense', date: '2025-05-15T10:00:00.000Z', accountId: 'acc1', icon: 'add' };
      const txYesterday: Transaction = { id: 't2', payee: 'P2', amount: 20, type: 'expense', date: '2025-05-14T18:00:00.000Z', accountId: 'acc1', icon: 'add' };
      const txOlder: Transaction = { id: 't3', payee: 'P3', amount: 30, type: 'expense', date: '2025-05-10T12:00:00.000Z', accountId: 'acc1', icon: 'add' };

      const grouped = groupTransactionsByDate([txToday, txYesterday, txOlder], fixedNow);

      expect(grouped['Today']).toHaveLength(1);
      expect(grouped['Today'][0].id).toBe('t1');

      expect(grouped['Yesterday']).toHaveLength(1);
      expect(grouped['Yesterday'][0].id).toBe('t2');

      const olderKeys = Object.keys(grouped).filter((k) => k !== 'Today' && k !== 'Yesterday');
      expect(olderKeys.length).toBe(1);
      expect(grouped[olderKeys[0]][0].id).toBe('t3');
    });
  });

  describe('formatTransactionAmount', () => {
    it('formats expense with minus sign prefix', () => {
      expect(formatTransactionAmount(45.5, 'expense')).toBe('-£45.50');
    });

    it('formats income with plus sign prefix', () => {
      expect(formatTransactionAmount(100, 'income')).toBe('+£100.00');
    });
  });

  describe('getUpdatedSearchParamsOnAccountChange', () => {
    it('preserves budgetId if budget belongs to new account', () => {
      const params = getUpdatedSearchParamsOnAccountChange('acc1', 'b1', sampleBudgets);
      expect(params).toEqual({ accountId: 'acc1', budgetId: 'b1' });
    });

    it('clears budgetId if budget does not belong to new account', () => {
      const params = getUpdatedSearchParamsOnAccountChange('acc2', 'b1', sampleBudgets);
      expect(params).toEqual({ accountId: 'acc2' });
    });

    it('preserves budgetId if all accounts selected (newAccountId = "")', () => {
      const params = getUpdatedSearchParamsOnAccountChange('', 'b1', sampleBudgets);
      expect(params).toEqual({ budgetId: 'b1' });
    });
  });

  describe('getUpdatedSearchParamsOnBudgetChange', () => {
    it('sets both accountId and budgetId when present', () => {
      const params = getUpdatedSearchParamsOnBudgetChange('b1', 'acc1');
      expect(params).toEqual({ accountId: 'acc1', budgetId: 'b1' });
    });

    it('omits budgetId when newBudgetId is empty', () => {
      const params = getUpdatedSearchParamsOnBudgetChange('', 'acc1');
      expect(params).toEqual({ accountId: 'acc1' });
    });
  });

  describe('buildTransactionUrl', () => {
    it('appends query params when present', () => {
      expect(buildTransactionUrl('/transactions/add', 'acc1', 'b1')).toBe('/transactions/add?accountId=acc1&budgetId=b1');
    });

    it('returns base path when no parameters are provided', () => {
      expect(buildTransactionUrl('/transactions/add', '', '')).toBe('/transactions/add');
    });
  });

  describe('Payment Form Pure Utilities', () => {
    it('resolves post-save redirect URLs based on origin and account filter', () => {
      expect(getPostSaveTransactionRedirectUrl('dashboard', 'acc1')).toBe('/');
      expect(getPostSaveTransactionRedirectUrl('', 'acc1')).toBe('/transactions?accountId=acc1');
      expect(getPostSaveTransactionRedirectUrl('', '')).toBe('/transactions');
    });

    it('finds suggested budget IDs from payment mappings case-insensitively', () => {
      const mappings = [
        { id: 'm1', paymentName: 'Tesco', budgetIds: ['b1', 'b2'] },
        { id: 'm2', paymentName: 'Netflix', budgetIds: ['b3'] },
      ];
      expect(findSuggestedBudgetIdsForPayee('TESCO EXTRA 123', mappings)).toEqual(['b1', 'b2']);
      expect(findSuggestedBudgetIdsForPayee('Unknown Shop', mappings)).toEqual([]);
      expect(findSuggestedBudgetIdsForPayee('', mappings)).toEqual([]);
    });

    it('clears budgetId when switching to an account that does not own the budget', () => {
      expect(resolveBudgetIdForAccount('b1', 'acc1', sampleBudgets)).toBe('b1');
      expect(resolveBudgetIdForAccount('b1', 'acc2', sampleBudgets)).toBe('');
      expect(resolveBudgetIdForAccount('', 'acc1', sampleBudgets)).toBe('');
    });

    it('filters available budgets by payment date while preserving an already-selected budget', () => {
      const datedBudgets: Budget[] = [
        {
          id: 'b_old',
          name: 'Old 2026',
          accountId: 'acc1',
          amount: 100,
          frequency: 'monthly',
          budgetStartDate: new Date(2026, 0, 1).getTime(),
          budgetEndDate: new Date(2026, 11, 31).getTime(),
        },
        {
          id: 'b_new',
          name: 'New 2027',
          accountId: 'acc1',
          amount: 120,
          frequency: 'monthly',
          budgetStartDate: new Date(2027, 0, 1).getTime(),
        },
      ];

      const dec28 = parsePaymentDateString('2026-12-28');
      const jan2 = parsePaymentDateString('2027-01-02');

      expect(getAvailableBudgetsForDate(datedBudgets, 'acc1', dec28).map((b) => b.id)).toEqual(['b_old']);
      expect(getAvailableBudgetsForDate(datedBudgets, 'acc1', jan2).map((b) => b.id)).toEqual(['b_new']);
      expect(getAvailableBudgetsForDate(datedBudgets, 'acc1', jan2, 'b_old').map((b) => b.id)).toEqual(['b_new', 'b_old']);
    });

    it('filters suggested payee budgets to only those active on the payment date', () => {
      const datedBudgets: Budget[] = [
        {
          id: 'b_old',
          name: 'Old Groceries',
          accountId: 'acc1',
          amount: 300,
          frequency: 'monthly',
          budgetStartDate: new Date(2026, 0, 1).getTime(),
          budgetEndDate: new Date(2026, 11, 31).getTime(),
        },
        {
          id: 'b_new',
          name: 'New Groceries',
          accountId: 'acc1',
          amount: 350,
          frequency: 'monthly',
          budgetStartDate: new Date(2027, 0, 1).getTime(),
        },
      ];
      const mappings = [{ id: 'm1', paymentName: 'Tesco', budgetIds: ['b_old', 'b_new'] }];

      expect(findSuggestedBudgetIdsForPayee('Tesco', mappings, datedBudgets, new Date(2026, 11, 28))).toEqual(['b_old']);
      expect(findSuggestedBudgetIdsForPayee('Tesco', mappings, datedBudgets, new Date(2027, 0, 2))).toEqual(['b_new']);
    });
  });
});
