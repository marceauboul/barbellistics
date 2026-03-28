-- Add strava_pushed_ids to user_preferences for tracking which workouts
-- have been pushed to Strava descriptions (previously stored in localStorage)
ALTER TABLE user_preferences ADD COLUMN strava_pushed_ids JSONB DEFAULT '[]';
