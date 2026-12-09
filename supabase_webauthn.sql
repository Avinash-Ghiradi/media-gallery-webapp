-- Run this SQL in your Supabase project's SQL Editor to store WebAuthn Device Lock credentials.

CREATE TABLE IF NOT EXISTS webauthn_credentials (
  credential_id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  public_key_spki TEXT NOT NULL,
  alg INTEGER NOT NULL DEFAULT -7,
  sign_count BIGINT NOT NULL DEFAULT 0,
  device_label TEXT NOT NULL DEFAULT 'This Device',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webauthn_credentials_username_lower
  ON webauthn_credentials (LOWER(username));

ALTER TABLE webauthn_credentials ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.webauthn_credentials TO service_role;
