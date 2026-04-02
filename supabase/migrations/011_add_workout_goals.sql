-- Add workout frequency goal columns to user_preferences
ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS workout_goal_monthly INTEGER DEFAULT 20,
  ADD COLUMN IF NOT EXISTS workout_goal_weekly INTEGER DEFAULT 4;
