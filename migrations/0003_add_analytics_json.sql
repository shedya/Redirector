-- Incremental migration for multi-provider analytics configuration (Cloudflare, PostHog, Umami, Plausible, GA4, Custom Beacon).
-- D1ConfigStore.ensureSchema() also safely checks PRAGMA table_info(domains) at runtime.
ALTER TABLE domains ADD COLUMN analytics_json TEXT NOT NULL DEFAULT '{}';
