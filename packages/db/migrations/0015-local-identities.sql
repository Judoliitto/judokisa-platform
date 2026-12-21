CREATE TABLE local_identities (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE
);
