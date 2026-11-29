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
const REQUEST_TIMEOUT_MS = 12000;
const CACHE_TTL_MS = 30000;

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

const MONEY_FORMATTER = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function resolveApiUrl(url: string): string {
  if (!API_BASE || /^https?:\/\//i.test(url)) return url;
  return `${API_BASE}${url.startsWith('/') ? url : `/${url}`}`;
}

export function invalidateApiCache(prefix?: string): void {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) {
      responseCache.delete(key);
    }
  }
}

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const externalSignal = options?.signal;
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
    }
  }

  const timeoutId =
    typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
      : undefined;

  let response: Response;
  try {
    response = await fetch(resolveApiUrl(url), {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers || {}),
      },
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Request timed out. Please check your connection and try again.');
    }
    throw err;
  } finally {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
  }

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

async function cachedGet<T>(url: string, forceRefresh = false): Promise<T> {
  const now = Date.now();
  if (!forceRefresh) {
    const cached = responseCache.get(url);
    if (cached && cached.expiresAt > now) {
      return cached.data as T;
    }
    const existing = inflightRequests.get(url);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const pending = fetchJson<T>(url)
    .then((data) => {
      responseCache.set(url, { data, expiresAt: Date.now() + CACHE_TTL_MS });
      return data;
    })
    .finally(() => {
      inflightRequests.delete(url);
    });

  inflightRequests.set(url, pending);
  return pending;
}

export function formatMoney(value: number, symbol = '$'): string {
  const formatted = MONEY_FORMATTER.format(Math.abs(value));
  return value < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export const api = {
  getSummary: (forceRefresh = false) =>
    cachedGet<{ summary: FinancialSummary; settings: AppSettings }>('/api/summary', forceRefresh),

  getTransactions: (
    filters?: { type?: string; category?: string; search?: string },
    forceRefresh = false
  ) => {
    const params = new URLSearchParams();
    if (filters?.type && filters.type !== 'all') params.set('type', filters.type);
    if (filters?.category && filters.category !== 'all') params.set('category', filters.category);
    if (filters?.search?.trim()) params.set('search', filters.search.trim());
    const qs = params.toString();
    return cachedGet<{ transactions: Transaction[] }>(
      `/api/transactions${qs ? `?${qs}` : ''}`,
      forceRefresh
    );
  },

  createTransaction: async (data: {
    tx_type: TransactionType;
    amount: number;
    category: string;
    description: string;
    date: string;
  }) => {
    const res = await fetchJson<{ transaction: Transaction; summary: FinancialSummary }>(
      '/api/transactions',
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
    invalidateApiCache('/api/');
    return res;
  },

  deleteTransaction: async (id: number) => {
    const res = await fetchJson<{ deleted_id: number; summary: FinancialSummary }>(
      `/api/transactions/${id}`,
      { method: 'DELETE' }
    );
    invalidateApiCache('/api/');
    return res;
  },

  getBudget: (forceRefresh = false) => cachedGet<BudgetStatus>('/api/budget', forceRefresh),

  updateBudget: async (monthly_budget: number) => {
    const res = await fetchJson<BudgetStatus>('/api/budget', {
      method: 'PUT',
      body: JSON.stringify({ monthly_budget }),
    });
    invalidateApiCache('/api/');
    return res;
  },

  getSplits: (forceRefresh = false) =>
    cachedGet<{ splits: SplitExpense[] }>('/api/splits', forceRefresh),

  createSplit: async (data: {
    title: string;
    total_amount: number;
    participants: string[];
  }) => {
    const res = await fetchJson<{ split: SplitExpense }>('/api/splits', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    invalidateApiCache('/api/splits');
    return res;
  },

  deleteSplit: async (id: number) => {
    const res = await fetchJson<{ deleted_id: number }>(`/api/splits/${id}`, {
      method: 'DELETE',
    });
    invalidateApiCache('/api/splits');
    return res;
  },

  getReports: (forceRefresh = false) => cachedGet<ReportsData>('/api/reports', forceRefresh),

  getSettings: (forceRefresh = false) =>
    cachedGet<{ settings: AppSettings }>('/api/settings', forceRefresh),

  updateSettings: async (data: { currency: string; user_name: string }) => {
    const res = await fetchJson<{ settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    invalidateApiCache('/api/summary');
    invalidateApiCache('/api/settings');
    return res;
  },

  resetData: async (mode: 'clear' | 'demo') => {
    const res = await fetchJson<{ mode: string; summary: FinancialSummary }>('/api/reset', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    });
    invalidateApiCache('/api/');
    return res;
  },
};
