-- AppCredential (domain-model.md §8, features/open-api.md §3). Module `api`. secret_hash is the SHA-256
-- of the key as 64 hex digits. The key itself is never stored (BR-API-020). expires_at is the first
-- moment the key no longer works. created_by_account_id is null when a command made the key.
CREATE TABLE app_credentials (
  id uuid PRIMARY KEY,
  app_client_id uuid NOT NULL,
  label text NOT NULL,
  secret_hash text NOT NULL,
  created_by_account_id uuid,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT app_credentials_hash UNIQUE (secret_hash),
  CONSTRAINT app_credentials_hash_length CHECK (char_length(secret_hash) = 64)
);
