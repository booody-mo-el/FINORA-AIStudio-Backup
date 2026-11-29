import json
import math
import os
import re
import sqlite3
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

try:
    from flask import Flask, jsonify, request

    HAS_FLASK = True
except ModuleNotFoundError:
    HAS_FLASK = False

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "finora.db")

EXPENSE_CATEGORIES = ["Food", "Transportation", "Shopping", "Education", "Other"]
INCOME_CATEGORIES = ["Salary", "Freelance", "Allowance", "Other"]
ALLOWED_CURRENCIES = {
    "USD": "$",
    "EUR": "€",
    "GBP": "£",
    "EGP": "E£",
    "SAR": "SAR ",
}


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    return conn


def seed_demo_data(conn):
    cursor = conn.cursor()
    now_str = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")

    sample_transactions = [
        ("income", 4200.00, "Salary", "Monthly Software Stipend", "2026-11-01"),
        ("income", 650.00, "Freelance", "UI Prototype Consultation", "2026-11-12"),
        ("expense", 185.50, "Food", "Weekly Organic Groceries", "2026-11-03"),
        ("expense", 64.00, "Transportation", "Monthly Metro Transit Pass", "2026-11-04"),
        ("expense", 240.00, "Education", "Algorithm Design Textbooks", "2026-11-08"),
        ("expense", 310.00, "Shopping", "Ergonomic Desk Lamp & Stand", "2026-11-15"),
        ("expense", 92.40, "Food", "Coffee & Campus Lunches", "2026-11-19"),
        ("expense", 125.00, "Other", "Cloud Hosting & Domain Renewal", "2026-11-22"),
        ("expense", 48.75, "Transportation", "Airport Express Shuttle", "2026-11-25"),
        ("income", 4200.00, "Salary", "Monthly Software Stipend", "2026-10-01"),
        ("expense", 410.20, "Food", "October Groceries & Dining", "2026-10-14"),
        ("expense", 195.00, "Shopping", "Autumn Jacket & Essentials", "2026-10-20"),
        ("expense", 110.00, "Transportation", "Regional Rail Tickets", "2026-10-24"),
        ("income", 3900.00, "Salary", "Monthly Software Stipend", "2026-09-01"),
        ("expense", 320.00, "Education", "Online Systems Course", "2026-09-10"),
        ("expense", 280.00, "Food", "September Groceries", "2026-09-18"),
        ("income", 3900.00, "Salary", "Monthly Software Stipend", "2026-08-01"),
        ("expense", 360.00, "Food", "August Groceries & Dining", "2026-08-12"),
        ("expense", 145.00, "Other", "Annual Productivity Suite", "2026-08-21"),
    ]

    for tx_type, amount, category, description, tx_date in sample_transactions:
        cursor.execute(
            """
            INSERT INTO transactions (tx_type, amount, category, description, date, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (tx_type, amount, category, description, tx_date, now_str),
        )

    cursor.execute(
        """
        INSERT INTO budget (id, monthly_budget, updated_at)
        VALUES (1, ?, ?)
        ON CONFLICT(id) DO UPDATE SET monthly_budget = excluded.monthly_budget, updated_at = excluded.updated_at
        """,
        (3200.00, now_str),
    )

    sample_splits = [
        ("Team Celebration Dinner", 180.00, ["Maya", "Tariq", "Lina", "Youssef"]),
        ("Weekend Road Trip Fuel", 96.00, ["Maya", "Omar", "Salma"]),
    ]

    for title, total_amount, participants in sample_splits:
        count = len(participants)
        share = round(total_amount / count, 2)
        cursor.execute(
            """
            INSERT INTO split_expenses (title, total_amount, participants_json, participant_count, individual_share, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (title, total_amount, json.dumps(participants), count, share, now_str),
        )


def init_db():
    conn = get_db()
    cursor = conn.cursor()

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tx_type TEXT NOT NULL CHECK(tx_type IN ('income', 'expense')),
            amount REAL NOT NULL CHECK(amount > 0),
            category TEXT NOT NULL,
            description TEXT NOT NULL,
            date TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS budget (
            id INTEGER PRIMARY KEY CHECK(id = 1),
            monthly_budget REAL NOT NULL CHECK(monthly_budget >= 0),
            updated_at TEXT NOT NULL
        )
        """
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS split_expenses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            total_amount REAL NOT NULL CHECK(total_amount > 0),
            participants_json TEXT NOT NULL,
            participant_count INTEGER NOT NULL CHECK(participant_count >= 2),
            individual_share REAL NOT NULL,
            created_at TEXT NOT NULL
        )
        """
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )
        """
    )

    cursor.execute(
        "CREATE INDEX IF NOT EXISTS idx_transactions_date_id ON transactions(date DESC, id DESC)"
    )
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS idx_transactions_type_category ON transactions(tx_type, category)"
    )

    cursor.execute("SELECT value FROM settings WHERE key = ?", ("initialized",))
    initialized_row = cursor.fetchone()

    if initialized_row is None:
        now_str = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
        seed_demo_data(conn)
        cursor.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
            ("currency", "USD"),
        )
        cursor.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
            ("user_name", "Alex Mercer"),
        )
        cursor.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
            ("initialized", now_str),
        )

    conn.commit()
    conn.close()


def parse_positive_amount(raw_value):
    try:
        value = float(raw_value)
    except (TypeError, ValueError):
        return None
    if math.isnan(value) or math.isinf(value) or value <= 0 or value > 1000000000:
        return None
    return round(value, 2)


def validate_date_str(date_str):
    if not isinstance(date_str, str):
        return None
    cleaned = date_str.strip()
    try:
        parsed = datetime.strptime(cleaned, "%Y-%m-%d")
        return parsed.strftime("%Y-%m-%d")
    except ValueError:
        return None


def calculate_financial_summary(conn):
    cursor = conn.cursor()

    cursor.execute(
        """
        SELECT
            COALESCE(SUM(CASE WHEN tx_type = 'income' THEN amount ELSE 0 END), 0) AS total_income,
            COALESCE(SUM(CASE WHEN tx_type = 'expense' THEN amount ELSE 0 END), 0) AS total_expenses
        FROM transactions
        """
    )
    totals = cursor.fetchone()
    total_income = round(float(totals["total_income"]), 2)
    total_expenses = round(float(totals["total_expenses"]), 2)
    remaining_balance = round(total_income - total_expenses, 2)

    cursor.execute("SELECT monthly_budget, updated_at FROM budget WHERE id = 1")
    budget_row = cursor.fetchone()
    monthly_budget = round(float(budget_row["monthly_budget"]), 2) if budget_row else 0.0
    budget_updated_at = budget_row["updated_at"] if budget_row else ""

    remaining_budget = round(monthly_budget - total_expenses, 2)
    is_over_budget = total_expenses > monthly_budget if monthly_budget > 0 else total_expenses > 0
    usage_percent = round((total_expenses / monthly_budget) * 100, 1) if monthly_budget > 0 else 0.0

    cursor.execute(
        """
        SELECT id, tx_type, amount, category, description, date, created_at
        FROM transactions
        ORDER BY date DESC, id DESC
        LIMIT 6
        """
    )
    recent_rows = [dict(row) for row in cursor.fetchall()]

    cursor.execute(
        """
        SELECT category, COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count
        FROM transactions
        WHERE tx_type = 'expense'
        GROUP BY category
        """
    )
    category_map = {
        row["category"]: {"total": round(float(row["total"]), 2), "count": int(row["count"])}
        for row in cursor.fetchall()
    }

    expenses_by_category = []
    for cat in EXPENSE_CATEGORIES:
        entry = category_map.get(cat, {"total": 0.0, "count": 0})
        percentage = round((entry["total"] / total_expenses) * 100, 1) if total_expenses > 0 else 0.0
        expenses_by_category.append(
            {
                "category": cat,
                "total": entry["total"],
                "count": entry["count"],
                "percentage": percentage,
            }
        )

    return {
        "total_income": total_income,
        "total_expenses": total_expenses,
        "remaining_balance": remaining_balance,
        "monthly_budget": monthly_budget,
        "remaining_budget": remaining_budget,
        "is_over_budget": is_over_budget,
        "budget_usage_percent": usage_percent,
        "budget_updated_at": budget_updated_at,
        "recent_transactions": recent_rows,
        "expenses_by_category": expenses_by_category,
    }


def get_settings_dict(conn):
    cursor = conn.cursor()
    cursor.execute("SELECT key, value FROM settings")
    rows = {row["key"]: row["value"] for row in cursor.fetchall()}
    currency = rows.get("currency", "USD")
    if currency not in ALLOWED_CURRENCIES:
        currency = "USD"
    return {
        "currency": currency,
        "currency_symbol": ALLOWED_CURRENCIES[currency],
        "user_name": rows.get("user_name", "Alex Mercer"),
    }


def format_split_row(row):
    participants = json.loads(row["participants_json"])
    total_amount = round(float(row["total_amount"]), 2)
    count = int(row["participant_count"])
    individual_share = round(total_amount / count, 2)
    breakdown = [{"name": name, "owes": individual_share} for name in participants]
    return {
        "id": row["id"],
        "title": row["title"],
        "total_amount": total_amount,
        "participants": participants,
        "participant_count": count,
        "individual_share": individual_share,
        "breakdown": breakdown,
        "created_at": row["created_at"],
    }


def handle_health():
    return {"status": "ok", "service": "finora-flask" if HAS_FLASK else "finora-python"}, 200


def handle_get_summary():
    conn = get_db()
    summary = calculate_financial_summary(conn)
    settings = get_settings_dict(conn)
    conn.close()
    return {"summary": summary, "settings": settings}, 200


def handle_list_transactions(tx_type="all", category="all", search=""):
    tx_type = (tx_type or "all").strip().lower()
    category = (category or "all").strip()
    search = (search or "").strip()

    query = """
        SELECT id, tx_type, amount, category, description, date, created_at
        FROM transactions
        WHERE 1=1
    """
    params = []

    if tx_type in ("income", "expense"):
        query += " AND tx_type = ?"
        params.append(tx_type)

    if category and category.lower() != "all":
        query += " AND category = ?"
        params.append(category)

    if search:
        query += " AND (LOWER(description) LIKE ? OR LOWER(category) LIKE ?)"
        like_term = f"%{search.lower()}%"
        params.extend([like_term, like_term])

    query += " ORDER BY date DESC, id DESC"

    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(query, params)
    rows = [dict(row) for row in cursor.fetchall()]
    conn.close()
    return {"transactions": rows}, 200


def handle_create_transaction(data):
    data = data or {}
    tx_type = str(data.get("tx_type", "")).strip().lower()
    if tx_type not in ("income", "expense"):
        return {"error": "Transaction type must be 'income' or 'expense'."}, 400

    amount = parse_positive_amount(data.get("amount"))
    if amount is None:
        return {"error": "Amount must be a positive number greater than 0."}, 400

    category = str(data.get("category", "")).strip()
    allowed_cats = EXPENSE_CATEGORIES if tx_type == "expense" else INCOME_CATEGORIES
    if category not in allowed_cats:
        return {"error": f"Invalid category. Choose one of: {', '.join(allowed_cats)}."}, 400

    description = str(data.get("description", "")).strip()
    if not description:
        return {"error": "Description is required."}, 400
    if len(description) > 140:
        return {"error": "Description must be 140 characters or fewer."}, 400

    tx_date = validate_date_str(data.get("date"))
    if tx_date is None:
        return {"error": "Please select a valid date (YYYY-MM-DD)."}, 400

    now_str = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        """
        INSERT INTO transactions (tx_type, amount, category, description, date, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (tx_type, amount, category, description, tx_date, now_str),
    )
    new_id = cursor.lastrowid
    conn.commit()

    cursor.execute(
        "SELECT id, tx_type, amount, category, description, date, created_at FROM transactions WHERE id = ?",
        (new_id,),
    )
    created = dict(cursor.fetchone())
    summary = calculate_financial_summary(conn)
    conn.close()

    return {"transaction": created, "summary": summary}, 201


def handle_delete_transaction(tx_id):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT id FROM transactions WHERE id = ?", (tx_id,))
    existing = cursor.fetchone()
    if existing is None:
        conn.close()
        return {"error": "Transaction not found."}, 404

    cursor.execute("DELETE FROM transactions WHERE id = ?", (tx_id,))
    conn.commit()
    summary = calculate_financial_summary(conn)
    conn.close()
    return {"deleted_id": tx_id, "summary": summary}, 200


def handle_get_budget():
    conn = get_db()
    summary = calculate_financial_summary(conn)
    conn.close()
    return {
        "monthly_budget": summary["monthly_budget"],
        "total_expenses": summary["total_expenses"],
        "remaining_budget": summary["remaining_budget"],
        "is_over_budget": summary["is_over_budget"],
        "budget_usage_percent": summary["budget_usage_percent"],
        "updated_at": summary["budget_updated_at"],
    }, 200


def handle_update_budget(data):
    data = data or {}
    monthly_budget = parse_positive_amount(data.get("monthly_budget"))
    if monthly_budget is None:
        return {"error": "Monthly budget must be a valid amount greater than 0."}, 400

    now_str = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        """
        INSERT INTO budget (id, monthly_budget, updated_at)
        VALUES (1, ?, ?)
        ON CONFLICT(id) DO UPDATE SET monthly_budget = excluded.monthly_budget, updated_at = excluded.updated_at
        """,
        (monthly_budget, now_str),
    )
    conn.commit()
    summary = calculate_financial_summary(conn)
    conn.close()

    return {
        "monthly_budget": summary["monthly_budget"],
        "total_expenses": summary["total_expenses"],
        "remaining_budget": summary["remaining_budget"],
        "is_over_budget": summary["is_over_budget"],
        "budget_usage_percent": summary["budget_usage_percent"],
        "updated_at": summary["budget_updated_at"],
    }, 200


def handle_list_splits():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        """
        SELECT id, title, total_amount, participants_json, participant_count, individual_share, created_at
        FROM split_expenses
        ORDER BY id DESC
        """
    )
    splits = [format_split_row(row) for row in cursor.fetchall()]
    conn.close()
    return {"splits": splits}, 200


def handle_create_split(data):
    data = data or {}
    title = str(data.get("title", "")).strip()
    if not title:
        return {"error": "Shared expense title is required."}, 400
    if len(title) > 120:
        return {"error": "Title must be 120 characters or fewer."}, 400

    total_amount = parse_positive_amount(data.get("total_amount"))
    if total_amount is None:
        return {"error": "Total amount must be a positive number greater than 0."}, 400

    raw_participants = data.get("participants")
    if not isinstance(raw_participants, list):
        return {"error": "Participants must be provided as a list of names."}, 400

    clean_participants = []
    for item in raw_participants:
        name = str(item).strip()
        if name:
            if len(name) > 60:
                return {"error": "Each participant name must be 60 characters or fewer."}, 400
            clean_participants.append(name)

    if len(clean_participants) < 2:
        return {"error": "Enter at least 2 participants to split an expense."}, 400
    if len(clean_participants) > 25:
        return {"error": "Maximum 25 participants allowed per split expense."}, 400

    participant_count = len(clean_participants)
    individual_share = round(total_amount / participant_count, 2)
    now_str = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")

    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        """
        INSERT INTO split_expenses (title, total_amount, participants_json, participant_count, individual_share, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (title, total_amount, json.dumps(clean_participants), participant_count, individual_share, now_str),
    )
    new_id = cursor.lastrowid
    conn.commit()

    cursor.execute(
        """
        SELECT id, title, total_amount, participants_json, participant_count, individual_share, created_at
        FROM split_expenses
        WHERE id = ?
        """,
        (new_id,),
    )
    created = format_split_row(cursor.fetchone())
    conn.close()
    return {"split": created}, 201


def handle_delete_split(split_id):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT id FROM split_expenses WHERE id = ?", (split_id,))
    if cursor.fetchone() is None:
        conn.close()
        return {"error": "Shared expense not found."}, 404

    cursor.execute("DELETE FROM split_expenses WHERE id = ?", (split_id,))
    conn.commit()
    conn.close()
    return {"deleted_id": split_id}, 200


def handle_get_reports():
    conn = get_db()
    summary = calculate_financial_summary(conn)
    cursor = conn.cursor()
    cursor.execute(
        """
        SELECT
            SUBSTR(date, 1, 7) AS month,
            COALESCE(SUM(CASE WHEN tx_type = 'income' THEN amount ELSE 0 END), 0) AS income,
            COALESCE(SUM(CASE WHEN tx_type = 'expense' THEN amount ELSE 0 END), 0) AS expenses
        FROM transactions
        GROUP BY SUBSTR(date, 1, 7)
        ORDER BY month ASC
        """
    )

    monthly_stats = []
    for row in cursor.fetchall():
        month_key = row["month"]
        try:
            label = datetime.strptime(month_key + "-01", "%Y-%m-%d").strftime("%b %Y")
        except ValueError:
            label = month_key
        inc = round(float(row["income"]), 2)
        exp = round(float(row["expenses"]), 2)
        monthly_stats.append(
            {
                "month": month_key,
                "label": label,
                "income": inc,
                "expenses": exp,
                "net": round(inc - exp, 2),
            }
        )

    conn.close()
    return {
        "total_income": summary["total_income"],
        "total_expenses": summary["total_expenses"],
        "remaining_balance": summary["remaining_balance"],
        "expenses_by_category": summary["expenses_by_category"],
        "monthly_statistics": monthly_stats,
    }, 200


def handle_get_settings():
    conn = get_db()
    settings = get_settings_dict(conn)
    conn.close()
    return {"settings": settings}, 200


def handle_update_settings(data):
    data = data or {}
    currency = str(data.get("currency", "USD")).strip().upper()
    user_name = str(data.get("user_name", "")).strip()

    if currency not in ALLOWED_CURRENCIES:
        return {"error": "Unsupported currency selection."}, 400
    if not user_name:
        return {"error": "Display name cannot be empty."}, 400
    if len(user_name) > 60:
        return {"error": "Display name must be 60 characters or fewer."}, 400

    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", ("currency", currency))
    cursor.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", ("user_name", user_name))
    conn.commit()
    settings = get_settings_dict(conn)
    conn.close()
    return {"settings": settings}, 200


def handle_reset_data(data):
    data = data or {}
    mode = str(data.get("mode", "clear")).strip().lower()
    if mode not in ("clear", "demo"):
        return {"error": "Invalid reset mode."}, 400

    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM transactions")
    cursor.execute("DELETE FROM split_expenses")
    now_str = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")

    if mode == "demo":
        seed_demo_data(conn)
    else:
        cursor.execute(
            """
            INSERT INTO budget (id, monthly_budget, updated_at)
            VALUES (1, ?, ?)
            ON CONFLICT(id) DO UPDATE SET monthly_budget = excluded.monthly_budget, updated_at = excluded.updated_at
            """,
            (0.0, now_str),
        )

    conn.commit()
    summary = calculate_financial_summary(conn)
    conn.close()
    return {"mode": mode, "summary": summary}, 200


init_db()

if HAS_FLASK:
    app = Flask(__name__)

    @app.route("/api/health", methods=["GET"])
    def health():
        payload, status = handle_health()
        return jsonify(payload), status

    @app.route("/api/summary", methods=["GET"])
    def get_summary():
        payload, status = handle_get_summary()
        return jsonify(payload), status

    @app.route("/api/transactions", methods=["GET"])
    def list_transactions():
        payload, status = handle_list_transactions(
            request.args.get("type", "all"),
            request.args.get("category", "all"),
            request.args.get("search", ""),
        )
        return jsonify(payload), status

    @app.route("/api/transactions", methods=["POST"])
    def create_transaction():
        payload, status = handle_create_transaction(request.get_json(silent=True) or {})
        return jsonify(payload), status

    @app.route("/api/transactions/<int:tx_id>", methods=["DELETE"])
    def delete_transaction(tx_id):
        payload, status = handle_delete_transaction(tx_id)
        return jsonify(payload), status

    @app.route("/api/budget", methods=["GET"])
    def get_budget():
        payload, status = handle_get_budget()
        return jsonify(payload), status

    @app.route("/api/budget", methods=["PUT"])
    def update_budget():
        payload, status = handle_update_budget(request.get_json(silent=True) or {})
        return jsonify(payload), status

    @app.route("/api/splits", methods=["GET"])
    def list_splits():
        payload, status = handle_list_splits()
        return jsonify(payload), status

    @app.route("/api/splits", methods=["POST"])
    def create_split():
        payload, status = handle_create_split(request.get_json(silent=True) or {})
        return jsonify(payload), status

    @app.route("/api/splits/<int:split_id>", methods=["DELETE"])
    def delete_split(split_id):
        payload, status = handle_delete_split(split_id)
        return jsonify(payload), status

    @app.route("/api/reports", methods=["GET"])
    def get_reports():
        payload, status = handle_get_reports()
        return jsonify(payload), status

    @app.route("/api/settings", methods=["GET"])
    def get_settings():
        payload, status = handle_get_settings()
        return jsonify(payload), status

    @app.route("/api/settings", methods=["PUT"])
    def update_settings():
        payload, status = handle_update_settings(request.get_json(silent=True) or {})
        return jsonify(payload), status

    @app.route("/api/reset", methods=["POST"])
    def reset_data():
        payload, status = handle_reset_data(request.get_json(silent=True) or {})
        return jsonify(payload), status


class FinoraStdlibHandler(BaseHTTPRequestHandler):
    def _send_json(self, payload, status=200):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self):
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except Exception:
            return {}

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        if path == "/api/health":
            payload, status = handle_health()
        elif path == "/api/summary":
            payload, status = handle_get_summary()
        elif path == "/api/transactions":
            payload, status = handle_list_transactions(
                qs.get("type", ["all"])[0],
                qs.get("category", ["all"])[0],
                qs.get("search", [""])[0],
            )
        elif path == "/api/budget":
            payload, status = handle_get_budget()
        elif path == "/api/splits":
            payload, status = handle_list_splits()
        elif path == "/api/reports":
            payload, status = handle_get_reports()
        elif path == "/api/settings":
            payload, status = handle_get_settings()
        else:
            payload, status = {"error": "Not found."}, 404

        self._send_json(payload, status)

    def do_POST(self):
        path = urlparse(self.path).path
        data = self._read_json_body()

        if path == "/api/transactions":
            payload, status = handle_create_transaction(data)
        elif path == "/api/splits":
            payload, status = handle_create_split(data)
        elif path == "/api/reset":
            payload, status = handle_reset_data(data)
        else:
            payload, status = {"error": "Not found."}, 404

        self._send_json(payload, status)

    def do_PUT(self):
        path = urlparse(self.path).path
        data = self._read_json_body()

        if path == "/api/budget":
            payload, status = handle_update_budget(data)
        elif path == "/api/settings":
            payload, status = handle_update_settings(data)
        else:
            payload, status = {"error": "Not found."}, 404

        self._send_json(payload, status)

    def do_DELETE(self):
        path = urlparse(self.path).path
        tx_match = re.fullmatch(r"/api/transactions/(\d+)", path)
        split_match = re.fullmatch(r"/api/splits/(\d+)", path)

        if tx_match:
            payload, status = handle_delete_transaction(int(tx_match.group(1)))
        elif split_match:
            payload, status = handle_delete_split(int(split_match.group(1)))
        else:
            payload, status = {"error": "Not found."}, 404

        self._send_json(payload, status)


if __name__ == "__main__":
    port = int(os.environ.get("FLASK_PORT", "5001"))
    if HAS_FLASK:
        app.run(host="127.0.0.1", port=port, debug=False)
    else:
        server = ThreadingHTTPServer(("127.0.0.1", port), FinoraStdlibHandler)
        print(f"FINORA Python stdlib backend listening on http://127.0.0.1:{port}", flush=True)
        server.serve_forever()
