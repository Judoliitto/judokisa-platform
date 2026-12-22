-- Person (domain-model.md §3). IOC code. Null reads as FIN: DSQL adds a column without a default.
ALTER TABLE persons ADD COLUMN nationality text;
