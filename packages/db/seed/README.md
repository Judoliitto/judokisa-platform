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
- Every value under a column whose name contains `name` must appear in those specs, and email
  addresses are `firstname.lastname@example.com`; the loader and a unit test check both.
