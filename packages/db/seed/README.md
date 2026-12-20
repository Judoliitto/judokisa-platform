# Seed data

Loaded by `pnpm db:seed` (and `pnpm bootstrap`, `pnpm db:reset`) into local and preview stacks.
Copy data only from [specs/sample-data.md](../../../specs/sample-data.md) and the real clubs in
[specs/appendix-clubs.md](../../../specs/appendix-clubs.md) (hard rule 3).

One file per table, loaded in name order, e.g. `0001-clubs.json`:

```json
{
  "source": "specs/sample-data.md §1",
  "table": "persons",
  "rows": [{ "id": "0193a5c0-0000-7000-8000-000000000001", "first_name": "Sanna" }]
}
```

- Give every row a fixed UUIDv7 `id`: seeding again keeps existing rows (`ON CONFLICT DO NOTHING`).
- The loader and a unit test check personal data against those specs. Name, birth date, phone,
  address and postal columns (by column name) must hold whole values found there; a
  `first_name`/`last_name` pair must be one person there; a date of birth (`YYYY-MM-DD`) must be
  on the same line as that person; email addresses are `firstname.lastname@example.com`.
  A value that the specs don't give is added to sample-data.md first.
