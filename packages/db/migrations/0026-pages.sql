-- Competition info pages (domain-model.md §9, Q103). Content and the library come later.
CREATE TABLE pages (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL,
  slug text NOT NULL,
  position integer NOT NULL,
  status text NOT NULL,
  title_fi text NOT NULL,
  title_en text,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (competition_id, slug)
);
