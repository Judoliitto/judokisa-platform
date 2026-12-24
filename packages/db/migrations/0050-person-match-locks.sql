-- One row per date of birth that somebody has matched a new person against (features/delegations.md
-- §10). Whoever may create the Person updates the row first, so that two who add the same child at
-- the same moment conflict, and the second one finds the Person of the first. Holds no name or ID.
CREATE TABLE person_match_locks (
  date_of_birth date PRIMARY KEY,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
