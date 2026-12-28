import json
import sqlite3
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from config import LOCAL_DB_PATH, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_URL, is_supabase_configured


def utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


SQLITE_SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL,
  organization TEXT NOT NULL,
  phone TEXT,
  password_hash TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trucks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  registration_number TEXT NOT NULL UNIQUE,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  driver_name TEXT NOT NULL,
  driver_phone TEXT,
  vehicle_type TEXT NOT NULL DEFAULT '12-Wheeler Tipper',
  capacity_mt REAL NOT NULL DEFAULT 25.0,
  permit_number TEXT,
  status TEXT NOT NULL DEFAULT 'AVAILABLE',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS qr_registry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  qr_token TEXT NOT NULL UNIQUE,
  challan_number TEXT NOT NULL,
  truck_number TEXT NOT NULL,
  material TEXT NOT NULL,
  authorized_qty_mt REAL NOT NULL,
  origin_mine TEXT NOT NULL,
  destination_plant TEXT NOT NULL,
  issued_date TEXT NOT NULL,
  authority TEXT NOT NULL DEFAULT 'State Mining Directorate (i3MS Auth)',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_code TEXT NOT NULL UNIQUE,
  mining_company_id INTEGER NOT NULL REFERENCES users(id),
  plant_id INTEGER NOT NULL REFERENCES users(id),
  truck_id INTEGER NOT NULL REFERENCES trucks(id),
  driver_name TEXT NOT NULL,
  material TEXT NOT NULL,
  origin_mine TEXT NOT NULL,
  destination_plant TEXT NOT NULL,
  expected_challan_no TEXT,
  dispatched_qty_mt REAL NOT NULL,
  received_qty_mt REAL,
  rate_per_mt REAL NOT NULL DEFAULT 420.0,
  status TEXT NOT NULL DEFAULT 'ASSIGNED',
  dispatch_date TEXT NOT NULL,
  arrived_at TEXT,
  unloaded_at TEXT,
  verified_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS challans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_id INTEGER NOT NULL REFERENCES trips(id),
  stage TEXT NOT NULL,
  uploaded_by_id INTEGER NOT NULL REFERENCES users(id),
  file_name TEXT NOT NULL,
  stored_path TEXT NOT NULL,
  file_sha256 TEXT NOT NULL,
  raw_text TEXT,
  extracted_challan_no TEXT,
  extracted_truck_no TEXT,
  extracted_qty_mt REAL,
  extracted_date TEXT,
  extracted_destination TEXT,
  extracted_material TEXT,
  extracted_qr_token TEXT,
  has_received_stamp INTEGER NOT NULL DEFAULT 0,
  doc_type TEXT NOT NULL DEFAULT 'TRANSPORT_CHALLAN',
  pass_no TEXT,
  permit_no TEXT,
  eway_bill TEXT,
  transporter_name TEXT,
  grade TEXT,
  gross_wt_mt REAL,
  tare_wt_mt REAL,
  net_wt_mt REAL,
  gate_entry_no TEXT,
  po_no TEXT,
  hsn_code TEXT,
  wb_no TEXT,
  extra_fields_json TEXT NOT NULL DEFAULT '{}',
  qr_status TEXT NOT NULL DEFAULT 'NOT_PRESENT',
  duplicate_detected INTEGER NOT NULL DEFAULT 0,
  duplicate_of_id INTEGER,
  assignment_match_score INTEGER NOT NULL DEFAULT 100,
  ocr_confidence REAL NOT NULL DEFAULT 0.94,
  risk_score INTEGER NOT NULL DEFAULT 0,
  ai_verdict TEXT NOT NULL DEFAULT 'AUTO_CLEAR',
  anomalies_json TEXT NOT NULL DEFAULT '[]',
  comparison_json TEXT NOT NULL DEFAULT '{}',
  extraction_engine TEXT NOT NULL DEFAULT 'Gemini Vision API',
  review_status TEXT NOT NULL DEFAULT 'PENDING',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_id INTEGER NOT NULL UNIQUE REFERENCES trips(id),
  owner_id INTEGER NOT NULL REFERENCES users(id),
  payable_qty_mt REAL NOT NULL,
  rate_per_mt REAL NOT NULL,
  gross_amount REAL NOT NULL,
  deductions REAL NOT NULL DEFAULT 0.0,
  net_amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  payment_mode TEXT NOT NULL DEFAULT 'SIMULATED_IMPS',
  reference_no TEXT,
  bank_account_masked TEXT DEFAULT 'XXXX-XXXX-4821',
  notes TEXT,
  approved_at TEXT,
  paid_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS discrepancies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_id INTEGER NOT NULL REFERENCES trips(id),
  reported_by_id INTEGER NOT NULL REFERENCES users(id),
  category TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'MEDIUM',
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  resolution_notes TEXT,
  created_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  summary TEXT NOT NULL,
  trip_id INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS register_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_code TEXT NOT NULL UNIQUE,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  depositor_id INTEGER NOT NULL REFERENCES users(id),
  trip_ids_json TEXT NOT NULL DEFAULT '[]',
  trip_count INTEGER NOT NULL DEFAULT 0,
  total_gross_mt REAL NOT NULL DEFAULT 0.0,
  total_amount REAL NOT NULL DEFAULT 0.0,
  status TEXT NOT NULL DEFAULT 'SUBMITTED',
  notes TEXT,
  submitted_at TEXT NOT NULL,
  reviewed_at TEXT,
  created_at TEXT NOT NULL
);
"""


class DatabaseRepo:
    """Unified repository supporting Supabase PostgREST with local SQLite fallback."""

    def __init__(self):
        self.use_supabase = is_supabase_configured()
        self.backend_name = "supabase" if self.use_supabase else "sqlite"
        if not self.use_supabase:
            self._init_sqlite()

    def _conn(self):
        conn = sqlite3.connect(LOCAL_DB_PATH)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    def _init_sqlite(self):
        with self._conn() as conn:
            conn.executescript(SQLITE_SCHEMA)
            # Safe migration for existing local DBs created before auth was added
            cols = {r[1] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
            if "password_hash" not in cols:
                conn.execute("ALTER TABLE users ADD COLUMN password_hash TEXT")

            chl_cols = {r[1] for r in conn.execute("PRAGMA table_info(challans)").fetchall()}
            new_chl_cols = [
                ("doc_type", "TEXT NOT NULL DEFAULT 'TRANSPORT_CHALLAN'"),
                ("pass_no", "TEXT"),
                ("permit_no", "TEXT"),
                ("eway_bill", "TEXT"),
                ("transporter_name", "TEXT"),
                ("grade", "TEXT"),
                ("gross_wt_mt", "REAL"),
                ("tare_wt_mt", "REAL"),
                ("net_wt_mt", "REAL"),
                ("gate_entry_no", "TEXT"),
                ("po_no", "TEXT"),
                ("hsn_code", "TEXT"),
                ("wb_no", "TEXT"),
                ("extra_fields_json", "TEXT NOT NULL DEFAULT '{}'"),
            ]
            for col_name, col_def in new_chl_cols:
                if col_name not in chl_cols:
                    conn.execute(f"ALTER TABLE challans ADD COLUMN {col_name} {col_def}")
            conn.commit()

    # -------------------- Low-level Supabase REST --------------------

    def _sb_request(self, method: str, table: str, params: Optional[Dict[str, str]] = None, body: Any = None):
        url = f"{SUPABASE_URL}/rest/v1/{table}"
        if params:
            url += "?" + urllib.parse.urlencode(params)
        headers = {
            "apikey": SUPABASE_SERVICE_ROLE_KEY,
            "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
            "Content-Type": "application/json",
            "Prefer": "return=representation",
        }
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else []
        except urllib.error.HTTPError as e:
            err = e.read().decode("utf-8", errors="ignore")
            raise RuntimeError(f"Supabase REST error {e.code} on {table}: {err}") from e

    # -------------------- Generic CRUD --------------------

    def select(self, table: str, filters: Optional[Dict[str, Any]] = None, order_by: Optional[str] = None, desc: bool = False) -> List[Dict[str, Any]]:
        if self.use_supabase:
            params: Dict[str, str] = {"select": "*"}
            for k, v in (filters or {}).items():
                params[k] = f"eq.{v}"
            if order_by:
                params["order"] = f"{order_by}.{'desc' if desc else 'asc'}"
            return self._sb_request("GET", table, params=params)

        sql = f"SELECT * FROM {table}"
        values: List[Any] = []
        if filters:
            clauses = [f"{k} = ?" for k in filters.keys()]
            values.extend(filters.values())
            sql += " WHERE " + " AND ".join(clauses)
        if order_by:
            sql += f" ORDER BY {order_by} {'DESC' if desc else 'ASC'}"
        with self._conn() as conn:
            rows = conn.execute(sql, values).fetchall()
            return [dict(r) for r in rows]

    def get_one(self, table: str, filters: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        rows = self.select(table, filters=filters)
        return rows[0] if rows else None

    def insert(self, table: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        row = dict(payload)
        row.setdefault("created_at", utcnow_iso())
        if self.use_supabase:
            res = self._sb_request("POST", table, body=row)
            return res[0] if isinstance(res, list) and res else row

        cols = ", ".join(row.keys())
        placeholders = ", ".join(["?"] * len(row))
        vals = [int(v) if isinstance(v, bool) else v for v in row.values()]
        with self._conn() as conn:
            cur = conn.execute(f"INSERT INTO {table} ({cols}) VALUES ({placeholders})", vals)
            conn.commit()
            new_id = cur.lastrowid
        return self.get_one(table, {"id": new_id}) or {**row, "id": new_id}

    def update(self, table: str, row_id: int, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        if self.use_supabase:
            res = self._sb_request("PATCH", table, params={"id": f"eq.{row_id}"}, body=updates)
            return res[0] if isinstance(res, list) and res else None

        set_clause = ", ".join([f"{k} = ?" for k in updates.keys()])
        vals = [int(v) if isinstance(v, bool) else v for v in updates.values()]
        vals.append(row_id)
        with self._conn() as conn:
            conn.execute(f"UPDATE {table} SET {set_clause} WHERE id = ?", vals)
            conn.commit()
        return self.get_one(table, {"id": row_id})

    def count(self, table: str) -> int:
        return len(self.select(table))

    def delete(self, table: str, filters: Dict[str, Any]):
        if self.use_supabase:
            params = {k: f"eq.{v}" for k, v in filters.items()}
            return self._sb_request("DELETE", table, params=params)
        clauses = [f"{k} = ?" for k in filters.keys()]
        vals = list(filters.values())
        with self._conn() as conn:
            conn.execute(f"DELETE FROM {table} WHERE " + " AND ".join(clauses), vals)
            conn.commit()


db = DatabaseRepo()
