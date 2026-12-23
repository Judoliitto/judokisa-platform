-- When the membership was requested. Null in rows made before this column.
ALTER TABLE club_memberships ADD COLUMN created_at timestamptz;
