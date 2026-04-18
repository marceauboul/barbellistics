-- Migration 015: Add 'manual' as an allowed workout source
-- Manual workouts are AI-parsed entries created directly by the user,
-- not synced from an external service. They use client-generated UUIDs
-- as source_id.

ALTER TABLE workouts DROP CONSTRAINT workouts_source_check;
ALTER TABLE workouts ADD CONSTRAINT workouts_source_check
  CHECK (source = ANY (ARRAY['liftosaur','hevy','strava','strong','manual']));

-- connected_services and service_secrets are intentionally NOT modified:
-- manual is not a connectable external service.
