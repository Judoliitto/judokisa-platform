-- Delegation (domain-model.md §3, features/delegations.md). Replaces guardian_delegations (#437).
-- open_type is the type while the row is requested or active, otherwise null. Nulls are distinct,
-- so there is at most one open row per delegate, subject and type, and any number of ended ones.
-- An overdue request or guardian link stays open until it is ended: end it before adding another.
-- The requested names are what the requester typed, never the subject's own data (BR-ID-031).
-- The second UNIQUE only gives an index by subject: PostgreSQL and DSQL share no CREATE INDEX.
CREATE TABLE delegations (
  id uuid PRIMARY KEY,
  subject_person_id uuid NOT NULL,
  delegate_person_id uuid NOT NULL,
  type text NOT NULL,
  status text NOT NULL,
  open_type text GENERATED ALWAYS AS (
    CASE WHEN status IN ('requested', 'active') THEN type END
  ) STORED,
  requested_by_account_id uuid NOT NULL,
  requested_at timestamptz NOT NULL,
  requested_first_name text,
  requested_last_name text,
  verification_method text,
  approved_by_account_id uuid,
  approved_at timestamptz,
  valid_until date,
  ended_by_account_id uuid,
  ended_at timestamptz,
  end_reason text,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT delegations_one_open UNIQUE (delegate_person_id, subject_person_id, open_type),
  CONSTRAINT delegations_by_subject UNIQUE (subject_person_id, id),
  CONSTRAINT delegations_not_self CHECK (subject_person_id <> delegate_person_id),
  CONSTRAINT delegations_active_verified CHECK (
    status <> 'active' OR verification_method IS NOT NULL
  ),
  CONSTRAINT delegations_ended CHECK (
    (status IN ('requested', 'active')) = (ended_at IS NULL)
    AND (ended_at IS NULL) = (end_reason IS NULL)
  ),
  CONSTRAINT delegations_requested_name CHECK (
    status IN ('requested', 'rejected')
    OR (requested_first_name IS NULL AND requested_last_name IS NULL)
  )
);
