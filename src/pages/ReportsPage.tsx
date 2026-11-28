import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { api, formatMoney } from '../api/client';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { CategoryDonutChart, MonthlyBarChart } from '../components/Charts';
import type { ReportsData } from '../types/finance';

interface ReportsPageProps {
  currencySymbol: string;
}

type PeriodFilter = 'all' | '3m' | '1m';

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

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-28 rounded-2xl bg-[#171A18] border border-[#303631] animate-pulse" />
        <div className="h-80 rounded-2xl bg-[#171A18] border border-[#303631] animate-pulse" />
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

  const filteredMonthly =
    period === '3m'
      ? report.monthly_statistics.slice(-3)
      : period === '1m'
        ? report.monthly_statistics.slice(-1)
        : report.monthly_statistics;

  const momExpenseDelta = (() => {
    const stats = report.monthly_statistics;
    if (stats.length < 2) return null;
    const prev = stats[stats.length - 2];
    const curr = stats[stats.length - 1];
    if (!prev || prev.expenses <= 0) return null;
    return Math.round(((curr.expenses - prev.expenses) / prev.expenses) * 100);
  })();

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#303631]">
        <div>
          <h2 className="font-editorial text-3xl text-[#F1F0E8]">Financial Reports</h2>
          <p className="text-xs text-[#929890] mt-1">
            Real-time category distribution and monthly spending analytics from SQLite.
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

      {/* Editorial 3-Column Summary Band */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="grid grid-cols-1 md:grid-cols-3 border-y border-[#303631] divide-y md:divide-y-0 md:divide-x divide-[#303631]"
      >
        <div className="py-5 md:pr-6">
          <p className="text-xs text-[#929890]">Total Income</p>
          <AnimatedCounter
            value={report.total_income}
            symbol={currencySymbol}
            className="font-editorial-num text-3xl text-[#B7E36B] mt-1.5 block"
          />
          <p className="text-xs text-[#929890] mt-1">Cumulative recorded income</p>
        </div>

        <div className="py-5 md:px-6">
          <p className="text-xs text-[#929890]">Total Expenses</p>
          <AnimatedCounter
            value={report.total_expenses}
            symbol={currencySymbol}
            className="font-editorial-num text-3xl text-[#F1F0E8] mt-1.5 block"
          />
          <p className="text-xs text-[#929890] mt-1">Cumulative recorded expenses</p>
        </div>

        <div className="py-5 md:pl-6">
          <p className="text-xs text-[#929890]">Remaining Balance</p>
          <AnimatedCounter
            value={report.remaining_balance}
            symbol={currencySymbol}
            className={`font-editorial-num text-3xl mt-1.5 block ${
              report.remaining_balance >= 0 ? 'text-[#F1F0E8]' : 'text-[#E07A5F]'
            }`}
          />
          <p className="text-xs text-[#929890] mt-1">Total Income minus Total Expenses</p>
        </div>
      </motion.div>

      {/* Scroll-Triggered Charts */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 xl:grid-cols-12 gap-8"
      >
        <div className="xl:col-span-6 p-6 rounded-2xl bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] space-y-5">
          <div>
            <h3 className="font-editorial text-xl text-[#F1F0E8]">Expenses by Category</h3>
            <p className="text-xs text-[#929890] mt-0.5">
              Distribution across Food, Transportation, Shopping, Education, and Other
            </p>
          </div>
          <CategoryDonutChart
            data={report.expenses_by_category}
            totalExpenses={report.total_expenses}
            currencySymbol={currencySymbol}
          />
        </div>

        <div className="xl:col-span-6 p-6 rounded-2xl bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-editorial text-xl text-[#F1F0E8]">Monthly Spending Statistics</h3>
              <p className="text-xs text-[#929890] mt-0.5">
                Monthly income versus expenses with net cashflow trend line
              </p>
            </div>
            {momExpenseDelta !== null && (
              <span className="font-mono-num text-xs text-[#F1F0E8] whitespace-nowrap shrink-0">
                MoM {momExpenseDelta > 0 ? `+${momExpenseDelta}%` : `${momExpenseDelta}%`}
              </span>
            )}
          </div>
          <MonthlyBarChart
            data={filteredMonthly}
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
                  <th className="py-3 px-6 text-right">Net Flow</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#303631]/70 text-sm">
                {filteredMonthly.map((m) => (
                  <tr key={m.month} className="hover:bg-[#1D211E] transition-colors">
                    <td className="py-3 px-6 font-medium text-[#F1F0E8]">{m.label}</td>
                    <td className="py-3 px-4 text-right font-mono-num text-[#B7E36B]">
                      {formatMoney(m.income, currencySymbol)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-[#F1F0E8]">
                      {formatMoney(m.expenses, currencySymbol)}
                    </td>
                    <td
                      className={`py-3 px-6 text-right font-mono-num font-medium ${
                        m.net >= 0 ? 'text-[#F1F0E8]' : 'text-[#E07A5F]'
                      }`}
                    >
                      {formatMoney(m.net, currencySymbol)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </motion.div>
      )}
    </div>
  );
}
