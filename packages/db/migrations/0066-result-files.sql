-- ResultFiles (domain-model.md §7): the files of each upload in file storage. The row is made before
-- the files are stored, and kept_at and the upload are set by the transaction that shows the
-- results. A row without kept_at is of an upload that wasn't published: its files are removed.
CREATE TABLE result_files (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL,
  results_upload_id uuid,
  storage_key text NOT NULL,
  kept_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT result_files_one_per_key UNIQUE (storage_key)
);
