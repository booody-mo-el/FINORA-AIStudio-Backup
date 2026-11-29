import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api, formatMoney } from '../api/client';
import { AnimatedCounter } from '../components/AnimatedCounter';
import {
  CategoryComparisonChart,
  CategoryDonutChart,
  MonthlyBarChart,
  SpendingTrendChart,
} from '../components/Charts';
import { LazySculpture, LazySculptureFallback } from '../components/LazySculpture';
import { FinoraLogo } from '../components/SidebarNav';
import type { ReportsData } from '../types/finance';

interface ReportsPageProps {
  currencySymbol: string;
}

type PeriodFilter = 'all' | '3m' | '1m';

function computePctDelta(curr: number, prev: number): number | null {
  if (prev <= 0) return null;
  return Math.round(((curr - prev) / prev) * 100);
}

export function ReportsPage({ currencySymbol }: ReportsPageProps) {
  const [report, setReport] = useState<ReportsData | null>(null);
  const [period, setPeriod] = useState<PeriodFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getReports()
      .then((data) => {
        if (!active) return;
        setReport(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load financial reports.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredMonthly = useMemo(() => {
    if (!report) return [];
    return period === '3m'
      ? report.monthly_statistics.slice(-3)
      : period === '1m'
        ? report.monthly_statistics.slice(-1)
        : report.monthly_statistics;
  }, [report, period]);

  const {
    periodIncome,
    periodExpenses,
    periodNet,
    periodSavingsRate,
    periodScopeLabel,
    momExpenseDelta,
    momIncomeDelta,
  } = useMemo(() => {
    if (!report) {
      return {
        periodIncome: 0,
        periodExpenses: 0,
        periodNet: 0,
        periodSavingsRate: null as number | null,
        periodScopeLabel: 'All recorded periods',
        momExpenseDelta: null as number | null,
        momIncomeDelta: null as number | null,
      };
    }

    const hasMonthly = filteredMonthly.length > 0;
    const pIncome =
      period === 'all' || !hasMonthly
        ? report.total_income
        : filteredMonthly.reduce((acc, m) => acc + m.income, 0);
    const pExpenses =
      period === 'all' || !hasMonthly
        ? report.total_expenses
        : filteredMonthly.reduce((acc, m) => acc + m.expenses, 0);
    const pNet =
      period === 'all' || !hasMonthly ? report.remaining_balance : pIncome - pExpenses;
    const pSavingsRate = pIncome > 0 ? Math.round((pNet / pIncome) * 100) : null;
    const scopeLabel =
      period === '3m'
        ? 'Last 3 months'
        : period === '1m'
          ? filteredMonthly[0]?.label || 'Latest month'
          : 'All recorded periods';

    const stats = report.monthly_statistics;
    const prevMonth = stats.length >= 2 ? stats[stats.length - 2] : null;
    const latestMonth = stats.length >= 1 ? stats[stats.length - 1] : null;

    return {
      periodIncome: pIncome,
      periodExpenses: pExpenses,
      periodNet: pNet,
      periodSavingsRate: pSavingsRate,
      periodScopeLabel: scopeLabel,
      momExpenseDelta:
        prevMonth && latestMonth ? computePctDelta(latestMonth.expenses, prevMonth.expenses) : null,
      momIncomeDelta:
        prevMonth && latestMonth ? computePctDelta(latestMonth.income, prevMonth.income) : null,
    };
  }, [report, filteredMonthly, period]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] p-8 flex flex-col items-center justify-center gap-3">
          <LazySculptureFallback variant="loader" className="h-[150px] max-w-[260px]" />
          <FinoraLogo />
          <p className="text-xs tracking-[0.14em] uppercase text-[#929890]">
            Compiling Financial Analytics
          </p>
        </div>
        <div className="h-56 rounded-2xl bg-[#171A18]/80 border border-[#303631] animate-pulse" />
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="p-6 rounded-xl bg-[#171A18] border border-[#E07A5F]/50 text-sm text-[#E07A5F]">
        {error || 'Report data unavailable.'}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#303631]">
        <div>
          <h2 className="font-editorial text-3xl text-[#F1F0E8]">Financial Reports</h2>
          <p className="text-xs text-[#929890] mt-1">
            Interactive monthly spending analytics, period comparisons, and category breakdowns.
          </p>
        </div>

        <div className="flex items-center p-1 rounded-lg bg-[#171A18] border border-[#303631] shrink-0">
          {(
            [
              { id: 'all', label: 'All Periods' },
              { id: '3m', label: 'Last 3 Months' },
              { id: '1m', label: 'Latest Month' },
            ] as const
          ).map((item) => {
            const active = period === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPeriod(item.id)}
                className={`relative px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active ? 'text-[#101211] font-semibold' : 'text-[#929890] hover:text-[#F1F0E8]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="reports-period-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-md bg-[#B7E36B]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Period-Responsive 3-Column Summary Band */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="grid grid-cols-1 md:grid-cols-3 border-y border-[#303631] divide-y md:divide-y-0 md:divide-x divide-[#303631]"
      >
        <div className="py-5 md:pr-6">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[#929890]">Period Income</p>
            {momIncomeDelta !== null && (
              <span
                className={`font-mono-num text-[11px] ${
                  momIncomeDelta >= 0 ? 'text-[#B7E36B]' : 'text-[#E07A5F]'
                }`}
              >
                MoM {momIncomeDelta > 0 ? `+${momIncomeDelta}%` : `${momIncomeDelta}%`}
              </span>
            )}
          </div>
          <AnimatedCounter
            value={periodIncome}
            symbol={currencySymbol}
            className="font-editorial-num text-3xl text-[#B7E36B] mt-1.5 block"
          />
          <p className="text-xs text-[#929890] mt-1">{periodScopeLabel}</p>
        </div>

        <div className="py-5 md:px-6">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[#929890]">Period Expenses</p>
            {momExpenseDelta !== null && (
              <span
                className={`font-mono-num text-[11px] ${
                  momExpenseDelta <= 0 ? 'text-[#B7E36B]' : 'text-[#E07A5F]'
                }`}
              >
                MoM {momExpenseDelta > 0 ? `+${momExpenseDelta}%` : `${momExpenseDelta}%`}
              </span>
            )}
          </div>
          <AnimatedCounter
            value={periodExpenses}
            symbol={currencySymbol}
            className="font-editorial-num text-3xl text-[#F1F0E8] mt-1.5 block"
          />
          <p className="text-xs text-[#929890] mt-1">{periodScopeLabel}</p>
        </div>

        <div className="py-5 md:pl-6">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[#929890]">Net Cashflow</p>
            {periodSavingsRate !== null && (
              <span
                className={`font-mono-num text-[11px] ${
                  periodSavingsRate >= 0 ? 'text-[#B7E36B]' : 'text-[#E07A5F]'
                }`}
              >
                {periodSavingsRate >= 0 ? `+${periodSavingsRate}%` : `${periodSavingsRate}%`} saved
              </span>
            )}
          </div>
          <AnimatedCounter
            value={periodNet}
            symbol={currencySymbol}
            className={`font-editorial-num text-3xl mt-1.5 block ${
              periodNet >= 0 ? 'text-[#F1F0E8]' : 'text-[#E07A5F]'
            }`}
          />
          <p className="text-xs text-[#929890] mt-1">
            {period === 'all' ? 'Cumulative Income minus Expenses' : `Net flow · ${periodScopeLabel}`}
          </p>
        </div>
      </motion.div>

      {report.monthly_statistics.length === 0 &&
        report.total_expenses === 0 &&
        report.total_income === 0 && (
          <div className="p-8 rounded-2xl bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] text-center space-y-2">
            <LazySculpture
              variant="empty"
              interactive={false}
              className="h-[155px] max-w-[260px] mx-auto"
            />
            <p className="text-sm font-medium text-[#F1F0E8]">No analytics data yet</p>
            <p className="text-xs text-[#929890] max-w-md mx-auto">
              Add income or expense transactions to generate interactive monthly trends and category comparisons.
            </p>
          </div>
        )}

      {/* Primary Interactive Monthly Charts (Period-Scoped) */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`monthly-charts-${period}`}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="grid grid-cols-1 xl:grid-cols-12 gap-8"
        >
          <div className="xl:col-span-7 p-6 rounded-2xl bg-[#171A18] border border-[#303631] hover:border-[#424A43] transition-colors duration-200 shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-editorial text-xl text-[#F1F0E8]">
                  Monthly Income vs. Expenses
                </h3>
                <p className="text-xs text-[#929890] mt-0.5">
                  Interactive comparison with net cashflow trend line ({periodScopeLabel})
                </p>
              </div>
              {momExpenseDelta !== null && (
                <span className="font-mono-num text-xs text-[#F1F0E8] whitespace-nowrap shrink-0">
                  MoM Spend {momExpenseDelta > 0 ? `+${momExpenseDelta}%` : `${momExpenseDelta}%`}
                </span>
              )}
            </div>
            <MonthlyBarChart data={filteredMonthly} currencySymbol={currencySymbol} />
          </div>

          <div className="xl:col-span-5 p-6 rounded-2xl bg-[#171A18] border border-[#303631] hover:border-[#424A43] transition-colors duration-200 shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] space-y-5">
            <div>
              <h3 className="font-editorial text-xl text-[#F1F0E8]">
                Spending &amp; Income Trends
              </h3>
              <p className="text-xs text-[#929890] mt-0.5">
                Cashflow trajectory across {periodScopeLabel.toLowerCase()}
              </p>
            </div>
            <SpendingTrendChart data={filteredMonthly} currencySymbol={currencySymbol} />
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Category Distribution & Ranked Category Comparison */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 xl:grid-cols-12 gap-8"
      >
        <div className="xl:col-span-6 p-6 rounded-2xl bg-[#171A18] border border-[#303631] hover:border-[#424A43] transition-colors duration-200 shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] space-y-5">
          <div>
            <h3 className="font-editorial text-xl text-[#F1F0E8]">Expenses by Category</h3>
            <p className="text-xs text-[#929890] mt-0.5">
              All-time distribution across Food, Transportation, Shopping, Education, and Other
            </p>
          </div>
          <CategoryDonutChart
            data={report.expenses_by_category}
            totalExpenses={report.total_expenses}
            currencySymbol={currencySymbol}
          />
        </div>

        <div className="xl:col-span-6 p-6 rounded-2xl bg-[#171A18] border border-[#303631] hover:border-[#424A43] transition-colors duration-200 shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] space-y-5">
          <div>
            <h3 className="font-editorial text-xl text-[#F1F0E8]">Category Spend Comparison</h3>
            <p className="text-xs text-[#929890] mt-0.5">
              Ranked cumulative expenditure per category with entry counts on hover
            </p>
          </div>
          <CategoryComparisonChart
            data={report.expenses_by_category}
            currencySymbol={currencySymbol}
          />
        </div>
      </motion.div>

      {/* Scroll-Triggered Monthly Ledger */}
      {filteredMonthly.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-2xl bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-[#303631] flex items-center justify-between">
            <h3 className="text-sm font-medium text-[#F1F0E8]">Monthly Financial Ledger</h3>
            <span className="font-mono-num text-xs text-[#929890]">
              {filteredMonthly.length} {filteredMonthly.length === 1 ? 'month' : 'months'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#303631] text-xs font-medium text-[#929890]">
                  <th className="py-3 px-6">Month</th>
                  <th className="py-3 px-4 text-right">Income</th>
                  <th className="py-3 px-4 text-right">Expenses</th>
                  <th className="py-3 px-4 text-right">Net Flow</th>
                  <th className="py-3 px-6 text-right">Savings Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#303631]/70 text-sm">
                {filteredMonthly.map((m) => {
                  const rate =
                    m.income > 0 ? Math.round(((m.income - m.expenses) / m.income) * 100) : null;
                  return (
                    <tr key={m.month} className="hover:bg-[#1D211E] transition-colors">
                      <td className="py-3 px-6 font-medium text-[#F1F0E8]">{m.label}</td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#B7E36B]">
                        {formatMoney(m.income, currencySymbol)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#F1F0E8]">
                        {formatMoney(m.expenses, currencySymbol)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono-num font-medium ${
                          m.net >= 0 ? 'text-[#F1F0E8]' : 'text-[#E07A5F]'
                        }`}
                      >
                        {formatMoney(m.net, currencySymbol)}
                      </td>
                      <td
                        className={`py-3 px-6 text-right font-mono-num text-xs ${
                          rate === null
                            ? 'text-[#929890]'
                            : rate >= 0
                              ? 'text-[#B7E36B]'
                              : 'text-[#E07A5F]'
                        }`}
                      >
                        {rate === null ? '—' : `${rate >= 0 ? '+' : ''}${rate}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </motion.div>
      )}
    </div>
  );
}

export default ReportsPage;
