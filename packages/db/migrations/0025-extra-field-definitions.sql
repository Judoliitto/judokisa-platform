-- ExtraFieldDefinition (domain-model.md §4). Select options are ordered bilingual labels as JSON text.
CREATE TABLE extra_field_definitions (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL,
  key text NOT NULL,
  label_fi text NOT NULL,
  label_en text,
  type text NOT NULL,
  options text,
  required boolean NOT NULL,
  position integer NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (competition_id, key)
);
