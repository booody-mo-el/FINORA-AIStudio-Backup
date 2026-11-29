import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, ArrowRight, Plus } from 'lucide-react';
import { api, formatMoney } from '../api/client';
import { AnimatedCounter } from '../components/AnimatedCounter';
import {
  BudgetBalanceVisual,
  CategoryDonutChart,
  MonthlyBarChart,
  SpendingTrendChart,
} from '../components/Charts';
import { CategoryIcon } from '../components/FinoraIcons';
import { FluidBackground } from '../components/FluidBackground';
import { LazySculpture } from '../components/LazySculpture';
import { MagneticButton } from '../components/MagneticButton';
import {
  CATEGORY_COLORS,
  type FinancialSummary,
  type MonthlyStat,
  type PageId,
} from '../types/finance';

interface DashboardPageProps {
  summary: FinancialSummary;
  currencySymbol: string;
  userName: string;
  onNavigate: (page: PageId) => void;
  introHandoff?: boolean;
  introComplete?: boolean;
}

export function DashboardPage({
  summary,
  currencySymbol,
  userName,
  onNavigate,
  introHandoff = true,
  introComplete = true,
}: DashboardPageProps) {
  const [monthlyStats, setMonthlyStats] = useState<MonthlyStat[]>([]);
  const [fluidActive, setFluidActive] = useState(false);
  const [sculptureActive, setSculptureActive] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .getReports()
      .then((res) => {
        if (active) setMonthlyStats(res.monthly_statistics);
      })
      .catch(() => {
        // Retain current state on transient failure
      });
    return () => {
      active = false;
    };
  }, [summary.total_income, summary.total_expenses]);

  // Progressively activate WebGL decorative layers only AFTER intro unmounts and dashboard is interactive
  useEffect(() => {
    if (!introComplete) {
      setFluidActive(false);
      setSculptureActive(false);
      return;
    }

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    let idleId: number | undefined;
    const fluidTimer = window.setTimeout(() => {
      setFluidActive(true);
    }, 180);

    const sculptureTimer = window.setTimeout(() => {
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(() => setSculptureActive(true), { timeout: 500 });
      } else {
        setSculptureActive(true);
      }
    }, 360);

    return () => {
      window.clearTimeout(fluidTimer);
      window.clearTimeout(sculptureTimer);
      if (idleId !== undefined) {
        win.cancelIdleCallback?.(idleId);
      }
    };
  }, [introComplete]);

  const balanceRatio = useMemo(
    () =>
      summary.total_income > 0
        ? Math.max(0, Math.min(1, summary.remaining_balance / summary.total_income))
        : 0.5,
    [summary.total_income, summary.remaining_balance]
  );

  const clampedUsage = Math.min(Math.max(summary.budget_usage_percent, 0), 100);
  const savingsRatePct = useMemo(
    () =>
      summary.total_income > 0
        ? Math.round((summary.remaining_balance / summary.total_income) * 100)
        : null,
    [summary.total_income, summary.remaining_balance]
  );
  const expenseRatioPct = useMemo(
    () =>
      summary.total_income > 0
        ? Math.round((summary.total_expenses / summary.total_income) * 100)
        : null,
    [summary.total_income, summary.total_expenses]
  );

  const momDeltaPct = useMemo(() => {
    if (monthlyStats.length < 2) return null;
    const prev = monthlyStats[monthlyStats.length - 2];
    const curr = monthlyStats[monthlyStats.length - 1];
    if (!prev || prev.expenses <= 0) return null;
    return Math.round(((curr.expenses - prev.expenses) / prev.expenses) * 100);
  }, [monthlyStats]);

  return (
    <div className="space-y-10">
      {/* Over-budget warning notice */}
      {summary.is_over_budget && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-3.5 rounded-xl bg-[#171A18] border border-[#E07A5F]/45 text-[#F1F0E8]"
        >
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-4 h-4 text-[#E07A5F] shrink-0" />
            <p className="text-sm text-[#F1F0E8]">
              Monthly budget exceeded by{' '}
              <span className="font-mono-num font-medium text-[#E07A5F]">
                {formatMoney(Math.abs(summary.remaining_budget), currencySymbol)}
              </span>{' '}
              <span className="text-[#929890]">
                ({formatMoney(summary.total_expenses, currencySymbol)} spent of{' '}
                {formatMoney(summary.monthly_budget, currencySymbol)})
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('budget')}
            className="text-xs font-medium text-[#B7E36B] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Adjust Budget
          </button>
        </motion.div>
      )}

      {/* Editorial Hero Stage with Subtle WebGL Fluid Simulation & Liquid-Metal 3D Sculpture */}
      <section className="relative rounded-2xl border border-[#303631]/80 bg-[#101211] overflow-hidden p-5 sm:p-7">
        {/* Interactive WebGL Fluid Background (activated progressively after intro unmounts) */}
        <div className="absolute inset-0 z-0 pointer-events-none opacity-80">
          <FluidBackground active={fluidActive} />
        </div>
        {/* Legibility vignette + controlled ambient radial glow */}
        <div
          aria-hidden="true"
          className="absolute inset-0 z-0 pointer-events-none bg-gradient-to-r from-[#101211]/85 via-[#101211]/55 to-[#101211]/75"
        />
        <div
          aria-hidden="true"
          className="absolute -top-24 right-8 w-80 h-80 rounded-full pointer-events-none opacity-35"
          style={{
            background: summary.is_over_budget
              ? 'radial-gradient(circle, rgba(224,122,95,0.42) 0%, rgba(224,122,95,0.14) 36%, rgba(16,18,17,0) 72%)'
              : 'radial-gradient(circle, rgba(183,227,107,0.34) 0%, rgba(183,227,107,0.1) 36%, rgba(16,18,17,0) 72%)',
          }}
        />

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between py-1">
            <div className="space-y-6">
              <div
                className={`flex items-center justify-between gap-4 transition-[opacity,transform] duration-500 ease-out ${
                  introHandoff ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2.5'
                }`}
              >
                <p className="text-xs tracking-wide text-[#929890]">
                  {userName} · Personal Financial Ledger
                </p>
                <MagneticButton
                  type="button"
                  onClick={() => onNavigate('add-transaction')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#B7E36B] text-[#101211] text-xs font-semibold hover:bg-[#c5ec82] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Transaction</span>
                </MagneticButton>
              </div>

              {/* Expressive Hero Balance */}
              <div
                className={`space-y-1.5 transition-[opacity,transform] duration-500 delay-75 ease-out ${
                  introHandoff ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2.5'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-[#929890]">Remaining Balance</p>
                  {savingsRatePct !== null && (
                    <span
                      className={`font-mono-num text-xs ${
                        savingsRatePct >= 0 ? 'text-[#B7E36B]' : 'text-[#E07A5F]'
                      }`}
                    >
                      {savingsRatePct >= 0 ? '+' : ''}
                      {savingsRatePct}% net savings rate
                    </span>
                  )}
                </div>
                <div className="flex items-baseline gap-4 flex-wrap">
                  <AnimatedCounter
                    value={summary.remaining_balance}
                    symbol={currencySymbol}
                    durationSec={0.95}
                    active={introHandoff}
                    className={`font-editorial-num text-5xl sm:text-6xl font-normal tracking-tight ${
                      summary.remaining_balance >= 0 ? 'text-[#F1F0E8]' : 'text-[#E07A5F]'
                    }`}
                  />
                </div>
                <p className="text-xs text-[#929890]">
                  Calculated as total income minus total expenses
                </p>
              </div>

              {/* Framer Motion Count-Up Financial Summary Strip */}
              <div
                className={`grid grid-cols-1 sm:grid-cols-3 border-y border-[#303631] divide-y sm:divide-y-0 sm:divide-x divide-[#303631] transition-[opacity,transform] duration-500 delay-150 ease-out ${
                  introHandoff ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2.5'
                }`}
              >
                <motion.div
                  key={`inc-${summary.total_income}`}
                  initial={{ opacity: 0.75 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.35 }}
                  className="py-4 sm:pr-6"
                >
                  <p className="text-xs text-[#929890]">Monthly Income</p>
                  <AnimatedCounter
                    value={summary.total_income}
                    symbol={currencySymbol}
                    durationSec={0.85}
                    active={introHandoff}
                    className="font-editorial-num text-2xl sm:text-3xl font-normal text-[#B7E36B] mt-1 block"
                  />
                  <p className="text-[11px] text-[#929890] mt-1">Recorded inflows</p>
                </motion.div>

                <motion.div
                  key={`exp-${summary.total_expenses}`}
                  initial={{ opacity: 0.75 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.35 }}
                  className="py-4 sm:px-6"
                >
                  <p className="text-xs text-[#929890]">Total Expenses</p>
                  <AnimatedCounter
                    value={summary.total_expenses}
                    symbol={currencySymbol}
                    durationSec={0.85}
                    active={introHandoff}
                    className="font-editorial-num text-2xl sm:text-3xl font-normal text-[#F1F0E8] mt-1 block"
                  />
                  <p className="text-[11px] font-mono-num text-[#929890] mt-1">
                    {expenseRatioPct !== null ? `${expenseRatioPct}% of income` : 'No income baseline'}
                  </p>
                </motion.div>

                <motion.div
                  key={`bud-${summary.monthly_budget}`}
                  initial={{ opacity: 0.75 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.35 }}
                  className="py-4 sm:pl-6"
                >
                  <p className="text-xs text-[#929890]">Monthly Budget</p>
                  <AnimatedCounter
                    value={summary.monthly_budget}
                    symbol={currencySymbol}
                    durationSec={0.85}
                    active={introHandoff}
                    className="font-editorial-num text-2xl sm:text-3xl font-normal text-[#F1F0E8] mt-1 block"
                  />
                  <p
                    className={`text-[11px] font-mono-num mt-1 ${
                      summary.is_over_budget ? 'text-[#E07A5F]' : 'text-[#929890]'
                    }`}
                  >
                    {summary.is_over_budget
                      ? `${formatMoney(Math.abs(summary.remaining_budget), currencySymbol)} over`
                      : `${formatMoney(summary.remaining_budget, currencySymbol)} left`}
                  </p>
                </motion.div>
              </div>
            </div>

            {/* Refined Budget Progress Track with Calibrated Quartile Ticks */}
            <div
              className={`pt-6 space-y-2.5 transition-[opacity,transform] duration-500 delay-200 ease-out ${
                introHandoff ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2.5'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#929890]">Monthly Budget Allocation</span>
                <span className="font-mono-num text-[#F1F0E8]">
                  {formatMoney(summary.total_expenses, currencySymbol)} /{' '}
                  {formatMoney(summary.monthly_budget, currencySymbol)}{' '}
                  <span className="text-[#929890]">({summary.budget_usage_percent}%)</span>
                </span>
              </div>
              <div className="relative h-2 w-full rounded-full bg-[#171A18] border border-[#303631]/70 overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: introHandoff ? clampedUsage / 100 : 0 }}
                  transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformOrigin: 'left' }}
                  className={`h-full w-full ${
                    summary.is_over_budget ? 'bg-[#E07A5F]' : 'bg-[#B7E36B]'
                  }`}
                />
                <span className="pointer-events-none absolute left-1/4 top-0 bottom-0 w-px bg-[#101211]/70" />
                <span className="pointer-events-none absolute left-1/2 top-0 bottom-0 w-px bg-[#101211]/70" />
                <span className="pointer-events-none absolute left-3/4 top-0 bottom-0 w-px bg-[#101211]/70" />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className={summary.is_over_budget ? 'text-[#E07A5F]' : 'text-[#929890]'}>
                  {summary.is_over_budget
                    ? `Exceeded by ${formatMoney(Math.abs(summary.remaining_budget), currencySymbol)}`
                    : `${formatMoney(summary.remaining_budget, currencySymbol)} remaining`}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('budget')}
                  className="text-[#929890] hover:text-[#F1F0E8] transition-colors cursor-pointer"
                >
                  Manage Budget
                </button>
              </div>
            </div>
          </div>

          {/* Signature FINORA Kinetic 3D Chrome Ribbon Sculpture Stage */}
          <div
            className={`lg:col-span-5 flex flex-col justify-between rounded-2xl bg-[#171A18]/90 border border-[#303631] hover:border-[#424A43] transition-[opacity,transform,border-color] duration-500 delay-150 ease-out shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] overflow-hidden ${
              introHandoff ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2.5'
            }`}
          >
            <div className="px-5 pt-4 flex items-center justify-between">
              <span className="text-xs text-[#929890]">FINORA Kinetic Sculpture</span>
              <span
                className={`text-xs font-mono-num ${
                  summary.is_over_budget ? 'text-[#E07A5F]' : 'text-[#B7E36B]'
                }`}
              >
                {summary.is_over_budget ? 'Over Limit' : 'Balanced'}
              </span>
            </div>
            <LazySculpture
              variant="hero"
              balanceRatio={balanceRatio}
              isOverBudget={summary.is_over_budget}
              active={sculptureActive}
            />
          </div>
        </div>
      </section>

      <div aria-hidden="true" className="h-px w-full bg-gradient-to-r from-transparent via-[#303631] to-transparent" />

      {/* Scroll-Triggered Visualizations Split */}
      <motion.section
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.12 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 xl:grid-cols-12 gap-8"
      >
        <div className="xl:col-span-7 p-6 rounded-2xl bg-[#171A18] border border-[#303631] hover:border-[#424A43] transition-colors duration-200 shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-editorial text-xl text-[#F1F0E8]">
                Income & Monthly Spending
              </h2>
              <p className="text-xs text-[#929890] mt-0.5">
                Monthly cashflow bars with net balance trend line
                {momDeltaPct !== null && (
                  <span className="ml-2 font-mono-num text-[#F1F0E8]">
                    · MoM Spend {momDeltaPct > 0 ? `+${momDeltaPct}%` : `${momDeltaPct}%`}
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B7E36B] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Full Reports</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <MonthlyBarChart data={monthlyStats} currencySymbol={currencySymbol} />
        </div>

        <div className="xl:col-span-5 p-6 rounded-2xl bg-[#171A18] border border-[#303631] hover:border-[#424A43] transition-colors duration-200 shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] space-y-5">
          <div>
            <h2 className="font-editorial text-xl text-[#F1F0E8]">
              Expense Categories
            </h2>
            <p className="text-xs text-[#929890] mt-0.5">
              Share of spending across your five core categories
            </p>
          </div>
          {summary.total_expenses > 0 ? (
            <CategoryDonutChart
              data={summary.expenses_by_category}
              totalExpenses={summary.total_expenses}
              currencySymbol={currencySymbol}
            />
          ) : (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-[#929890]">
                No expenses recorded yet. Add an expense to view category allocation.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('add-transaction')}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-[#303631] text-[#F1F0E8] hover:bg-[#101211] transition-colors cursor-pointer"
              >
                Add First Expense
              </button>
            </div>
          )}
        </div>
      </motion.section>

      {/* Spending Trajectory & Budget / Available Balance Visuals */}
      <motion.section
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.12 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 xl:grid-cols-12 gap-8"
      >
        <div className="xl:col-span-7 p-6 rounded-2xl bg-[#171A18] border border-[#303631] hover:border-[#424A43] transition-colors duration-200 shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-editorial text-xl text-[#F1F0E8]">
                Spending &amp; Income Trends
              </h2>
              <p className="text-xs text-[#929890] mt-0.5">
                Cumulative monthly spending trajectory compared with incoming cashflow
              </p>
            </div>
          </div>
          <SpendingTrendChart data={monthlyStats} currencySymbol={currencySymbol} />
        </div>

        <div className="xl:col-span-5 p-6 rounded-2xl bg-[#171A18] border border-[#303631] hover:border-[#424A43] transition-colors duration-200 shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-editorial text-xl text-[#F1F0E8]">
                Budget &amp; Balance Health
              </h2>
              <p className="text-xs text-[#929890] mt-0.5">
                Real-time budget utilization and retained cashflow share
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('budget')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#B7E36B] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Budget</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <BudgetBalanceVisual
            totalIncome={summary.total_income}
            totalExpenses={summary.total_expenses}
            remainingBalance={summary.remaining_balance}
            monthlyBudget={summary.monthly_budget}
            remainingBudget={summary.remaining_budget}
            budgetUsagePercent={summary.budget_usage_percent}
            isOverBudget={summary.is_over_budget}
            currencySymbol={currencySymbol}
          />
        </div>
      </motion.section>

      <div aria-hidden="true" className="h-px w-full bg-gradient-to-r from-transparent via-[#303631] to-transparent" />

      {/* Scroll-Triggered Recent Transactions Ledger */}
      <motion.section
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.12 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-editorial text-xl text-[#F1F0E8]">
              Recent Transactions
            </h2>
            <p className="text-xs text-[#929890] mt-0.5">
              Latest entries recorded in your SQLite ledger
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B7E36B] hover:underline underline-offset-4 cursor-pointer"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {summary.recent_transactions.length === 0 ? (
          <div className="py-10 px-6 rounded-2xl bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] text-center space-y-3">
            <LazySculpture
              variant="empty"
              interactive={false}
              isOverBudget={summary.is_over_budget}
              active={sculptureActive}
              className="h-[155px] max-w-[260px] mx-auto"
            />
            <p className="text-sm text-[#929890]">No transactions logged yet.</p>
            <button
              type="button"
              onClick={() => onNavigate('add-transaction')}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#B7E36B] text-[#101211] hover:bg-[#c5ec82] transition-colors cursor-pointer"
            >
              Log First Entry
            </button>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] divide-y divide-[#303631]">
            {summary.recent_transactions.map((tx, idx) => {
              const isIncome = tx.tx_type === 'income';
              const dotColor = CATEGORY_COLORS[tx.category] || '#929890';
              return (
                <motion.div
                  key={tx.id}
                  initial={{ opacity: 0, x: -6 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.3, delay: idx * 0.04 }}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#1D211E] transition-colors first:rounded-t-2xl last:rounded-b-2xl"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-[#101211] border border-[#303631] flex items-center justify-center shrink-0">
                      <CategoryIcon category={tx.category} color={dotColor} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F1F0E8] truncate">
                        {tx.description}
                      </p>
                      <p className="text-xs text-[#929890] truncate">
                        {tx.category} · {tx.date}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`font-mono-num text-sm font-medium whitespace-nowrap shrink-0 ${
                      isIncome ? 'text-[#B7E36B]' : 'text-[#F1F0E8]'
                    }`}
                  >
                    {isIncome ? '+' : '-'}
                    {formatMoney(tx.amount, currencySymbol)}
                  </span>
                </motion.div>
              );
            })}
          </div>
        )}
      </motion.section>
    </div>
  );
}

export default DashboardPage;
