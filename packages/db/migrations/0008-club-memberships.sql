CREATE TABLE club_memberships (
  id uuid PRIMARY KEY,
  person_id uuid NOT NULL,
  club_id uuid NOT NULL,
  representative boolean NOT NULL,
  status text NOT NULL,
  UNIQUE (person_id, club_id)
);
