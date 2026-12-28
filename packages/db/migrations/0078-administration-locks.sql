-- One row, 'accounts'. Every change of federation roles or account status updates it first, so that two
-- changes at the same moment conflict and the second one decides again from what the first one saved.
-- That keeps one active Administrator (features/admin.md BR-ADM-010).
CREATE TABLE administration_locks (
  name text PRIMARY KEY,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
