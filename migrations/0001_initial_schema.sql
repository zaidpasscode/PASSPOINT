-- PASSPOINT initial D1 schema.
-- Authentication credentials and sessions must be handled by a vetted auth library;
-- this database stores application profiles and trading records only.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS user_profiles (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS demo_wallets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES user_profiles(id) ON DELETE CASCADE,
  currency TEXT NOT NULL DEFAULT 'NGN',
  balance_minor_units INTEGER NOT NULL DEFAULT 1000000 CHECK (balance_minor_units >= 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS demo_trades (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  wallet_id TEXT NOT NULL REFERENCES demo_wallets(id) ON DELETE CASCADE,
  asset_symbol TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('HIGHER', 'LOWER')),
  stake_minor_units INTEGER NOT NULL CHECK (stake_minor_units > 0),
  expiry_seconds INTEGER NOT NULL CHECK (expiry_seconds IN (5, 30, 60, 300)),
  entry_price REAL NOT NULL,
  exit_price REAL,
  payout_minor_units INTEGER NOT NULL DEFAULT 0 CHECK (payout_minor_units >= 0),
  outcome TEXT NOT NULL DEFAULT 'OPEN' CHECK (outcome IN ('OPEN', 'WIN', 'LOSS', 'DRAW', 'CANCELLED')),
  execution_mode TEXT NOT NULL DEFAULT 'DEMO' CHECK (execution_mode = 'DEMO'),
  opened_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  settled_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_demo_trades_user_opened
  ON demo_trades(user_id, opened_at DESC);

CREATE INDEX IF NOT EXISTS idx_demo_trades_open
  ON demo_trades(outcome, opened_at);

CREATE TABLE IF NOT EXISTS bot_settings (
  user_id TEXT PRIMARY KEY REFERENCES user_profiles(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  mode TEXT NOT NULL DEFAULT 'DEMO' CHECK (mode = 'DEMO'),
  max_stake_minor_units INTEGER NOT NULL DEFAULT 10000 CHECK (max_stake_minor_units > 0),
  max_daily_loss_minor_units INTEGER NOT NULL DEFAULT 50000 CHECK (max_daily_loss_minor_units > 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES user_profiles(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  details_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_events_created
  ON audit_events(created_at DESC);
