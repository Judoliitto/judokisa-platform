-- ResultsUpload (domain-model.md §7): one row for each different content published for a
-- competition. The hash is of the results as a whole. The report has counts, class names and
-- warning codes, no names of people. The uploader and the storage key are null for a local import.
CREATE TABLE results_uploads (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL,
  result_set_id uuid NOT NULL,
  uploaded_by_account_id uuid,
  app_client_id uuid,
  content_hash text NOT NULL,
  storage_key text,
  status text NOT NULL,
  report text,
  error_code text,
  received_at timestamptz NOT NULL,
  processed_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT results_uploads_one_per_content UNIQUE (competition_id, content_hash)
);
