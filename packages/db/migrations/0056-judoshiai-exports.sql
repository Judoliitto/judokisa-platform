-- JudoShiaiExport (features/registration-organizers.md BR-REG-120). Module `registration`. One row
-- per download of the JudoShiai file: a hash of the whole file, never its contents.
-- The UNIQUE only gives an index by competition: PostgreSQL and DSQL share no CREATE INDEX.
CREATE TABLE judoshiai_exports (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL,
  exported_by_account_id uuid NOT NULL,
  exported_at timestamptz NOT NULL,
  content_hash text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT judoshiai_exports_by_competition UNIQUE (competition_id, id)
);
