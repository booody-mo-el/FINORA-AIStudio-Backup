import { memo, useEffect, useRef } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'motion/react';
import { formatMoney } from '../api/client';
import { useMotionDisabled } from '../utils/devicePerformance';

interface AnimatedCounterProps {
  value: number;
  symbol?: string;
  className?: string;
  durationSec?: number;
  countFromZeroOnMount?: boolean;
  active?: boolean;
}

export const AnimatedCounter = memo(function AnimatedCounter({
  value,
  symbol = '$',
  className = '',
  durationSec = 0.85,
  countFromZeroOnMount = true,
  active = true,
}: AnimatedCounterProps) {
  const motionDisabled = useMotionDisabled();
  const isFirstRender = useRef(true);
  const motionVal = useMotionValue(countFromZeroOnMount && !motionDisabled ? 0 : value);
  const formatted = useTransform(motionVal, (latest) => formatMoney(latest, symbol));

  useEffect(() => {
    if (motionDisabled) {
      motionVal.set(value);
      isFirstRender.current = false;
      return;
    }

    if (!active) {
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
  }, [value, symbol, durationSec, countFromZeroOnMount, active, motionDisabled, motionVal]);

  if (motionDisabled) {
    return (
      <span className={`tabular-nums ${className}`}>
        {formatMoney(value, symbol)}
      </span>
    );
  }

  return (
    <motion.span className={`tabular-nums ${className}`}>
      {formatted}
    </motion.span>
  );
});
