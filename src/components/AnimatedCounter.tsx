import { useEffect, useRef } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'motion/react';
import { formatMoney } from '../api/client';

interface AnimatedCounterProps {
  value: number;
  symbol?: string;
  className?: string;
  durationSec?: number;
  countFromZeroOnMount?: boolean;
}

export function AnimatedCounter({
  value,
  symbol = '$',
  className = '',
  durationSec = 0.85,
  countFromZeroOnMount = true,
}: AnimatedCounterProps) {
  const isFirstRender = useRef(true);
  const motionVal = useMotionValue(countFromZeroOnMount ? 0 : value);
  const formatted = useTransform(motionVal, (latest) => formatMoney(latest, symbol));

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      motionVal.set(value);
      isFirstRender.current = false;
      return;
    }

    if (isFirstRender.current && countFromZeroOnMount) {
      isFirstRender.current = false;
      motionVal.set(0);
    }

    const controls = animate(motionVal, value, {
      duration: durationSec,
      ease: [0.16, 1, 0.3, 1],
    });

    return () => controls.stop();
  }, [value, symbol, durationSec, countFromZeroOnMount, motionVal]);

  return (
    <motion.span className={`tabular-nums ${className}`}>
      {formatted}
    </motion.span>
  );
}
