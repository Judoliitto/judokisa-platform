-- Entry (domain-model.md §5). Module `registration`. Enums are text validated by the backend.
-- Contact details are personal data, erased 3 months after the competition (BR-PRV-001).
CREATE TABLE entries (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL,
  category_id uuid NOT NULL,
  weight_class text,
  status text NOT NULL,
  club_id uuid,
  waitlisted_at timestamptz,
  over_capacity boolean NOT NULL DEFAULT false,
  contact_email text,
  contact_phone text,
  registered_by_account_id uuid NOT NULL,
  registered_via text NOT NULL,
  withdrawn_at timestamptz,
  withdrawn_by_account_id uuid,
  withdraw_reason text,
  removed_at timestamptz,
  removed_by_account_id uuid,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
