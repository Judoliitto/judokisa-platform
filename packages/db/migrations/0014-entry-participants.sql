-- EntryParticipant (domain-model.md §5): the persons of an entry, one for an individual entry.
-- The snapshots keep the club and grade at the time of registration.
CREATE TABLE entry_participants (
  id uuid PRIMARY KEY,
  entry_id uuid NOT NULL,
  person_id uuid NOT NULL,
  position integer NOT NULL,
  club_id_snapshot uuid,
  grade_snapshot text,
  license_status text NOT NULL DEFAULT 'unchecked',
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (entry_id, position)
);
