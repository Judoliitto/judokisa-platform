CREATE TABLE competition_staff (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL,
  competition_id uuid NOT NULL,
  role text NOT NULL,
  UNIQUE (account_id, competition_id, role)
);
