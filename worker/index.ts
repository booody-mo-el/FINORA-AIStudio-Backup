interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: {
    last_row_id?: number;
    changes?: number;
  };
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface Env {
  ASSETS?: Fetcher;
  DB?: D1Database;
}

const EXPENSE_CATEGORIES = ['Food', 'Transportation', 'Shopping', 'Education', 'Other'] as const;
const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Allowance', 'Other'] as const;
const ALLOWED_CURRENCIES: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  EGP: 'E£',
  SAR: 'SAR ',
};

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface TransactionRow {
  id: number;
  tx_type: 'income' | 'expense';
  amount: number;
  category: string;
  description: string;
  date: string;
  created_at: string;
}

interface SplitRow {
  id: number;
  title: string;
  total_amount: number;
  participants_json: string;
  participant_count: number;
  individual_share: number;
  created_at: string;
}

interface MemoryStore {
  initialized: boolean;
  nextTxId: number;
  nextSplitId: number;
  transactions: TransactionRow[];
  monthly_budget: number;
  budget_updated_at: string;
  splits: SplitRow[];
  currency: string;
  user_name: string;
}

const SAMPLE_TRANSACTIONS: Array<Omit<TransactionRow, 'id' | 'created_at'>> = [
  { tx_type: 'income', amount: 4200.0, category: 'Salary', description: 'Monthly Software Stipend', date: '2026-11-01' },
  { tx_type: 'income', amount: 650.0, category: 'Freelance', description: 'UI Prototype Consultation', date: '2026-11-12' },
  { tx_type: 'expense', amount: 185.5, category: 'Food', description: 'Weekly Organic Groceries', date: '2026-11-03' },
  { tx_type: 'expense', amount: 64.0, category: 'Transportation', description: 'Monthly Metro Transit Pass', date: '2026-11-04' },
  { tx_type: 'expense', amount: 240.0, category: 'Education', description: 'Algorithm Design Textbooks', date: '2026-11-08' },
  { tx_type: 'expense', amount: 310.0, category: 'Shopping', description: 'Ergonomic Desk Lamp & Stand', date: '2026-11-15' },
  { tx_type: 'expense', amount: 92.4, category: 'Food', description: 'Coffee & Campus Lunches', date: '2026-11-19' },
  { tx_type: 'expense', amount: 125.0, category: 'Other', description: 'Cloud Hosting & Domain Renewal', date: '2026-11-22' },
  { tx_type: 'expense', amount: 48.75, category: 'Transportation', description: 'Airport Express Shuttle', date: '2026-11-25' },
  { tx_type: 'income', amount: 4200.0, category: 'Salary', description: 'Monthly Software Stipend', date: '2026-10-01' },
  { tx_type: 'expense', amount: 410.2, category: 'Food', description: 'October Groceries & Dining', date: '2026-10-14' },
  { tx_type: 'expense', amount: 195.0, category: 'Shopping', description: 'Autumn Jacket & Essentials', date: '2026-10-20' },
  { tx_type: 'expense', amount: 110.0, category: 'Transportation', description: 'Regional Rail Tickets', date: '2026-10-24' },
  { tx_type: 'income', amount: 3900.0, category: 'Salary', description: 'Monthly Software Stipend', date: '2026-09-01' },
  { tx_type: 'expense', amount: 320.0, category: 'Education', description: 'Online Systems Course', date: '2026-09-10' },
  { tx_type: 'expense', amount: 280.0, category: 'Food', description: 'September Groceries', date: '2026-09-18' },
  { tx_type: 'income', amount: 3900.0, category: 'Salary', description: 'Monthly Software Stipend', date: '2026-08-01' },
  { tx_type: 'expense', amount: 360.0, category: 'Food', description: 'August Groceries & Dining', date: '2026-08-12' },
  { tx_type: 'expense', amount: 145.0, category: 'Other', description: 'Annual Productivity Suite', date: '2026-08-21' },
];

const SAMPLE_SPLITS: Array<{ title: string; total_amount: number; participants: string[] }> = [
  { title: 'Team Celebration Dinner', total_amount: 180.0, participants: ['Maya', 'Tariq', 'Lina', 'Youssef'] },
  { title: 'Weekend Road Trip Fuel', total_amount: 96.0, participants: ['Maya', 'Omar', 'Salma'] },
];

const memoryStore: MemoryStore = {
  initialized: false,
  nextTxId: 1,
  nextSplitId: 1,
  transactions: [],
  monthly_budget: 3200.0,
  budget_updated_at: '',
  splits: [],
  currency: 'USD',
  user_name: 'Alex Mercer',
};

function nowUtcStr(): string {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function parsePositiveAmount(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0 || value > 1_000_000_000) return null;
  return round2(value);
}

function validateDateStr(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return null;
  const [y, m, d] = cleaned.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return cleaned;
}

function formatMonthLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const name = MONTH_NAMES[monthIdx];
  return name ? `${name} ${year}` : monthKey;
}

function formatSplitRow(row: SplitRow) {
  const participants = JSON.parse(row.participants_json) as string[];
  const total_amount = round2(Number(row.total_amount));
  const participant_count = Number(row.participant_count);
  const individual_share = round2(total_amount / participant_count);
  const breakdown = participants.map((name) => ({ name, owes: individual_share }));
  return {
    id: row.id,
    title: row.title,
    total_amount,
    participants,
    participant_count,
    individual_share,
    breakdown,
    created_at: row.created_at,
  };
}

function ensureMemorySeeded(): void {
  if (memoryStore.initialized) return;
  const now = nowUtcStr();
  memoryStore.transactions = SAMPLE_TRANSACTIONS.map((tx, idx) => ({
    ...tx,
    id: idx + 1,
    created_at: now,
  }));
  memoryStore.nextTxId = SAMPLE_TRANSACTIONS.length + 1;
  memoryStore.monthly_budget = 3200.0;
  memoryStore.budget_updated_at = now;
  memoryStore.splits = SAMPLE_SPLITS.map((s, idx) => ({
    id: idx + 1,
    title: s.title,
    total_amount: s.total_amount,
    participants_json: JSON.stringify(s.participants),
    participant_count: s.participants.length,
    individual_share: round2(s.total_amount / s.participants.length),
    created_at: now,
  }));
  memoryStore.nextSplitId = SAMPLE_SPLITS.length + 1;
  memoryStore.currency = 'USD';
  memoryStore.user_name = 'Alex Mercer';
  memoryStore.initialized = true;
}

let d1InitPromise: Promise<void> | null = null;

async function ensureD1Initialized(db: D1Database): Promise<void> {
  if (!d1InitPromise) {
    d1InitPromise = (async () => {
      await db.batch([
        db.prepare(
          `CREATE TABLE IF NOT EXISTS transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tx_type TEXT NOT NULL CHECK(tx_type IN ('income', 'expense')),
            amount REAL NOT NULL CHECK(amount > 0),
            category TEXT NOT NULL,
            description TEXT NOT NULL,
            date TEXT NOT NULL,
            created_at TEXT NOT NULL
          )`
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS budget (
            id INTEGER PRIMARY KEY CHECK(id = 1),
            monthly_budget REAL NOT NULL CHECK(monthly_budget >= 0),
            updated_at TEXT NOT NULL
          )`
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS split_expenses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            total_amount REAL NOT NULL CHECK(total_amount > 0),
            participants_json TEXT NOT NULL,
            participant_count INTEGER NOT NULL CHECK(participant_count >= 2),
            individual_share REAL NOT NULL,
            created_at TEXT NOT NULL
          )`
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
          )`
        ),
        db.prepare(
          `CREATE INDEX IF NOT EXISTS idx_transactions_date_id ON transactions(date DESC, id DESC)`
        ),
        db.prepare(
          `CREATE INDEX IF NOT EXISTS idx_transactions_type_category ON transactions(tx_type, category)`
        ),
      ]);

      const initRow = await db
        .prepare('SELECT value FROM settings WHERE key = ?')
        .bind('initialized')
        .first<{ value: string }>();

      if (!initRow) {
        const now = nowUtcStr();
        const stmts: D1PreparedStatement[] = [];
        for (const tx of SAMPLE_TRANSACTIONS) {
          stmts.push(
            db
              .prepare(
                'INSERT INTO transactions (tx_type, amount, category, description, date, created_at) VALUES (?, ?, ?, ?, ?, ?)'
              )
              .bind(tx.tx_type, tx.amount, tx.category, tx.description, tx.date, now)
          );
        }
        stmts.push(
          db
            .prepare(
              'INSERT INTO budget (id, monthly_budget, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET monthly_budget = excluded.monthly_budget, updated_at = excluded.updated_at'
            )
            .bind(3200.0, now)
        );
        for (const s of SAMPLE_SPLITS) {
          const count = s.participants.length;
          const share = round2(s.total_amount / count);
          stmts.push(
            db
              .prepare(
                'INSERT INTO split_expenses (title, total_amount, participants_json, participant_count, individual_share, created_at) VALUES (?, ?, ?, ?, ?, ?)'
              )
              .bind(s.title, s.total_amount, JSON.stringify(s.participants), count, share, now)
          );
        }
        stmts.push(
          db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').bind('currency', 'USD'),
          db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').bind('user_name', 'Alex Mercer'),
          db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').bind('initialized', now)
        );
        await db.batch(stmts);
      }
    })().catch((err) => {
      d1InitPromise = null;
      throw err;
    });
  }
  return d1InitPromise;
}

function buildSummaryFromRows(
  transactions: TransactionRow[],
  monthlyBudget: number,
  budgetUpdatedAt: string
) {
  let totalIncome = 0;
  let totalExpenses = 0;
  const catMap = new Map<string, { total: number; count: number }>();

  for (const tx of transactions) {
    if (tx.tx_type === 'income') {
      totalIncome += tx.amount;
    } else {
      totalExpenses += tx.amount;
      const prev = catMap.get(tx.category) || { total: 0, count: 0 };
      catMap.set(tx.category, {
        total: round2(prev.total + tx.amount),
        count: prev.count + 1,
      });
    }
  }

  totalIncome = round2(totalIncome);
  totalExpenses = round2(totalExpenses);
  const remainingBalance = round2(totalIncome - totalExpenses);
  const cleanBudget = round2(monthlyBudget);
  const remainingBudget = round2(cleanBudget - totalExpenses);
  const isOverBudget = cleanBudget > 0 ? totalExpenses > cleanBudget : totalExpenses > 0;
  const usagePercent = cleanBudget > 0 ? round1((totalExpenses / cleanBudget) * 100) : 0.0;

  const recentTransactions = [...transactions]
    .sort((a, b) => (b.date !== a.date ? b.date.localeCompare(a.date) : b.id - a.id))
    .slice(0, 6);

  const expensesByCategory = EXPENSE_CATEGORIES.map((cat) => {
    const entry = catMap.get(cat) || { total: 0.0, count: 0 };
    const percentage = totalExpenses > 0 ? round1((entry.total / totalExpenses) * 100) : 0.0;
    return {
      category: cat,
      total: entry.total,
      count: entry.count,
      percentage,
    };
  });

  return {
    total_income: totalIncome,
    total_expenses: totalExpenses,
    remaining_balance: remainingBalance,
    monthly_budget: cleanBudget,
    remaining_budget: remainingBudget,
    is_over_budget: isOverBudget,
    budget_usage_percent: usagePercent,
    budget_updated_at: budgetUpdatedAt,
    recent_transactions: recentTransactions,
    expenses_by_category: expensesByCategory,
  };
}

async function getD1Summary(db: D1Database) {
  const txRes = await db
    .prepare('SELECT id, tx_type, amount, category, description, date, created_at FROM transactions')
    .all<TransactionRow>();
  const budgetRow = await db
    .prepare('SELECT monthly_budget, updated_at FROM budget WHERE id = 1')
    .first<{ monthly_budget: number; updated_at: string }>();
  return buildSummaryFromRows(
    txRes.results || [],
    budgetRow ? Number(budgetRow.monthly_budget) : 0,
    budgetRow?.updated_at || ''
  );
}

async function getD1Settings(db: D1Database) {
  const rows = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
  const map: Record<string, string> = {};
  for (const r of rows.results || []) {
    map[r.key] = r.value;
  }
  const currency = ALLOWED_CURRENCIES[map.currency] ? map.currency : 'USD';
  return {
    currency,
    currency_symbol: ALLOWED_CURRENCIES[currency],
    user_name: map.user_name || 'Alex Mercer',
  };
}

function getMemorySettings() {
  const currency = ALLOWED_CURRENCIES[memoryStore.currency] ? memoryStore.currency : 'USD';
  return {
    currency,
    currency_symbol: ALLOWED_CURRENCIES[currency],
    user_name: memoryStore.user_name || 'Alex Mercer',
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const data = await request.json();
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function handleApi(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    });
  }

  const url = new URL(request.url);
  const path = url.pathname;
  const db = env.DB;

  if (db) {
    await ensureD1Initialized(db);
  } else {
    ensureMemorySeeded();
  }

  if (request.method === 'GET' && path === '/api/health') {
    return jsonResponse({
      status: 'ok',
      service: 'finora-worker',
      storage: db ? 'd1' : 'memory-fallback',
    });
  }

  if (request.method === 'GET' && path === '/api/summary') {
    const summary = db
      ? await getD1Summary(db)
      : buildSummaryFromRows(memoryStore.transactions, memoryStore.monthly_budget, memoryStore.budget_updated_at);
    const settings = db ? await getD1Settings(db) : getMemorySettings();
    return jsonResponse({ summary, settings });
  }

  if (request.method === 'GET' && path === '/api/transactions') {
    const txType = (url.searchParams.get('type') || 'all').trim().toLowerCase();
    const category = (url.searchParams.get('category') || 'all').trim();
    const search = (url.searchParams.get('search') || '').trim().toLowerCase();

    let rows: TransactionRow[];
    if (db) {
      let query = 'SELECT id, tx_type, amount, category, description, date, created_at FROM transactions WHERE 1=1';
      const params: unknown[] = [];
      if (txType === 'income' || txType === 'expense') {
        query += ' AND tx_type = ?';
        params.push(txType);
      }
      if (category && category.toLowerCase() !== 'all') {
        query += ' AND category = ?';
        params.push(category);
      }
      if (search) {
        query += ' AND (LOWER(description) LIKE ? OR LOWER(category) LIKE ?)';
        const like = `%${search}%`;
        params.push(like, like);
      }
      query += ' ORDER BY date DESC, id DESC';
      const res = await db.prepare(query).bind(...params).all<TransactionRow>();
      rows = res.results || [];
    } else {
      rows = memoryStore.transactions
        .filter((tx) => {
          if ((txType === 'income' || txType === 'expense') && tx.tx_type !== txType) return false;
          if (category && category.toLowerCase() !== 'all' && tx.category !== category) return false;
          if (
            search &&
            !tx.description.toLowerCase().includes(search) &&
            !tx.category.toLowerCase().includes(search)
          ) {
            return false;
          }
          return true;
        })
        .sort((a, b) => (b.date !== a.date ? b.date.localeCompare(a.date) : b.id - a.id));
    }

    return jsonResponse({ transactions: rows });
  }

  if (request.method === 'POST' && path === '/api/transactions') {
    const data = await readJsonBody(request);
    const txType = String(data.tx_type || '').trim().toLowerCase();
    if (txType !== 'income' && txType !== 'expense') {
      return jsonResponse({ error: "Transaction type must be 'income' or 'expense'." }, 400);
    }

    const amount = parsePositiveAmount(data.amount);
    if (amount === null) {
      return jsonResponse({ error: 'Amount must be a positive number greater than 0.' }, 400);
    }

    const category = String(data.category || '').trim();
    const allowedCats: readonly string[] = txType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
    if (!allowedCats.includes(category)) {
      return jsonResponse({ error: `Invalid category. Choose one of: ${allowedCats.join(', ')}.` }, 400);
    }

    const description = String(data.description || '').trim();
    if (!description) {
      return jsonResponse({ error: 'Description is required.' }, 400);
    }
    if (description.length > 140) {
      return jsonResponse({ error: 'Description must be 140 characters or fewer.' }, 400);
    }

    const txDate = validateDateStr(data.date);
    if (!txDate) {
      return jsonResponse({ error: 'Please select a valid date (YYYY-MM-DD).' }, 400);
    }

    const createdAt = nowUtcStr();

    if (db) {
      const insertRes = await db
        .prepare(
          'INSERT INTO transactions (tx_type, amount, category, description, date, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .bind(txType, amount, category, description, txDate, createdAt)
        .run();
      const newId = Number(insertRes.meta?.last_row_id || 0);
      const created = await db
        .prepare('SELECT id, tx_type, amount, category, description, date, created_at FROM transactions WHERE id = ?')
        .bind(newId)
        .first<TransactionRow>();
      const summary = await getD1Summary(db);
      return jsonResponse({ transaction: created, summary }, 201);
    }

    const created: TransactionRow = {
      id: memoryStore.nextTxId++,
      tx_type: txType,
      amount,
      category,
      description,
      date: txDate,
      created_at: createdAt,
    };
    memoryStore.transactions.push(created);
    const summary = buildSummaryFromRows(
      memoryStore.transactions,
      memoryStore.monthly_budget,
      memoryStore.budget_updated_at
    );
    return jsonResponse({ transaction: created, summary }, 201);
  }

  const txDeleteMatch = /^\/api\/transactions\/(\d+)$/.exec(path);
  if (request.method === 'DELETE' && txDeleteMatch) {
    const txId = Number(txDeleteMatch[1]);
    if (db) {
      const existing = await db.prepare('SELECT id FROM transactions WHERE id = ?').bind(txId).first();
      if (!existing) {
        return jsonResponse({ error: 'Transaction not found.' }, 404);
      }
      await db.prepare('DELETE FROM transactions WHERE id = ?').bind(txId).run();
      const summary = await getD1Summary(db);
      return jsonResponse({ deleted_id: txId, summary });
    }

    const idx = memoryStore.transactions.findIndex((t) => t.id === txId);
    if (idx === -1) {
      return jsonResponse({ error: 'Transaction not found.' }, 404);
    }
    memoryStore.transactions.splice(idx, 1);
    const summary = buildSummaryFromRows(
      memoryStore.transactions,
      memoryStore.monthly_budget,
      memoryStore.budget_updated_at
    );
    return jsonResponse({ deleted_id: txId, summary });
  }

  if (request.method === 'GET' && path === '/api/budget') {
    const summary = db
      ? await getD1Summary(db)
      : buildSummaryFromRows(memoryStore.transactions, memoryStore.monthly_budget, memoryStore.budget_updated_at);
    return jsonResponse({
      monthly_budget: summary.monthly_budget,
      total_expenses: summary.total_expenses,
      remaining_budget: summary.remaining_budget,
      is_over_budget: summary.is_over_budget,
      budget_usage_percent: summary.budget_usage_percent,
      updated_at: summary.budget_updated_at,
    });
  }

  if (request.method === 'PUT' && path === '/api/budget') {
    const data = await readJsonBody(request);
    const monthlyBudget = parsePositiveAmount(data.monthly_budget);
    if (monthlyBudget === null) {
      return jsonResponse({ error: 'Monthly budget must be a valid amount greater than 0.' }, 400);
    }

    const now = nowUtcStr();
    if (db) {
      await db
        .prepare(
          'INSERT INTO budget (id, monthly_budget, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET monthly_budget = excluded.monthly_budget, updated_at = excluded.updated_at'
        )
        .bind(monthlyBudget, now)
        .run();
      const summary = await getD1Summary(db);
      return jsonResponse({
        monthly_budget: summary.monthly_budget,
        total_expenses: summary.total_expenses,
        remaining_budget: summary.remaining_budget,
        is_over_budget: summary.is_over_budget,
        budget_usage_percent: summary.budget_usage_percent,
        updated_at: summary.budget_updated_at,
      });
    }

    memoryStore.monthly_budget = monthlyBudget;
    memoryStore.budget_updated_at = now;
    const summary = buildSummaryFromRows(
      memoryStore.transactions,
      memoryStore.monthly_budget,
      memoryStore.budget_updated_at
    );
    return jsonResponse({
      monthly_budget: summary.monthly_budget,
      total_expenses: summary.total_expenses,
      remaining_budget: summary.remaining_budget,
      is_over_budget: summary.is_over_budget,
      budget_usage_percent: summary.budget_usage_percent,
      updated_at: summary.budget_updated_at,
    });
  }

  if (request.method === 'GET' && path === '/api/splits') {
    if (db) {
      const res = await db
        .prepare(
          'SELECT id, title, total_amount, participants_json, participant_count, individual_share, created_at FROM split_expenses ORDER BY id DESC'
        )
        .all<SplitRow>();
      return jsonResponse({ splits: (res.results || []).map(formatSplitRow) });
    }
    const splits = [...memoryStore.splits].sort((a, b) => b.id - a.id).map(formatSplitRow);
    return jsonResponse({ splits });
  }

  if (request.method === 'POST' && path === '/api/splits') {
    const data = await readJsonBody(request);
    const title = String(data.title || '').trim();
    if (!title) {
      return jsonResponse({ error: 'Shared expense title is required.' }, 400);
    }
    if (title.length > 120) {
      return jsonResponse({ error: 'Title must be 120 characters or fewer.' }, 400);
    }

    const totalAmount = parsePositiveAmount(data.total_amount);
    if (totalAmount === null) {
      return jsonResponse({ error: 'Total amount must be a positive number greater than 0.' }, 400);
    }

    if (!Array.isArray(data.participants)) {
      return jsonResponse({ error: 'Participants must be provided as a list of names.' }, 400);
    }

    const cleanParticipants: string[] = [];
    for (const item of data.participants) {
      const name = String(item ?? '').trim();
      if (name) {
        if (name.length > 60) {
          return jsonResponse({ error: 'Each participant name must be 60 characters or fewer.' }, 400);
        }
        cleanParticipants.push(name);
      }
    }

    if (cleanParticipants.length < 2) {
      return jsonResponse({ error: 'Enter at least 2 participants to split an expense.' }, 400);
    }
    if (cleanParticipants.length > 25) {
      return jsonResponse({ error: 'Maximum 25 participants allowed per split expense.' }, 400);
    }

    const count = cleanParticipants.length;
    const share = round2(totalAmount / count);
    const createdAt = nowUtcStr();
    const participantsJson = JSON.stringify(cleanParticipants);

    if (db) {
      const insertRes = await db
        .prepare(
          'INSERT INTO split_expenses (title, total_amount, participants_json, participant_count, individual_share, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .bind(title, totalAmount, participantsJson, count, share, createdAt)
        .run();
      const newId = Number(insertRes.meta?.last_row_id || 0);
      const row = await db
        .prepare(
          'SELECT id, title, total_amount, participants_json, participant_count, individual_share, created_at FROM split_expenses WHERE id = ?'
        )
        .bind(newId)
        .first<SplitRow>();
      return jsonResponse({ split: row ? formatSplitRow(row) : null }, 201);
    }

    const row: SplitRow = {
      id: memoryStore.nextSplitId++,
      title,
      total_amount: totalAmount,
      participants_json: participantsJson,
      participant_count: count,
      individual_share: share,
      created_at: createdAt,
    };
    memoryStore.splits.push(row);
    return jsonResponse({ split: formatSplitRow(row) }, 201);
  }

  const splitDeleteMatch = /^\/api\/splits\/(\d+)$/.exec(path);
  if (request.method === 'DELETE' && splitDeleteMatch) {
    const splitId = Number(splitDeleteMatch[1]);
    if (db) {
      const existing = await db.prepare('SELECT id FROM split_expenses WHERE id = ?').bind(splitId).first();
      if (!existing) {
        return jsonResponse({ error: 'Shared expense not found.' }, 404);
      }
      await db.prepare('DELETE FROM split_expenses WHERE id = ?').bind(splitId).run();
      return jsonResponse({ deleted_id: splitId });
    }

    const idx = memoryStore.splits.findIndex((s) => s.id === splitId);
    if (idx === -1) {
      return jsonResponse({ error: 'Shared expense not found.' }, 404);
    }
    memoryStore.splits.splice(idx, 1);
    return jsonResponse({ deleted_id: splitId });
  }

  if (request.method === 'GET' && path === '/api/reports') {
    let transactions: TransactionRow[];
    let summary;
    if (db) {
      const [txRes, budgetRow] = await Promise.all([
        db
          .prepare('SELECT id, tx_type, amount, category, description, date, created_at FROM transactions')
          .all<TransactionRow>(),
        db
          .prepare('SELECT monthly_budget, updated_at FROM budget WHERE id = 1')
          .first<{ monthly_budget: number; updated_at: string }>(),
      ]);
      transactions = txRes.results || [];
      summary = buildSummaryFromRows(
        transactions,
        budgetRow ? Number(budgetRow.monthly_budget) : 0,
        budgetRow?.updated_at || ''
      );
    } else {
      transactions = memoryStore.transactions;
      summary = buildSummaryFromRows(
        memoryStore.transactions,
        memoryStore.monthly_budget,
        memoryStore.budget_updated_at
      );
    }

    const monthMap = new Map<string, { income: number; expenses: number }>();
    for (const tx of transactions) {
      const monthKey = tx.date.slice(0, 7);
      const entry = monthMap.get(monthKey) || { income: 0, expenses: 0 };
      if (tx.tx_type === 'income') {
        entry.income += tx.amount;
      } else {
        entry.expenses += tx.amount;
      }
      monthMap.set(monthKey, entry);
    }

    const monthlyStatistics = Array.from(monthMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, vals]) => {
        const inc = round2(vals.income);
        const exp = round2(vals.expenses);
        return {
          month,
          label: formatMonthLabel(month),
          income: inc,
          expenses: exp,
          net: round2(inc - exp),
        };
      });

    return jsonResponse({
      total_income: summary.total_income,
      total_expenses: summary.total_expenses,
      remaining_balance: summary.remaining_balance,
      expenses_by_category: summary.expenses_by_category,
      monthly_statistics: monthlyStatistics,
    });
  }

  if (request.method === 'GET' && path === '/api/settings') {
    const settings = db ? await getD1Settings(db) : getMemorySettings();
    return jsonResponse({ settings });
  }

  if (request.method === 'PUT' && path === '/api/settings') {
    const data = await readJsonBody(request);
    const currency = String(data.currency || 'USD').trim().toUpperCase();
    const userName = String(data.user_name || '').trim();

    if (!ALLOWED_CURRENCIES[currency]) {
      return jsonResponse({ error: 'Unsupported currency selection.' }, 400);
    }
    if (!userName) {
      return jsonResponse({ error: 'Display name cannot be empty.' }, 400);
    }
    if (userName.length > 60) {
      return jsonResponse({ error: 'Display name must be 60 characters or fewer.' }, 400);
    }

    if (db) {
      await db.batch([
        db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').bind('currency', currency),
        db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').bind('user_name', userName),
      ]);
      const settings = await getD1Settings(db);
      return jsonResponse({ settings });
    }

    memoryStore.currency = currency;
    memoryStore.user_name = userName;
    return jsonResponse({ settings: getMemorySettings() });
  }

  if (request.method === 'POST' && path === '/api/reset') {
    const data = await readJsonBody(request);
    const mode = String(data.mode || 'clear').trim().toLowerCase();
    if (mode !== 'clear' && mode !== 'demo') {
      return jsonResponse({ error: 'Invalid reset mode.' }, 400);
    }

    const now = nowUtcStr();

    if (db) {
      const stmts: D1PreparedStatement[] = [
        db.prepare('DELETE FROM transactions'),
        db.prepare('DELETE FROM split_expenses'),
      ];
      if (mode === 'demo') {
        for (const tx of SAMPLE_TRANSACTIONS) {
          stmts.push(
            db
              .prepare(
                'INSERT INTO transactions (tx_type, amount, category, description, date, created_at) VALUES (?, ?, ?, ?, ?, ?)'
              )
              .bind(tx.tx_type, tx.amount, tx.category, tx.description, tx.date, now)
          );
        }
        stmts.push(
          db
            .prepare(
              'INSERT INTO budget (id, monthly_budget, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET monthly_budget = excluded.monthly_budget, updated_at = excluded.updated_at'
            )
            .bind(3200.0, now)
        );
        for (const s of SAMPLE_SPLITS) {
          const count = s.participants.length;
          const share = round2(s.total_amount / count);
          stmts.push(
            db
              .prepare(
                'INSERT INTO split_expenses (title, total_amount, participants_json, participant_count, individual_share, created_at) VALUES (?, ?, ?, ?, ?, ?)'
              )
              .bind(s.title, s.total_amount, JSON.stringify(s.participants), count, share, now)
          );
        }
      } else {
        stmts.push(
          db
            .prepare(
              'INSERT INTO budget (id, monthly_budget, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET monthly_budget = excluded.monthly_budget, updated_at = excluded.updated_at'
            )
            .bind(0.0, now)
        );
      }
      await db.batch(stmts);
      const summary = await getD1Summary(db);
      return jsonResponse({ mode, summary });
    }

    if (mode === 'demo') {
      memoryStore.initialized = false;
      ensureMemorySeeded();
    } else {
      memoryStore.transactions = [];
      memoryStore.splits = [];
      memoryStore.monthly_budget = 0.0;
      memoryStore.budget_updated_at = now;
    }
    const summary = buildSummaryFromRows(
      memoryStore.transactions,
      memoryStore.monthly_budget,
      memoryStore.budget_updated_at
    );
    return jsonResponse({ mode, summary });
  }

  return jsonResponse({ error: 'Not found.' }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Internal Worker API error.';
        return jsonResponse({ error: message }, 500);
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Static assets binding (ASSETS) not configured.', { status: 404 });
  },
};
