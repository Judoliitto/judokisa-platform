-- AuditEntry (domain-model.md §8). Append only. Before and after are JSON text (§1).
-- The UNIQUE only gives an index by record: PostgreSQL and DSQL share no CREATE INDEX.
CREATE TABLE audit_entries (
  id uuid PRIMARY KEY,
  occurred_at timestamptz NOT NULL,
  actor_account_id uuid,
  actor_app_client_id uuid,
  on_behalf_of_person_id uuid,
  via text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  before text,
  after text,
  verification_method text,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT audit_entries_by_record UNIQUE (entity_type, entity_id, occurred_at, id)
);
