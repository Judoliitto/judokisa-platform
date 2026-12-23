-- ClubMembership (domain-model.md §3). Who asked for it, e.g. the guardian who added the child
-- (features/delegations.md BR-ID-051). Null in rows made before this column.
ALTER TABLE club_memberships ADD COLUMN requested_by_account_id uuid;
