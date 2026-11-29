import { memo, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  BarChart3,
  LayoutDashboard,
  PlusCircle,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { FinoraBrandMark, FinoraWordmark, type FinoraLogoVariant } from './FinoraIcons';
import type { PageId } from '../types/finance';

interface SidebarNavProps {
  activePage: PageId;
  onSelectPage: (page: PageId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  userName: string;
}

const NAV_ITEMS: Array<{
  id: PageId;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
  { id: 'add-transaction', label: 'Add Transaction', icon: PlusCircle },
  { id: 'budget', label: 'Budget', icon: Wallet },
  { id: 'split-expenses', label: 'Split Expenses', icon: Users },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const FinoraLogo = memo(function FinoraLogo({
  variant = 'metallic',
}: {
  variant?: FinoraLogoVariant;
}) {
  return (
    <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <FinoraBrandMark variant={variant} className="w-7 h-7" />
      <FinoraWordmark variant={variant} className="h-[13px] w-auto" />
    </div>
  );
});

export const SidebarNav = memo(function SidebarNav({
  activePage,
  onSelectPage,
  mobileOpen,
  onCloseMobile,
  userName,
}: SidebarNavProps) {
  const handleSelect = useCallback(
    (id: PageId) => {
      onSelectPage(id);
      onCloseMobile();
    },
    [onSelectPage, onCloseMobile]
  );

  const renderNavContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full justify-between p-5 bg-[#101211] border-r border-[#303631]">
      <div className="space-y-8">
        <div className="flex items-center justify-between px-2 pt-1">
          <FinoraLogo />
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-lg text-[#929890] hover:text-[#F1F0E8] hover:bg-[#171A18] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="space-y-1" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <motion.button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                whileHover={{ x: isActive ? 0 : 2 }}
                whileTap={{ scale: 0.985 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'text-[#F1F0E8]'
                    : 'text-[#929890] hover:text-[#F1F0E8] hover:bg-[#171A18]/40'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId={isMobile ? 'nav-active-mobile' : 'nav-active-desktop'}
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-[#171A18] border border-[#303631] shadow-[inset_0_1px_0_0_rgba(241,240,232,0.06)]"
                    aria-hidden="true"
                  />
                )}
                {isActive && (
                  <motion.span
                    layoutId={isMobile ? 'nav-bar-mobile' : 'nav-bar-desktop'}
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className="absolute left-0 top-2 bottom-2 w-[2px] rounded-full bg-[#B7E36B]"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`relative z-10 w-4 h-4 shrink-0 transition-colors ${
                    isActive ? 'text-[#B7E36B]' : 'text-[#929890]'
                  }`}
                />
                <span className="relative z-10">{item.label}</span>
              </motion.button>
            );
          })}
        </nav>
      </div>

      <div className="pt-4 border-t border-[#303631] px-2">
        <p className="text-[11px] text-[#929890]">Personal Account</p>
        <p className="text-sm font-medium text-[#F1F0E8] truncate mt-0.5">{userName}</p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {renderNavContent(false)}
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="fixed inset-0 bg-[#101211]/85 backdrop-blur-xs"
              onClick={onCloseMobile}
              aria-hidden="true"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="relative w-72 max-w-[82vw] h-full z-10"
            >
              {renderNavContent(true)}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
});
