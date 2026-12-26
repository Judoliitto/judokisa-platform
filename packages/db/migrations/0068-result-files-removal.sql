-- Set before the files of an unpublished upload are removed. A row that has it is never marked as
-- kept, so an upload that is still running can't publish files that are being removed
-- (features/results-interface.md BR-RES-026).
ALTER TABLE result_files ADD COLUMN removal_started_at timestamptz;
