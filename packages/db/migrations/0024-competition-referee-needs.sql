-- CompetitionRefereeNeed (domain-model.md §4).
CREATE TABLE competition_referee_needs (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL,
  min_license_level text NOT NULL,
  min_count integer NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (competition_id, min_license_level)
);
