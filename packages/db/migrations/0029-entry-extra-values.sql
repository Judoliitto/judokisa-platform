-- EntryExtraValue (domain-model.md §5). Plain text may contain personal data.
-- A select value is the option's Finnish label. The English label is display text.
CREATE TABLE entry_extra_values (
  id uuid PRIMARY KEY,
  entry_id uuid NOT NULL,
  extra_field_definition_id uuid NOT NULL,
  value text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (extra_field_definition_id, entry_id)
);
