# Migrations

One file per step, applied in name order by `pnpm db:migrate` (operations.md §5.2, ADR-0003).

- Name: four-digit step number and a kebab-case name, e.g. `0001-create-competitions.sql`.
- Exactly **one DDL statement** per file, without `BEGIN`/`COMMIT`: the runner gives each step
  its own transaction, as Aurora DSQL requires.
- Only the SQL subset both DSQL and PostgreSQL support: no triggers, extensions, functions,
  procedures, `DO` blocks, sequences, `SERIAL` or identity columns. IDs are UUIDv7 values the
  application makes (`uuidv7Generator`).
- Not in the subset either, as DSQL refused them (#907): `CREATE INDEX` (DSQL needs `ASYNC`, which
  PostgreSQL doesn't have, so use `UNIQUE` in `CREATE TABLE`), array columns, temporary tables,
  `CREATE TABLE … AS`, and adding a `CHECK` or foreign key to a table without `NOT VALID`.
- No data changes: backfills run as batched, idempotent jobs of at most 3,000 rows per transaction.
- `pnpm sql-lint` (in `pnpm check`) enforces the above; the runner refuses a folder that fails it.
- **A migration that is on `main` is never edited, renamed or removed:** staging has run it, and the next
  deploy would stop. Add a new one instead. In your own branch you may edit yours; then run
  `pnpm db:reset`. After production, migrations also keep the previous code version working.

## Corrections to applied migrations

A comment is part of a file's checksum, so fixing one stops `pnpm db:migrate` on every database
that already has the step, staging included. Corrections are written here instead.

- `0053-persons-profile-picture-key.sql`: the stored value is not `avatar:<belt colour>`. It is
  `avatar:gi`, `avatar:short-hair`, `avatar:ponytail`, `avatar:fox` or `avatar:bear`, or null for
  initials. The belt is not stored (features/competitor-record.md §3).

## Codes left out

`0067` drops JudoShiai's codes from `matches`. On a database that was seeded before it, Aino
Koskinen's seeded matches stay as they were, so three lack a technique type and one has the old
round. `pnpm db:reset` loads them again; it isn't needed otherwise.

## Tables made again

`0057` to `0060` drop and make `matches` and `placements` again, because a `UNIQUE` can't be changed
in the shared SQL subset. Until then only the seed had written them: run `pnpm db:seed` after
`pnpm db:migrate` to get the seeded results back (`pnpm bootstrap` does both).
