-- Free text about a person: personal data, for Administrators only, never logged. Set exactly while
-- accounts.status is 'blacklisted' (features/admin.md BR-ADM-013).
ALTER TABLE accounts ADD COLUMN blacklist_reason text;
