-- Desktop stores the same preference locally. Apply this before enabling the
-- source-priority controls on the hosted app. Existing RLS stays unchanged.
ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS workout_source_preferences JSONB NOT NULL DEFAULT '{}'::jsonb
  CHECK (jsonb_typeof(workout_source_preferences) = 'object');
