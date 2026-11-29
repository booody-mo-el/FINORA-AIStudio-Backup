import type {
  AppSettings,
  BudgetStatus,
  FinancialSummary,
  ReportsData,
  SplitExpense,
  Transaction,
  TransactionType,
} from '../types/finance';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

function resolveApiUrl(url: string): string {
  if (!API_BASE || /^https?:\/\//i.test(url)) return url;
  return `${API_BASE}${url.startsWith('/') ? url : `/${url}`}`;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(resolveApiUrl(url), {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`);
    }
    throw new Error(
      'API endpoint returned non-JSON content. Ensure the FINORA Worker or backend server handles /api/* routes.'
    );
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      payload && typeof payload.error === 'string'
        ? payload.error
        : `Request failed (${response.status})`;
    throw new Error(message);
  }
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid JSON response from FINORA API.');
  }
  return payload as T;
}

export function formatMoney(value: number, symbol = '$'): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return value < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export const api = {
  getSummary: () =>
    requestJson<{ summary: FinancialSummary; settings: AppSettings }>('/api/summary'),

  getTransactions: (filters?: { type?: string; category?: string; search?: string }) => {
    const params = new URLSearchParams();
    if (filters?.type && filters.type !== 'all') params.set('type', filters.type);
    if (filters?.category && filters.category !== 'all') params.set('category', filters.category);
    if (filters?.search?.trim()) params.set('search', filters.search.trim());
    const qs = params.toString();
    return requestJson<{ transactions: Transaction[] }>(
      `/api/transactions${qs ? `?${qs}` : ''}`
    );
  },

  createTransaction: (data: {
    tx_type: TransactionType;
    amount: number;
    category: string;
    description: string;
    date: string;
  }) =>
    requestJson<{ transaction: Transaction; summary: FinancialSummary }>('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  deleteTransaction: (id: number) =>
    requestJson<{ deleted_id: number; summary: FinancialSummary }>(
      `/api/transactions/${id}`,
      { method: 'DELETE' }
    ),

  getBudget: () => requestJson<BudgetStatus>('/api/budget'),

  updateBudget: (monthly_budget: number) =>
    requestJson<BudgetStatus>('/api/budget', {
      method: 'PUT',
      body: JSON.stringify({ monthly_budget }),
    }),

  getSplits: () => requestJson<{ splits: SplitExpense[] }>('/api/splits'),

  createSplit: (data: {
    title: string;
    total_amount: number;
    participants: string[];
  }) =>
    requestJson<{ split: SplitExpense }>('/api/splits', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  deleteSplit: (id: number) =>
    requestJson<{ deleted_id: number }>(`/api/splits/${id}`, {
      method: 'DELETE',
    }),

  getReports: () => requestJson<ReportsData>('/api/reports'),

  getSettings: () => requestJson<{ settings: AppSettings }>('/api/settings'),

  updateSettings: (data: { currency: string; user_name: string }) =>
    requestJson<{ settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  resetData: (mode: 'clear' | 'demo') =>
    requestJson<{ mode: string; summary: FinancialSummary }>('/api/reset', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }),
};
