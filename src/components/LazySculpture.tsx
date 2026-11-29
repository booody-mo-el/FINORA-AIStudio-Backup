import { Suspense, lazy, useId } from 'react';
import { ErrorBoundary } from './ErrorBoundary';
import type { FinoraKineticSculptureProps, SculptureVariant } from './FinoraKineticSculpture';

const FinoraKineticSculpture = lazy(() => import('./FinoraKineticSculpture'));

function getVariantSizeClass(variant: SculptureVariant, className?: string): string {
  if (className) return className;
  switch (variant) {
    case 'hero':
      return 'h-[270px] sm:h-[310px]';
    case 'welcome':
      return 'h-[190px] sm:h-[220px]';
    case 'empty':
      return 'h-[175px]';
    case 'loader':
      return 'h-[160px]';
  }
}

export function LazySculptureFallback({
  variant = 'hero',
  isOverBudget = false,
  className,
}: Pick<FinoraKineticSculptureProps, 'variant' | 'isOverBudget' | 'className'>) {
  const uid = useId().replace(/:/g, '');
  const accent = isOverBudget ? '#E07A5F' : '#B7E36B';
  const sizeClass = getVariantSizeClass(variant, className);

  return (
    <div
      className={`w-full ${sizeClass} flex items-center justify-center pointer-events-none select-none`}
      aria-label="Loading FINORA Kinetic Sculpture"
    >
      <svg width="176" height="156" viewBox="0 0 210 190" fill="none" className="opacity-85">
        <defs>
          <linearGradient id={`chrome-${uid}`} x1="25" y1="30" x2="185" y2="155" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F1F0E8" stopOpacity="0.82" />
            <stop offset="50%" stopColor="#929890" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#F1F0E8" stopOpacity="0.78" />
          </linearGradient>
        </defs>
        <path
          d="M32 108C32 58 76 32 114 48C152 64 178 44 178 88C178 134 128 156 92 138C56 120 32 146 32 108Z"
          stroke={`url(#chrome-${uid})`}
          strokeWidth="5.5"
          strokeLinecap="round"
        />
        <path
          d="M52 100C76 62 134 62 158 100C134 132 76 132 52 100Z"
          stroke={accent}
          strokeWidth="1.5"
          strokeOpacity="0.65"
        />
      </svg>
    </div>
  );
}

export interface LazySculptureProps extends FinoraKineticSculptureProps {
  active?: boolean;
}

export function LazySculpture({
  balanceRatio = 0.5,
  isOverBudget = false,
  variant = 'hero',
  className,
  interactive = true,
  active = true,
}: LazySculptureProps) {
  const fallbackNode = (
    <LazySculptureFallback
      variant={variant}
      isOverBudget={isOverBudget}
      className={className}
    />
  );

  if (!active) {
    return fallbackNode;
  }

  return (
    <ErrorBoundary fallback={fallbackNode}>
      <Suspense fallback={fallbackNode}>
        <FinoraKineticSculpture
          balanceRatio={balanceRatio}
          isOverBudget={isOverBudget}
          variant={variant}
          className={className}
          interactive={interactive}
          active={active}
        />
      </Suspense>
    </ErrorBoundary>
  );
}
