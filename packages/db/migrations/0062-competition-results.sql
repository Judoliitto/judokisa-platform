-- CompetitionResults (domain-model.md §7): which set of a competition is shown. Changing it is what
-- publishes, so readers see the old results or the new ones (results-interface.md BR-RES-024).
CREATE TABLE competition_results (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL,
  current_result_set_id uuid NOT NULL,
  published_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT competition_results_one_per_competition UNIQUE (competition_id)
);
