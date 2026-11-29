import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { api, formatMoney } from '../api/client';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { BudgetRing } from '../components/BudgetRing';
import { MagneticButton } from '../components/MagneticButton';
import type { BudgetStatus, FinancialSummary } from '../types/finance';

interface BudgetPageProps {
  summary: FinancialSummary;
  currencySymbol: string;
  onSummaryUpdated: (summary: FinancialSummary) => void;
}

export function BudgetPage({
  summary,
  currencySymbol,
  onSummaryUpdated,
}: BudgetPageProps) {
  const [budgetStatus, setBudgetStatus] = useState<BudgetStatus>(() => ({
    monthly_budget: summary.monthly_budget,
    total_expenses: summary.total_expenses,
    remaining_budget: summary.remaining_budget,
    is_over_budget: summary.is_over_budget,
    budget_usage_percent: summary.budget_usage_percent,
    updated_at: summary.budget_updated_at,
  }));
  const [budgetInput, setBudgetInput] = useState(
    summary.monthly_budget > 0 ? String(summary.monthly_budget) : ''
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setBudgetStatus({
      monthly_budget: summary.monthly_budget,
      total_expenses: summary.total_expenses,
      remaining_budget: summary.remaining_budget,
      is_over_budget: summary.is_over_budget,
      budget_usage_percent: summary.budget_usage_percent,
      updated_at: summary.budget_updated_at,
    });
    setBudgetInput(summary.monthly_budget > 0 ? String(summary.monthly_budget) : '');
  }, [
    summary.monthly_budget,
    summary.total_expenses,
    summary.remaining_budget,
    summary.is_over_budget,
    summary.budget_usage_percent,
    summary.budget_updated_at,
  ]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(null);

    const parsed = Number(budgetInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError('Please enter a valid monthly budget greater than 0.');
      return;
    }

    setSaving(true);
    try {
      const updated = await api.updateBudget(parsed);
      setBudgetStatus(updated);
      onSummaryUpdated({
        ...summary,
        monthly_budget: updated.monthly_budget,
        total_expenses: updated.total_expenses,
        remaining_budget: updated.remaining_budget,
        is_over_budget: updated.is_over_budget,
        budget_usage_percent: updated.budget_usage_percent,
        budget_updated_at: updated.updated_at,
      });
      setSavedNotice(
        `Monthly budget updated to ${formatMoney(updated.monthly_budget, currencySymbol)}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update monthly budget.');
    } finally {
      setSaving(false);
    }
  };

  const clampedPct = Math.min(Math.max(budgetStatus.budget_usage_percent, 0), 100);
  const isNearLimit = !budgetStatus.is_over_budget && budgetStatus.budget_usage_percent >= 85;

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-[#303631]">
        <h2 className="font-editorial text-3xl text-[#F1F0E8]">Monthly Budget</h2>
        <p className="text-xs text-[#929890] mt-1">
          Set your spending threshold and track real-time utilization from SQLite records.
        </p>
      </div>

      {/* Animated Warning / Status Transition */}
      <AnimatePresence mode="wait">
        {budgetStatus.is_over_budget ? (
          <motion.div
            key="over-budget"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.3 }}
            className="flex items-start gap-3.5 p-5 rounded-xl bg-[#171A18] border border-[#E07A5F]/50"
          >
            <AlertTriangle className="w-5 h-5 text-[#E07A5F] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-medium text-[#E07A5F]">
                Budget Warning: Expenses Exceed Monthly Budget
              </h3>
              <p className="text-xs text-[#929890] mt-1">
                Total expenses ({formatMoney(budgetStatus.total_expenses, currencySymbol)}) exceed
                your {formatMoney(budgetStatus.monthly_budget, currencySymbol)} monthly limit by{' '}
                <span className="font-mono-num font-medium text-[#F1F0E8]">
                  {formatMoney(Math.abs(budgetStatus.remaining_budget), currencySymbol)}
                </span>
                .
              </p>
            </div>
          </motion.div>
        ) : isNearLimit ? (
          <motion.div
            key="near-limit"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.3 }}
            className="flex items-start gap-3.5 p-5 rounded-xl bg-[#171A18] border border-[#C2A878]/50"
          >
            <AlertTriangle className="w-5 h-5 text-[#C2A878] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-medium text-[#C2A878]">
                Approaching Monthly Budget Limit
              </h3>
              <p className="text-xs text-[#929890] mt-1">
                You have used {budgetStatus.budget_usage_percent}% of your monthly budget with{' '}
                <span className="font-mono-num font-medium text-[#F1F0E8]">
                  {formatMoney(budgetStatus.remaining_budget, currencySymbol)}
                </span>{' '}
                remaining.
              </p>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="within-budget"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.3 }}
            className="flex items-start gap-3.5 p-5 rounded-xl bg-[#171A18] border border-[#303631]"
          >
            <ShieldCheck className="w-5 h-5 text-[#B7E36B] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-medium text-[#F1F0E8]">Within Monthly Budget</h3>
              <p className="text-xs text-[#929890] mt-1">
                Spending remains below your limit with{' '}
                <span className="font-mono-num font-medium text-[#B7E36B]">
                  {formatMoney(budgetStatus.remaining_budget, currencySymbol)}
                </span>{' '}
                available.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 p-6 rounded-2xl bg-[#171A18] border border-[#303631] hover:border-[#424A43] transition-colors duration-200 shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)]">
          <h3 className="font-editorial text-xl text-[#F1F0E8]">Update Target</h3>
          <p className="text-xs text-[#929890] mt-1">
            Adjust your monthly budget limit anytime.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <div className="space-y-2">
              <label htmlFor="monthly-budget" className="block text-xs font-medium text-[#929890]">
                Monthly Budget Amount ({currencySymbol.trim()})
              </label>
              <input
                id="monthly-budget"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="3200.00"
                value={budgetInput}
                onChange={(e) => setBudgetInput(e.target.value)}
                className="w-full px-4 py-2.5 rounded-lg bg-[#101211] border border-[#303631] font-mono-num text-base text-[#F1F0E8] placeholder:text-[#929890]/50 transition-all duration-200 focus:outline-none focus:border-[#B7E36B] focus:ring-2 focus:ring-[#B7E36B]/20"
              />
            </div>

            {error && (
              <div className="px-4 py-3 rounded-lg bg-[#101211] border border-[#E07A5F]/50 text-xs text-[#E07A5F]">
                {error}
              </div>
            )}

            {savedNotice && (
              <motion.div
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center gap-2 px-4 py-3 rounded-lg bg-[#101211] border border-[#B7E36B]/50 text-xs text-[#B7E36B]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{savedNotice}</span>
              </motion.div>
            )}

            <MagneticButton
              type="submit"
              disabled={saving}
              className="w-full py-2.5 px-5 rounded-lg bg-[#B7E36B] text-[#101211] text-xs font-semibold hover:bg-[#c5ec82] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Updating...' : 'Save Monthly Budget'}
            </MagneticButton>
          </form>
        </div>

        <div className="lg:col-span-7 p-6 rounded-2xl bg-[#171A18] border border-[#303631] hover:border-[#424A43] transition-colors duration-200 shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div>
              <h3 className="font-editorial text-xl text-[#F1F0E8]">Budget Ledger</h3>
              <p className="text-xs text-[#929890] mt-0.5">
                Calculated directly from your SQLite expense transactions
              </p>
            </div>
            <BudgetRing
              percent={budgetStatus.budget_usage_percent}
              isOverBudget={budgetStatus.is_over_budget}
              isNearLimit={isNearLimit}
              size={128}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 border-y border-[#303631] divide-y sm:divide-y-0 sm:divide-x divide-[#303631]">
            <div className="py-4 sm:pr-5">
              <p className="text-xs text-[#929890]">Monthly Budget</p>
              <AnimatedCounter
                value={budgetStatus.monthly_budget}
                symbol={currencySymbol}
                countFromZeroOnMount={false}
                className="font-editorial-num text-2xl text-[#F1F0E8] mt-1 block"
              />
            </div>

            <div className="py-4 sm:px-5">
              <p className="text-xs text-[#929890]">Total Expenses</p>
              <AnimatedCounter
                value={budgetStatus.total_expenses}
                symbol={currencySymbol}
                countFromZeroOnMount={false}
                className="font-editorial-num text-2xl text-[#F1F0E8] mt-1 block"
              />
            </div>

            <div className="py-4 sm:pl-5">
              <p className="text-xs text-[#929890]">Remaining Budget</p>
              <AnimatedCounter
                value={budgetStatus.remaining_budget}
                symbol={currencySymbol}
                countFromZeroOnMount={false}
                className={`font-editorial-num text-2xl mt-1 block ${
                  budgetStatus.remaining_budget >= 0 ? 'text-[#B7E36B]' : 'text-[#E07A5F]'
                }`}
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#929890]">Budget Utilization</span>
              <span className="font-mono-num text-[#F1F0E8]">
                {budgetStatus.budget_usage_percent}%
              </span>
            </div>
            <div className="relative h-2 w-full rounded-full bg-[#101211] border border-[#303631] overflow-hidden">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: clampedPct / 100 }}
                transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                style={{ transformOrigin: 'left' }}
                className={`h-full w-full ${
                  budgetStatus.is_over_budget
                    ? 'bg-[#E07A5F]'
                    : isNearLimit
                      ? 'bg-[#C2A878]'
                      : 'bg-[#B7E36B]'
                }`}
              />
              <span className="pointer-events-none absolute left-1/4 top-0 bottom-0 w-px bg-[#171A18]/80" />
              <span className="pointer-events-none absolute left-1/2 top-0 bottom-0 w-px bg-[#171A18]/80" />
              <span className="pointer-events-none absolute left-3/4 top-0 bottom-0 w-px bg-[#171A18]/80" />
            </div>
          </div>

          <div className="divide-y divide-[#303631]/70 text-xs">
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-[#929890]">
                Remaining Balance (Total Income - Total Expenses)
              </span>
              <span className="font-mono-num text-[#F1F0E8]">
                {formatMoney(summary.remaining_balance, currencySymbol)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-[#929890]">
                Remaining Budget (Monthly Budget - Total Expenses)
              </span>
              <span className="font-mono-num text-[#F1F0E8]">
                {formatMoney(budgetStatus.remaining_budget, currencySymbol)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default BudgetPage;
