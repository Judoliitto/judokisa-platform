-- Club (domain-model.md §3, features/clubs.md). Module `clubs`. Enums are text validated by the
-- backend. "display_name is unique among approved clubs" is checked by the backend: a partial
-- index waits for the ADR-0003 spike, as foreign keys do.
CREATE TABLE clubs (
  id uuid PRIMARY KEY,
  display_name text NOT NULL,
  country text NOT NULL DEFAULT 'FI',
  suomisport_name text,
  status text NOT NULL,
  merged_into_club_id uuid,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
