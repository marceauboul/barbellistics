-- Add orm_formula to user_preferences for storing the user's preferred
-- 1RM estimation formula (epley, brzycki, lombardi, oconner, mayhew)
ALTER TABLE user_preferences ADD COLUMN orm_formula TEXT DEFAULT 'epley';
