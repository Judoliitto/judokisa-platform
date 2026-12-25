-- Placement (domain-model.md §7). Module `results`. Derived from JudoShiai's files and
-- regenerable. Ties share a position. Name and club are personal data, kept as received.
-- The UNIQUE only gives an index by person: PostgreSQL and DSQL share no CREATE INDEX.
CREATE TABLE placements (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL,
  category_id uuid NOT NULL,
  weight_class text,
  position integer NOT NULL,
  entry_id uuid,
  person_id uuid,
  name_as_received text NOT NULL,
  club_as_received text,
  entry_type text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT placements_by_person UNIQUE (person_id, id)
);
