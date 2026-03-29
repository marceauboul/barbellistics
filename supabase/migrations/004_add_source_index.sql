-- Add composite index for loadWorkoutsFromCloud queries that filter by (user_id, source)
-- and order by workout_date. Improves query performance at scale.
CREATE INDEX IF NOT EXISTS idx_workouts_user_source_date ON workouts(user_id, source, workout_date DESC);
