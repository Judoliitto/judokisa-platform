-- ActionToken (domain-model.md §8, ADR-0012 §3). token_hash is the SHA-256 of the token as 64 hex
-- digits, and null until the message with the link is sent. The token itself is never stored.
CREATE TABLE action_tokens (
  id uuid PRIMARY KEY,
  purpose text NOT NULL,
  subject_id uuid NOT NULL,
  token_hash text,
  expires_at timestamptz NOT NULL,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT action_tokens_hash UNIQUE (token_hash),
  CONSTRAINT action_tokens_hash_length CHECK (char_length(token_hash) = 64)
);
