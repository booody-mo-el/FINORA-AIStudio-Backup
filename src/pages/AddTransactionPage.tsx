import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2 } from 'lucide-react';
import { api, formatMoney } from '../api/client';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { CategoryIcon } from '../components/FinoraIcons';
import { MagneticButton } from '../components/MagneticButton';
import {
  CATEGORY_COLORS,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type FinancialSummary,
  type PageId,
  type TransactionType,
} from '../types/finance';

interface AddTransactionPageProps {
  summary: FinancialSummary;
  currencySymbol: string;
  onSummaryUpdated: (summary: FinancialSummary) => void;
  onNavigate: (page: PageId) => void;
}

export function AddTransactionPage({
  summary,
  currencySymbol,
  onSummaryUpdated,
  onNavigate,
}: AddTransactionPageProps) {
  const today = new Date().toISOString().slice(0, 10);

  const [txType, setTxType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(today);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const categories = txType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  const handleTypeChange = (nextType: TransactionType) => {
    setTxType(nextType);
    setCategory(nextType === 'expense' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0]);
    setError(null);
    setSuccessMsg(null);
  };

  const parsedAmount = Number(amount);
  const hasValidPreview = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const projectedBalance = hasValidPreview
    ? txType === 'income'
      ? summary.remaining_balance + parsedAmount
      : summary.remaining_balance - parsedAmount
    : summary.remaining_balance;

  const projectedRemainingBudget =
    hasValidPreview && txType === 'expense'
      ? summary.remaining_budget - parsedAmount
      : summary.remaining_budget;
  const projectedBudgetUsagePct =
    summary.monthly_budget > 0
      ? Math.round(
          ((summary.total_expenses + (hasValidPreview && txType === 'expense' ? parsedAmount : 0)) /
            summary.monthly_budget) *
            1000
        ) / 10
      : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Please enter a valid positive amount greater than 0.');
      return;
    }
    if (!description.trim()) {
      setError('Please enter a description for this transaction.');
      return;
    }
    if (!date) {
      setError('Please select a valid transaction date.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createTransaction({
        tx_type: txType,
        amount: numericAmount,
        category,
        description: description.trim(),
        date,
      });
      if (res?.summary) {
        onSummaryUpdated(res.summary);
      }
      setAmount('');
      setDescription('');
      setSuccessMsg(
        `Saved ${txType} of ${formatMoney(numericAmount, currencySymbol)} under ${category}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save transaction.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-[#303631]">
        <h2 className="font-editorial text-3xl text-[#F1F0E8]">
          Record Transaction
        </h2>
        <p className="text-xs text-[#929890] mt-1">
          Log an income or expense entry directly into your persistent SQLite ledger.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-7 p-6 sm:p-7 rounded-2xl bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)]"
        >
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#929890]">
                Transaction Type
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#101211] border border-[#303631]">
                {(['expense', 'income'] as const).map((t) => {
                  const active = txType === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleTypeChange(t)}
                      className={`relative py-2 px-4 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                        active ? 'text-[#101211] font-semibold' : 'text-[#929890] hover:text-[#F1F0E8]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="add-tx-type-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className={`absolute inset-0 rounded-md ${
                            t === 'income' ? 'bg-[#B7E36B]' : 'bg-[#F1F0E8]'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{t}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label htmlFor="tx-amount" className="block text-xs font-medium text-[#929890]">
                  Amount ({currencySymbol.trim()})
                </label>
                <input
                  id="tx-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg bg-[#101211] border border-[#303631] font-mono-num text-base text-[#F1F0E8] placeholder:text-[#929890]/50 transition-all duration-200 focus:outline-none focus:border-[#B7E36B] focus:ring-2 focus:ring-[#B7E36B]/20"
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="tx-date" className="block text-xs font-medium text-[#929890]">
                  Date
                </label>
                <input
                  id="tx-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg bg-[#101211] border border-[#303631] font-mono-num text-sm text-[#F1F0E8] transition-all duration-200 focus:outline-none focus:border-[#B7E36B] focus:ring-2 focus:ring-[#B7E36B]/20"
                />
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-[#929890]">
                Category
              </span>
              <div
                role="radiogroup"
                aria-label="Category"
                className="grid grid-cols-2 sm:grid-cols-3 gap-2"
              >
                {categories.map((cat) => {
                  const selected = category === cat;
                  const iconColor = CATEGORY_COLORS[cat] || (txType === 'income' ? '#B7E36B' : '#929890');
                  return (
                    <button
                      key={cat}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setCategory(cat)}
                      className={`relative flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-left text-xs font-medium transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#B7E36B]/60 text-[#F1F0E8] bg-[#101211]'
                          : 'border-[#303631] text-[#929890] bg-[#101211]/55 hover:text-[#F1F0E8] hover:border-[#303631]/90'
                      }`}
                    >
                      {selected && (
                        <motion.span
                          layoutId="add-tx-cat-active"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-lg border border-[#B7E36B]/70 bg-[#B7E36B]/[0.06]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10 w-6 h-6 rounded-md bg-[#171A18] border border-[#303631] flex items-center justify-center shrink-0">
                        <CategoryIcon category={cat} color={iconColor} className="w-3.5 h-3.5" />
                      </span>
                      <span className="relative z-10 truncate">{cat}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="tx-description" className="block text-xs font-medium text-[#929890]">
                Description
              </label>
              <input
                id="tx-description"
                type="text"
                maxLength={140}
                placeholder={
                  txType === 'expense'
                    ? 'e.g., Weekly groceries or Metro transit pass'
                    : 'e.g., Monthly salary or Freelance milestone'
                }
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-4 py-2.5 rounded-lg bg-[#101211] border border-[#303631] text-sm text-[#F1F0E8] placeholder:text-[#929890]/50 transition-all duration-200 focus:outline-none focus:border-[#B7E36B] focus:ring-2 focus:ring-[#B7E36B]/20"
              />
            </div>

            <AnimatePresence mode="wait">
              {error && (
                <motion.div
                  key="err"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="px-4 py-3 rounded-lg bg-[#101211] border border-[#E07A5F]/50 text-xs text-[#E07A5F]"
                >
                  {error}
                </motion.div>
              )}

              {successMsg && (
                <motion.div
                  key="ok"
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg bg-[#101211] border border-[#B7E36B]/50 text-xs text-[#B7E36B]"
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{successMsg}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('transactions')}
                    className="font-semibold underline underline-offset-4 whitespace-nowrap cursor-pointer"
                  >
                    View History
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="px-4 py-2.5 rounded-lg border border-[#303631] text-xs font-medium text-[#929890] hover:text-[#F1F0E8] hover:bg-[#101211] transition-colors cursor-pointer"
              >
                Back to Dashboard
              </button>
              <MagneticButton
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 rounded-lg bg-[#B7E36B] text-[#101211] text-xs font-semibold hover:bg-[#c5ec82] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {submitting
                  ? 'Saving...'
                  : txType === 'income'
                    ? 'Save Income'
                    : 'Save Expense'}
              </MagneticButton>
            </div>
          </form>
        </motion.div>

        {/* Live Balance & Budget Impact Preview */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-5 p-6 rounded-2xl bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] space-y-5"
        >
          <div>
            <h3 className="font-editorial text-xl text-[#F1F0E8]">Balance Impact</h3>
            <p className="text-xs text-[#929890] mt-0.5">
              Projected net balance after recording this entry
            </p>
          </div>

          <div className="divide-y divide-[#303631]">
            <div className="py-3 flex items-center justify-between text-sm">
              <span className="text-[#929890]">Current Balance</span>
              <span className="font-mono-num text-[#F1F0E8]">
                {formatMoney(summary.remaining_balance, currencySymbol)}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between text-sm">
              <span className="text-[#929890]">Entry Effect</span>
              <span
                className={`font-mono-num font-medium ${
                  txType === 'income' ? 'text-[#B7E36B]' : 'text-[#F1F0E8]'
                }`}
              >
                {hasValidPreview
                  ? `${txType === 'income' ? '+' : '-'}${formatMoney(parsedAmount, currencySymbol)}`
                  : formatMoney(0, currencySymbol)}
              </span>
            </div>
            {txType === 'expense' && summary.monthly_budget > 0 && (
              <div className="py-3 space-y-2.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-[#929890]">
                    Projected Budget Left ({projectedBudgetUsagePct}%)
                  </span>
                  <span
                    className={`font-mono-num font-medium ${
                      projectedRemainingBudget >= 0 ? 'text-[#F1F0E8]' : 'text-[#E07A5F]'
                    }`}
                  >
                    {formatMoney(projectedRemainingBudget, currencySymbol)}
                  </span>
                </div>
                <div className="relative h-1.5 w-full rounded-full bg-[#101211] border border-[#303631] overflow-hidden">
                  <motion.div
                    initial={false}
                    animate={{
                      scaleX: Math.min(Math.max(projectedBudgetUsagePct, 0), 100) / 100,
                    }}
                    transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                    style={{ transformOrigin: 'left' }}
                    className={`h-full w-full ${
                      projectedRemainingBudget < 0 ? 'bg-[#E07A5F]' : 'bg-[#B7E36B]'
                    }`}
                  />
                </div>
              </div>
            )}
            <div className="pt-4 flex items-baseline justify-between">
              <span className="text-sm text-[#929890]">Projected Balance</span>
              <AnimatedCounter
                value={projectedBalance}
                symbol={currencySymbol}
                countFromZeroOnMount={false}
                durationSec={0.5}
                className={`font-editorial-num text-3xl ${
                  projectedBalance >= 0 ? 'text-[#B7E36B]' : 'text-[#E07A5F]'
                }`}
              />
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

export default AddTransactionPage;
