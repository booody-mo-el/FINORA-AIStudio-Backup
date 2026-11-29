import { memo, useMemo, useRef, type ButtonHTMLAttributes, type PointerEvent, type ReactNode } from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';
import { getDevicePerformanceProfile, useMotionDisabled } from '../utils/devicePerformance';

interface MagneticButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  strength?: number;
}

export const MagneticButton = memo(function MagneticButton({
  children,
  className = '',
  strength = 0.22,
  disabled,
  ...rest
}: MagneticButtonProps) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const motionDisabled = useMotionDisabled();
  const isCoarsePointer = useMemo(() => getDevicePerformanceProfile().isCoarsePointer, []);
  const skipMagnetic = disabled || motionDisabled || isCoarsePointer;

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const springX = useSpring(x, { stiffness: 280, damping: 22, mass: 0.4 });
  const springY = useSpring(y, { stiffness: 280, damping: 22, mass: 0.4 });

  const handlePointerEnter = (e: PointerEvent<HTMLButtonElement>) => {
    if (skipMagnetic || e.pointerType === 'touch') return;
    rectRef.current = e.currentTarget.getBoundingClientRect();
  };

  const handlePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (skipMagnetic || e.pointerType === 'touch') return;
    const el = ref.current;
    if (!el) return;
    const rect = rectRef.current || el.getBoundingClientRect();
    rectRef.current = rect;
    const dx = (e.clientX - (rect.left + rect.width / 2)) * strength;
    const dy = (e.clientY - (rect.top + rect.height / 2)) * strength;
    x.set(Math.max(-6, Math.min(6, dx)));
    y.set(Math.max(-6, Math.min(6, dy)));
  };

  const handlePointerLeave = () => {
    rectRef.current = null;
    x.set(0);
    y.set(0);
  };

  if (motionDisabled || isCoarsePointer) {
    return (
      <button ref={ref} disabled={disabled} className={className} {...rest}>
        {children}
      </button>
    );
  }

  return (
    <motion.button
      ref={ref}
      style={{ x: springX, y: springY }}
      whileTap={disabled ? undefined : { scale: 0.98 }}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      disabled={disabled}
      className={className}
      {...(rest as Record<string, unknown>)}
    >
      {children}
    </motion.button>
  );
});
