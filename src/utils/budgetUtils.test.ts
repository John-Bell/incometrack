import { describe, it, expect } from 'vitest';
import {
  getTargetMonths,
  calculateGraphData,
  calculateBudgetAlerts,
  calculateCategoryTuningItems,
  filterAndSortBudgets,
  getBudgetAccounts,
  parseBudgetStartDate,
  formatBudgetStartDateInput,
  parseBudgetEndDate,
  formatBudgetEndDateInput,
  getBudgetLifecycleStatus,
  isBudgetActiveOnDate,
  isBudgetEnded,
  filterBudgetsByStatus,
  calculateBudgetForYear,
  calculateAnnualisedBudgetAmount,
  calculateBudgetItemDetails,
  getAvailableBudgetYears,
  getSelectableBudgetYears,
  calculateBudgetsSummaryTotals,
  filterBudgetsByYear,
} from './budgetUtils';
import type { Account, Budget, Transaction } from '@/lib/db';

describe('budgetUtils', () => {
  describe('getTargetMonths', () => {
    it('returns months from Jan to current month for YTD timeframe', () => {
      // Fixed date: May 15, 2025 (month index 4)
      const baseDate = new Date(2025, 4, 15);
      const months = getTargetMonths('ytd', false, baseDate);

      expect(months.length).toBe(5);
      expect(months[0]).toEqual({ year: 2025, monthIndex: 0, label: 'Jan' });
      expect(months[4]).toEqual({ year: 2025, monthIndex: 4, label: 'May' });
    });

    it('returns last 3 months for 3m timeframe when no annual budget exists', () => {
      const baseDate = new Date(2025, 4, 15); // May 2025
      const months = getTargetMonths('3m', false, baseDate);

      expect(months.length).toBe(3);
      expect(months[0]).toEqual({ year: 2025, monthIndex: 2, label: 'Mar' });
      expect(months[1]).toEqual({ year: 2025, monthIndex: 3, label: 'Apr' });
      expect(months[2]).toEqual({ year: 2025, monthIndex: 4, label: 'May' });
    });

    it('forces YTD timeframe when hasAnnualBudget is true', () => {
      const baseDate = new Date(2025, 4, 15);
      const months = getTargetMonths('6m', true, baseDate);

      expect(months.length).toBe(5); // Jan to May
      expect(months[0].label).toBe('Jan');
      expect(months[4].label).toBe('May');
    });

    it('returns all 12 months for a past selected year with YTD timeframe', () => {
      const baseDate = new Date(2026, 4, 15); // May 2026
      const months = getTargetMonths('ytd', false, baseDate, 2025);

      expect(months.length).toBe(12);
      expect(months[0]).toEqual({ year: 2025, monthIndex: 0, label: 'Jan' });
      expect(months[11]).toEqual({ year: 2025, monthIndex: 11, label: 'Dec' });
    });

    it('returns months ending at anchor month for a past selected year with rolling timeframe', () => {
      const baseDate = new Date(2026, 4, 15);
      const months = getTargetMonths('3m', false, baseDate, 2025);

      expect(months.length).toBe(3);
      expect(months[0]).toEqual({ year: 2025, monthIndex: 9, label: 'Oct' });
      expect(months[1]).toEqual({ year: 2025, monthIndex: 10, label: 'Nov' });
      expect(months[2]).toEqual({ year: 2025, monthIndex: 11, label: 'Dec' });
    });
  });

  describe('getAvailableBudgetYears', () => {
    it('returns unique years sorted in descending order including fallback year', () => {
      const budgets: Budget[] = [
        { id: 'b1', name: 'B1', amount: 100, frequency: 'monthly', accountId: 'acc1', budgetStartDate: new Date(2025, 3, 1).getTime() },
        { id: 'b2', name: 'B2', amount: 200, frequency: 'monthly', accountId: 'acc1', budgetStartDate: new Date(2027, 0, 1).getTime() },
      ];
      const transactions: Transaction[] = [
        { id: 't1', date: new Date(2024, 5, 10).getTime(), payee: 'Shop', amount: 50, type: 'expense', accountId: 'acc1' },
        { id: 't2', date: new Date(2025, 8, 10).getTime(), payee: 'Shop', amount: 50, type: 'expense', accountId: 'acc1' },
      ];

      const years = getAvailableBudgetYears(budgets, transactions, 2026);
      expect(years).toEqual([2027, 2026, 2025, 2024]);
    });

    it('always includes next year in selectable budget years for upcoming planning', () => {
      const budgets: Budget[] = [
        { id: 'b1', name: 'B1', amount: 100, frequency: 'monthly', accountId: 'acc1', budgetStartDate: new Date(2026, 3, 1).getTime() },
      ];
      expect(getSelectableBudgetYears(budgets, [], 2026)).toEqual([2027, 2026]);
    });

    it('calculates monthly and annualised summary totals excluding one-off budgets', () => {
      const budgets: Budget[] = [
        { id: 'b1', name: 'Groceries', amount: 300, frequency: 'monthly', accountId: 'acc1' },
        { id: 'b2', name: 'Insurance', amount: 1200, frequency: 'annual', accountId: 'acc1' },
        { id: 'b3', name: 'One-off', amount: 5000, frequency: 'annual', accountId: 'acc1', oneOffBudget: true },
      ];
      const totals = calculateBudgetsSummaryTotals(budgets);
      expect(totals.totalMonthly).toBe(400);
      expect(totals.totalAnnualised).toBe(4800);
    });
  });

  describe('filterBudgetsByYear', () => {
    it('filters out budgets whose budgetStartDate is strictly after the given calendar year', () => {
      const budgets: Budget[] = [
        { id: 'b1', name: 'Past/Current', amount: 100, frequency: 'monthly', accountId: 'acc1', budgetStartDate: new Date(2025, 5, 1).getTime() },
        { id: 'b2', name: 'Future', amount: 100, frequency: 'monthly', accountId: 'acc1', budgetStartDate: new Date(2027, 0, 1).getTime() },
      ];

      const result2025 = filterBudgetsByYear(budgets, 2025);
      expect(result2025.map((b) => b.id)).toEqual(['b1']);

      const result2027 = filterBudgetsByYear(budgets, 2027);
      expect(result2027.map((b) => b.id)).toEqual(['b1', 'b2']);
    });

    it('filters out budgets whose budgetEndDate is strictly before the given calendar year', () => {
      const budgets: Budget[] = [
        {
          id: 'b_2026_only',
          name: 'Old 2026 Budget',
          amount: 100,
          frequency: 'monthly',
          accountId: 'acc1',
          budgetStartDate: new Date(2026, 0, 1).getTime(),
          budgetEndDate: new Date(2026, 11, 31).getTime(),
        },
        {
          id: 'b_2027_new',
          name: 'New 2027 Budget',
          amount: 150,
          frequency: 'monthly',
          accountId: 'acc1',
          budgetStartDate: new Date(2027, 0, 1).getTime(),
        },
        {
          id: 'b_ongoing',
          name: 'Ongoing Budget',
          amount: 200,
          frequency: 'monthly',
          accountId: 'acc1',
          budgetStartDate: new Date(2026, 0, 1).getTime(),
        },
      ];

      expect(filterBudgetsByYear(budgets, 2026).map((b) => b.id)).toEqual(['b_2026_only', 'b_ongoing']);
      expect(filterBudgetsByYear(budgets, 2027).map((b) => b.id)).toEqual(['b_2027_new', 'b_ongoing']);
    });
  });

  describe('Budget Lifecycle & Date Range Helpers', () => {
    const dec28 = new Date(2026, 11, 28, 15, 0, 0);
    const dec31 = new Date(2026, 11, 31, 22, 30, 0);
    const jan1 = new Date(2027, 0, 1, 0, 5, 0);

    const retiring2026: Budget = {
      id: 'b_old',
      name: 'Old Budget',
      amount: 100,
      frequency: 'monthly',
      accountId: 'acc1',
      budgetStartDate: new Date(2026, 0, 1).getTime(),
      budgetEndDate: new Date(2026, 11, 31).getTime(),
    };

    const upcoming2027: Budget = {
      id: 'b_new',
      name: 'New 2027 Budget',
      amount: 120,
      frequency: 'monthly',
      accountId: 'acc1',
      budgetStartDate: new Date(2027, 0, 1).getTime(),
    };

    const ongoing: Budget = {
      id: 'b_ongoing',
      name: 'Ongoing',
      amount: 200,
      frequency: 'monthly',
      accountId: 'acc1',
      budgetStartDate: new Date(2026, 0, 1).getTime(),
    };

    it('classifies active, upcoming, and ended budgets inclusively on start/end boundary days', () => {
      expect(getBudgetLifecycleStatus(retiring2026, dec28)).toBe('active');
      expect(getBudgetLifecycleStatus(retiring2026, dec31)).toBe('active');
      expect(getBudgetLifecycleStatus(retiring2026, jan1)).toBe('ended');
      expect(isBudgetEnded(retiring2026, jan1)).toBe(true);

      expect(getBudgetLifecycleStatus(upcoming2027, dec28)).toBe('upcoming');
      expect(getBudgetLifecycleStatus(upcoming2027, dec31)).toBe('upcoming');
      expect(getBudgetLifecycleStatus(upcoming2027, jan1)).toBe('active');
      expect(isBudgetActiveOnDate(upcoming2027, dec28)).toBe(false);
      expect(isBudgetActiveOnDate(upcoming2027, jan1)).toBe(true);

      expect(getBudgetLifecycleStatus(ongoing, dec28)).toBe('active');
      expect(getBudgetLifecycleStatus(ongoing, jan1)).toBe('active');
    });

    it('filters budgets by status tab', () => {
      const all = [retiring2026, upcoming2027, ongoing];
      expect(filterBudgetsByStatus(all, 'active', dec28).map((b) => b.id)).toEqual(['b_old', 'b_ongoing']);
      expect(filterBudgetsByStatus(all, 'upcoming', dec28).map((b) => b.id)).toEqual(['b_new']);
      expect(filterBudgetsByStatus(all, 'ended', dec28).map((b) => b.id)).toEqual([]);
      expect(filterBudgetsByStatus(all, 'ended', jan1).map((b) => b.id)).toEqual(['b_old']);
      expect(filterBudgetsByStatus(all, 'all', dec28).map((b) => b.id)).toEqual(['b_old', 'b_new', 'b_ongoing']);
    });

    it('calculates pro-rated annual budget amount for projection years', () => {
      const y2026Start = new Date(2026, 0, 1, 0, 0, 0, 0).getTime();
      const y2026End = new Date(2026, 11, 31, 23, 59, 59, 999).getTime();
      const y2027Start = new Date(2027, 0, 1, 0, 0, 0, 0).getTime();
      const y2027End = new Date(2027, 11, 31, 23, 59, 59, 999).getTime();

      expect(calculateBudgetForYear(retiring2026, y2026Start, y2026End)).toBeCloseTo(1200, 2);
      expect(calculateBudgetForYear(retiring2026, y2027Start, y2027End)).toBe(0);

      expect(calculateBudgetForYear(upcoming2027, y2026Start, y2026End)).toBe(0);
      expect(calculateBudgetForYear(upcoming2027, y2027Start, y2027End)).toBeCloseTo(1440, 2);

      // Mid-year end (Jan 1 - Jun 30, 2026 ~ 181/365 of £1200)
      const halfYearBudget: Budget = {
        ...retiring2026,
        budgetEndDate: new Date(2026, 5, 30).getTime(),
      };
      const halfYearAmt = calculateBudgetForYear(halfYearBudget, y2026Start, y2026End);
      expect(halfYearAmt).toBeGreaterThan(580);
      expect(halfYearAmt).toBeLessThan(610);
    });

    it('excludes months after budgetEndDate in alerts and category tuning', () => {
      const sixMonths = [
        { year: 2026, monthIndex: 0, label: 'Jan' },
        { year: 2026, monthIndex: 1, label: 'Feb' },
        { year: 2026, monthIndex: 2, label: 'Mar' },
        { year: 2026, monthIndex: 3, label: 'Apr' },
        { year: 2026, monthIndex: 4, label: 'May' },
        { year: 2026, monthIndex: 5, label: 'Jun' },
      ];

      // Ended Feb 28, 2026; spent £100/mo during Jan and Feb (on target), £0 Mar-Jun
      const endedEarly: Budget = {
        id: 'b_ended_early',
        accountId: 'acc1',
        name: 'Early Ended',
        amount: 100,
        frequency: 'monthly',
        budgetStartDate: new Date(2026, 0, 1).getTime(),
        budgetEndDate: new Date(2026, 1, 28).getTime(),
      };

      const txs: Transaction[] = [
        { id: 't1', date: new Date(2026, 0, 10).getTime(), payee: 'P', amount: 100, type: 'expense', budgetId: 'b_ended_early', accountId: 'acc1' },
        { id: 't2', date: new Date(2026, 1, 10).getTime(), payee: 'P', amount: 100, type: 'expense', budgetId: 'b_ended_early', accountId: 'acc1' },
      ];

      const alerts = calculateBudgetAlerts(sixMonths, [endedEarly], txs, '');
      expect(alerts.slackAlerts).toHaveLength(0);

      const tuning = calculateCategoryTuningItems([endedEarly], sixMonths, txs);
      expect(tuning[0].avgSpend).toBe('£100/mo');
      expect(tuning[0].proposalText).toContain('On target');
    });

    it('marks upcoming and ended budgets with lifecycle status and formattedEndDate in item details', () => {
      const upcomingDetails = calculateBudgetItemDetails(upcoming2027, [], dec28);
      expect(upcomingDetails.lifecycleStatus).toBe('upcoming');
      expect(upcomingDetails.status).toBe('UPCOMING');
      expect(upcomingDetails.formattedEndDate).toBeUndefined();

      const endedDetails = calculateBudgetItemDetails(retiring2026, [], jan1);
      expect(endedDetails.lifecycleStatus).toBe('ended');
      expect(endedDetails.status).toBe('ENDED');
      expect(endedDetails.formattedEndDate).toBe('31 Dec 2026');
    });
  });

  describe('calculateGraphData', () => {
    const targetMonths = [
      { year: 2025, monthIndex: 2, label: 'Mar' },
      { year: 2025, monthIndex: 3, label: 'Apr' },
    ];

    const monthlyBudget: Budget = {
      id: 'b1',
      accountId: 'acc1',
      name: 'Dining',
      amount: 100,
      frequency: 'monthly',
    };

    it('returns empty result if no budget is selected or budget is not monthly', () => {
      const res = calculateGraphData(false, monthlyBudget, targetMonths, []);
      expect(res.barData).toEqual([]);
      expect(res.cap).toBe(0);
    });

    it('calculates monthly spend and exceeded status correctly', () => {
      const transactions: Transaction[] = [
        {
          id: 't1',
          date: new Date(2025, 2, 10).getTime(), // Mar
          payee: 'Rest 1',
          amount: 80,
          type: 'expense',
          budgetId: 'b1',
          accountId: 'acc1',
        },
        {
          id: 't2',
          date: new Date(2025, 3, 10).getTime(), // Apr
          payee: 'Rest 2',
          amount: 150,
          type: 'expense',
          budgetId: 'b1',
          accountId: 'acc1',
        },
      ];

      const res = calculateGraphData(true, monthlyBudget, targetMonths, transactions);

      expect(res.cap).toBe(100);
      expect(res.underCount).toBe(1);
      expect(res.exceededCount).toBe(1);
      expect(res.barData.length).toBe(2);

      // Mar: £80 (under cap)
      expect(res.barData[0].month).toBe('Mar');
      expect(res.barData[0].amount).toBe('£80');
      expect(res.barData[0].exceeded).toBe(false);

      // Apr: £150 (exceeded cap)
      expect(res.barData[1].month).toBe('Apr');
      expect(res.barData[1].amount).toBe('£150');
      expect(res.barData[1].exceeded).toBe(true);
    });
  });

  describe('calculateBudgetAlerts', () => {
    const targetMonths = [
      { year: 2025, monthIndex: 0, label: 'Jan' },
      { year: 2025, monthIndex: 1, label: 'Feb' },
    ];

    it('triggers overspend alert when breached in >35% of periods', () => {
      const budgets: Budget[] = [
        { id: 'b_over', accountId: 'acc1', name: 'Overspend Cat', amount: 100, frequency: 'monthly', budgetStartDate: new Date(2025, 0, 1).getTime() },
      ];

      const transactions: Transaction[] = [
        { id: 't1', date: new Date(2025, 0, 10).getTime(), payee: 'P1', amount: 150, type: 'expense', budgetId: 'b_over', accountId: 'acc1' },
        { id: 't2', date: new Date(2025, 1, 10).getTime(), payee: 'P2', amount: 150, type: 'expense', budgetId: 'b_over', accountId: 'acc1' },
      ];

      const alerts = calculateBudgetAlerts(targetMonths, budgets, transactions, '');

      expect(alerts.overspendAlerts.length).toBe(1);
      expect(alerts.overspendAlerts[0].budgetName).toBe('Overspend Cat');
      expect(alerts.overspendAlerts[0].breachedCount).toBe(2);
      expect(alerts.overspendAlerts[0].avgExcess).toBe(50);
    });

    it('excludes months before budgetStartDate when calculating alert averages and active periods', () => {
      const fourMonths = [
        { year: 2026, monthIndex: 0, label: 'Jan' },
        { year: 2026, monthIndex: 1, label: 'Feb' },
        { year: 2026, monthIndex: 2, label: 'Mar' },
        { year: 2026, monthIndex: 3, label: 'Apr' },
      ];

      // Budget started March 1, 2026 -> Active months are Mar and Apr (2 active months)
      const lateBudget: Budget = {
        id: 'b_late_alert',
        accountId: 'acc1',
        name: 'Late Alert Cat',
        amount: 100,
        frequency: 'monthly',
        budgetStartDate: new Date(2026, 2, 1).getTime(),
      };

      const transactions: Transaction[] = [
        { id: 't1', date: new Date(2026, 2, 10).getTime(), payee: 'P1', amount: 200, type: 'expense', budgetId: 'b_late_alert', accountId: 'acc1' },
        { id: 't2', date: new Date(2026, 3, 10).getTime(), payee: 'P2', amount: 200, type: 'expense', budgetId: 'b_late_alert', accountId: 'acc1' },
      ];

      const alerts = calculateBudgetAlerts(fourMonths, [lateBudget], transactions, '');

      expect(alerts.overspendAlerts.length).toBe(1);
      expect(alerts.overspendAlerts[0].breachedCount).toBe(2);
      expect(alerts.overspendAlerts[0].totalPeriods).toBe(2);
      // Total spent = 400 across 2 active months = £200 avg spend. Cap = 100, so avgExcess = £100
      expect(alerts.overspendAlerts[0].avgExcess).toBe(100);
    });

    it('does NOT trigger excess slack alert if any months are breached', () => {
      const threeMonths = [
        { year: 2026, monthIndex: 0, label: 'Jan' },
        { year: 2026, monthIndex: 1, label: 'Feb' },
        { year: 2026, monthIndex: 2, label: 'Mar' },
      ];

      // Cap = 100
      // Jan: £20 (low spend, slack)
      // Feb: £20 (low spend, slack) -> 2/3 = 66% slack months (>35%)
      // Mar: £150 (breached)
      const budget: Budget = {
        id: 'b_breached_slack',
        accountId: 'acc1',
        name: 'Breached Slack Cat',
        amount: 100,
        frequency: 'monthly',
        budgetStartDate: new Date(2026, 0, 1).getTime(),
      };

      const transactions: Transaction[] = [
        { id: 't1', date: new Date(2026, 0, 10).getTime(), payee: 'P1', amount: 20, type: 'expense', budgetId: 'b_breached_slack', accountId: 'acc1' },
        { id: 't2', date: new Date(2026, 1, 10).getTime(), payee: 'P2', amount: 20, type: 'expense', budgetId: 'b_breached_slack', accountId: 'acc1' },
        { id: 't3', date: new Date(2026, 2, 10).getTime(), payee: 'P3', amount: 150, type: 'expense', budgetId: 'b_breached_slack', accountId: 'acc1' },
      ];

      const alerts = calculateBudgetAlerts(threeMonths, [budget], transactions, '');

      // Because Mar is breached, Excess Slack should NOT be generated
      expect(alerts.slackAlerts.length).toBe(0);
    });

    it('triggers slack alert when spend is <30% of cap in >35% of periods', () => {
      const budgets: Budget[] = [
        { id: 'b_slack', accountId: 'acc1', name: 'Slack Cat', amount: 500, frequency: 'monthly', budgetStartDate: new Date(2025, 0, 1).getTime() },
      ];

      const transactions: Transaction[] = [
        { id: 't1', date: new Date(2025, 0, 10).getTime(), payee: 'P1', amount: 50, type: 'expense', budgetId: 'b_slack', accountId: 'acc1' },
        { id: 't2', date: new Date(2025, 1, 10).getTime(), payee: 'P2', amount: 50, type: 'expense', budgetId: 'b_slack', accountId: 'acc1' },
      ];

      const alerts = calculateBudgetAlerts(targetMonths, budgets, transactions, '');

      expect(alerts.slackAlerts.length).toBe(1);
      expect(alerts.slackAlerts[0].budgetName).toBe('Slack Cat');
      expect(alerts.slackAlerts[0].slackCount).toBe(2);
      expect(alerts.slackAlerts[0].avgUnspent).toBe(450);
    });
  });

  describe('calculateCategoryTuningItems', () => {
    const targetMonths = [
      { year: 2025, monthIndex: 0, label: 'Jan' },
      { year: 2025, monthIndex: 1, label: 'Feb' },
    ];

    it('handles monthly budget calculations and proposal generation', () => {
      const sortedBudgets: Budget[] = [
        { id: 'b1', accountId: 'acc1', name: 'Groceries', amount: 200, frequency: 'monthly', budgetStartDate: new Date(2025, 0, 1).getTime() },
      ];

      const transactions: Transaction[] = [
        { id: 't1', date: new Date(2025, 0, 10).getTime(), payee: 'Supermarket', amount: 250, type: 'expense', budgetId: 'b1', accountId: 'acc1' },
        { id: 't2', date: new Date(2025, 1, 10).getTime(), payee: 'Supermarket', amount: 250, type: 'expense', budgetId: 'b1', accountId: 'acc1' },
      ];

      const tuning = calculateCategoryTuningItems(sortedBudgets, targetMonths, transactions);

      expect(tuning.length).toBe(1);
      const item = tuning[0];
      expect(item.name).toBe('Groceries');
      expect(item.isMonthly).toBe(true);
      expect(item.isError).toBe(true);
      expect(item.proposalText).toContain('Under-budgeted by £50/mo');
      expect(item.actionLabel).toBe('Tune');
    });

    it('calculates average monthly spend using budgetStartDate to filter active months', () => {
      // 4 target months: Jan, Feb, Mar, Apr 2026
      const fourMonths = [
        { year: 2026, monthIndex: 0, label: 'Jan' },
        { year: 2026, monthIndex: 1, label: 'Feb' },
        { year: 2026, monthIndex: 2, label: 'Mar' },
        { year: 2026, monthIndex: 3, label: 'Apr' },
      ];

      // Budget started on April 1, 2026 -> only 1 active month in targetMonths (Apr 2026)
      const lateBudget: Budget = {
        id: 'b_late',
        accountId: 'acc1',
        name: 'Late Subscription',
        amount: 100,
        frequency: 'monthly',
        budgetStartDate: new Date(2026, 3, 1).getTime(),
      };

      const transactions: Transaction[] = [
        { id: 't1', date: new Date(2026, 3, 10).getTime(), payee: 'Sub Co', amount: 100, type: 'expense', budgetId: 'b_late', accountId: 'acc1' },
      ];

      const tuning = calculateCategoryTuningItems([lateBudget], fourMonths, transactions);

      expect(tuning.length).toBe(1);
      const item = tuning[0];
      // Avg spend is £100 / 1 active month = £100/mo (NOT £100 / 4 months = £25/mo)
      expect(item.avgSpend).toBe('£100/mo');
      expect(item.proposalText).toContain('On target');
    });

    it('hides unused cushion proposal if any months are breached even when overall avg spend is under monthly cap', () => {
      // 3 months target
      const threeMonths = [
        { year: 2026, monthIndex: 0, label: 'Jan' },
        { year: 2026, monthIndex: 1, label: 'Feb' },
        { year: 2026, monthIndex: 2, label: 'Mar' },
      ];

      // Monthly cap = £100
      // Jan: £0
      // Feb: £0
      // Mar: £150 (breached)
      // Total = £150, avg spend across 3 active months = £50/mo.
      // monthlyCap - avgSpend = 100 - 50 = 50 >= 10.
      // But breachedCount = 1 > 0, so showProposal should be false (no Unused Cushion).
      const budget: Budget = {
        id: 'b_breached_cushion',
        accountId: 'acc1',
        name: 'Breached Cushion Cat',
        amount: 100,
        frequency: 'monthly',
        budgetStartDate: new Date(2026, 0, 1).getTime(),
      };

      const transactions: Transaction[] = [
        { id: 't1', date: new Date(2026, 2, 10).getTime(), payee: 'P1', amount: 150, type: 'expense', budgetId: 'b_breached_cushion', accountId: 'acc1' },
      ];

      const tuning = calculateCategoryTuningItems([budget], threeMonths, transactions);

      expect(tuning.length).toBe(1);
      const item = tuning[0];
      expect(item.showProposal).toBe(false);
    });

    it('handles annual budget calculations and hides cushion proposals when within cap', () => {
      const sortedBudgets: Budget[] = [
        { id: 'b_annual', accountId: 'acc1', name: 'Car Insurance', amount: 1200, frequency: 'annual' },
      ];

      const transactions: Transaction[] = [
        { id: 't1', date: new Date(2025, 0, 10).getTime(), payee: 'Insurance Co', amount: 100, type: 'expense', budgetId: 'b_annual', accountId: 'acc1' },
      ];

      const tuning = calculateCategoryTuningItems(sortedBudgets, targetMonths, transactions);

      expect(tuning.length).toBe(1);
      const item = tuning[0];
      expect(item.name).toBe('Car Insurance');
      expect(item.isAnnual).toBe(true);
      expect(item.isError).toBe(false); // £100 total <= £1200 annual cap
      expect(item.showProposal).toBe(false); // Cushion proposals hidden for annual
    });

    it('uses budgetStartDate to calculate breached status text and excludes pre-start breaches', () => {
      // 4 target months: Jan, Feb, Mar, Apr 2026
      const fourMonths = [
        { year: 2026, monthIndex: 0, label: 'Jan' },
        { year: 2026, monthIndex: 1, label: 'Feb' },
        { year: 2026, monthIndex: 2, label: 'Mar' },
        { year: 2026, monthIndex: 3, label: 'Apr' },
      ];

      // Budget starts March 1, 2026 -> Active months are Mar and Apr (2 active months)
      const lateBudget: Budget = {
        id: 'b_status_test',
        accountId: 'acc1',
        name: 'Late Status Cat',
        amount: 100,
        frequency: 'monthly',
        budgetStartDate: new Date(2026, 2, 1).getTime(),
      };

      const transactions: Transaction[] = [
        // Jan spending (before budgetStartDate): £150 (would be over cap if evaluated, but before budgetStart)
        { id: 't1', date: new Date(2026, 0, 10).getTime(), payee: 'P1', amount: 150, type: 'expense', budgetId: 'b_status_test', accountId: 'acc1' },
        // Mar spending: £150 (active month, breached)
        { id: 't2', date: new Date(2026, 2, 10).getTime(), payee: 'P2', amount: 150, type: 'expense', budgetId: 'b_status_test', accountId: 'acc1' },
        // Apr spending: £50 (active month, within cap)
        { id: 't3', date: new Date(2026, 3, 10).getTime(), payee: 'P3', amount: 50, type: 'expense', budgetId: 'b_status_test', accountId: 'acc1' },
      ];

      const tuning = calculateCategoryTuningItems([lateBudget], fourMonths, transactions);

      expect(tuning.length).toBe(1);
      const item = tuning[0];
      // Active months = 2 (Mar, Apr). Active breached months = 1 (Mar).
      // Pre-start month breach (Jan) is excluded.
      expect(item.statusText).toBe('Breached: 1 of last 2 months');
    });
  });

  describe('filterAndSortBudgets', () => {
    const budgets: Budget[] = [
      { id: 'b1', accountId: 'acc1', name: 'Utilities', amount: 100, frequency: 'monthly' },
      { id: 'b2', accountId: 'acc2', name: 'Groceries', amount: 200, frequency: 'monthly' },
      { id: 'b3', accountId: 'acc1', name: 'Entertainment', amount: 50, frequency: 'monthly' },
    ];

    it('returns all budgets sorted alphabetically by name when selectedAccountId is empty', () => {
      const result = filterAndSortBudgets(budgets, '');
      expect(result.map((b) => b.name)).toEqual(['Entertainment', 'Groceries', 'Utilities']);
    });

    it('returns only budgets matching selectedAccountId sorted alphabetically by name', () => {
      const result = filterAndSortBudgets(budgets, 'acc1');
      expect(result.map((b) => b.name)).toEqual(['Entertainment', 'Utilities']);
    });
  });

  describe('getBudgetAccounts', () => {
    const accounts: Account[] = [
      { id: 'a1', ownerId: 'p1', name: 'Current Account B', balance: 1000, interestRate: 0, updatedAt: 0, category: 'Current Account', budgetOrder: 2 },
      { id: 'a2', ownerId: 'p1', name: 'Current Account A', balance: 500, interestRate: 0, updatedAt: 0, category: 'Current Account', budgetOrder: 1 },
      { id: 'a3', ownerId: 'p1', name: 'Savings Account', balance: 2000, interestRate: 5, updatedAt: 0, category: 'Savings' },
    ];

    it('filters out accounts without budgetOrder and sorts remaining accounts alphabetically by name', () => {
      const result = getBudgetAccounts(accounts);
      expect(result.length).toBe(2);
      expect(result.map((a) => a.name)).toEqual(['Current Account A', 'Current Account B']);
    });
  });

  describe('calculateBudgetItemDetails', () => {
    const refDate = new Date(2026, 4, 15); // May 15, 2026

    it('calculates monthly budget details correctly', () => {
      const budget: Budget = {
        id: 'b_m',
        accountId: 'acc1',
        name: 'Dining',
        amount: 200,
        frequency: 'monthly',
        budgetStartDate: new Date(2026, 3, 1).getTime(), // Apr 1 2026
      };

      const transactions: Transaction[] = [
        // Current month (May 2026) expense
        { id: 't1', date: new Date(2026, 4, 10).getTime(), payee: 'Bistro', amount: 100, type: 'expense', budgetId: 'b_m', accountId: 'acc1' },
        // Previous month expense (ignored for monthly actual)
        { id: 't2', date: new Date(2026, 3, 10).getTime(), payee: 'Cafe', amount: 150, type: 'expense', budgetId: 'b_m', accountId: 'acc1' },
        // Income transaction (ignored)
        { id: 't3', date: new Date(2026, 4, 12).getTime(), payee: 'Refund', amount: 50, type: 'income', budgetId: 'b_m', accountId: 'acc1' },
      ];

      const details = calculateBudgetItemDetails(budget, transactions, refDate);

      expect(details.isAnnual).toBe(false);
      expect(details.monthlyAmount).toBe(200);
      expect(details.annualAmount).toBe(2400);
      expect(details.actualAmount).toBe(100);
      expect(details.targetNum).toBe(200);
      expect(details.ratio).toBe(0.5);
      expect(details.percent).toBe(50);
      expect(details.status).toBe('PLENTY OF CAPACITY');
      expect(details.barColor).toBe('bg-emerald-500');
    });

    it('calculates annual budget details correctly across the full current year', () => {
      const budget: Budget = {
        id: 'b_a',
        accountId: 'acc1',
        name: 'Car Insurance',
        amount: 1200,
        frequency: 'annual',
      };

      const transactions: Transaction[] = [
        { id: 't1', date: new Date(2026, 0, 10).getTime(), payee: 'Insurer', amount: 600, type: 'expense', budgetId: 'b_a', accountId: 'acc1' },
        { id: 't2', date: new Date(2026, 4, 10).getTime(), payee: 'Insurer', amount: 600, type: 'expense', budgetId: 'b_a', accountId: 'acc1' },
      ];

      const details = calculateBudgetItemDetails(budget, transactions, refDate);

      expect(details.isAnnual).toBe(true);
      expect(details.monthlyAmount).toBe(100);
      expect(details.annualAmount).toBe(1200);
      expect(details.actualAmount).toBe(1200);
      expect(details.status).toBe('FULLY SPENT');
      expect(details.barColor).toBe('bg-orange-500');
    });

    it('returns OVERSPENT status when actual exceeds target', () => {
      const budget: Budget = { id: 'b1', accountId: 'acc1', name: 'Tech', amount: 100, frequency: 'monthly' };
      const transactions: Transaction[] = [
        { id: 't1', date: new Date(2026, 4, 10).getTime(), payee: 'Store', amount: 120, type: 'expense', budgetId: 'b1', accountId: 'acc1' },
      ];

      const details = calculateBudgetItemDetails(budget, transactions, refDate);

      expect(details.status).toBe('OVERSPENT');
      expect(details.barColor).toBe('bg-red-500');
    });

    it('returns OVERSPEND RISK status when ratio is >= 0.90 but <= 1.0', () => {
      const budget: Budget = { id: 'b1', accountId: 'acc1', name: 'Food', amount: 100, frequency: 'monthly' };
      const transactions: Transaction[] = [
        { id: 't1', date: new Date(2026, 4, 10).getTime(), payee: 'Store', amount: 95, type: 'expense', budgetId: 'b1', accountId: 'acc1' },
      ];

      const details = calculateBudgetItemDetails(budget, transactions, refDate);

      expect(details.status).toBe('OVERSPEND RISK');
      expect(details.barColor).toBe('bg-orange-500');
    });

    it('returns ON TRACK status when ratio is between 0.75 and 0.90', () => {
      const budget: Budget = { id: 'b1', accountId: 'acc1', name: 'Food', amount: 100, frequency: 'monthly' };
      const transactions: Transaction[] = [
        { id: 't1', date: new Date(2026, 4, 10).getTime(), payee: 'Store', amount: 80, type: 'expense', budgetId: 'b1', accountId: 'acc1' },
      ];

      const details = calculateBudgetItemDetails(budget, transactions, refDate);

      expect(details.status).toBe('ON TRACK');
      expect(details.barColor).toBe('bg-blue-500');
    });
  });

  describe('Budget Form Pure Utilities', () => {
    it('parses and formats budget start and end dates consistently', () => {
      const ts = parseBudgetStartDate('2026-04-01');
      expect(ts).toBe(new Date(2026, 3, 1).getTime());
      expect(formatBudgetStartDateInput(ts)).toBe('2026-04-01');
      expect(formatBudgetStartDateInput(undefined)).toBe('2026-04-01');

      const endTs = parseBudgetEndDate('2026-12-31');
      expect(endTs).toBe(new Date(2026, 11, 31).getTime());
      expect(formatBudgetEndDateInput(endTs)).toBe('2026-12-31');
      expect(parseBudgetEndDate('')).toBeUndefined();
      expect(formatBudgetEndDateInput(undefined)).toBe('');
    });

    it('calculates annualised budget amounts for monthly and annual frequencies', () => {
      expect(calculateAnnualisedBudgetAmount('150', 'monthly')).toBe(1800);
      expect(calculateAnnualisedBudgetAmount('1200', 'annual')).toBe(1200);
      expect(calculateAnnualisedBudgetAmount('', 'monthly')).toBe(0);
    });
  });
});
