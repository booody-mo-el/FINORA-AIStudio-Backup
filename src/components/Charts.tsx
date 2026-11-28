import { useEffect, useId, useState } from 'react';
import { motion } from 'motion/react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatMoney } from '../api/client';
import { CategoryIcon } from './FinoraIcons';
import { CATEGORY_COLORS, type CategoryStat, type MonthlyStat } from '../types/finance';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return reduced;
}

function formatAxisMoney(value: number, symbol: string): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${symbol}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return `${sign}${symbol}${Number.isInteger(k) ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return `${sign}${symbol}${Math.round(abs)}`;
}

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number;
  dataKey?: string;
  color?: string;
  payload?: MonthlyStat & {
    savingsRate?: number | null;
    expenseShare?: number | null;
  };
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  label?: string | number;
  currencySymbol: string;
}

function MonthlyTooltip({ active, payload, currencySymbol }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  const savingsRate =
    row.income > 0 ? Math.round(((row.income - row.expenses) / row.income) * 100) : null;

  return (
    <div className="px-3.5 py-2.5 rounded-xl bg-[#101211]/95 border border-[#303631] shadow-xl text-xs space-y-1.5 min-w-[172px]">
      <div className="flex items-center justify-between gap-4 pb-1 border-b border-[#303631]">
        <span className="font-medium text-[#F1F0E8]">{row.label}</span>
        {savingsRate !== null && (
          <span
            className={`font-mono-num text-[11px] ${
              savingsRate >= 0 ? 'text-[#B7E36B]' : 'text-[#E07A5F]'
            }`}
          >
            {savingsRate >= 0 ? `+${savingsRate}%` : `${savingsRate}%`} saved
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-1.5 text-[#929890]">
          <span className="w-2 h-2 rounded-xs bg-[#B7E36B]" />
          Income
        </span>
        <span className="font-mono-num text-[#B7E36B]">
          {formatMoney(row.income, currencySymbol)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-1.5 text-[#929890]">
          <span className="w-2 h-2 rounded-xs bg-[#D4D3C8]" />
          Expenses
        </span>
        <span className="font-mono-num text-[#F1F0E8]">
          {formatMoney(row.expenses, currencySymbol)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 pt-1 border-t border-[#303631]/70">
        <span className="text-[#929890]">Net Flow</span>
        <span
          className={`font-mono-num font-medium ${
            row.net >= 0 ? 'text-[#F1F0E8]' : 'text-[#E07A5F]'
          }`}
        >
          {row.net >= 0 ? '+' : ''}
          {formatMoney(row.net, currencySymbol)}
        </span>
      </div>
    </div>
  );
}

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
  const prefersReduced = usePrefersReducedMotion();

  const activeItems = data.filter((item) => item.total > 0);
  const hoveredItem = activeItems.find((item) => item.category === hoveredCategory) || null;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-7">
      <div className="relative w-44 h-44 shrink-0 flex items-center justify-center">
        {activeItems.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <PieChart>
              <Pie
                data={activeItems}
                dataKey="total"
                nameKey="category"
                cx="50%"
                cy="50%"
                innerRadius={56}
                outerRadius={76}
                paddingAngle={activeItems.length > 1 ? 3 : 0}
                cornerRadius={3}
                stroke="none"
                startAngle={90}
                endAngle={-270}
                isAnimationActive={!prefersReduced}
                animationDuration={650}
                onMouseEnter={(_, idx) => {
                  const target = activeItems[idx];
                  if (target) setHoveredCategory(target.category);
                }}
                onMouseLeave={() => setHoveredCategory(null)}
              >
                {activeItems.map((item) => {
                  const color = CATEGORY_COLORS[item.category] || '#697068';
                  const isDimmed = hoveredCategory !== null && hoveredCategory !== item.category;
                  return (
                    <Cell
                      key={item.category}
                      fill={color}
                      fillOpacity={isDimmed ? 0.3 : 1}
                      className="cursor-pointer transition-opacity duration-200 outline-none"
                    />
                  );
                })}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <svg viewBox="0 0 180 180" className="w-full h-full">
            <circle cx="90" cy="90" r="66" fill="none" stroke="#222623" strokeWidth="14" />
          </svg>
        )}

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-5">
          <span className="text-[11px] text-[#929890] truncate max-w-full">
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
                isHovered ? 'bg-[#101211]/70 rounded-lg' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-6 h-6 rounded-md bg-[#101211] border border-[#303631] flex items-center justify-center shrink-0 transition-colors"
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
                  transition={{ duration: 0.6, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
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
  const uid = useId().replace(/:/g, '');
  const prefersReduced = usePrefersReducedMotion();
  const [showIncome, setShowIncome] = useState(true);
  const [showExpenses, setShowExpenses] = useState(true);
  const [showNet, setShowNet] = useState(true);

  if (data.length === 0) {
    return (
      <div className="h-60 flex items-center justify-center text-sm text-[#929890]">
        No monthly transaction records yet. Add income or expenses to view monthly spending statistics.
      </div>
    );
  }

  const incomeGradId = `income-bar-${uid}`;
  const expenseGradId = `expense-bar-${uid}`;

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#929890]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (showIncome && !showExpenses && !showNet) return;
              setShowIncome((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
              showIncome
                ? 'border-[#303631] bg-[#101211] text-[#F1F0E8]'
                : 'border-transparent text-[#929890]/60 hover:text-[#929890]'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-xs bg-[#B7E36B]" />
            <span>Income</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (showExpenses && !showIncome && !showNet) return;
              setShowExpenses((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
              showExpenses
                ? 'border-[#303631] bg-[#101211] text-[#F1F0E8]'
                : 'border-transparent text-[#929890]/60 hover:text-[#929890]'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-xs bg-[#D4D3C8]" />
            <span>Expenses</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (showNet && !showIncome && !showExpenses) return;
              setShowNet((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
              showNet
                ? 'border-[#303631] bg-[#101211] text-[#F1F0E8]'
                : 'border-transparent text-[#929890]/60 hover:text-[#929890]'
            }`}
          >
            <span className="w-3 h-0.5 bg-[#F1F0E8]" />
            <span>Net Trend</span>
          </button>
        </div>
        <span className="font-mono-num">
          {data.length} {data.length === 1 ? 'month' : 'months'}
        </span>
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart
            data={data}
            margin={{ top: 10, right: 8, left: -12, bottom: 2 }}
            barGap={6}
            barCategoryGap="24%"
          >
            <defs>
              <linearGradient id={incomeGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#B7E36B" stopOpacity={0.95} />
                <stop offset="100%" stopColor="#8DB844" stopOpacity={0.68} />
              </linearGradient>
              <linearGradient id={expenseGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E6E5DC" stopOpacity={0.9} />
                <stop offset="100%" stopColor="#9E9F96" stopOpacity={0.58} />
              </linearGradient>
            </defs>

            <CartesianGrid stroke="#303631" strokeOpacity={0.55} strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              axisLine={{ stroke: '#303631' }}
              tickLine={false}
              tick={{ fill: '#929890', fontSize: 11 }}
              dy={6}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fill: '#929890', fontSize: 11, fontFamily: 'var(--font-mono)' }}
              tickFormatter={(v: number) => formatAxisMoney(v, currencySymbol)}
              width={62}
            />
            <ReferenceLine y={0} stroke="#303631" strokeWidth={1} />
            <Tooltip
              cursor={{ fill: '#222623', fillOpacity: 0.45 }}
              content={<MonthlyTooltip currencySymbol={currencySymbol} />}
            />

            {showIncome && (
              <Bar
                dataKey="income"
                name="Income"
                fill={`url(#${incomeGradId})`}
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
                isAnimationActive={!prefersReduced}
                animationDuration={600}
              />
            )}
            {showExpenses && (
              <Bar
                dataKey="expenses"
                name="Expenses"
                fill={`url(#${expenseGradId})`}
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
                isAnimationActive={!prefersReduced}
                animationDuration={650}
              />
            )}
            {showNet && (
              <Line
                type="monotone"
                dataKey="net"
                name="Net Flow"
                stroke="#F1F0E8"
                strokeWidth={2}
                dot={{ r: 3.5, fill: '#101211', stroke: '#F1F0E8', strokeWidth: 1.75 }}
                activeDot={{ r: 5, fill: '#B7E36B', stroke: '#101211', strokeWidth: 2 }}
                isAnimationActive={!prefersReduced}
                animationDuration={750}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </motion.div>
  );
}

interface SpendingTrendChartProps {
  data: MonthlyStat[];
  currencySymbol: string;
}

export function SpendingTrendChart({ data, currencySymbol }: SpendingTrendChartProps) {
  const uid = useId().replace(/:/g, '');
  const prefersReduced = usePrefersReducedMotion();

  if (data.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-sm text-[#929890]">
        No timeline activity recorded yet.
      </div>
    );
  }

  const expAreaId = `trend-exp-${uid}`;
  const incAreaId = `trend-inc-${uid}`;

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#929890]">
        <div className="flex items-center gap-5">
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-0.5 bg-[#B7E36B]" />
            <span>Income Trajectory</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-0.5 bg-[#E07A5F]" />
            <span>Spending Trajectory</span>
          </span>
        </div>
        <span className="font-mono-num">
          {data[0]?.label}
          {data.length > 1 ? ` — ${data[data.length - 1]?.label}` : ''}
        </span>
      </div>

      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart data={data} margin={{ top: 10, right: 10, left: -12, bottom: 2 }}>
            <defs>
              <linearGradient id={incAreaId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#B7E36B" stopOpacity={0.28} />
                <stop offset="95%" stopColor="#B7E36B" stopOpacity={0.0} />
              </linearGradient>
              <linearGradient id={expAreaId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#E07A5F" stopOpacity={0.3} />
                <stop offset="95%" stopColor="#E07A5F" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#303631" strokeOpacity={0.5} strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              axisLine={{ stroke: '#303631' }}
              tickLine={false}
              tick={{ fill: '#929890', fontSize: 11 }}
              dy={6}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fill: '#929890', fontSize: 11, fontFamily: 'var(--font-mono)' }}
              tickFormatter={(v: number) => formatAxisMoney(v, currencySymbol)}
              width={62}
            />
            <Tooltip
              cursor={{ stroke: '#475049', strokeDasharray: '3 3' }}
              content={<MonthlyTooltip currencySymbol={currencySymbol} />}
            />
            <Area
              type="monotone"
              dataKey="income"
              name="Income"
              stroke="#B7E36B"
              strokeWidth={2}
              fill={`url(#${incAreaId})`}
              dot={{ r: 3, fill: '#101211', stroke: '#B7E36B', strokeWidth: 1.5 }}
              activeDot={{ r: 5, fill: '#B7E36B', stroke: '#101211', strokeWidth: 2 }}
              isAnimationActive={!prefersReduced}
              animationDuration={650}
            />
            <Area
              type="monotone"
              dataKey="expenses"
              name="Expenses"
              stroke="#E07A5F"
              strokeWidth={2}
              fill={`url(#${expAreaId})`}
              dot={{ r: 3, fill: '#101211', stroke: '#E07A5F', strokeWidth: 1.5 }}
              activeDot={{ r: 5, fill: '#E07A5F', stroke: '#101211', strokeWidth: 2 }}
              isAnimationActive={!prefersReduced}
              animationDuration={700}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </motion.div>
  );
}

interface CategoryComparisonChartProps {
  data: CategoryStat[];
  currencySymbol: string;
}

interface CategoryTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: CategoryStat }>;
  currencySymbol: string;
}

function CategoryBarTooltip({ active, payload, currencySymbol }: CategoryTooltipProps) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) return null;
  const item = payload[0].payload;
  return (
    <div className="px-3.5 py-2.5 rounded-xl bg-[#101211]/95 border border-[#303631] shadow-xl text-xs space-y-1">
      <div className="font-medium text-[#F1F0E8]">{item.category}</div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[#929890]">Total Spent</span>
        <span className="font-mono-num text-[#F1F0E8]">
          {formatMoney(item.total, currencySymbol)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[#929890]">Share</span>
        <span className="font-mono-num text-[#B7E36B]">{item.percentage}%</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[#929890]">Entries</span>
        <span className="font-mono-num text-[#929890]">{item.count}</span>
      </div>
    </div>
  );
}

export function CategoryComparisonChart({ data, currencySymbol }: CategoryComparisonChartProps) {
  const prefersReduced = usePrefersReducedMotion();
  const sorted = [...data].sort((a, b) => b.total - a.total);
  const hasSpend = sorted.some((item) => item.total > 0);

  if (!hasSpend) {
    return (
      <div className="h-56 flex items-center justify-center text-sm text-[#929890]">
        No expense categories recorded yet.
      </div>
    );
  }

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="h-60 w-full"
    >
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart
          data={sorted}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
          barCategoryGap="24%"
        >
          <CartesianGrid stroke="#303631" strokeOpacity={0.5} strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            axisLine={{ stroke: '#303631' }}
            tickLine={false}
            tick={{ fill: '#929890', fontSize: 11, fontFamily: 'var(--font-mono)' }}
            tickFormatter={(v: number) => formatAxisMoney(v, currencySymbol)}
          />
          <YAxis
            type="category"
            dataKey="category"
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#F1F0E8', fontSize: 12 }}
            width={106}
          />
          <Tooltip
            cursor={{ fill: '#222623', fillOpacity: 0.45 }}
            content={<CategoryBarTooltip currencySymbol={currencySymbol} />}
          />
          <Bar
            dataKey="total"
            radius={[0, 5, 5, 0]}
            maxBarSize={20}
            isAnimationActive={!prefersReduced}
            animationDuration={650}
          >
            {sorted.map((entry) => (
              <Cell key={entry.category} fill={CATEGORY_COLORS[entry.category] || '#697068'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </motion.div>
  );
}

interface BudgetBalanceVisualProps {
  totalIncome: number;
  totalExpenses: number;
  remainingBalance: number;
  monthlyBudget: number;
  remainingBudget: number;
  budgetUsagePercent: number;
  isOverBudget: boolean;
  currencySymbol: string;
}

export function BudgetBalanceVisual({
  totalIncome,
  totalExpenses,
  remainingBalance,
  monthlyBudget,
  remainingBudget,
  budgetUsagePercent,
  isOverBudget,
  currencySymbol,
}: BudgetBalanceVisualProps) {
  const prefersReduced = usePrefersReducedMotion();
  const clampedBudgetPct = Math.min(Math.max(budgetUsagePercent, 0), 100);

  // Allocation of income into expenses vs available balance
  const incomeBase = Math.max(totalIncome, totalExpenses, 1);
  const expenseShareOfBase = Math.min(100, Math.round((totalExpenses / incomeBase) * 100));
  const balanceShareOfIncome =
    totalIncome > 0
      ? Math.max(0, Math.min(100, Math.round((remainingBalance / totalIncome) * 100)))
      : 0;

  return (
    <div className="space-y-6">
      {/* Budget Utilization Gauge */}
      <div className="space-y-2.5">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#F1F0E8]">Budget Utilization</p>
            <p className="text-[11px] text-[#929890]">
              {formatMoney(totalExpenses, currencySymbol)} spent of{' '}
              {formatMoney(monthlyBudget, currencySymbol)} cap
            </p>
          </div>
          <span
            className={`font-mono-num text-sm font-medium ${
              isOverBudget ? 'text-[#E07A5F]' : 'text-[#B7E36B]'
            }`}
          >
            {budgetUsagePercent}%
          </span>
        </div>

        <div className="relative h-3 w-full rounded-full bg-[#101211] border border-[#303631] overflow-hidden">
          <motion.div
            initial={prefersReduced ? false : { scaleX: 0 }}
            animate={{ scaleX: clampedBudgetPct / 100 }}
            transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: 'left' }}
            className={`h-full w-full ${isOverBudget ? 'bg-[#E07A5F]' : 'bg-[#B7E36B]'}`}
          />
          <span className="pointer-events-none absolute left-1/4 top-0 bottom-0 w-px bg-[#171A18]" />
          <span className="pointer-events-none absolute left-1/2 top-0 bottom-0 w-px bg-[#171A18]" />
          <span className="pointer-events-none absolute left-3/4 top-0 bottom-0 w-px bg-[#171A18]" />
        </div>

        <div className="flex items-center justify-between text-[11px] font-mono-num">
          <span className="text-[#929890]">0%</span>
          <span className={isOverBudget ? 'text-[#E07A5F]' : 'text-[#929890]'}>
            {isOverBudget
              ? `${formatMoney(Math.abs(remainingBudget), currencySymbol)} over budget`
              : `${formatMoney(remainingBudget, currencySymbol)} headroom`}
          </span>
          <span className="text-[#929890]">100%</span>
        </div>
      </div>

      {/* Available Balance Split Track */}
      <div className="pt-4 border-t border-[#303631]/80 space-y-2.5">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#F1F0E8]">Available Balance Allocation</p>
            <p className="text-[11px] text-[#929890]">
              {totalIncome > 0
                ? `${balanceShareOfIncome}% of total income retained`
                : 'No income recorded yet'}
            </p>
          </div>
          <span
            className={`font-mono-num text-sm font-medium ${
              remainingBalance >= 0 ? 'text-[#F1F0E8]' : 'text-[#E07A5F]'
            }`}
          >
            {formatMoney(remainingBalance, currencySymbol)}
          </span>
        </div>

        <div className="h-3 w-full rounded-full bg-[#101211] border border-[#303631] overflow-hidden flex">
          <motion.div
            initial={prefersReduced ? false : { width: 0 }}
            animate={{ width: `${expenseShareOfBase}%` }}
            transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
            className={`h-full ${
              remainingBalance < 0 ? 'bg-[#E07A5F]' : 'bg-[#D4D3C8]/80'
            }`}
            title={`Expenses: ${formatMoney(totalExpenses, currencySymbol)}`}
          />
          {remainingBalance > 0 && (
            <motion.div
              initial={prefersReduced ? false : { width: 0 }}
              animate={{ width: `${Math.max(0, 100 - expenseShareOfBase)}%` }}
              transition={{ duration: 0.75, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="h-full bg-[#B7E36B]"
              title={`Available Balance: ${formatMoney(remainingBalance, currencySymbol)}`}
            />
          )}
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#929890]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-xs ${
                remainingBalance < 0 ? 'bg-[#E07A5F]' : 'bg-[#D4D3C8]/80'
              }`}
            />
            <span className="font-mono-num">
              Outflow {formatMoney(totalExpenses, currencySymbol)}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-[#B7E36B]" />
            <span className="font-mono-num">
              Inflow {formatMoney(totalIncome, currencySymbol)}
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}
