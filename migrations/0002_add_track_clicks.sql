-- Incremental migration for existing D1 databases that ran 0001_init.sql before track_clicks existed.
-- Note: Fresh databases created with the latest 0001_init.sql already include track_clicks;
-- D1ConfigStore.ensureSchema() also safely checks PRAGMA table_info(routes) at runtime.
ALTER TABLE routes ADD COLUMN track_clicks INTEGER NOT NULL DEFAULT 0;
