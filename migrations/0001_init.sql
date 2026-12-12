-- Redirector D1 initial schema
-- Apply locally:  pnpm run db:migrate:local
-- Apply remotely: pnpm run db:migrate:remote

CREATE TABLE IF NOT EXISTS domains (
  domain TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  worker_name TEXT NOT NULL DEFAULT '',
  deploy_hook_url TEXT NOT NULL DEFAULT '',
  web_analytics_token TEXT NOT NULL DEFAULT '',
  default_redirect_status INTEGER NOT NULL DEFAULT 302,
  home_mode TEXT NOT NULL DEFAULT 'landing',
  home_redirect_url TEXT,
  home_card_slug TEXT,
  cache_max_age_seconds INTEGER NOT NULL DEFAULT 60,
  revision INTEGER NOT NULL DEFAULT 0,
  last_modified_at TEXT,
  last_modified_by TEXT,
  last_published_revision INTEGER NOT NULL DEFAULT 0,
  last_published_at TEXT,
  last_published_by TEXT,
  last_publish_status TEXT NOT NULL DEFAULT 'idle',
  last_publish_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS routes (
  id TEXT PRIMARY KEY,
  domain TEXT NOT NULL,
  source TEXT NOT NULL,
  source_lower TEXT NOT NULL,
  target TEXT NOT NULL,
  status INTEGER NOT NULL DEFAULT 302,
  enabled INTEGER NOT NULL DEFAULT 1,
  note TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  expires_at TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(domain, source_lower)
);

CREATE INDEX IF NOT EXISTS idx_routes_domain_sort ON routes(domain, sort_order);

CREATE TABLE IF NOT EXISTS cards (
  domain TEXT NOT NULL,
  slug TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  config_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (domain, slug)
);

CREATE INDEX IF NOT EXISTS idx_cards_domain ON cards(domain);
