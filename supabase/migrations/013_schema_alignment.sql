-- Migration 013: Schema alignment
-- Fixes CHECK constraints (add 'strong' source), missing columns,
-- RLS performance, function search_path, missing index, strength standards

-- ============================================================
-- 1. Add 'strong' to CHECK constraints
-- ============================================================
ALTER TABLE workouts DROP CONSTRAINT workouts_source_check;
ALTER TABLE workouts ADD CONSTRAINT workouts_source_check
  CHECK (source = ANY (ARRAY['liftosaur','hevy','strava','strong']));

ALTER TABLE connected_services DROP CONSTRAINT connected_services_service_check;
ALTER TABLE connected_services ADD CONSTRAINT connected_services_service_check
  CHECK (service = ANY (ARRAY['liftosaur','hevy','strava','strong']));

ALTER TABLE service_secrets DROP CONSTRAINT service_secrets_service_check;
ALTER TABLE service_secrets ADD CONSTRAINT service_secrets_service_check
  CHECK (service = ANY (ARRAY['liftosaur','hevy','strava','strong']));

-- ============================================================
-- 2. Add missing workout goal columns (migration 011)
-- ============================================================
ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS workout_goal_monthly INTEGER DEFAULT 20,
  ADD COLUMN IF NOT EXISTS workout_goal_weekly INTEGER DEFAULT 4;

-- ============================================================
-- 3. Add missing current_period_start column on subscriptions
-- ============================================================
ALTER TABLE subscriptions
  ADD COLUMN IF NOT EXISTS current_period_start TIMESTAMPTZ;

-- ============================================================
-- 4. Add missing composite index
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_workouts_user_source_date
  ON workouts(user_id, source, workout_date DESC);

-- ============================================================
-- 5. RLS policy performance: (select auth.uid()) instead of auth.uid()
-- ============================================================

-- user_preferences
DROP POLICY IF EXISTS "Users can CRUD own preferences" ON user_preferences;
CREATE POLICY "Users can CRUD own preferences" ON user_preferences
  FOR ALL USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- connected_services
DROP POLICY IF EXISTS "Users can CRUD own services" ON connected_services;
CREATE POLICY "Users can CRUD own services" ON connected_services
  FOR ALL USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- workouts
DROP POLICY IF EXISTS "Users can CRUD own workouts" ON workouts;
CREATE POLICY "Users can CRUD own workouts" ON workouts
  FOR ALL USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- subscriptions
DROP POLICY IF EXISTS "Users can read own subscription" ON subscriptions;
CREATE POLICY "Users can read own subscription" ON subscriptions
  FOR SELECT USING ((select auth.uid()) = user_id);

-- ============================================================
-- 6. Fix function search_path (security)
--    get_decrypted_secret, store_encrypted_secret, delete_encrypted_secret
--    are LANGUAGE sql. delete_service_secrets_on_disconnect is LANGUAGE plpgsql.
--    pgcrypto lives in the `extensions` schema.
-- ============================================================

CREATE OR REPLACE FUNCTION get_decrypted_secret(p_user_id UUID, p_service TEXT, p_key TEXT)
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT extensions.pgp_sym_decrypt(encrypted_secrets, p_key)
    FROM public.service_secrets
    WHERE user_id = p_user_id AND service = p_service;
$$;

CREATE OR REPLACE FUNCTION store_encrypted_secret(p_user_id UUID, p_service TEXT, p_secrets TEXT, p_key TEXT)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.service_secrets (user_id, service, encrypted_secrets, updated_at)
    VALUES (p_user_id, p_service, extensions.pgp_sym_encrypt(p_secrets, p_key), now())
    ON CONFLICT (user_id, service) DO UPDATE
      SET encrypted_secrets = extensions.pgp_sym_encrypt(p_secrets, p_key),
          updated_at = now();
$$;

CREATE OR REPLACE FUNCTION delete_encrypted_secret(p_user_id UUID, p_service TEXT)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.service_secrets WHERE user_id = p_user_id AND service = p_service;
$$;

CREATE OR REPLACE FUNCTION delete_service_secrets_on_disconnect()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.service_secrets WHERE user_id = OLD.user_id AND service = OLD.service;
  RETURN OLD;
END;
$$;

-- Ensure permissions remain service_role only
REVOKE ALL ON FUNCTION get_decrypted_secret(UUID, TEXT, TEXT) FROM authenticated, anon;
REVOKE ALL ON FUNCTION store_encrypted_secret(UUID, TEXT, TEXT, TEXT) FROM authenticated, anon;
REVOKE ALL ON FUNCTION delete_encrypted_secret(UUID, TEXT) FROM authenticated, anon;

-- ============================================================
-- 7. Apply strength standards corrections (migration 012)
-- ============================================================

-- Fix 1: Sumo Deadlift (male) — ratio to conventional reduced from 11% to 3%
UPDATE strength_standards SET p25=85,p50=117,p75=153,p100=199 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=59;
UPDATE strength_standards SET p25=96,p50=129,p75=167,p100=217 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=66;
UPDATE strength_standards SET p25=109,p50=144,p75=184,p100=239 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=74;
UPDATE strength_standards SET p25=125,p50=161,p75=204,p100=265 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=83;
UPDATE strength_standards SET p25=139,p50=178,p75=222,p100=289 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=93;
UPDATE strength_standards SET p25=157,p50=198,p75=244,p100=317 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=105;
UPDATE strength_standards SET p25=176,p50=219,p75=269,p100=350 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=120;
UPDATE strength_standards SET p25=185,p50=231,p75=282,p100=367 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=121;

-- Fix 1: Sumo Deadlift (female)
UPDATE strength_standards SET p25=47,p50=71,p75=99,p100=129 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=47;
UPDATE strength_standards SET p25=53,p50=77,p75=107,p100=139 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=52;
UPDATE strength_standards SET p25=57,p50=82,p75=113,p100=147 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=57;
UPDATE strength_standards SET p25=61,p50=88,p75=119,p100=155 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=63;
UPDATE strength_standards SET p25=65,p50=93,p75=126,p100=164 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=69;
UPDATE strength_standards SET p25=70,p50=99,p75=132,p100=172 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=76;
UPDATE strength_standards SET p25=75,p50=105,p75=139,p100=181 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=84;
UPDATE strength_standards SET p25=79,p50=109,p75=144,p100=187 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=85;

-- Fix 2: Bench Press P50 (male) — reduced ~5%
UPDATE strength_standards SET p50=68  WHERE exercise='Bench Press' AND sex='male' AND weight_class=59;
UPDATE strength_standards SET p50=76  WHERE exercise='Bench Press' AND sex='male' AND weight_class=66;
UPDATE strength_standards SET p50=86  WHERE exercise='Bench Press' AND sex='male' AND weight_class=74;
UPDATE strength_standards SET p50=97  WHERE exercise='Bench Press' AND sex='male' AND weight_class=83;
UPDATE strength_standards SET p50=108 WHERE exercise='Bench Press' AND sex='male' AND weight_class=93;
UPDATE strength_standards SET p50=122 WHERE exercise='Bench Press' AND sex='male' AND weight_class=105;
UPDATE strength_standards SET p50=136 WHERE exercise='Bench Press' AND sex='male' AND weight_class=120;
UPDATE strength_standards SET p50=143 WHERE exercise='Bench Press' AND sex='male' AND weight_class=121;

-- Fix 3: Weighted Dip (male) — reduced significantly
UPDATE strength_standards SET p25=67,p50=83,p75=107,p100=134 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=59;
UPDATE strength_standards SET p25=76,p50=93,p75=117,p100=146 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=66;
UPDATE strength_standards SET p25=86,p50=104,p75=130,p100=163 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=74;
UPDATE strength_standards SET p25=96,p50=116,p75=143,p100=179 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=83;
UPDATE strength_standards SET p25=108,p50=128,p75=156,p100=195 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=93;
UPDATE strength_standards SET p25=122,p50=142,p75=171,p100=214 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=105;
UPDATE strength_standards SET p25=137,p50=158,p75=189,p100=236 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=120;
UPDATE strength_standards SET p25=151,p50=173,p75=204,p100=255 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=121;

-- Fix 4: Weighted Dip P25 (female) — widened P25-P50 gap
UPDATE strength_standards SET p25=42 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=47;
UPDATE strength_standards SET p25=47 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=52;
UPDATE strength_standards SET p25=51 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=57;
UPDATE strength_standards SET p25=57 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=63;
UPDATE strength_standards SET p25=62 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=69;
UPDATE strength_standards SET p25=68 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=76;
UPDATE strength_standards SET p25=76 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=84;
UPDATE strength_standards SET p25=81 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=85;

-- Fix 5: Incline Bench Press (male) — ratio to flat bench reduced from 90% to 78%
UPDATE strength_standards SET p25=40,p50=53,p75=75,p100=94  WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=59;
UPDATE strength_standards SET p25=45,p50=59,p75=83,p100=104 WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=66;
UPDATE strength_standards SET p25=52,p50=67,p75=92,p100=115 WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=74;
UPDATE strength_standards SET p25=60,p50=76,p75=102,p100=128 WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=83;
UPDATE strength_standards SET p25=68,p50=84,p75=113,p100=141 WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=93;
UPDATE strength_standards SET p25=77,p50=95,p75=125,p100=156 WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=105;
UPDATE strength_standards SET p25=88,p50=106,p75=138,p100=173 WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=120;
UPDATE strength_standards SET p25=93,p50=112,p75=145,p100=181 WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=121;

-- Fix 6: Romanian Deadlift (male) — ratio to conventional reduced from 81% to 72%
UPDATE strength_standards SET p25=60,p50=82,p75=107,p100=134 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=59;
UPDATE strength_standards SET p25=67,p50=90,p75=117,p100=146 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=66;
UPDATE strength_standards SET p25=76,p50=101,p75=129,p100=161 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=74;
UPDATE strength_standards SET p25=87,p50=112,p75=143,p100=179 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=83;
UPDATE strength_standards SET p25=97,p50=125,p75=156,p100=195 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=93;
UPDATE strength_standards SET p25=109,p50=138,p75=171,p100=214 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=105;
UPDATE strength_standards SET p25=123,p50=153,p75=188,p100=235 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=120;
UPDATE strength_standards SET p25=130,p50=161,p75=197,p100=246 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=121;
