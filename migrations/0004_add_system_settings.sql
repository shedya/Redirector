-- Singleton table for Admin Dashboard global settings (Zero Trust Access, global default analytics/redirect policies, optional build metadata)
CREATE TABLE IF NOT EXISTS system_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  config_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL,
  updated_by TEXT
);
