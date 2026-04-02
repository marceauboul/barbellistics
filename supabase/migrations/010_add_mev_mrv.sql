-- Add user-configurable MEV (Minimum Effective Volume) and MRV (Maximum Recoverable Volume)
-- defaults to 10 and 20 sets/week respectively
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS mev INTEGER DEFAULT 10 CHECK (mev >= 1 AND mev <= 50);
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS mrv INTEGER DEFAULT 20 CHECK (mrv >= 1 AND mrv <= 50);
