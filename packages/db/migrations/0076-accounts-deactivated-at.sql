-- Set exactly while accounts.status is 'deactivated' (domain-model.md §3 Account).
ALTER TABLE accounts ADD COLUMN deactivated_at timestamptz;
