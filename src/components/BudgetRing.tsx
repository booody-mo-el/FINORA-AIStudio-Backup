import { memo, useMemo } from 'react';
import { motion } from 'motion/react';

interface BudgetRingProps {
  percent: number;
  isOverBudget: boolean;
  isNearLimit?: boolean;
  size?: number;
}

export const BudgetRing = memo(function BudgetRing({
  percent,
  isOverBudget,
  isNearLimit = false,
  size = 152,
}: BudgetRingProps) {
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(Math.max(percent, 0), 100);
  const targetOffset = circumference - (clamped / 100) * circumference;

  const strokeColor = isOverBudget
    ? '#E07A5F'
    : isNearLimit
      ? '#C2A878'
      : '#B7E36B';

  const center = size / 2;
  const ticks = useMemo(() => {
    const tickCount = 24;
    return Array.from({ length: tickCount }, (_, i) => {
      const angle = (i / tickCount) * Math.PI * 2;
      const isMajor = i % 6 === 0;
      const outerR = radius - strokeWidth / 2 - 4;
      const innerR = outerR - (isMajor ? 5 : 2.5);
      return {
        x1: center + Math.cos(angle) * innerR,
        y1: center + Math.sin(angle) * innerR,
        x2: center + Math.cos(angle) * outerR,
        y2: center + Math.sin(angle) * outerR,
        isMajor,
      };
    });
  }, [center, radius]);

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="#101211"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="#303631"
          strokeWidth={1}
          opacity={0.6}
        />
        {ticks.map((t, idx) => (
          <line
            key={idx}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={t.isMajor ? '#929890' : '#303631'}
            strokeWidth={t.isMajor ? 1.2 : 0.9}
            opacity={t.isMajor ? 0.55 : 0.45}
          />
        ))}
        <motion.circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className={`font-editorial-num text-2xl font-normal ${
            isOverBudget ? 'text-[#E07A5F]' : 'text-[#F1F0E8]'
          }`}
        >
          {Math.round(percent)}%
        </span>
        <span className="text-[11px] text-[#929890]">Utilized</span>
      </div>
    </div>
  );
});
