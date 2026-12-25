-- When a GDPR deletion was done (domain-model.md §3). An erased person has no public competitor
-- page (features/competitor-record.md BR-REC-003). Null for everyone else.
ALTER TABLE persons ADD COLUMN erased_at timestamptz;
