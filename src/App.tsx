import { useCallback, useEffect, useState } from 'react';
import Lenis from 'lenis';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Menu, Plus } from 'lucide-react';
import { api } from './api/client';
import { CinematicIntro } from './components/CinematicIntro';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LazySculpture } from './components/LazySculpture';
import { PWAInstallPrompt } from './components/PWAInstallPrompt';
import { FinoraLogo, SidebarNav } from './components/SidebarNav';
import { AddTransactionPage } from './pages/AddTransactionPage';
import { BudgetPage } from './pages/BudgetPage';
import { DashboardPage } from './pages/DashboardPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { SplitExpensesPage } from './pages/SplitExpensesPage';
import { TransactionsPage } from './pages/TransactionsPage';
import type { AppSettings, FinancialSummary, PageId } from './types/finance';

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: 'Dashboard',
  transactions: 'Transactions',
  'add-transaction': 'Add Transaction',
  budget: 'Budget',
  'split-expenses': 'Split Expenses',
  reports: 'Reports',
  settings: 'Settings',
};

const EMPTY_SUMMARY: FinancialSummary = {
  total_income: 0,
  total_expenses: 0,
  remaining_balance: 0,
  monthly_budget: 0,
  remaining_budget: 0,
  is_over_budget: false,
  budget_usage_percent: 0,
  budget_updated_at: '',
  recent_transactions: [],
  expenses_by_category: [],
};

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);

  const [summary, setSummary] = useState<FinancialSummary>(EMPTY_SUMMARY);
  const [settings, setSettings] = useState<AppSettings>({
    currency: 'USD',
    currency_symbol: '$',
    user_name: 'Alex Mercer',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [introHandoff, setIntroHandoff] = useState(false);
  const [introComplete, setIntroComplete] = useState(false);

  const refreshSummary = useCallback(async () => {
    try {
      const res = await api.getSummary();
      if (!res?.summary || !res?.settings) {
        throw new Error('Unexpected API payload from FINORA backend.');
      }
      setSummary(res.summary);
      setSettings(res.settings);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to FINORA backend.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSummary();
  }, [refreshSummary]);

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const lenis = new Lenis({
      duration: 1.05,
      smoothWheel: true,
    });

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);

  const handleNavigate = (page: PageId) => {
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleIntroError = useCallback(() => {
    setIntroHandoff(true);
    setIntroComplete(true);
  }, []);

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <PWAInstallPrompt enabled={introComplete} />

        {!introComplete && (
          <ErrorBoundary fallback={null} onError={handleIntroError}>
            <CinematicIntro
              onHandoffStart={() => setIntroHandoff(true)}
              onComplete={() => {
                setIntroHandoff(true);
                setIntroComplete(true);
              }}
            />
          </ErrorBoundary>
        )}

      <motion.div
        initial={{ opacity: 0, scale: 0.986, filter: 'blur(4px)' }}
        animate={{
          opacity: introHandoff ? 1 : 0,
          scale: introHandoff ? 1 : 0.986,
          filter: introHandoff ? 'blur(0px)' : 'blur(4px)',
        }}
        transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
        className="min-h-screen bg-[#101211] text-[#F1F0E8] flex flex-col lg:flex-row relative overflow-x-clip"
      >
        <SidebarNav
          activePage={activePage}
          onSelectPage={handleNavigate}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
          userName={settings.user_name}
        />

        <div className="flex-1 flex flex-col min-w-0">
          {/* Minimal Studio Top Bar */}
          <header className="sticky top-0 z-30 h-14 px-4 sm:px-8 flex items-center justify-between gap-4 bg-[#101211]/95 border-b border-[#303631]">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 rounded-lg text-[#929890] hover:text-[#F1F0E8] hover:bg-[#171A18] cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="lg:hidden">
                <FinoraLogo />
              </div>
              <h1 className="hidden lg:block text-sm font-medium tracking-tight text-[#F1F0E8] truncate">
                {PAGE_TITLES[activePage]}
              </h1>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => handleNavigate('add-transaction')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#171A18] hover:bg-[#1D211E] border border-[#303631] text-xs font-medium text-[#F1F0E8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#B7E36B]" />
                <span>Add Entry</span>
              </button>
            </div>
          </header>

          {/* Main Viewport */}
          <main className="flex-1 px-4 sm:px-8 py-7 sm:py-9 max-w-[1260px] w-full mx-auto">
            {error && (
              <div className="mb-6 px-5 py-4 rounded-xl bg-[#171A18] border border-[#E07A5F]/50 flex items-center justify-between gap-4 text-sm text-[#E07A5F]">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={refreshSummary}
                  className="px-3.5 py-1.5 rounded-lg border border-[#303631] text-xs font-medium text-[#F1F0E8] hover:bg-[#101211] whitespace-nowrap cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {loading ? (
              <div className="space-y-6">
                <div className="rounded-2xl bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)] p-8 flex flex-col items-center justify-center gap-3">
                  <LazySculpture variant="loader" interactive={false} className="h-[150px] max-w-[260px]" />
                  <FinoraLogo />
                  <p className="text-xs tracking-[0.14em] uppercase text-[#929890]">
                    Synchronizing Ledger
                  </p>
                </div>
                <div className="h-24 rounded-2xl bg-[#171A18]/80 border border-[#303631] animate-pulse" />
              </div>
            ) : (
              <AnimatePresence mode="wait">
                <motion.div
                  key={activePage}
                  initial={{ opacity: 0, y: 10, scale: 0.995 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.996 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                >
                  {activePage === 'dashboard' && (
                    <DashboardPage
                      summary={summary}
                      currencySymbol={settings.currency_symbol}
                      userName={settings.user_name}
                      onNavigate={handleNavigate}
                      introComplete={introHandoff}
                    />
                  )}
                  {activePage === 'transactions' && (
                    <TransactionsPage
                      currencySymbol={settings.currency_symbol}
                      onDataChanged={refreshSummary}
                      onNavigate={handleNavigate}
                    />
                  )}
                  {activePage === 'add-transaction' && (
                    <AddTransactionPage
                      summary={summary}
                      currencySymbol={settings.currency_symbol}
                      onDataChanged={refreshSummary}
                      onNavigate={handleNavigate}
                    />
                  )}
                  {activePage === 'budget' && (
                    <BudgetPage
                      summary={summary}
                      currencySymbol={settings.currency_symbol}
                      onDataChanged={refreshSummary}
                    />
                  )}
                  {activePage === 'split-expenses' && (
                    <SplitExpensesPage currencySymbol={settings.currency_symbol} />
                  )}
                  {activePage === 'reports' && (
                    <ReportsPage currencySymbol={settings.currency_symbol} />
                  )}
                  {activePage === 'settings' && (
                    <SettingsPage
                      settings={settings}
                      onSettingsUpdated={setSettings}
                      onDataChanged={refreshSummary}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </main>
        </div>
      </motion.div>
      </MotionConfig>
    </ErrorBoundary>
  );
}
