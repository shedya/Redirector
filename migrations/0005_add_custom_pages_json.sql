-- Store per-domain customizable landing & 404 page copy (JSON object)
ALTER TABLE domains ADD COLUMN custom_pages_json TEXT NOT NULL DEFAULT '{}';
