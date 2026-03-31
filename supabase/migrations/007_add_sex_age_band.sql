ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS sex TEXT CHECK (sex IN ('male', 'female'));
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS age INTEGER CHECK (age >= 10 AND age <= 120);
