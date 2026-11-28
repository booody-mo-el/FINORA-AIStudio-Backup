import { useState } from 'react';
import { motion } from 'motion/react';
import { formatMoney } from '../api/client';
import { CategoryIcon } from './FinoraIcons';
import { CATEGORY_COLORS, type CategoryStat, type MonthlyStat } from '../types/finance';

interface CategoryDonutChartProps {
  data: CategoryStat[];
  totalExpenses: number;
  currencySymbol: string;
}

export function CategoryDonutChart({
  data,
  totalExpenses,
  currencySymbol,
}: CategoryDonutChartProps) {
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);

  const radius = 68;
  const strokeWidth = 14;
  const circumference = 2 * Math.PI * radius;

  const activeItems = data.filter((item) => item.total > 0);
  const hoveredItem = activeItems.find((item) => item.category === hoveredCategory) || null;

  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-7">
      <div className="relative w-44 h-44 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 180 180" className="w-full h-full -rotate-90">
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke="#222623"
            strokeWidth={strokeWidth}
          />
          {activeItems.map((item, idx) => {
            const fraction = totalExpenses > 0 ? item.total / totalExpenses : 0;
            const dashLength = Math.max(fraction * circumference - 3, 2);
            const dashOffset = -cumulativeOffset;
            cumulativeOffset += fraction * circumference;
            const color = CATEGORY_COLORS[item.category] || '#697068';
            const isHovered = hoveredCategory === item.category;

            return (
              <motion.circle
                key={item.category}
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke={color}
                strokeWidth={isHovered ? strokeWidth + 3 : strokeWidth}
                strokeLinecap="butt"
                strokeDashoffset={dashOffset}
                initial={{ strokeDasharray: `0 ${circumference}`, opacity: 0 }}
                animate={{
                  strokeDasharray: `${dashLength} ${circumference}`,
                  opacity: hoveredCategory && !isHovered ? 0.32 : 1,
                }}
                transition={{
                  strokeDasharray: { duration: 0.75, delay: idx * 0.07, ease: [0.16, 1, 0.3, 1] },
                  opacity: { duration: 0.25 },
                }}
                onMouseEnter={() => setHoveredCategory(item.category)}
                onMouseLeave={() => setHoveredCategory(null)}
                className="cursor-pointer"
              />
            );
          })}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
          <span className="text-[11px] text-[#929890]">
            {hoveredItem ? hoveredItem.category : 'Total Spent'}
          </span>
          <span className="font-mono-num text-sm font-medium text-[#F1F0E8] mt-0.5">
            {formatMoney(hoveredItem ? hoveredItem.total : totalExpenses, currencySymbol)}
          </span>
          {hoveredItem && (
            <span className="font-mono-num text-[11px] text-[#B7E36B] mt-0.5">
              {hoveredItem.percentage}%
            </span>
          )}
        </div>
      </div>

      <div className="w-full flex-1 divide-y divide-[#303631]/70">
        {data.map((item, idx) => {
          const color = CATEGORY_COLORS[item.category] || '#697068';
          const isHovered = hoveredCategory === item.category;
          return (
            <div
              key={item.category}
              onMouseEnter={() => setHoveredCategory(item.category)}
              onMouseLeave={() => setHoveredCategory(null)}
              className={`py-2.5 px-2 transition-colors cursor-default ${
                isHovered ? 'bg-[#101211]/70' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-6 h-6 rounded-md bg-[#101211] border border-[#303631] flex items-center justify-center shrink-0"
                    style={{ borderColor: isHovered ? color : undefined }}
                  >
                    <CategoryIcon category={item.category} color={color} className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-sm text-[#F1F0E8] truncate">{item.category}</span>
                  <span className="text-xs text-[#929890]">· {item.count}</span>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <span className="font-mono-num text-xs text-[#929890]">
                    {item.percentage}%
                  </span>
                  <span className="font-mono-num text-sm text-[#F1F0E8]">
                    {formatMoney(item.total, currencySymbol)}
                  </span>
                </div>
              </div>
              <div className="mt-1.5 h-1 w-full rounded-full bg-[#101211] overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: Math.min(Math.max(item.percentage, 0), 100) / 100 }}
                  transition={{ duration: 0.65, delay: idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformOrigin: 'left', backgroundColor: color }}
                  className="h-full w-full"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface MonthlyBarChartProps {
  data: MonthlyStat[];
  currencySymbol: string;
}

export function MonthlyBarChart({ data, currencySymbol }: MonthlyBarChartProps) {
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-sm text-[#929890]">
        No monthly transaction records yet. Add income or expenses to view monthly spending statistics.
      </div>
    );
  }

  const maxValue = Math.max(
    ...data.flatMap((d) => [d.income, d.expenses, Math.max(d.net, 0)]),
    100
  );

  // Build SVG coordinates for the animated Net Cashflow line overlay
  const svgW = 100;
  const svgH = 100;
  const linePoints = data.map((item, idx) => {
    const x = ((idx + 0.5) / data.length) * svgW;
    const clampedNet = Math.max(0, item.net);
    const y = svgH - (clampedNet / maxValue) * (svgH - 8) - 4;
    return { x, y, month: item.month };
  });

  const linePath =
    linePoints.length > 1
      ? linePoints
          .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`)
          .join(' ')
      : '';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#929890]">
        <div className="flex items-center gap-5">
          <span className="inline-flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#B7E36B]" />
            <span>Income</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#D4D3C8]" />
            <span>Expenses</span>
          </span>
          {linePath && (
            <span className="inline-flex items-center gap-2">
              <span className="w-3.5 h-0.5 bg-[#F1F0E8]" />
              <span>Net Trend</span>
            </span>
          )}
        </div>
        <span className="font-mono-num">{data.length} months</span>
      </div>

      <div className="relative pt-4">
        <div className="relative h-52">
          {/* Calibrated Horizontal Hairline Guides */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[calc(100%-28px)] flex flex-col justify-between"
          >
            <div className="border-t border-dashed border-[#303631]/45" />
            <div className="border-t border-dashed border-[#303631]/45" />
            <div className="border-t border-dashed border-[#303631]/45" />
            <div className="h-0" />
          </div>

          {/* Animated Net Cashflow Line Overlay */}
          {linePath && (
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-x-0 top-0 h-[calc(100%-28px)] w-full z-10 overflow-visible"
            >
              <motion.path
                d={linePath}
                fill="none"
                stroke="#F1F0E8"
                strokeOpacity={0.75}
                strokeWidth="1.4"
                vectorEffect="non-scaling-stroke"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.9, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
              />
            </svg>
          )}

          <div
            className="grid gap-4 items-end h-full"
            style={{ gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))` }}
          >
            {data.map((item, idx) => {
              const incomePct = Math.max((item.income / maxValue) * 100, item.income > 0 ? 4 : 0);
              const expensePct = Math.max((item.expenses / maxValue) * 100, item.expenses > 0 ? 4 : 0);
              const isHovered = hoveredMonth === item.month;

              return (
                <div
                  key={item.month}
                  onMouseEnter={() => setHoveredMonth(item.month)}
                  onMouseLeave={() => setHoveredMonth(null)}
                  className="relative flex flex-col items-center h-full justify-end group"
                >
                  {isHovered && (
                    <div className="absolute -top-3 z-20 px-3 py-2 rounded-lg bg-[#101211] border border-[#303631] shadow-lg text-xs whitespace-nowrap pointer-events-none">
                      <div className="font-medium text-[#F1F0E8] mb-1">{item.label}</div>
                      <div className="font-mono-num text-[#B7E36B]">
                        In: {formatMoney(item.income, currencySymbol)}
                      </div>
                      <div className="font-mono-num text-[#D4D3C8]">
                        Out: {formatMoney(item.expenses, currencySymbol)}
                      </div>
                      <div className="font-mono-num text-[#929890] pt-0.5 border-t border-[#303631] mt-1">
                        Net: {formatMoney(item.net, currencySymbol)}
                      </div>
                    </div>
                  )}

                  <div className="w-full max-w-[64px] flex-1 flex items-end justify-center gap-2 pb-2 border-b border-[#303631]">
                    <motion.div
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: 0.55, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
                      style={{ height: `${incomePct}%`, transformOrigin: 'bottom' }}
                      className="w-3.5 sm:w-4 rounded-t-xs bg-[#B7E36B] transition-opacity group-hover:opacity-100 opacity-85"
                    />
                    <motion.div
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: 0.55, delay: idx * 0.05 + 0.06, ease: [0.16, 1, 0.3, 1] }}
                      style={{ height: `${expensePct}%`, transformOrigin: 'bottom' }}
                      className="w-3.5 sm:w-4 rounded-t-xs bg-[#D4D3C8]/75 transition-opacity group-hover:opacity-100 opacity-75"
                    />
                  </div>
                  <span className="mt-2.5 text-xs text-[#929890] truncate max-w-full">
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
