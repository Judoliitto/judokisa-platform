-- Placement (domain-model.md §7). Module `results`. Written by the import service only, and
-- regenerable. Ties share a position. Name and club are personal data, kept as received.
-- Rows without a set are seeded and count only while the competition has no shown set.
-- The UNIQUEs only give an index: PostgreSQL and DSQL share no CREATE INDEX.
CREATE TABLE placements (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL,
  result_set_id uuid,
  result_class_id uuid,
  category_id uuid,
  weight_class text,
  position integer NOT NULL,
  competitor_ref text,
  entry_id uuid,
  person_id uuid,
  name_as_received text,
  club_as_received text,
  entry_type text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT placements_by_set UNIQUE (result_set_id, id),
  CONSTRAINT placements_by_competition UNIQUE (competition_id, id),
  CONSTRAINT placements_by_person UNIQUE (person_id, id)
);
