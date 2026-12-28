-- Set exactly while accounts.status is 'blacklisted' (domain-model.md §3 Account).
ALTER TABLE accounts ADD COLUMN blacklisted_at timestamptz;
