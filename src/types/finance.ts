export type PageId =
  | 'dashboard'
  | 'transactions'
  | 'add-transaction'
  | 'budget'
  | 'split-expenses'
  | 'reports'
  | 'settings';

export type TransactionType = 'income' | 'expense';

export const EXPENSE_CATEGORIES = [
  'Food',
  'Transportation',
  'Shopping',
  'Education',
  'Other',
] as const;

export const INCOME_CATEGORIES = [
  'Salary',
  'Freelance',
  'Allowance',
  'Other',
] as const;

export const CATEGORY_COLORS: Record<string, string> = {
  Food: '#B7E36B',
  Transportation: '#E2E0D4',
  Shopping: '#8B9D77',
  Education: '#C2A878',
  Other: '#697068',
  Salary: '#B7E36B',
  Freelance: '#E2E0D4',
  Allowance: '#8B9D77',
};

export interface Transaction {
  id: number;
  tx_type: TransactionType;
  amount: number;
  category: string;
  description: string;
  date: string;
  created_at: string;
}

export interface CategoryStat {
  category: string;
  total: number;
  count: number;
  percentage: number;
}

export interface FinancialSummary {
  total_income: number;
  total_expenses: number;
  remaining_balance: number;
  monthly_budget: number;
  remaining_budget: number;
  is_over_budget: boolean;
  budget_usage_percent: number;
  budget_updated_at: string;
  recent_transactions: Transaction[];
  expenses_by_category: CategoryStat[];
}

export interface BudgetStatus {
  monthly_budget: number;
  total_expenses: number;
  remaining_budget: number;
  is_over_budget: boolean;
  budget_usage_percent: number;
  updated_at: string;
}

export interface SplitBreakdown {
  name: string;
  owes: number;
}

export interface SplitExpense {
  id: number;
  title: string;
  total_amount: number;
  participants: string[];
  participant_count: number;
  individual_share: number;
  breakdown: SplitBreakdown[];
  created_at: string;
}

export interface MonthlyStat {
  month: string;
  label: string;
  income: number;
  expenses: number;
  net: number;
}

export interface ReportsData {
  total_income: number;
  total_expenses: number;
  remaining_balance: number;
  expenses_by_category: CategoryStat[];
  monthly_statistics: MonthlyStat[];
}

export interface AppSettings {
  currency: string;
  currency_symbol: string;
  user_name: string;
}
