-- ClaimInvitation (domain-model.md §3, features/identity-accounts.md BR-ID-018, BR-ID-019). Its
-- expiry is the action token's. pending_person_id is the person while the invitation is pending,
-- otherwise null, so a person has at most one pending invitation. An overdue one stays pending
-- until it is ended: end it before adding another. The email is erased when the invitation ends.
CREATE TABLE claim_invitations (
  id uuid PRIMARY KEY,
  person_id uuid NOT NULL,
  kind text NOT NULL,
  email text,
  invited_by_account_id uuid,
  token_id uuid NOT NULL,
  status text NOT NULL,
  pending_person_id uuid GENERATED ALWAYS AS (
    CASE WHEN status = 'pending' THEN person_id END
  ) STORED,
  accepted_account_id uuid,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT claim_invitations_one_pending UNIQUE (pending_person_id),
  CONSTRAINT claim_invitations_token UNIQUE (token_id),
  CONSTRAINT claim_invitations_email CHECK ((status = 'pending') = (email IS NOT NULL)),
  CONSTRAINT claim_invitations_inviter CHECK (
    kind = 'turned_18' OR invited_by_account_id IS NOT NULL
  ),
  CONSTRAINT claim_invitations_accepted CHECK (
    (status = 'accepted') = (accepted_account_id IS NOT NULL)
  )
);
