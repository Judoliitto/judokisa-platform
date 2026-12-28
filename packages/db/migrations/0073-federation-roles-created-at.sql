-- When the role was given (features/admin.md §3). Null for roles from before this step and seeded roles.
ALTER TABLE federation_roles ADD COLUMN created_at timestamptz;
