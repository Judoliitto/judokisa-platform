-- The codes of JudoShiai that only the first seeded rows had (domain-model.md §7): records read the
-- winner, win_reason and technique_type. On a database seeded before this step those rows have the
-- winner but no technique type: `pnpm db:reset` gives it.
-- DSQL takes DROP COLUMN, and several actions in one ALTER TABLE:
-- https://docs.aws.amazon.com/aurora-dsql/latest/userguide/alter-table-syntax-support.html
ALTER TABLE matches
  DROP COLUMN contestant1_points,
  DROP COLUMN contestant2_points,
  DROP COLUMN win_code;
