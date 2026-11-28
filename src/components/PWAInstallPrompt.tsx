import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDownToLine, Share, X } from 'lucide-react';

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

const DISMISS_KEY = 'finora-install-dismissed-at';
const DISMISS_FOR = 7 * 24 * 60 * 60 * 1000;

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isIosSafari() {
  const ua = window.navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

export function PWAInstallPrompt({ enabled }: { enabled: boolean }) {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [showIosHelp, setShowIosHelp] = useState(false);
  const [installed, setInstalled] = useState(false);
  const ios = typeof navigator !== 'undefined' && isIosSafari();

  useEffect(() => {
    if (isStandalone()) return;

    const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || 0);
    if (dismissedAt && Date.now() - dismissedAt < DISMISS_FOR) return;

    let revealTimer: number | undefined;
    const reveal = () => {
      revealTimer = window.setTimeout(() => setVisible(true), 1100);
    };

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setVisible(false);
      setInstallEvent(null);
      localStorage.removeItem(DISMISS_KEY);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);

    // Capture the browser event even while the cinematic intro is playing.
    // Reveal the card only after the app has handed off to the dashboard.
    if (enabled && (installEvent || isIosSafari())) reveal();

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
      if (revealTimer) window.clearTimeout(revealTimer);
    };
  }, [enabled, installEvent]);

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setVisible(false);
    setShowIosHelp(false);
  };

  const install = async () => {
    if (!installEvent) {
      setShowIosHelp(true);
      return;
    }

    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    setInstallEvent(null);
    if (choice.outcome === 'accepted') {
      setInstalled(true);
      setVisible(false);
    } else {
      dismiss();
    }
  };

  return (
    <AnimatePresence>
      {visible && !installed && (
        <motion.aside
          role="dialog"
          aria-label="Install FINORA"
          aria-live="polite"
          initial={{ opacity: 0, y: -24, x: -8, filter: 'blur(8px)' }}
          animate={{ opacity: 1, y: 0, x: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: -16, x: -8, filter: 'blur(6px)' }}
          transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
          className="finora-install-card fixed left-4 top-4 sm:left-6 sm:top-6 z-[100] w-[min(370px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[#3A443B] bg-[#141815]/95 text-[#F1F0E8] shadow-[0_24px_80px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(241,240,232,0.08)] backdrop-blur-2xl"
        >
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#B7E36B]/70 to-transparent" />
          <div className="p-4 sm:p-[18px]">
            <div className="flex items-start gap-3.5">
              <div className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-[14px] border border-[#3B443B] bg-[radial-gradient(circle_at_35%_20%,#293329,#171C18_68%)] shadow-[0_5px_22px_rgba(0,0,0,0.32)]">
                <img src="/finora-symbol.svg" alt="" className="h-9 w-9 object-contain" />
                <span className="absolute bottom-1 right-1 h-1 w-1 rounded-full bg-[#B7E36B] shadow-[0_0_8px_#B7E36B]" />
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex items-center gap-2">
                  <p className="text-[13px] font-semibold tracking-[0.16em] text-[#F1F0E8]">FINORA</p>
                  <span className="rounded-full border border-[#46523F] px-1.5 py-0.5 text-[8px] font-medium uppercase tracking-[0.13em] text-[#B7E36B]">App</span>
                </div>
                <p className="mt-1 text-[12px] leading-[1.55] text-[#A8B0A5]">
                  Your finances, one tap away.
                </p>
              </div>
              <button
                type="button"
                onClick={dismiss}
                aria-label="Dismiss install message"
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[#818A80] transition-colors hover:bg-white/[0.07] hover:text-[#F1F0E8]"
              >
                <X size={15} strokeWidth={1.7} />
              </button>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#303A32] pt-3.5">
              <div className="flex items-center gap-2 text-[10px] tracking-[0.12em] text-[#737D73]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#B7E36B]" />
                PERSONAL FINANCE · MADE SIMPLE
              </div>
              <button
                type="button"
                onClick={install}
                className="group inline-flex h-9 shrink-0 items-center gap-2 rounded-lg bg-[#B7E36B] px-3.5 text-[11px] font-semibold tracking-wide text-[#172014] shadow-[0_3px_16px_rgba(183,227,107,0.12)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-[#C8EF82] hover:shadow-[0_7px_24px_rgba(183,227,107,0.2)] active:translate-y-0"
              >
                {ios || showIosHelp ? <Share size={14} /> : <ArrowDownToLine size={14} />}
                {ios || showIosHelp ? 'How to install' : 'Install app'}
              </button>
            </div>

            <AnimatePresence>
              {showIosHelp && (
                <motion.div
                  initial={{ opacity: 0, height: 0, y: 5 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: 5 }}
                  className="overflow-hidden"
                >
                  <div className="mt-3 rounded-xl border border-[#3A443B] bg-[#0E120F] p-3.5">
                    <p className="mb-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#B7E36B]">Add FINORA to your iPhone</p>
                    <div className="flex items-start gap-2.5 text-[11px] leading-relaxed text-[#C0C6BC]">
                      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md bg-[#252D25] text-[#B7E36B]">1</span>
                      Tap the Share icon <Share size={13} className="mt-0.5 inline text-[#B7E36B]" /> in Safari.
                    </div>
                    <div className="mt-2 flex items-start gap-2.5 text-[11px] leading-relaxed text-[#C0C6BC]">
                      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md bg-[#252D25] text-[#B7E36B]">2</span>
                      Choose “Add to Home Screen”, then tap Add.
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <div className="h-[2px] bg-[#242C25]">
            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 1.2, ease: 'easeOut' }}
              className="h-full origin-left bg-gradient-to-r from-[#789B45] via-[#B7E36B] to-[#DDF4B5]"
            />
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
