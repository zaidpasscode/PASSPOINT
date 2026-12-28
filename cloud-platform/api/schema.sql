PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS cloud_tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 2 AND 120),
  slug TEXT NOT NULL UNIQUE CHECK(length(slug) BETWEEN 2 AND 64),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','suspended')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS cloud_projects (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES cloud_tenants(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 2 AND 120),
  slug TEXT NOT NULL CHECK(length(slug) BETWEEN 2 AND 64),
  runtime TEXT NOT NULL DEFAULT 'static' CHECK(runtime IN ('static','worker','container','vm')),
  status TEXT NOT NULL DEFAULT 'created' CHECK(status IN ('created','provisioning','ready','failed','suspended')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(tenant_id, slug)
);

CREATE TABLE IF NOT EXISTS cloud_audit_events (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  outcome TEXT NOT NULL CHECK(outcome IN ('success','denied','failure')),
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_cloud_projects_tenant_created
  ON cloud_projects(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cloud_audit_created
  ON cloud_audit_events(created_at DESC);
