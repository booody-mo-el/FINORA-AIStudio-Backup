import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import Lenis from 'lenis';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Menu, Plus } from 'lucide-react';
import { api } from './api/client';
import { CinematicIntro } from './components/CinematicIntro';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LazySculptureFallback } from './components/LazySculpture';
import { FinoraLogo, SidebarNav } from './components/SidebarNav';
import type { AppSettings, FinancialSummary, PageId } from './types/finance';
import { getDevicePerformanceProfile } from './utils/devicePerformance';

const PWAInstallPrompt = lazy(() =>
  import('./components/PWAInstallPrompt').then((m) => ({ default: m.PWAInstallPrompt }))
);
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const TransactionsPage = lazy(() => import('./pages/TransactionsPage'));
const AddTransactionPage = lazy(() => import('./pages/AddTransactionPage'));
const BudgetPage = lazy(() => import('./pages/BudgetPage'));
const SplitExpensesPage = lazy(() => import('./pages/SplitExpensesPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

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

function PageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading view">
      <div className="rounded-2xl bg-[#171A18] border border-[#303631] p-6 sm:p-8 space-y-4">
        <div className="h-4 w-32 rounded bg-[#303631]/60 animate-pulse" />
        <div className="h-10 w-56 rounded bg-[#303631]/45 animate-pulse" />
        <div className="h-24 w-full rounded-xl bg-[#101211]/60 border border-[#303631]/60 animate-pulse" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="h-48 rounded-2xl bg-[#171A18]/85 border border-[#303631] animate-pulse" />
        <div className="h-48 rounded-2xl bg-[#171A18]/85 border border-[#303631] animate-pulse" />
      </div>
    </div>
  );
}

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
  const [pwaReady, setPwaReady] = useState(false);

  const applySummary = useCallback((next: FinancialSummary) => {
    setSummary(next);
    setError(null);
  }, []);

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

  // Preload the main dashboard chunk during idle/intro time so first reveal is instant
  useEffect(() => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const prefetch = () => {
      void import('./pages/DashboardPage');
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(prefetch, { timeout: 600 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetch, 250);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const profile = getDevicePerformanceProfile();
    if (profile.prefersReducedMotion || profile.tier === 'low' || profile.isCoarsePointer) {
      return;
    }

    const lenis = new Lenis({
      duration: 1.0,
      smoothWheel: true,
    });

    let rafId = 0;
    let running = false;
    let disposed = false;
    let idleFrames = 0;

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      running = false;
    };

    const tick = (time: number) => {
      if (disposed || document.visibilityState === 'hidden') {
        stopLoop();
        return;
      }
      lenis.raf(time);
      const velocity = Math.abs(lenis.velocity);
      if (!lenis.isScrolling && velocity < 0.01) {
        idleFrames += 1;
        if (idleFrames > 12) {
          stopLoop();
          return;
        }
      } else {
        idleFrames = 0;
      }
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (disposed || running || document.visibilityState === 'hidden') return;
      idleFrames = 0;
      running = true;
      rafId = requestAnimationFrame(tick);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        stopLoop();
      }
    };

    lenis.on('scroll', startLoop);
    window.addEventListener('wheel', startLoop, { passive: true });
    window.addEventListener('keydown', startLoop, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      disposed = true;
      stopLoop();
      window.removeEventListener('wheel', startLoop);
      window.removeEventListener('keydown', startLoop);
      document.removeEventListener('visibilitychange', handleVisibility);
      lenis.destroy();
    };
  }, []);

  const handleNavigate = useCallback((page: PageId) => {
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenMobile = useCallback(() => setMobileOpen(true), []);
  const handleCloseMobile = useCallback(() => setMobileOpen(false), []);
  const handleGoToAdd = useCallback(() => handleNavigate('add-transaction'), [handleNavigate]);

  const handleIntroHandoff = useCallback(() => setIntroHandoff(true), []);
  const handleIntroComplete = useCallback(() => {
    setIntroHandoff(true);
    setIntroComplete(true);
  }, []);

  useEffect(() => {
    if (!introComplete) return;
    const timer = window.setTimeout(() => setPwaReady(true), 1400);
    return () => window.clearTimeout(timer);
  }, [introComplete]);

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        {pwaReady && (
          <Suspense fallback={null}>
            <PWAInstallPrompt enabled={pwaReady} />
          </Suspense>
        )}

        {!introComplete && (
          <ErrorBoundary fallback={null} onError={handleIntroComplete}>
            <CinematicIntro
              onHandoffStart={handleIntroHandoff}
              onComplete={handleIntroComplete}
            />
          </ErrorBoundary>
        )}

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: introHandoff ? 1 : 0 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
          className={`min-h-screen bg-[#101211] text-[#F1F0E8] flex flex-col lg:flex-row relative overflow-x-clip ${
            introHandoff ? '' : 'pointer-events-none'
          }`}
        >
          <SidebarNav
            activePage={activePage}
            onSelectPage={handleNavigate}
            mobileOpen={mobileOpen}
            onCloseMobile={handleCloseMobile}
            userName={settings.user_name}
          />

          <div className="flex-1 flex flex-col min-w-0">
            {/* Minimal Studio Top Bar */}
            <header className="sticky top-0 z-30 h-14 px-4 sm:px-8 flex items-center justify-between gap-4 bg-[#101211]/95 border-b border-[#303631]">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={handleOpenMobile}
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
                  onClick={handleGoToAdd}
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
                    <LazySculptureFallback variant="loader" className="h-[150px] max-w-[260px]" />
                    <FinoraLogo />
                    <p className="text-xs tracking-[0.14em] uppercase text-[#929890]">
                      Synchronizing Ledger
                    </p>
                  </div>
                  <div className="h-24 rounded-2xl bg-[#171A18]/80 border border-[#303631] animate-pulse" />
                </div>
              ) : (
                <Suspense fallback={<PageSkeleton />}>
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activePage}
                      initial={{ opacity: 0, y: 8, scale: 0.996 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.997 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    >
                      {activePage === 'dashboard' && (
                        <DashboardPage
                          summary={summary}
                          currencySymbol={settings.currency_symbol}
                          userName={settings.user_name}
                          onNavigate={handleNavigate}
                          introHandoff={introHandoff}
                          introComplete={introComplete}
                        />
                      )}
                      {activePage === 'transactions' && (
                        <TransactionsPage
                          currencySymbol={settings.currency_symbol}
                          onSummaryUpdated={applySummary}
                          onNavigate={handleNavigate}
                        />
                      )}
                      {activePage === 'add-transaction' && (
                        <AddTransactionPage
                          summary={summary}
                          currencySymbol={settings.currency_symbol}
                          onSummaryUpdated={applySummary}
                          onNavigate={handleNavigate}
                        />
                      )}
                      {activePage === 'budget' && (
                        <BudgetPage
                          summary={summary}
                          currencySymbol={settings.currency_symbol}
                          onSummaryUpdated={applySummary}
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
                          onSummaryUpdated={applySummary}
                        />
                      )}
                    </motion.div>
                  </AnimatePresence>
                </Suspense>
              )}
            </main>
          </div>
        </motion.div>
      </MotionConfig>
    </ErrorBoundary>
  );
}
