-- User preferences table
CREATE TABLE user_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  theme TEXT DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
  unit_pref TEXT DEFAULT 'lb' CHECK (unit_pref IN ('lb', 'kg')),
  hiit_label TEXT DEFAULT 'Crossfit',
  bodyweight NUMERIC,
  bw_volume_enabled BOOLEAN DEFAULT false,
  auto_reload JSONB DEFAULT '{"liftosaur": true, "hevy": false, "strava": false}',
  strava_fetch_period INTEGER,
  strava_sync_mode TEXT DEFAULT 'light',
  strava_autopush BOOLEAN DEFAULT false,
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can CRUD own preferences" ON user_preferences
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Connected services table (API keys and OAuth tokens)
CREATE TABLE connected_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  service TEXT NOT NULL CHECK (service IN ('liftosaur', 'hevy', 'strava')),
  credentials JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(user_id, service)
);

ALTER TABLE connected_services ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can CRUD own services" ON connected_services
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Workouts table (cloud-synced workout data)
CREATE TABLE workouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('liftosaur', 'hevy', 'strava')),
  source_id TEXT,
  workout_date TIMESTAMPTZ NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(user_id, source, source_id)
);

CREATE INDEX idx_workouts_user_date ON workouts(user_id, workout_date DESC);

ALTER TABLE workouts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can CRUD own workouts" ON workouts
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
