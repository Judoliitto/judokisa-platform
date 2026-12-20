-- Category (domain-model.md §4, features/competitions.md BR-CMP-016). Module `competitions`.
-- Enums are text validated by the backend. `registered_count` is the cached count of registered
-- entries, written by the registration module with each entry (domain-model.md §5).
-- `max_entries` null means no capacity limit; a null age means no limit.
CREATE TABLE categories (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL,
  entry_type text NOT NULL,
  code text NOT NULL,
  name_fi text NOT NULL,
  name_en text,
  min_age integer,
  max_age integer,
  gender text NOT NULL,
  max_entries integer,
  position integer NOT NULL,
  registered_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (competition_id, entry_type, code)
);
