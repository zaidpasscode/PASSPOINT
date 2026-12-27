-- PASSPOINT multi-broker foundation. This migration stores account metadata only.
-- Broker passwords, terminal credentials and API secrets must never be stored in D1.
CREATE TABLE IF NOT EXISTS broker_connections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  label TEXT NOT NULL,
  environment TEXT NOT NULL DEFAULT 'DEMO' CHECK(environment = 'DEMO'),
  external_account_id TEXT,
  server_name TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','CONNECTED','DISCONNECTED','ERROR')),
  permissions_json TEXT NOT NULL DEFAULT '{"read_account":true,"read_market_data":true,"place_demo_orders":false}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(user_id, provider, external_account_id)
);
CREATE INDEX IF NOT EXISTS idx_broker_connections_user ON broker_connections(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS broker_order_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  connection_id TEXT NOT NULL REFERENCES broker_connections(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  external_order_id TEXT,
  client_order_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL CHECK(side IN ('BUY','SELL')),
  volume REAL NOT NULL CHECK(volume > 0),
  status TEXT NOT NULL CHECK(status IN ('REQUESTED','ACCEPTED','FILLED','REJECTED','CANCELLED','UNKNOWN')),
  request_json TEXT NOT NULL,
  result_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(connection_id, client_order_id)
);
CREATE INDEX IF NOT EXISTS idx_broker_orders_user_created ON broker_order_events(user_id, created_at DESC);
