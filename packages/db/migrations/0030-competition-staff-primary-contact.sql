-- BR-CMP-024. Null means false: Aurora DSQL adds only nullable columns without defaults.
ALTER TABLE competition_staff ADD COLUMN is_primary_contact boolean;
