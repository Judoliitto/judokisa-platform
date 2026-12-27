-- AppRequest (domain-model.md §8, features/open-api.md BR-API-022). Module `api`. One row for each request
-- counted for an app key, so that requests at the same time never write the same row. Rows never
-- change, so there is no updated_at. Holds no address, text or key.
-- The UNIQUE only gives the index the count reads: PostgreSQL and DSQL share no CREATE INDEX.
CREATE TABLE app_requests (
  id uuid PRIMARY KEY,
  app_credential_id uuid NOT NULL,
  is_competitor_search boolean NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT app_requests_by_credential UNIQUE (
    app_credential_id, created_at, is_competitor_search, id
  )
);
