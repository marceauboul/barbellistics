-- Migration 009: Encrypted credential storage
-- Adds pgcrypto extension, service_secrets table, and helper functions
-- for server-side-only encrypted credential access.

-- 1. Enable pgcrypto for symmetric encryption
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. Create server-only secrets table (no RLS policies = no anon/authenticated access)
CREATE TABLE service_secrets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  service TEXT NOT NULL CHECK (service IN ('liftosaur', 'hevy', 'strava')),
  encrypted_secrets BYTEA NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(user_id, service)
);

ALTER TABLE service_secrets ENABLE ROW LEVEL SECURITY;
-- No RLS policies: only service_role (which bypasses RLS) can read/write.

CREATE INDEX idx_service_secrets_user_service ON service_secrets(user_id, service);

-- 3. Helper function: decrypt a secret (service_role only)
CREATE OR REPLACE FUNCTION get_decrypted_secret(p_user_id UUID, p_service TEXT, p_key TEXT)
RETURNS TEXT AS $$
  SELECT pgp_sym_decrypt(encrypted_secrets, p_key)
    FROM service_secrets
    WHERE user_id = p_user_id AND service = p_service;
$$ LANGUAGE sql SECURITY DEFINER;

-- 4. Helper function: store an encrypted secret (service_role only)
CREATE OR REPLACE FUNCTION store_encrypted_secret(
  p_user_id UUID, p_service TEXT, p_secrets TEXT, p_key TEXT
) RETURNS void AS $$
  INSERT INTO service_secrets (user_id, service, encrypted_secrets, updated_at)
    VALUES (p_user_id, p_service, pgp_sym_encrypt(p_secrets, p_key), now())
    ON CONFLICT (user_id, service) DO UPDATE
      SET encrypted_secrets = pgp_sym_encrypt(p_secrets, p_key),
          updated_at = now();
$$ LANGUAGE sql SECURITY DEFINER;

-- 5. Helper function: delete a secret (service_role only)
CREATE OR REPLACE FUNCTION delete_encrypted_secret(p_user_id UUID, p_service TEXT)
RETURNS void AS $$
  DELETE FROM service_secrets WHERE user_id = p_user_id AND service = p_service;
$$ LANGUAGE sql SECURITY DEFINER;

-- 6. Restrict all helper functions to service_role only
REVOKE EXECUTE ON FUNCTION get_decrypted_secret FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION store_encrypted_secret FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION delete_encrypted_secret FROM authenticated, anon;

-- 7. Auto-cleanup trigger: delete secrets when connected_services row is removed.
--    This means disconnectXxx() in the frontend only needs to delete from connected_services;
--    the trigger handles service_secrets cleanup automatically.
CREATE OR REPLACE FUNCTION delete_service_secrets_on_disconnect()
RETURNS TRIGGER AS $$
BEGIN
  DELETE FROM service_secrets WHERE user_id = OLD.user_id AND service = OLD.service;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER trg_delete_service_secrets
  AFTER DELETE ON connected_services
  FOR EACH ROW EXECUTE FUNCTION delete_service_secrets_on_disconnect();

-- 8. Migration helper: encrypt existing plaintext credentials and split tables.
--    Run manually after migration: SELECT migrate_credentials_to_secrets('YOUR_KEY');
--    Then drop it: DROP FUNCTION migrate_credentials_to_secrets;
CREATE OR REPLACE FUNCTION migrate_credentials_to_secrets(enc_key TEXT)
RETURNS void AS $$
DECLARE
  row RECORD;
  secrets JSONB;
BEGIN
  FOR row IN SELECT user_id, service, credentials FROM connected_services LOOP
    secrets := '{}'::jsonb;

    IF row.service = 'strava' THEN
      -- Extract sensitive fields into secrets
      IF row.credentials ? 'client_secret' THEN
        secrets := secrets || jsonb_build_object('client_secret', row.credentials->>'client_secret');
      END IF;
      IF row.credentials ? 'refresh_token' THEN
        secrets := secrets || jsonb_build_object('refresh_token', row.credentials->>'refresh_token');
      END IF;
      IF row.credentials ? 'access_token' THEN
        secrets := secrets || jsonb_build_object('access_token', row.credentials->>'access_token');
      END IF;
      IF row.credentials ? 'client_id' THEN
        secrets := secrets || jsonb_build_object('client_id', row.credentials->>'client_id');
      END IF;

      -- Strip sensitive fields from connected_services, keep metadata
      UPDATE connected_services
        SET credentials = row.credentials - 'client_secret' - 'refresh_token' - 'access_token'
        WHERE user_id = row.user_id AND service = row.service;

    ELSIF row.service IN ('liftosaur', 'hevy') THEN
      -- Move api_key to secrets
      IF row.credentials ? 'api_key' THEN
        secrets := jsonb_build_object('api_key', row.credentials->>'api_key');
      END IF;

      -- Replace credentials with connection metadata only
      UPDATE connected_services
        SET credentials = jsonb_build_object('connected', true)
        WHERE user_id = row.user_id AND service = row.service;
    END IF;

    -- Insert encrypted secrets (skip if empty)
    IF secrets != '{}'::jsonb THEN
      INSERT INTO service_secrets (user_id, service, encrypted_secrets, updated_at)
        VALUES (row.user_id, row.service, pgp_sym_encrypt(secrets::text, enc_key), now())
        ON CONFLICT (user_id, service) DO UPDATE
          SET encrypted_secrets = pgp_sym_encrypt(secrets::text, enc_key),
              updated_at = now();
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
