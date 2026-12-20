CREATE TABLE guardian_delegations (
  id uuid PRIMARY KEY,
  guardian_person_id uuid NOT NULL,
  child_person_id uuid NOT NULL,
  status text NOT NULL,
  UNIQUE (guardian_person_id, child_person_id)
);
