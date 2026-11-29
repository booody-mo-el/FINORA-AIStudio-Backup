-- FINORA SQLite / Cloudflare D1 Schema

CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tx_type TEXT NOT NULL CHECK(tx_type IN ('income', 'expense')),
    amount REAL NOT NULL CHECK(amount > 0),
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    date TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS budget (
    id INTEGER PRIMARY KEY CHECK(id = 1),
    monthly_budget REAL NOT NULL CHECK(monthly_budget >= 0),
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS split_expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    total_amount REAL NOT NULL CHECK(total_amount > 0),
    participants_json TEXT NOT NULL,
    participant_count INTEGER NOT NULL CHECK(participant_count >= 2),
    individual_share REAL NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transactions_date_id ON transactions(date DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_type_category ON transactions(tx_type, category);

