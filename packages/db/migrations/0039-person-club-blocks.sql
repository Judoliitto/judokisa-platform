-- PersonClubBlock (domain-model.md §3, features/delegations.md BR-ID-046). A person has blocked a
-- club's representatives from acting for them. Unblocking deletes the row.
CREATE TABLE person_club_blocks (
  id uuid PRIMARY KEY,
  person_id uuid NOT NULL,
  club_id uuid NOT NULL,
  blocked_by_account_id uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (person_id, club_id)
);
