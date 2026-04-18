-- Store per-service sync timestamps in the DB so cooldown is shared across
-- devices. Previously only localStorage was used, which meant each device kept
-- its own cooldown and multi-device users could accidentally double-hit
-- rate-limited APIs (Strava's 100 req / 15 min shared quota especially).

ALTER TABLE connected_services
  ADD COLUMN IF NOT EXISTS last_sync_at TIMESTAMPTZ;
