CREATE TABLE federation_roles (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL,
  role text NOT NULL,
  UNIQUE (account_id, role)
);
