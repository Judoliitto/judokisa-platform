-- Who gave the role (domain-model.md §3 AccountRole). Null for seeded roles and for the first Administrator,
-- who is made by a command (features/admin.md BR-ADM-012).
ALTER TABLE federation_roles ADD COLUMN granted_by_account_id uuid;
