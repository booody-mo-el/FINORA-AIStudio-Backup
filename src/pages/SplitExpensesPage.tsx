import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, Trash2, UserPlus, X } from 'lucide-react';
import { api, formatMoney } from '../api/client';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { LazySculpture } from '../components/LazySculpture';
import { MagneticButton } from '../components/MagneticButton';
import type { SplitExpense } from '../types/finance';

interface SplitExpensesPageProps {
  currencySymbol: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function SplitExpensesPage({ currencySymbol }: SplitExpensesPageProps) {
  const [splits, setSplits] = useState<SplitExpense[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [participants, setParticipants] = useState<string[]>(['', '']);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getSplits()
      .then((res) => {
        if (active) setSplits(res.splits);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load split expenses.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const totalSplitsAmount = useMemo(
    () => splits.reduce((acc, s) => acc + s.total_amount, 0),
    [splits]
  );

  const validNames = useMemo(
    () => participants.map((p) => p.trim()).filter(Boolean),
    [participants]
  );
  const parsedAmount = Number(totalAmount);
  const previewShare =
    Number.isFinite(parsedAmount) && parsedAmount > 0 && validNames.length >= 2
      ? parsedAmount / validNames.length
      : null;

  const updateParticipant = (idx: number, value: string) => {
    setParticipants((prev) => prev.map((item, i) => (i === idx ? value : item)));
  };

  const addParticipantRow = () => {
    if (participants.length >= 25) return;
    setParticipants((prev) => [...prev, '']);
  };

  const removeParticipantRow = (idx: number) => {
    if (participants.length <= 2) return;
    setParticipants((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Please enter a title for the shared expense.');
      return;
    }
    const numericAmount = Number(totalAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Total amount must be a positive number greater than 0.');
      return;
    }
    if (validNames.length < 2) {
      setError('Enter at least 2 participant names to divide the expense.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createSplit({
        title: title.trim(),
        total_amount: numericAmount,
        participants: validNames,
      });
      setTitle('');
      setTotalAmount('');
      setParticipants(['', '']);
      if (res?.split) {
        setSplits((prev) => [res.split, ...prev]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create shared expense.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    setError(null);
    try {
      await api.deleteSplit(id);
      setSplits((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete shared expense.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-[#303631]">
        <h2 className="font-editorial text-3xl text-[#F1F0E8]">Split Expenses</h2>
        <p className="text-xs text-[#929890] mt-1">
          Divide shared costs equally among participants and track each person&apos;s share.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 p-6 rounded-2xl bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)]">
          <h3 className="font-editorial text-xl text-[#F1F0E8]">New Shared Expense</h3>
          <p className="text-xs text-[#929890] mt-0.5 mb-5">
            Individual share = Total expense divided by participant count
          </p>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label htmlFor="split-title" className="block text-xs font-medium text-[#929890]">
                Expense Title
              </label>
              <input
                id="split-title"
                type="text"
                maxLength={120}
                placeholder="e.g., Group Dinner or Apartment Utilities"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-4 py-2.5 rounded-lg bg-[#101211] border border-[#303631] text-sm text-[#F1F0E8] placeholder:text-[#929890]/50 transition-all duration-200 focus:outline-none focus:border-[#B7E36B] focus:ring-2 focus:ring-[#B7E36B]/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="split-amount" className="block text-xs font-medium text-[#929890]">
                Total Amount ({currencySymbol.trim()})
              </label>
              <input
                id="split-amount"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                className="w-full px-4 py-2.5 rounded-lg bg-[#101211] border border-[#303631] font-mono-num text-base text-[#F1F0E8] placeholder:text-[#929890]/50 transition-all duration-200 focus:outline-none focus:border-[#B7E36B] focus:ring-2 focus:ring-[#B7E36B]/20"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-[#929890]">
                  Participants ({validNames.length} entered)
                </label>
                <button
                  type="button"
                  onClick={addParticipantRow}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B7E36B] hover:underline underline-offset-4 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add Person</span>
                </button>
              </div>

              <div className="space-y-2">
                <AnimatePresence initial={false}>
                  {participants.map((name, idx) => (
                    <motion.div
                      key={idx}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        maxLength={60}
                        placeholder={`Participant ${idx + 1} name`}
                        value={name}
                        onChange={(e) => updateParticipant(idx, e.target.value)}
                        className="flex-1 px-3.5 py-2 rounded-lg bg-[#101211] border border-[#303631] text-sm text-[#F1F0E8] placeholder:text-[#929890]/50 transition-all duration-200 focus:outline-none focus:border-[#B7E36B] focus:ring-2 focus:ring-[#B7E36B]/20"
                      />
                      {participants.length > 2 && (
                        <button
                          type="button"
                          onClick={() => removeParticipantRow(idx)}
                          aria-label={`Remove participant ${idx + 1}`}
                          className="p-2 rounded-lg text-[#929890] hover:text-[#E07A5F] hover:bg-[#101211] transition-colors cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#101211] border border-[#303631] flex items-center justify-between">
              <div>
                <p className="text-xs text-[#929890]">Individual Share</p>
                <p className="text-[11px] text-[#929890]/75">Total Expense / Participants</p>
              </div>
              {previewShare !== null ? (
                <div className="flex items-baseline gap-1 font-mono-num text-base font-medium text-[#B7E36B]">
                  <AnimatedCounter
                    value={previewShare}
                    symbol={currencySymbol}
                    countFromZeroOnMount={false}
                    durationSec={0.45}
                  />
                  <span className="text-xs text-[#929890]">/ person</span>
                </div>
              ) : (
                <span className="font-mono-num text-base font-medium text-[#929890]">—</span>
              )}
            </div>

            {error && (
              <div className="px-4 py-3 rounded-lg bg-[#101211] border border-[#E07A5F]/50 text-xs text-[#E07A5F]">
                {error}
              </div>
            )}

            <MagneticButton
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-lg bg-[#B7E36B] text-[#101211] text-xs font-semibold hover:bg-[#c5ec82] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{submitting ? 'Calculating & Saving...' : 'Split & Save Expense'}</span>
            </MagneticButton>
          </form>
        </div>

        {/* Saved Split Expenses List */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h3 className="font-editorial text-xl text-[#F1F0E8]">Active Shared Groups</h3>
            <div className="flex items-center gap-3 text-xs font-mono-num text-[#929890]">
              {splits.length > 0 && (
                <span>
                  Total {formatMoney(totalSplitsAmount, currencySymbol)}
                </span>
              )}
              <span>
                · {splits.length} {splits.length === 1 ? 'group' : 'groups'}
              </span>
            </div>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2].map((n) => (
                <div key={n} className="h-36 rounded-2xl bg-[#171A18] border border-[#303631] animate-pulse" />
              ))}
            </div>
          ) : splits.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#171A18] border border-[#303631] text-center space-y-2.5">
              <LazySculpture
                variant="empty"
                interactive={false}
                className="h-[155px] max-w-[260px] mx-auto"
              />
              <p className="text-sm font-medium text-[#F1F0E8]">No shared expenses yet</p>
              <p className="text-xs text-[#929890] max-w-sm mx-auto">
                Enter a shared amount and participant names on the left to compute each person&apos;s share.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <AnimatePresence initial={false}>
                {splits.map((split) => {
                  const shareRatio =
                    split.participant_count > 0 ? 1 / split.participant_count : 0;
                  const sharePct = Math.round(shareRatio * 100);

                  return (
                    <motion.div
                      key={split.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.25 }}
                      className="p-5 sm:p-6 rounded-2xl bg-[#171A18] border border-[#303631] hover:border-[#424A43] transition-colors duration-200 shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] space-y-4"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h4 className="text-base font-medium text-[#F1F0E8]">{split.title}</h4>
                          <p className="text-xs text-[#929890] mt-0.5">
                            {split.participant_count} participants · Equal share{' '}
                            <span className="font-mono-num text-[#B7E36B] font-medium">
                              {formatMoney(split.individual_share, currencySymbol)}
                            </span>{' '}
                            ({sharePct}% each)
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <span className="text-[11px] text-[#929890] block">Total</span>
                            <span className="font-mono-num text-base font-medium text-[#F1F0E8]">
                              {formatMoney(split.total_amount, currencySymbol)}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={deletingId === split.id}
                            onClick={() => handleDelete(split.id)}
                            aria-label={`Delete ${split.title}`}
                            className="p-2 rounded-lg text-[#929890] hover:text-[#E07A5F] hover:bg-[#101211] transition-colors disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Animated Equal Distribution Bars with Member Monograms */}
                      <div className="pt-3 border-t border-[#303631] grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {split.breakdown.map((person, idx) => (
                          <div
                            key={`${split.id}-${idx}`}
                            className="px-3.5 py-2.5 rounded-lg bg-[#101211] border border-[#303631]/80 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-6 h-6 rounded-md bg-[#171A18] border border-[#303631] flex items-center justify-center font-mono-num text-[10px] font-medium text-[#F1F0E8] shrink-0">
                                  {getInitials(person.name)}
                                </span>
                                <span className="text-sm text-[#F1F0E8] truncate">{person.name}</span>
                              </div>
                              <span className="font-mono-num text-xs font-medium text-[#B7E36B] whitespace-nowrap">
                                Owes {formatMoney(person.owes, currencySymbol)}
                              </span>
                            </div>
                            <div className="h-1 w-full rounded-full bg-[#171A18] overflow-hidden">
                              <motion.div
                                initial={{ scaleX: 0 }}
                                animate={{ scaleX: shareRatio }}
                                transition={{
                                  duration: 0.55,
                                  delay: idx * 0.05,
                                  ease: [0.16, 1, 0.3, 1],
                                }}
                                style={{ transformOrigin: 'left' }}
                                className="h-full w-full bg-[#B7E36B]/85"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default SplitExpensesPage;
