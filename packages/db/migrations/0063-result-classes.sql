-- ResultClass (domain-model.md §7): a class of a set, under the name received. The category is null
-- when the name matches none (results-interface.md BR-RES-022).
CREATE TABLE result_classes (
  id uuid PRIMARY KEY,
  result_set_id uuid NOT NULL,
  source_key text NOT NULL,
  slug text NOT NULL,
  position integer NOT NULL,
  name_as_received text NOT NULL,
  category_id uuid,
  weight_class text,
  status text NOT NULL,
  competitor_count integer NOT NULL,
  structure text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT result_classes_one_per_source_key UNIQUE (result_set_id, source_key),
  CONSTRAINT result_classes_one_per_slug UNIQUE (result_set_id, slug)
);
