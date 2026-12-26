-- ResultSet (domain-model.md §7): one consistent set of a competition's results and where it came
-- from. A set that competition_results doesn't name is being written or waits to be removed.
-- The UNIQUE only gives an index: PostgreSQL and DSQL share no CREATE INDEX.
CREATE TABLE result_sets (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL,
  source text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT result_sets_by_competition UNIQUE (competition_id, id)
);
