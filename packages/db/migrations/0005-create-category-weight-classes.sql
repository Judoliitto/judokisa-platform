-- CategoryWeightClass (domain-model.md §4, BR-CMP-016): the ordered weight classes of an
-- individual category, labels like '-66', '+100' or 'open'.
CREATE TABLE category_weight_classes (
  id uuid PRIMARY KEY,
  category_id uuid NOT NULL,
  position integer NOT NULL,
  label text NOT NULL,
  UNIQUE (category_id, position),
  UNIQUE (category_id, label)
);
