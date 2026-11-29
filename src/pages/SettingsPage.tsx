import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, RotateCcw, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { MagneticButton } from '../components/MagneticButton';
import type { AppSettings, FinancialSummary } from '../types/finance';

interface SettingsPageProps {
  settings: AppSettings;
  onSettingsUpdated: (next: AppSettings) => void;
  onSummaryUpdated: (summary: FinancialSummary) => void;
}

const CURRENCY_OPTIONS = [
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'EGP', symbol: 'E£', name: 'Egyptian Pound' },
  { code: 'SAR', symbol: 'SAR', name: 'Saudi Riyal' },
];

export function SettingsPage({
  settings,
  onSettingsUpdated,
  onSummaryUpdated,
}: SettingsPageProps) {
  const [userName, setUserName] = useState(settings.user_name);
  const [currency, setCurrency] = useState(settings.currency);
  const [saving, setSaving] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!userName.trim()) {
      setError('Display name cannot be empty.');
      return;
    }

    setSaving(true);
    try {
      const res = await api.updateSettings({
        user_name: userName.trim(),
        currency,
      });
      onSettingsUpdated(res.settings);
      setNotice('Preferences saved to SQLite.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async (mode: 'clear' | 'demo') => {
    setResetBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.resetData(mode);
      if (res?.summary) {
        onSummaryUpdated(res.summary);
      }
      setConfirmClear(false);
      setNotice(
        mode === 'clear'
          ? 'All transactions, budget, and split expenses cleared.'
          : 'Sample dataset restored into SQLite.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset data.');
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-[#303631]">
        <h2 className="font-editorial text-3xl text-[#F1F0E8]">Settings</h2>
        <p className="text-xs text-[#929890] mt-1">
          Manage your profile, currency display, and SQLite database state.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="lg:col-span-6 p-6 rounded-2xl bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)]"
        >
          <h3 className="font-editorial text-xl text-[#F1F0E8]">Display Preferences</h3>
          <p className="text-xs text-[#929890] mt-1">
            Stored directly in your local SQLite settings table.
          </p>

          <form onSubmit={handleSave} className="mt-5 space-y-4" noValidate>
            <div className="space-y-1.5">
              <label htmlFor="settings-name" className="block text-xs font-medium text-[#929890]">
                Display Name
              </label>
              <input
                id="settings-name"
                type="text"
                maxLength={60}
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-lg bg-[#101211] border border-[#303631] text-sm text-[#F1F0E8] transition-all duration-200 focus:outline-none focus:border-[#B7E36B] focus:ring-2 focus:ring-[#B7E36B]/20"
              />
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-[#929890]">
                Currency Display
              </span>
              <div
                role="radiogroup"
                aria-label="Currency Display"
                className="grid grid-cols-2 sm:grid-cols-3 gap-2"
              >
                {CURRENCY_OPTIONS.map((opt) => {
                  const selected = currency === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setCurrency(opt.code)}
                      className={`relative px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#B7E36B]/65 bg-[#101211] text-[#F1F0E8]'
                          : 'border-[#303631] bg-[#101211]/55 text-[#929890] hover:text-[#F1F0E8]'
                      }`}
                    >
                      {selected && (
                        <motion.span
                          layoutId="settings-currency-active"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-lg border border-[#B7E36B]/70 bg-[#B7E36B]/[0.06]"
                          aria-hidden="true"
                        />
                      )}
                      <div className="relative z-10 flex items-center justify-between gap-2">
                        <span className="font-mono-num text-xs font-semibold text-[#F1F0E8]">
                          {opt.code}
                        </span>
                        <span
                          className={`font-mono-num text-xs ${
                            selected ? 'text-[#B7E36B]' : 'text-[#929890]'
                          }`}
                        >
                          {opt.symbol}
                        </span>
                      </div>
                      <p className="relative z-10 text-[11px] text-[#929890] mt-0.5 truncate">
                        {opt.name}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <AnimatePresence mode="wait">
              {error && (
                <motion.div
                  key="err"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="px-4 py-3 rounded-lg bg-[#101211] border border-[#E07A5F]/50 text-xs text-[#E07A5F]"
                >
                  {error}
                </motion.div>
              )}

              {notice && (
                <motion.div
                  key="ok"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="flex items-center gap-2 px-4 py-3 rounded-lg bg-[#101211] border border-[#B7E36B]/50 text-xs text-[#B7E36B]"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{notice}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <MagneticButton
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-lg bg-[#B7E36B] text-[#101211] text-xs font-semibold hover:bg-[#c5ec82] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </MagneticButton>
          </form>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.06 }}
          className="lg:col-span-6 p-6 rounded-2xl bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] space-y-5"
        >
          <div>
            <h3 className="font-editorial text-xl text-[#F1F0E8]">SQLite Data Management</h3>
            <p className="text-xs text-[#929890] mt-1">
              Start from a clean slate or restore sample entries for demonstration.
            </p>
          </div>

          <div className="space-y-3 pt-3 border-t border-[#303631]">
            <div className="p-4 rounded-xl bg-[#101211] border border-[#303631] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-[#F1F0E8]">Restore Sample Dataset</p>
                <p className="text-xs text-[#929890]">
                  Populates sample transactions, budget target, and split expenses.
                </p>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={resetBusy}
                onClick={() => handleReset('demo')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-[#303631] hover:bg-[#171A18] text-xs font-medium text-[#F1F0E8] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore Demo</span>
              </motion.button>
            </div>

            <div className="p-4 rounded-xl bg-[#101211] border border-[#E07A5F]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-[#F1F0E8]">Clear All Financial Data</p>
                <p className="text-xs text-[#929890]">
                  Permanently deletes all transactions, budget target, and splits.
                </p>
              </div>
              <AnimatePresence mode="wait">
                {!confirmClear ? (
                  <motion.button
                    key="clear-btn"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    disabled={resetBusy}
                    onClick={() => setConfirmClear(true)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-[#E07A5F]/50 text-xs font-medium text-[#E07A5F] hover:bg-[#E07A5F]/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Data</span>
                  </motion.button>
                ) : (
                  <motion.div
                    key="confirm-btns"
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    className="flex items-center gap-2 shrink-0"
                  >
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="px-3 py-2 rounded-lg border border-[#303631] text-xs text-[#929890] hover:text-[#F1F0E8] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={resetBusy}
                      onClick={() => handleReset('clear')}
                      className="px-3.5 py-2 rounded-lg bg-[#E07A5F] text-[#101211] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer"
                    >
                      Confirm Clear
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

export default SettingsPage;
