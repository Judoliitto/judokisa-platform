# Migrations

One file per step, applied in name order by `pnpm db:migrate` (operations.md §5.2, ADR-0003).

- Name: four-digit step number and a kebab-case name, e.g. `0001-create-competitions.sql`.
- Exactly **one DDL statement** per file, without `BEGIN`/`COMMIT`: the runner gives each step
  its own transaction, as Aurora DSQL requires.
- Only the SQL subset both DSQL and PostgreSQL support: no triggers, extensions, functions,
  procedures, `DO` blocks, sequences, `SERIAL` or identity columns. IDs are UUIDv7 values the
  application makes (`uuidv7Generator`).
- No data changes: backfills run as batched, idempotent jobs of at most 3,000 rows per transaction.
- `pnpm sql-lint` (in `pnpm check`) enforces the above; the runner refuses a folder that fails it.
- Until production, a migration may be edited; then run `pnpm db:reset`. After production,
  migrations are forward-only and keep the previous code version working.
