-- Made again in 0058. Results now belong to a set (domain-model.md §7), so a match's key is unique
-- in its set, not in the competition, and PostgreSQL and DSQL share no way to change a UNIQUE of a
-- table. Only the seed has written this table: `pnpm db:seed` fills it again.
DROP TABLE matches;
