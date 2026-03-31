ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS sex TEXT CHECK (sex IN ('male', 'female'));
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS age_band TEXT CHECK (age_band IN ('20-29', '30-39', '40-49', '50-59', '60+'));
