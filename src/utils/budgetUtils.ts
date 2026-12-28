import type { Account, Budget, Transaction } from '@/lib/db';

export interface TargetMonth {
  year: number;
  monthIndex: number;
  label: string;
}

export interface BarDataItem {
  month: string;
  amount: string;
  heightPct: number;
  exceeded: boolean;
}

export interface GraphDataResult {
  barData: BarDataItem[];
  underCount: number;
  exceededCount: number;
  cap: number;
}

export interface OverspendAlert {
  budgetId: string;
  budgetName: string;
  breachedCount: number;
  totalPeriods: number;
  avgExcess: number;
}

export interface SlackAlert {
  budgetId: string;
  budgetName: string;
  slackCount: number;
  totalPeriods: number;
  avgUnspent: number;
}

export interface BudgetAlertsResult {
  overspendAlerts: OverspendAlert[];
  slackAlerts: SlackAlert[];
}

export interface TuningMonthData {
  name: string;
  isError: boolean;
  amount: number;
}

export interface CategoryTuningItem {
  id: string;
  name: string;
  icon: string;
  cap: string;
  rawCap: number;
  totalSpent: number;
  statusText: string;
  isError: boolean;
  isMonthly: boolean;
  isAnnual: boolean;
  avgSpend: string;
  peakMonth: string;
  peakAmount: string;
  months: TuningMonthData[];
  proposalIcon: string;
  proposalText: string;
  actionLabel: string;
  showProposal: boolean;
}

export type BudgetLifecycleStatus = 'active' | 'upcoming' | 'ended';
export type BudgetStatusFilter = BudgetLifecycleStatus | 'all';

export interface BudgetItemDetails {
  isAnnual: boolean;
  monthlyAmount: number;
  annualAmount: number;
  startDateTs: number;
  formattedStartDate: string;
  endDateTs?: number;
  formattedEndDate?: string;
  lifecycleStatus: BudgetLifecycleStatus;
  actualAmount: number;
  targetNum: number;
  ratio: number;
  percent: number;
  status: string;
  barColor: string;
  chipClass: string;
}

export function getStartOfDayTs(dateOrTs: Date | number): number {
  const d = dateOrTs instanceof Date ? dateOrTs : new Date(dateOrTs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
}

export function getEndOfDayTs(dateOrTs: Date | number): number {
  const d = dateOrTs instanceof Date ? dateOrTs : new Date(dateOrTs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
}

export function getBudgetLifecycleStatus(
  budget: Budget,
  referenceDate: Date | number = new Date()
): BudgetLifecycleStatus {
  const refDayTs = getStartOfDayTs(referenceDate);

  if (budget.budgetStartDate !== undefined && budget.budgetStartDate !== null) {
    if (refDayTs < getStartOfDayTs(budget.budgetStartDate)) {
      return 'upcoming';
    }
  }

  if (budget.budgetEndDate !== undefined && budget.budgetEndDate !== null) {
    if (refDayTs > getStartOfDayTs(budget.budgetEndDate)) {
      return 'ended';
    }
  }

  return 'active';
}

export function isBudgetActiveOnDate(
  budget: Budget,
  referenceDate: Date | number = new Date()
): boolean {
  return getBudgetLifecycleStatus(budget, referenceDate) === 'active';
}

export function isBudgetEnded(
  budget: Budget,
  referenceDate: Date | number = new Date()
): boolean {
  return getBudgetLifecycleStatus(budget, referenceDate) === 'ended';
}

export function filterBudgetsByStatus(
  budgets: Budget[],
  statusFilter: BudgetStatusFilter,
  referenceDate: Date | number = new Date()
): Budget[] {
  if (statusFilter === 'all') {
    return budgets;
  }
  return budgets.filter((b) => getBudgetLifecycleStatus(b, referenceDate) === statusFilter);
}

export function calculateBudgetForYear(
  budget: Budget,
  yearStartTs: number,
  yearEndTs: number
): number {
  if (budget.oneOffBudget) {
    return 0;
  }

  const startTs =
    budget.budgetStartDate !== undefined && budget.budgetStartDate !== null
      ? getStartOfDayTs(budget.budgetStartDate)
      : -Infinity;
  const endTs =
    budget.budgetEndDate !== undefined && budget.budgetEndDate !== null
      ? getEndOfDayTs(budget.budgetEndDate)
      : Infinity;

  if (startTs > yearEndTs || endTs < yearStartTs) {
    return 0;
  }

  const baseAnnual = budget.frequency === 'monthly' ? budget.amount * 12 : budget.amount;
  const yearTotalMs = yearEndTs - yearStartTs;
  if (yearTotalMs <= 0) {
    return 0;
  }

  const effectiveStart = Math.max(yearStartTs, startTs);
  const effectiveEnd = Math.min(yearEndTs, endTs);

  if (effectiveStart > effectiveEnd) {
    return 0;
  }

  const activeMs = effectiveEnd - effectiveStart;
  const fraction = activeMs / yearTotalMs;

  return baseAnnual * fraction;
}

export interface BudgetSummaryTotals {
  totalMonthly: number;
  totalAnnualised: number;
}

export function getSelectableBudgetYears(
  budgets: Budget[],
  transactions: Transaction[],
  currentYear: number = new Date().getFullYear()
): number[] {
  const years = new Set(getAvailableBudgetYears(budgets, transactions, currentYear));
  years.add(currentYear + 1);
  return Array.from(years).sort((a, b) => b - a);
}

export function calculateBudgetsSummaryTotals(budgets: Budget[]): BudgetSummaryTotals {
  let totalMonthly = 0;
  let totalAnnualised = 0;

  for (const budget of budgets) {
    if (budget.oneOffBudget) continue;
    const isAnnual = budget.frequency === 'annual';
    totalMonthly += isAnnual ? budget.amount / 12 : budget.amount;
    totalAnnualised += isAnnual ? budget.amount : budget.amount * 12;
  }

  return { totalMonthly, totalAnnualised };
}

export function getAvailableBudgetYears(
  budgets: Budget[],
  transactions: Transaction[],
  fallbackYear: number = new Date().getFullYear()
): number[] {
  const yearsSet = new Set<number>();
  yearsSet.add(fallbackYear);

  for (const b of budgets) {
    if (b.budgetStartDate) {
      yearsSet.add(new Date(b.budgetStartDate).getFullYear());
    }
    if (b.budgetEndDate) {
      yearsSet.add(new Date(b.budgetEndDate).getFullYear());
    }
  }

  for (const t of transactions) {
    if (t.date) {
      yearsSet.add(new Date(t.date).getFullYear());
    }
  }

  return Array.from(yearsSet).sort((a, b) => b - a);
}

export function filterBudgetsByYear(budgets: Budget[], year: number): Budget[] {
  const yearStartTs = new Date(year, 0, 1, 0, 0, 0, 0).getTime();
  const yearEndTs = new Date(year, 11, 31, 23, 59, 59, 999).getTime();
  return budgets.filter((b) => {
    const budgetStart = b.budgetStartDate ?? new Date(2026, 3, 1).getTime();
    const budgetEnd =
      b.budgetEndDate !== undefined && b.budgetEndDate !== null
        ? getEndOfDayTs(b.budgetEndDate)
        : Infinity;
    return budgetStart <= yearEndTs && budgetEnd >= yearStartTs;
  });
}

export function filterAndSortBudgets(budgets: Budget[], selectedAccountId: string): Budget[] {
  const filtered = selectedAccountId
    ? budgets.filter((b) => b.accountId === selectedAccountId)
    : budgets;
  return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
}

export function getBudgetAccounts(accounts: Account[]): Account[] {
  return accounts
    .filter((acc) => acc.budgetOrder !== undefined && acc.budgetOrder !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function parseBudgetStartDate(budgetStartDate?: string): number {
  const [y, m, d] = (budgetStartDate || '2026-04-01').split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

export function formatBudgetStartDateInput(timestamp?: number): string {
  if (!timestamp) return '2026-04-01';
  const dateObj = new Date(timestamp);
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseBudgetEndDate(budgetEndDate?: string): number | undefined {
  if (!budgetEndDate || !budgetEndDate.trim()) return undefined;
  const [y, m, d] = budgetEndDate.split('-').map(Number);
  if (isNaN(y) || isNaN(m) || isNaN(d)) return undefined;
  return new Date(y, m - 1, d).getTime();
}

export function formatBudgetEndDateInput(timestamp?: number): string {
  if (timestamp === undefined || timestamp === null) return '';
  const dateObj = new Date(timestamp);
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calculateAnnualisedBudgetAmount(amount: string | number, frequency: string): number {
  const numericAmount = typeof amount === 'number' ? amount : parseFloat(amount) || 0;
  return frequency === 'monthly' ? numericAmount * 12 : numericAmount;
}

export function calculateBudgetItemDetails(
  budget: Budget,
  transactions: Transaction[],
  currentDate: Date = new Date(),
  selectedYear?: number
): BudgetItemDetails {
  const isAnnual = budget.frequency === 'annual';
  const monthlyAmount = isAnnual ? budget.amount / 12 : budget.amount;
  const annualAmount = isAnnual ? budget.amount : budget.amount * 12;

  const startDateTs = budget.budgetStartDate ?? new Date(2026, 3, 1).getTime();
  const formattedStartDate = new Date(startDateTs).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const endDateTs =
    budget.budgetEndDate !== undefined && budget.budgetEndDate !== null
      ? budget.budgetEndDate
      : undefined;
  const formattedEndDate =
    endDateTs !== undefined
      ? new Date(endDateTs).toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
      : undefined;

  const lifecycleStatus = getBudgetLifecycleStatus(budget, currentDate);

  const budgetTransactions = transactions.filter(
    (t) => t.budgetId === budget.id && t.type === 'expense'
  );

  const effectiveYear = selectedYear ?? currentDate.getFullYear();

  let actualAmount = 0;
  if (!isAnnual) {
    const currentMonth = currentDate.getMonth();
    actualAmount = budgetTransactions
      .filter((t) => {
        const d = new Date(t.date);
        return d.getMonth() === currentMonth && d.getFullYear() === effectiveYear;
      })
      .reduce((sum, t) => sum + t.amount, 0);
  } else {
    actualAmount = budgetTransactions
      .filter((t) => new Date(t.date).getFullYear() === effectiveYear)
      .reduce((sum, t) => sum + t.amount, 0);
  }

  const targetNum = budget.amount;
  const ratio = targetNum > 0 ? actualAmount / targetNum : 0;
  const percent = Math.min(ratio * 100, 100);

  const actualRound = Math.round(actualAmount * 100);
  const targetRound = Math.round(targetNum * 100);

  let status = 'ON TRACK';
  let barColor = 'bg-blue-500';
  let chipClass = 'bg-blue-500/10 text-blue-500';

  if (lifecycleStatus === 'upcoming') {
    status = 'UPCOMING';
    barColor = 'bg-indigo-400';
    chipClass = 'bg-indigo-500/10 text-indigo-500';
  } else if (lifecycleStatus === 'ended') {
    status = 'ENDED';
    barColor = 'bg-slate-400';
    chipClass = 'bg-slate-500/10 text-slate-500';
  } else if (actualRound > targetRound) {
    status = 'OVERSPENT';
    barColor = 'bg-red-500';
    chipClass = 'bg-red-500/10 text-red-500';
  } else if (actualRound === targetRound && targetRound > 0) {
    status = 'FULLY SPENT';
    barColor = 'bg-orange-500';
    chipClass = 'bg-orange-500/10 text-orange-500';
  } else if (ratio >= 0.90) {
    status = 'OVERSPEND RISK';
    barColor = 'bg-orange-500';
    chipClass = 'bg-orange-500/10 text-orange-500';
  } else if (ratio <= 0.75) {
    status = 'PLENTY OF CAPACITY';
    barColor = 'bg-emerald-500';
    chipClass = 'bg-emerald-500/10 text-emerald-500';
  }

  return {
    isAnnual,
    monthlyAmount,
    annualAmount,
    startDateTs,
    formattedStartDate,
    endDateTs,
    formattedEndDate,
    lifecycleStatus,
    actualAmount,
    targetNum,
    ratio,
    percent,
    status,
    barColor,
    chipClass,
  };
}

export function getTargetMonths(
  selectedTimeframe: string,
  hasAnnualBudget: boolean,
  baseDate: Date = new Date(),
  selectedYear?: number
): TargetMonth[] {
  const baseYear = baseDate.getFullYear();
  const baseMonth = baseDate.getMonth();
  const effectiveYear = selectedYear ?? baseYear;

  const activeTimeframe = hasAnnualBudget && selectedTimeframe !== 'ytd' ? 'ytd' : selectedTimeframe;

  const targetMonths: TargetMonth[] = [];

  if (activeTimeframe === 'ytd') {
    const endMonth = effectiveYear === baseYear ? baseMonth : (effectiveYear < baseYear ? 11 : baseMonth);
    for (let m = 0; m <= endMonth; m++) {
      const d = new Date(effectiveYear, m, 1);
      targetMonths.push({
        year: effectiveYear,
        monthIndex: m,
        label: d.toLocaleString('en-GB', { month: 'short' }),
      });
    }
  } else {
    const count = activeTimeframe === '3m' ? 3 : activeTimeframe === '9m' ? 9 : 6;
    const anchorMonth = effectiveYear === baseYear ? baseMonth : 11;
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(effectiveYear, anchorMonth - i, 1);
      targetMonths.push({
        year: d.getFullYear(),
        monthIndex: d.getMonth(),
        label: d.toLocaleString('en-GB', { month: 'short' }),
      });
    }
  }
  return targetMonths;
}

export function calculateGraphData(
  isMonthlyBudgetSelected: boolean,
  selectedBudget: Budget | undefined,
  targetMonths: TargetMonth[],
  transactions: Transaction[]
): GraphDataResult {
  const capAmount = selectedBudget ? Number(selectedBudget.amount) || 0 : 0;

  if (!isMonthlyBudgetSelected || !selectedBudget) {
    return { barData: [], underCount: 0, exceededCount: 0, cap: 0 };
  }

  let underCount = 0;
  let exceededCount = 0;

  const barData = targetMonths.map(({ year, monthIndex, label }) => {
    const monthSpent = transactions
      .filter((t) => {
        if (t.budgetId !== selectedBudget.id) return false;
        if (t.type && t.type !== 'expense') return false;
        const d = new Date(t.date);
        return d.getFullYear() === year && d.getMonth() === monthIndex;
      })
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    const exceeded = capAmount > 0 ? monthSpent > capAmount : monthSpent > 0;
    if (exceeded) {
      exceededCount++;
    } else {
      underCount++;
    }

    const heightPct =
      capAmount > 0
        ? Math.min(100, Math.round((monthSpent / capAmount) * 70))
        : monthSpent > 0
        ? 100
        : 0;

    const formattedAmount =
      monthSpent >= 1000
        ? `£${(monthSpent / 1000).toFixed(2)}k`
        : `£${Math.round(monthSpent)}`;

    return {
      month: label,
      amount: formattedAmount,
      heightPct,
      exceeded,
    };
  });

  return { barData, underCount, exceededCount, cap: capAmount };
}

export function calculateBudgetAlerts(
  targetMonths: TargetMonth[],
  scopedBudgets: Budget[],
  transactions: Transaction[],
  selectedAccountId: string
): BudgetAlertsResult {
  const totalPeriods = targetMonths.length;

  if (totalPeriods === 0 || scopedBudgets.length === 0) {
    return { overspendAlerts: [], slackAlerts: [] };
  }

  const overspendCandidates: {
    budget: Budget;
    breachedCount: number;
    activePeriods: number;
    avgExcess: number;
  }[] = [];

  const slackCandidates: {
    budget: Budget;
    slackCount: number;
    activePeriods: number;
    avgUnspent: number;
  }[] = [];

  for (const budget of scopedBudgets) {
    const isMonthly =
      budget.frequency === 'monthly' || budget.frequency === 'month' || !budget.frequency;
    if (!isMonthly) continue;

    const cap = Number(budget.amount) || 0;
    if (cap <= 0) continue;

    const budgetStart = budget.budgetStartDate ?? new Date(2026, 3, 1).getTime();
    const budgetEnd =
      budget.budgetEndDate !== undefined && budget.budgetEndDate !== null
        ? getEndOfDayTs(budget.budgetEndDate)
        : Infinity;

    const activeTargetMonths = targetMonths.filter(({ year, monthIndex }) => {
      const monthStartTs = new Date(year, monthIndex, 1, 0, 0, 0, 0).getTime();
      const monthEndTs = new Date(year, monthIndex + 1, 0, 23, 59, 59, 999).getTime();
      return monthEndTs >= budgetStart && monthStartTs <= budgetEnd;
    });

    const activePeriods = activeTargetMonths.length;
    if (activePeriods === 0) continue;

    let breachedCount = 0;
    let slackCount = 0;
    let totalSpent = 0;
    let breachedExcessTotal = 0;
    let slackUnspentTotal = 0;

    for (const { year, monthIndex } of activeTargetMonths) {
      const monthSpent = transactions
        .filter((t) => {
          if (selectedAccountId && t.accountId && t.accountId !== selectedAccountId) return false;
          if (t.budgetId !== budget.id) return false;
          if (t.type && t.type === 'income') return false;
          const d = new Date(t.date);
          return d.getFullYear() === year && d.getMonth() === monthIndex;
        })
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

      totalSpent += monthSpent;

      if (monthSpent > cap) {
        breachedCount++;
        breachedExcessTotal += monthSpent - cap;
      }
      if (monthSpent < 0.3 * cap) {
        slackCount++;
        slackUnspentTotal += cap - monthSpent;
      }
    }

    const avgSpend = totalSpent / activePeriods;

    if (breachedCount / activePeriods > 0.35) {
      const avgExcess = avgSpend > cap ? avgSpend - cap : breachedExcessTotal / breachedCount;
      overspendCandidates.push({
        budget,
        breachedCount,
        activePeriods,
        avgExcess,
      });
    }

    if (breachedCount === 0 && slackCount / activePeriods > 0.35) {
      const avgUnspent = cap > avgSpend ? cap - avgSpend : slackUnspentTotal / slackCount;
      slackCandidates.push({
        budget,
        slackCount,
        activePeriods,
        avgUnspent,
      });
    }
  }

  overspendCandidates.sort(
    (a, b) => b.breachedCount - a.breachedCount || b.avgExcess - a.avgExcess
  );
  slackCandidates.sort(
    (a, b) => b.slackCount - a.slackCount || b.avgUnspent - a.avgUnspent
  );

  const overspendBudgetIds = new Set(overspendCandidates.map((c) => c.budget.id));
  const filteredSlackCandidates = slackCandidates.filter(
    (c) => !overspendBudgetIds.has(c.budget.id)
  );

  return {
    overspendAlerts: overspendCandidates.map((c) => ({
      budgetId: c.budget.id,
      budgetName: c.budget.name,
      breachedCount: c.breachedCount,
      totalPeriods: c.activePeriods,
      avgExcess: c.avgExcess,
    })),
    slackAlerts: filteredSlackCandidates.map((c) => ({
      budgetId: c.budget.id,
      budgetName: c.budget.name,
      slackCount: c.slackCount,
      totalPeriods: c.activePeriods,
      avgUnspent: c.avgUnspent,
    })),
  };
}

export function calculateCategoryTuningItems(
  sortedBudgets: Budget[],
  targetMonths: TargetMonth[],
  transactions: Transaction[]
): CategoryTuningItem[] {
  return sortedBudgets.map((budget) => {
    const cap = Number(budget.amount) || 0;
    const isAnnual = budget.frequency === 'annual';
    const isMonthly = budget.frequency === 'monthly' || budget.frequency === 'month';
    const monthlyCap = isAnnual ? cap / 12 : cap;

    const budgetStart = budget.budgetStartDate ?? new Date(2026, 3, 1).getTime();
    const budgetEnd =
      budget.budgetEndDate !== undefined && budget.budgetEndDate !== null
        ? getEndOfDayTs(budget.budgetEndDate)
        : Infinity;
    const activeTargetMonths = targetMonths.filter(({ year, monthIndex }) => {
      const monthStartTs = new Date(year, monthIndex, 1, 0, 0, 0, 0).getTime();
      const monthEndTs = new Date(year, monthIndex + 1, 0, 23, 59, 59, 999).getTime();
      return monthEndTs >= budgetStart && monthStartTs <= budgetEnd;
    });
    const activeMonthCount = activeTargetMonths.length;

    let totalSpent = 0;
    let breachedCount = 0;
    let maxSpend = -1;
    let peakMonthLabel = targetMonths[0]?.label || 'Current';

    const monthsData = targetMonths.map(({ year, monthIndex, label }) => {
      const monthSpent = transactions
        .filter((t) => {
          if (t.budgetId !== budget.id) return false;
          if (t.type && t.type === 'income') return false;
          const d = new Date(t.date);
          return d.getFullYear() === year && d.getMonth() === monthIndex;
        })
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

      totalSpent += monthSpent;

      if (monthSpent > maxSpend) {
        maxSpend = monthSpent;
        peakMonthLabel = label;
      }

      const isError = isAnnual
        ? cap > 0
          ? totalSpent > cap
          : monthSpent > 0
        : monthlyCap > 0
        ? monthSpent > monthlyCap
        : monthSpent > 0;

      const monthStartTs = new Date(year, monthIndex, 1, 0, 0, 0, 0).getTime();
      const monthEndTs = new Date(year, monthIndex + 1, 0, 23, 59, 59, 999).getTime();
      const isActiveMonth = monthEndTs >= budgetStart && monthStartTs <= budgetEnd;

      if (isError && isActiveMonth) {
        breachedCount++;
      }

      return {
        name: label,
        isError,
        amount: monthSpent,
      };
    });

    const avgSpend = activeMonthCount > 0 ? totalSpent / activeMonthCount : (targetMonths.length > 0 ? totalSpent / targetMonths.length : 0);

    let statusText = 'Always within budget';
    if (breachedCount > 0) {
      statusText = `Breached: ${breachedCount} of last ${activeMonthCount} months`;
    }

    let proposalIcon = 'check_circle';
    let proposalText = `On target · Maintain current £${Math.round(monthlyCap).toLocaleString('en-GB')}/mo cap`;
    let actionLabel = 'Keep';
    let showProposal = true;

    if (monthlyCap <= 0) {
      proposalIcon = 'info';
      proposalText = 'No budget cap set';
      actionLabel = 'Set Cap';
    } else if (avgSpend > monthlyCap) {
      const diff = Math.round(avgSpend - monthlyCap);
      const suggestedCap = Math.round(avgSpend);
      proposalIcon = 'trending_up';
      proposalText = `Under-budgeted by £${diff.toLocaleString('en-GB')}/mo · Suggest adjusting cap to £${suggestedCap.toLocaleString('en-GB')}/mo`;
      actionLabel = 'Tune';
    } else if (monthlyCap - avgSpend >= 10) {
      if (isAnnual || breachedCount > 0) {
        showProposal = false;
      } else {
        const cushion = Math.round(monthlyCap - avgSpend);
        const suggestedCap = Math.round(avgSpend);
        proposalIcon = 'check_circle';
        proposalText = `Unused cushion: £${cushion.toLocaleString('en-GB')}/mo · Safe to trim cap to £${suggestedCap.toLocaleString('en-GB')}/mo`;
        actionLabel = 'Trim';
      }
    } else {
      if (isAnnual) {
        showProposal = false;
      }
    }

    const capText = isAnnual
      ? `£${cap.toLocaleString('en-GB')}/yr (£${Math.round(monthlyCap).toLocaleString('en-GB')}/mo)`
      : `£${cap.toLocaleString('en-GB')}/mo`;

    const catIsError = isAnnual
      ? cap > 0
        ? totalSpent > cap
        : totalSpent > 0
      : breachedCount > 0;

    return {
      id: budget.id,
      name: budget.name,
      icon: budget.icon || 'payments',
      cap: capText,
      rawCap: cap,
      totalSpent,
      statusText,
      isError: catIsError,
      isMonthly,
      isAnnual,
      avgSpend: isMonthly ? `£${Math.round(avgSpend).toLocaleString('en-GB')}/mo` : 'N/A',
      peakMonth: peakMonthLabel,
      peakAmount: maxSpend >= 0 ? `£${Math.round(maxSpend).toLocaleString('en-GB')}` : '£0',
      months: monthsData,
      proposalIcon,
      proposalText,
      actionLabel,
      showProposal,
    };
  });
}
