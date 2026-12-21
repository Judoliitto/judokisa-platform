-- BR-API-005. A request and its original managed response commit with the draft.
CREATE TABLE competition_creation_results (
  id uuid PRIMARY KEY,
  actor_account_id uuid NOT NULL,
  operation text NOT NULL,
  request_key uuid NOT NULL,
  request_body text NOT NULL,
  response_body text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (actor_account_id, operation, request_key)
);
