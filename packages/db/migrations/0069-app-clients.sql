-- AppClient (domain-model.md §8, features/open-api.md §3). Module `api`. The key command makes the one
-- row of the API pilot. Owner, competition, levels and rate limit tier come with what uses them.
CREATE TABLE app_clients (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  kind text NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
