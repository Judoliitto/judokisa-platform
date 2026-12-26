-- ResultCompetitor (domain-model.md §7): everyone in a class, also without a match or a placement.
-- Names and club are personal data, kept as received; both names are null when the source gives
-- none. The entry and person are set only by the link of results-interface.md BR-RES-021: another
-- ID that was received may be a licence number and is never stored.
-- The second UNIQUE only gives an index: PostgreSQL and DSQL share no CREATE INDEX.
CREATE TABLE result_competitors (
  id uuid PRIMARY KEY,
  result_set_id uuid NOT NULL,
  result_class_id uuid NOT NULL,
  ref text NOT NULL,
  first_name_as_received text,
  last_name_as_received text,
  club_as_received text,
  entry_id uuid,
  person_id uuid,
  withdrawn boolean NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT result_competitors_one_per_ref UNIQUE (result_class_id, ref),
  CONSTRAINT result_competitors_by_set UNIQUE (result_set_id, id)
);
