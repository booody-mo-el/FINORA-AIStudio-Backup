import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { api, formatMoney } from '../api/client';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { CategoryIcon } from '../components/FinoraIcons';
import { LazySculpture } from '../components/LazySculpture';
import { MagneticButton } from '../components/MagneticButton';
import {
  CATEGORY_COLORS,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type FinancialSummary,
  type PageId,
  type Transaction,
} from '../types/finance';

interface TransactionsPageProps {
  currencySymbol: string;
  onSummaryUpdated: (summary: FinancialSummary) => void;
  onNavigate: (page: PageId) => void;
}

export function TransactionsPage({
  currencySymbol,
  onSummaryUpdated,
  onNavigate,
}: TransactionsPageProps) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const delay = search.trim() ? 140 : 0;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.getTransactions({
          type: typeFilter,
          category: categoryFilter,
          search,
        });
        if (active) setTransactions(res.transactions);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load transactions.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }, delay);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [typeFilter, categoryFilter, search]);

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    setError(null);
    try {
      const res = await api.deleteTransaction(id);
      setTransactions((prev) => prev.filter((tx) => tx.id !== id));
      if (res?.summary) {
        onSummaryUpdated(res.summary);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete transaction.');
    } finally {
      setDeletingId(null);
    }
  };

  const availableCategories = useMemo(
    () =>
      typeFilter === 'expense'
        ? [...EXPENSE_CATEGORIES]
        : typeFilter === 'income'
          ? [...INCOME_CATEGORIES]
          : Array.from(new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES])),
    [typeFilter]
  );

  const { filteredInflows, filteredOutflows, filteredNet } = useMemo(() => {
    let inflows = 0;
    let outflows = 0;
    for (const tx of transactions) {
      if (tx.tx_type === 'income') {
        inflows += tx.amount;
      } else {
        outflows += tx.amount;
      }
    }
    return {
      filteredInflows: inflows,
      filteredOutflows: outflows,
      filteredNet: inflows - outflows,
    };
  }, [transactions]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#303631]">
        <div>
          <h2 className="font-editorial text-3xl text-[#F1F0E8]">
            Transaction History
          </h2>
          <p className="text-xs text-[#929890] mt-1">
            {transactions.length} {transactions.length === 1 ? 'entry' : 'entries'} matching active filters
          </p>
        </div>
        <MagneticButton
          type="button"
          onClick={() => onNavigate('add-transaction')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#B7E36B] text-[#101211] text-xs font-semibold hover:bg-[#c5ec82] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Transaction</span>
        </MagneticButton>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-5 relative">
          <Search className="w-4 h-4 text-[#929890] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search description or category..."
            className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#171A18] border border-[#303631] text-sm text-[#F1F0E8] placeholder:text-[#929890]/60 transition-all duration-200 focus:outline-none focus:border-[#B7E36B] focus:ring-2 focus:ring-[#B7E36B]/15"
          />
        </div>

        {/* Animated Segmented Type Filter */}
        <div className="md:col-span-4 flex items-center p-1 rounded-lg bg-[#171A18] border border-[#303631]">
          {(['all', 'income', 'expense'] as const).map((t) => {
            const active = typeFilter === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTypeFilter(t);
                  setCategoryFilter('all');
                }}
                className={`relative flex-1 py-1.5 px-3 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap cursor-pointer ${
                  active ? 'text-[#101211] font-semibold' : 'text-[#929890] hover:text-[#F1F0E8]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="tx-type-tab"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-md bg-[#B7E36B]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{t}</span>
              </button>
            );
          })}
        </div>

        <div className="md:col-span-3">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#171A18] border border-[#303631] text-sm text-[#F1F0E8] transition-all duration-200 focus:outline-none focus:border-[#B7E36B] focus:ring-2 focus:ring-[#B7E36B]/15"
          >
            <option value="all">All Categories</option>
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Live Filtered Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 rounded-2xl bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] divide-y sm:divide-y-0 sm:divide-x divide-[#303631]">
        <div className="px-5 py-4">
          <p className="text-xs text-[#929890]">Filtered Inflows</p>
          <AnimatedCounter
            value={filteredInflows}
            symbol={currencySymbol}
            countFromZeroOnMount={false}
            durationSec={0.5}
            className="font-editorial-num text-2xl text-[#B7E36B] mt-1 block"
          />
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-[#929890]">Filtered Outflows</p>
          <AnimatedCounter
            value={filteredOutflows}
            symbol={currencySymbol}
            countFromZeroOnMount={false}
            durationSec={0.5}
            className="font-editorial-num text-2xl text-[#F1F0E8] mt-1 block"
          />
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-[#929890]">Net Filtered</p>
          <AnimatedCounter
            value={filteredNet}
            symbol={currencySymbol}
            countFromZeroOnMount={false}
            durationSec={0.5}
            className={`font-editorial-num text-2xl mt-1 block ${
              filteredNet >= 0 ? 'text-[#F1F0E8]' : 'text-[#E07A5F]'
            }`}
          />
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-[#171A18] border border-[#E07A5F]/50 text-sm text-[#E07A5F]">
          {error}
        </div>
      )}

      {/* Architectural Ledger Table with Staggered Entrance & Smooth Row Hover */}
      <div className="rounded-2xl bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-11 rounded-lg bg-[#101211]/60 animate-pulse" />
            ))}
          </div>
        ) : transactions.length === 0 ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="py-12 px-6 text-center space-y-3"
          >
            <LazySculpture
              variant="empty"
              interactive={false}
              className="h-[155px] max-w-[260px] mx-auto"
            />
            <p className="text-base font-medium text-[#F1F0E8]">No matching transactions</p>
            <p className="text-xs text-[#929890] max-w-md mx-auto">
              Adjust your search or category filter, or add a new income or expense record.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('add-transaction')}
              className="mt-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#B7E36B] text-[#101211] hover:bg-[#c5ec82] transition-colors cursor-pointer"
            >
              Add Transaction
            </button>
          </motion.div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#303631] text-xs font-medium text-[#929890]">
                  <th className="py-3.5 px-5">Description</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4">Type</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4 text-right">Amount</th>
                  <th className="py-3.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#303631]/70 text-sm">
                <AnimatePresence initial={false}>
                  {transactions.map((tx, idx) => {
                    const isIncome = tx.tx_type === 'income';
                    const dotColor = CATEGORY_COLORS[tx.category] || '#929890';
                    return (
                      <motion.tr
                        key={tx.id}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: -12 }}
                        transition={{ duration: 0.2, delay: Math.min(idx * 0.02, 0.16) }}
                        className="group hover:bg-[#1D211E] transition-colors"
                      >
                        <td className="py-3.5 px-5 font-medium text-[#F1F0E8]">
                          <div className="flex items-center gap-3">
                            <span className="w-7 h-7 rounded-md bg-[#101211] border border-[#303631] group-hover:border-[#49524A] transition-colors flex items-center justify-center shrink-0">
                              <CategoryIcon category={tx.category} color={dotColor} className="w-3.5 h-3.5" />
                            </span>
                            <span className="truncate max-w-[260px]">{tx.description}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-[#929890]">{tx.category}</td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`text-xs font-medium capitalize ${
                              isIncome ? 'text-[#B7E36B]' : 'text-[#929890]'
                            }`}
                          >
                            {tx.tx_type}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono-num text-xs text-[#929890]">
                          {tx.date}
                        </td>
                        <td
                          className={`py-3.5 px-4 text-right font-mono-num font-medium whitespace-nowrap ${
                            isIncome ? 'text-[#B7E36B]' : 'text-[#F1F0E8]'
                          }`}
                        >
                          {isIncome ? '+' : '-'}
                          {formatMoney(tx.amount, currencySymbol)}
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <button
                            type="button"
                            disabled={deletingId === tx.id}
                            onClick={() => handleDelete(tx.id)}
                            aria-label={`Delete ${tx.description}`}
                            className="inline-flex items-center justify-center p-2 rounded-lg text-[#929890] hover:text-[#E07A5F] hover:bg-[#101211] transition-colors disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </motion.tr>
                    );
                  })}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default TransactionsPage;
