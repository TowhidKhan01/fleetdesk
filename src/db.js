// Default to Hobart time unless TZ is set in .env (affects 'today', reminders and reports)
process.env.TZ = process.env.TZ || 'Australia/Hobart';

// Database setup — uses Node's built-in SQLite (Node 22.13+), no native build needed.
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'fleetdesk.db'));
db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('owner','agent')),
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cars (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  make              TEXT NOT NULL,
  model             TEXT NOT NULL,
  year              INTEGER,
  colour            TEXT,
  rego              TEXT NOT NULL,
  state             TEXT NOT NULL DEFAULT 'TAS',
  vin               TEXT,
  seats             INTEGER,
  transmission      TEXT,
  fuel              TEXT,
  odometer          INTEGER,
  daily_rate        REAL NOT NULL DEFAULT 0,
  bond              REAL NOT NULL DEFAULT 0,
  status            TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','maintenance','retired')),
  rego_expiry       TEXT,
  rego_fee          REAL,
  insurer           TEXT,
  policy_no         TEXT,
  insurance_type    TEXT,
  insurance_expiry  TEXT,
  insurance_premium REAL,
  photo             TEXT,
  notes             TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_cars_rego ON cars(state, rego);

CREATE TABLE IF NOT EXISTS expenses (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  car_id      INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,
  amount      REAL NOT NULL,
  date        TEXT NOT NULL,
  description TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_exp_car ON expenses(car_id, date);

CREATE TABLE IF NOT EXISTS customers (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT,
  phone         TEXT,
  licence_no    TEXT,
  licence_state TEXT,
  licence_expiry TEXT,
  address       TEXT,
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS bookings (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  ref             TEXT UNIQUE,
  car_id          INTEGER NOT NULL REFERENCES cars(id) ON DELETE RESTRICT,
  customer_id     INTEGER NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  start_at        TEXT NOT NULL,
  end_at          TEXT NOT NULL,
  days            INTEGER NOT NULL,
  daily_rate      REAL NOT NULL,
  extras          REAL NOT NULL DEFAULT 0,
  discount        REAL NOT NULL DEFAULT 0,
  total           REAL NOT NULL,
  bond            REAL NOT NULL DEFAULT 0,
  amount_paid     REAL NOT NULL DEFAULT 0,
  payment_status  TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','partial','paid')),
  status          TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','active','completed','cancelled')),
  pickup_location TEXT,
  notes           TEXT,
  booked_by_id    INTEGER REFERENCES users(id),
  booked_by_name  TEXT,
  booked_by_role  TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (end_at > start_at)
);
CREATE INDEX IF NOT EXISTS ix_book_car ON bookings(car_id, start_at, end_at);

CREATE TABLE IF NOT EXISTS reminder_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  car_id      INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  sent_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (car_id, kind, expiry_date)
);

CREATE TABLE IF NOT EXISTS email_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  to_addr    TEXT,
  subject    TEXT,
  kind       TEXT,
  status     TEXT,
  error      TEXT,
  html       TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// ---------- migrations for team features (safe to run every start) ----------
const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
for (const [col, def] of [['permissions', 'TEXT'], ['google_sub', 'TEXT'], ['last_login', 'TEXT'], ['phone', 'TEXT']])
  if (!userCols.includes(col)) {
    db.exec(`ALTER TABLE users ADD COLUMN ${col} ${def}`);
    // existing staff keep what they could do before (bookings + customers)
    if (col === 'permissions') db.exec(`UPDATE users SET permissions='["bookings","customers"]' WHERE role='agent'`);
  }
db.exec(`
CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('invite','reset')),
  expires_at TEXT NOT NULL,
  used_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS tasks (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT NOT NULL,
  details      TEXT,
  priority     TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
  due_date     TEXT,
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  assigned_to  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  car_id       INTEGER REFERENCES cars(id) ON DELETE SET NULL,
  created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_tasks_user ON tasks(assigned_to, status);
`);

const DEFAULT_SETTINGS = {
  company_name: 'My Car Rentals',
  abn: '',
  phone: '',
  email: '',
  website: '',
  address: '',
  logo: '',
  currency: 'AUD',
  gst_registered: '1',
  reminder_days: '15',
  reminder_email: '',
  booking_terms:
    'Driver must hold a valid licence. Fuel to be returned at the same level. Bond refunded after inspection. Late returns charged at the daily rate.',
};
const insertDefault = db.prepare('INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)');
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) insertDefault.run(k, v);

function getSettings() {
  const out = {};
  for (const r of db.prepare('SELECT key, value FROM settings').all()) out[r.key] = r.value;
  return out;
}

function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

module.exports = { db, getSettings, tx, DATA_DIR };
