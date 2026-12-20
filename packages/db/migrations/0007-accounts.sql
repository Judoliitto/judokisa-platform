CREATE TABLE accounts (
  id uuid PRIMARY KEY,
  person_id uuid NOT NULL UNIQUE,
  local_subject uuid NOT NULL UNIQUE,
  persona_shortcut boolean NOT NULL DEFAULT false,
  status text NOT NULL
);
