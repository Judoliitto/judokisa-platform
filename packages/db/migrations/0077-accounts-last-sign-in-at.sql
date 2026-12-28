-- The last sign-in, not the last request or refresh (domain-model.md §3 Account).
ALTER TABLE accounts ADD COLUMN last_sign_in_at timestamptz;
